package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	goperm "github.com/wtiger001/go-permissions"
	"kollab/api/internal/ai"
	doc "kollab/api/internal/document"
	"kollab/api/internal/http/middleware"
	"kollab/api/internal/lifecycle"
	"kollab/api/internal/permissions"
)

func (m *maintenance) usage(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	admin, err := permissions.Service.HasPermission(ctx, goperm.Request{UserID: user, Perm: "system.admin"})
	if err != nil || !admin {
		http.Error(w, "Administrator access required.", 403)
		return
	}
	month := r.URL.Query().Get("month")
	if month == "" {
		month = time.Now().UTC().Format("2006-01")
	}
	if _, err := time.Parse("2006-01", month); err != nil {
		http.Error(w, "Invalid month.", 400)
		return
	}
	var b *ai.Budget
	if r.Method == "POST" {
		var req struct{ Input, Output, Limit *float64 }
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048)).Decode(&req) != nil || req.Input == nil || req.Output == nil || req.Limit == nil {
			http.Error(w, "Enter both rates and a limit.", 400)
			return
		}
		b = &ai.Budget{Input: *req.Input, Output: *req.Output, Limit: *req.Limit}
		if !b.Valid() {
			http.Error(w, "Use nonnegative amounts and set both rates before enabling a limit.", 400)
			return
		}
	}
	data, err := m.ai.meter.Report(ctx, month, b)
	if err != nil {
		http.Error(w, "Usage unavailable.", 503)
		return
	}
	privateJSON(w, data)
}

type reviewJob struct {
	ID, Owner, Status, Lease string
	Unread                   bool
	Until                    time.Time
	Data                     reviewQueue
}
type reviewQueue struct {
	Request proposal
	Created time.Time
	Pending []string
	Done    []string
	Failed  map[string]string
}

func (m *maintenance) reviewJobs(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	if r.Method == "GET" {
		m.listJobs(ctx, w, user, r.URL.Query().Has("unread"))
		return
	}
	var q struct {
		Action, ID                                            string
		IDs                                                   []string
		ReviewMode, Profile, Instruction, Reference, Baseline string
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32000)).Decode(&q) != nil {
		http.Error(w, "Invalid job.", 400)
		return
	}
	if q.Action == "start" {
		mode, err := normalizeReviewMode(q.ReviewMode)
		if err != nil || len(q.IDs) < 1 || len(q.IDs) > 10 || len(q.Instruction) > 6000 {
			http.Error(w, "Choose a review mode and 1 to 10 pages.", 400)
			return
		}
		settings, e := m.ai.systemService.GetSettings(ctx)
		for i, id := range q.IDs {
			d, err := m.ai.page(ctx, user, id, true, false)
			if err != nil || e != nil || !settings.Enabled("reviews", d.TeamID, d.ProjectID) || q.Reference == id || slices.Contains(q.IDs[:i], id) {
				http.Error(w, "Select distinct editable pages with reviews enabled.", 403)
				return
			}
		}
		set := uuid.NewString()
		job := reviewJob{ID: set, Owner: user, Status: "queued", Data: reviewQueue{
			Request: proposal{Set: set, Mode: "review", ReviewMode: mode, Instruction: q.Instruction, Profile: q.Profile, Reference: q.Reference, Baseline: q.Baseline},
			Created: time.Now(), Pending: q.IDs, Failed: map[string]string{},
		}}
		if m.db == nil {
			m.mu.Lock()
			m.jobs[set] = job
			m.mu.Unlock()
		} else if _, err := m.db.Exec(ctx, "INSERT INTO review_jobs(id,owner_id,status,data) VALUES($1,$2,$3,$4)", set, user, job.Status, job.Data); err != nil {
			http.Error(w, "Could not queue review.", 503)
			return
		}
		privateJSON(w, map[string]string{"id": set})
		return
	}
	if _, e := uuid.Parse(q.ID); e != nil || !m.controlJob(ctx, user, q.ID, q.Action) {
		http.Error(w, "Job changed. Refresh Change Sets.", 409)
		return
	}
	privateJSON(w, map[string]string{"id": q.ID})
}

func (m *maintenance) listJobs(ctx context.Context, w http.ResponseWriter, user string, unread bool) {
	jobs := []reviewJob{}
	if m.db == nil {
		m.mu.Lock()
		for _, j := range m.jobs {
			if j.Owner == user && (!unread || j.Unread) {
				jobs = append(jobs, j)
			}
		}
		m.mu.Unlock()
	} else {
		if unread {
			var count int
			if err := m.db.QueryRow(ctx, "SELECT count(*) FROM review_jobs WHERE owner_id=$1 AND unread", user).Scan(&count); err != nil {
				http.Error(w, "Unable to load notifications.", 503)
				return
			}
			privateJSON(w, map[string]int{"count": count})
			return
		}
		rows, err := m.db.Query(ctx, "SELECT id::text,status,unread,data FROM review_jobs WHERE owner_id=$1 ORDER BY unread DESC,status='finished',created_at DESC LIMIT 100", user)
		if err != nil {
			http.Error(w, "Jobs unavailable.", 503)
			return
		}
		defer rows.Close()
		for rows.Next() {
			var j reviewJob
			if rows.Scan(&j.ID, &j.Status, &j.Unread, &j.Data) != nil {
				http.Error(w, "Job unavailable.", 503)
				return
			}
			jobs = append(jobs, j)
		}
		if rows.Err() != nil {
			http.Error(w, "Jobs unavailable.", 503)
			return
		}
	}
	if unread {
		privateJSON(w, map[string]int{"count": len(jobs)})
		return
	}
	out := []map[string]any{}
	for _, j := range jobs {
		// No source names, contents or instructions in notifications. Opening a
		// result goes through the normal history access checks.
		out = append(out, map[string]any{"id": j.ID, "status": j.Status, "unread": j.Unread, "created": j.Data.Created, "mode": j.Data.Request.ReviewMode, "done": len(j.Data.Done), "pending": len(j.Data.Pending), "failed": len(j.Data.Failed), "errors": jobErrors(j)})
	}
	privateJSON(w, out)
}
func jobErrors(j reviewJob) []string {
	errs := []string{}
	for _, msg := range j.Data.Failed {
		if !slices.Contains(errs, msg) {
			errs = append(errs, msg)
		}
	}
	return errs
}
func transition(j *reviewJob, action string) bool {
	switch {
	case action == "pause" && j.Status == "queued":
		j.Status = "paused"
	case action == "resume" && j.Status == "paused":
		j.Status = "queued"
	case action == "read" && j.Status == "finished":
		j.Unread = false
	case action == "retry" && j.Status == "finished" && len(j.Data.Failed) > 0:
		for id := range j.Data.Failed {
			j.Data.Pending = append(j.Data.Pending, id)
		}
		j.Data.Failed = map[string]string{}
		j.Unread = false
		j.Status = "queued"
	default:
		return false
	}
	return true
}
func (m *maintenance) controlJob(ctx context.Context, user, id, action string) bool {
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		j := m.jobs[id]
		if j.Owner != user || !transition(&j, action) {
			return false
		}
		m.jobs[id] = j
		return true
	}
	tx, err := m.db.Begin(ctx)
	if err != nil {
		return false
	}
	defer tx.Rollback(ctx)
	var j reviewJob
	if tx.QueryRow(ctx, "SELECT status,unread,data FROM review_jobs WHERE id=$1 AND owner_id=$2 FOR UPDATE", id, user).Scan(&j.Status, &j.Unread, &j.Data) != nil || !transition(&j, action) {
		return false
	}
	_, err = tx.Exec(ctx, "UPDATE review_jobs SET status=$2,unread=$3,data=$4 WHERE id=$1", id, j.Status, j.Unread, j.Data)
	return err == nil && tx.Commit(ctx) == nil
}

func (m *maintenance) claim(ctx context.Context) (reviewJob, error) {
	j := reviewJob{Lease: uuid.NewString()}
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		for id, v := range m.jobs {
			if v.Status != "queued" || v.Until.After(time.Now()) {
				continue
			}
			v.Lease = j.Lease
			v.Until = time.Now().Add(2 * time.Minute)
			m.jobs[id] = v
			return v, nil
		}
		return j, pgx.ErrNoRows
	}
	err := m.db.QueryRow(ctx, `UPDATE review_jobs SET lease_id=$1,lease_until=now()+interval '2 minutes'
 WHERE id=(SELECT j.id FROM review_jobs j JOIN users u ON u.id=j.owner_id WHERE u.is_active AND j.status='queued'
 AND (lease_until IS NULL OR lease_until<now()) ORDER BY created_at FOR UPDATE OF j SKIP LOCKED LIMIT 1)
 RETURNING id::text,owner_id,data`, j.Lease).Scan(&j.ID, &j.Owner, &j.Data)
	return j, err
}
func (m *maintenance) complete(ctx context.Context, j reviewJob) error {
	finished := len(j.Data.Pending) == 0
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		v := m.jobs[j.ID]
		if v.Lease != j.Lease {
			return errors.New("review lease expired")
		}
		v.Data = j.Data
		v.Lease = ""
		v.Until = time.Time{}
		if finished {
			v.Status = "finished"
			v.Unread = true
		}
		m.jobs[j.ID] = v
		return nil
	}
	_, err := m.db.Exec(ctx, `UPDATE review_jobs SET data=$3,lease_until=NULL,lease_id=NULL,status=CASE WHEN $4 THEN 'finished' ELSE status END,unread=$4 WHERE id=$1 AND lease_id=$2`, j.ID, j.Lease, j.Data, finished)
	return err
}

// Process one target per claim. A committed preview is also the recovery
// marker if the server exits between saving the preview and advancing the job.
func (h *DocumentHandler) ProcessReview(ctx context.Context) (bool, error) {
	m := h.reviews
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	release, err := lifecycle.Enter(ctx, false)
	if err != nil {
		return false, err
	}
	defer release()
	j, err := m.claim(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if len(j.Data.Pending) == 0 {
		return true, m.complete(ctx, j)
	}
	id := j.Data.Pending[0]
	q := j.Data.Request
	q.DocumentID = id
	existing, err := m.list(ctx, j.Owner, &doc.MaintenanceWrite{Set: j.ID, DocumentID: id})
	if err != nil {
		return false, err
	}
	if len(existing) == 0 {
		var p preview
		p, err = m.prepare(ctx, j.Owner, q)
		if err == nil {
			err = m.save(ctx, j.Owner, p)
			if err != nil {
				err = errors.New("Preview unavailable. Retry this page.")
			}
		}
	}
	if ctx.Err() != nil {
		return false, ctx.Err()
	}
	j.Data.Pending = j.Data.Pending[1:]
	if err != nil {
		failed := map[string]string{}
		for id, e := range j.Data.Failed {
			failed[id] = e
		}
		failed[id] = err.Error()
		j.Data.Failed = failed
	} else {
		j.Data.Done = append(j.Data.Done, id)
	}
	return true, m.complete(ctx, j)
}
func (h *DocumentHandler) RunReviews(ctx context.Context) {
	for ctx.Err() == nil {
		ok, err := h.ProcessReview(ctx)
		if err != nil && ctx.Err() == nil {
			log.Print("Background review worker unavailable")
		}
		if !ok {
			select {
			case <-ctx.Done():
				return
			case <-time.After(4 * time.Second):
			}
		}
	}
}
