package handler

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	goperm "github.com/wtiger001/go-permissions"
	"kollab/api/internal/ai"
	doc "kollab/api/internal/document"
	"kollab/api/internal/http/middleware"
	"kollab/api/internal/lifecycle"
	"kollab/api/internal/permissions"
	"net/http"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
)

type collection struct {
	ReviewMode   string   `json:"reviewMode,omitempty"`
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	IDs          []string `json:"ids"`
	Query        string   `json:"query"`
	Project      string   `json:"project"`
	Tag          string   `json:"tag"`
	Before       string   `json:"before"`
	Profile      string   `json:"profile"`
	Instructions string   `json:"instructions"`
}
type maintenance struct {
	*DocumentHandler
	ai     *AIHandler
	mu     sync.Mutex
	items  map[string]map[string]preview
	jobs   map[string]reviewJob
	groups map[string]map[string]collection
}

func (h *DocumentHandler) MountMaintenance(r chi.Router, a *AIHandler) {
	m := &maintenance{DocumentHandler: h, ai: a, items: map[string]map[string]preview{}, groups: map[string]map[string]collection{}}
	h.reviews = m
	m.jobs = map[string]reviewJob{}
	a.meter = ai.NewMeter(h.db)
	if svc, ok := h.docService.(*doc.DocumentService); ok {
		svc.SetAIMeter(a.meter)
	}
	r.Get("/admin/ai/usage", m.usage)
	r.Post("/admin/ai/usage", m.usage)
	r.Post("/maintenance/session", m.session)
	r.Post("/maintenance/consistency", m.consistency)
	r.Get("/maintenance/jobs", m.reviewJobs)
	r.Post("/maintenance/jobs", m.reviewJobs)
	r.Get("/admin/ai/spaces", m.spaces)
	r.Get("/admin/ai/status", a.Status)
	r.Post("/admin/ai/test", a.Status)
	r.Post("/ai/answers", a.Answers)
	r.Post("/maintenance/preview", m.plan)
	r.Post("/maintenance/apply", m.apply)
	r.Get("/maintenance/history", m.history)
	r.Get("/maintenance/collections", m.collections)
	r.Post("/maintenance/collections", m.collections)
	r.Delete("/maintenance/collections/{id}", m.collections)
}

// Administrators need the policy scope directory even when they are not
// members. This endpoint grants no document or membership access.
func (m *maintenance) spaces(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	admin, err := permissions.Service.HasPermission(ctx, goperm.Request{UserID: user, Perm: "system.admin"})
	if err != nil || !admin {
		http.Error(w, "Administrator access required", 403)
		return
	}
	result := map[string][]map[string]string{"teams": {}, "projects": {}}
	if m.db != nil {
		rows, err := m.db.Query(ctx, `SELECT 'teams',id,name,'' FROM teams UNION ALL SELECT 'projects',id,name,COALESCE(team_id,'') FROM projects ORDER BY 3,2`)
		if err != nil {
			http.Error(w, "Directory unavailable", 503)
			return
		}
		defer rows.Close()
		for rows.Next() {
			var kind, id, name, team string
			if rows.Scan(&kind, &id, &name, &team) != nil {
				http.Error(w, "Invalid scope", 500)
				return
			}
			result[kind] = append(result[kind], map[string]string{"id": id, "name": name, "teamId": team})
		}
		if rows.Err() != nil {
			http.Error(w, "Directory unavailable", 503)
			return
		}
	}
	privateJSON(w, result)
}

func (m *maintenance) collections(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	var c collection
	if r.Method == "POST" {
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32000)).Decode(&c) != nil || len(c.IDs) > 1000 || strings.TrimSpace(c.Name) == "" || len(c.Name) > 100 || len(c.IDs) == 0 && c.Query == "" && c.Project == "" {
			http.Error(w, "Name a collection and select pages or a saved search.", 400)
			return
		}
		mode, err := normalizeReviewMode(c.ReviewMode)
		if err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		c.ReviewMode = mode
		c.ID = uuid.NewString()
	}
	id := chi.URLParam(r, "id")
	result := []collection{}
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.groups[user] == nil {
			m.groups[user] = map[string]collection{}
		}
		switch r.Method {
		case "POST":
			m.groups[user][c.ID] = c
		case "DELETE":
			delete(m.groups[user], id)
		}
		for _, row := range m.groups[user] {
			result = append(result, row)
		}
	} else {
		var err error
		switch r.Method {
		case "POST":
			_, err = m.db.Exec(ctx, "INSERT INTO maintenance_collections(id,owner_id,data) VALUES($1,$2,$3)", c.ID, user, c)
		case "DELETE":
			_, err = m.db.Exec(ctx, "DELETE FROM maintenance_collections WHERE id=$1 AND owner_id=$2", id, user)
		}
		if err != nil {
			http.Error(w, "Collection could not be updated", 500)
			return
		}
		rows, err := m.db.Query(ctx, "SELECT data FROM maintenance_collections WHERE owner_id=$1", user)
		if err != nil {
			http.Error(w, "Collections unavailable", 500)
			return
		}
		defer rows.Close()
		for rows.Next() {
			var row collection
			if rows.Scan(&row) != nil {
				http.Error(w, "Collection unavailable", 500)
				return
			}
			result = append(result, row)
		}
		if rows.Err() != nil {
			http.Error(w, "Collections unavailable", 500)
			return
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Name < result[j].Name })
	privateJSON(w, result)
}

func (m *maintenance) save(ctx context.Context, user string, p preview) error {
	if m.db != nil {
		_, err := m.db.Exec(ctx, "INSERT INTO maintenance_previews(owner_id,set_id,document_id,data) VALUES($1,$2,$3,$4)", user, p.Set, p.DocumentID, p)
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.items[user] == nil {
		m.items[user] = map[string]preview{}
	}
	key := p.Receipt(user)
	if _, ok := m.items[user][key]; ok {
		return errors.New("duplicate preview")
	}
	m.items[user][key] = p
	return nil
}
func (m *maintenance) list(ctx context.Context, user string, item *doc.MaintenanceWrite) ([]preview, error) {
	result := []preview{}
	if m.db == nil {
		m.mu.Lock()
		defer m.mu.Unlock()
		for _, p := range m.items[user] {
			if item == nil || item.DocumentID == "" && item.Set == p.Set || item.Receipt(user) == p.Receipt(user) {
				result = append(result, p)
			}
		}
		sort.Slice(result, func(i, j int) bool { return result[i].Created.After(result[j].Created) })
		return result, nil
	}
	query := "SELECT data FROM maintenance_previews WHERE owner_id=$1"
	args := []any{user}
	if item != nil && item.DocumentID == "" {
		query += " AND set_id=$2"
		args = append(args, item.Set)
	} else if item != nil {
		query += " AND set_id=$2 AND document_id=$3"
		args = append(args, item.Set, item.DocumentID)
	}
	rows, err := m.db.Query(ctx, query+" ORDER BY created_at DESC LIMIT 100", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p preview
		if err = rows.Scan(&p); err != nil {
			return nil, err
		}
		result = append(result, p)
	}
	return result, rows.Err()
}
func (m *maintenance) allowed(ctx context.Context, user string, item preview) bool {
	if _, err := m.ai.page(ctx, user, item.DocumentID, true, false); err != nil {
		return false
	}
	if item.Reference != "" {
		d, err := m.ai.page(ctx, user, item.Reference, false, true)
		if err != nil || doc.Revision(d) != item.ReferenceBase {
			return false
		}
	}
	return true
}
func (m *maintenance) history(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	var filter *doc.MaintenanceWrite
	if set := r.URL.Query().Get("set"); set != "" {
		filter = &doc.MaintenanceWrite{Set: set}
	}
	rows, err := m.list(ctx, user, filter)
	if err != nil {
		http.Error(w, "History unavailable", 500)
		return
	}
	out := []preview{}
	for _, p := range rows {
		if !m.allowed(ctx, user, p) {
			continue
		}
		if v, _ := m.docService.GetDocumentVersion(ctx, p.Receipt(user)); v != nil {
			p.Applied = true
		}
		out = append(out, p)
	}
	privateJSON(w, out)
}
func (m *maintenance) plan(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	var q proposal
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32000)).Decode(&q) != nil {
		http.Error(w, "Invalid request", 400)
		return
	}
	p, err := m.prepare(ctx, user, q)
	if err != nil {
		code := 422
		if errors.Is(err, doc.ErrChanged) {
			code = 409
		}
		http.Error(w, err.Error(), code)
		return
	}
	if err = m.save(ctx, user, p); err != nil {
		http.Error(w, "Preview could not be saved. Start a new set.", 409)
		return
	}
	privateJSON(w, p)
}
func (m *maintenance) apply(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.GetUserID(r.Context())
	var payload struct {
		doc.MaintenanceWrite
		Version int
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4<<20)).Decode(&payload) != nil || len(payload.Edits) == 0 {
		http.Error(w, "Select edits first.", 400)
		return
	}
	req := payload.MaintenanceWrite
	// Acquire the distributed gate only after authentication and reading the
	// bounded request. Never wait for user input or a model while holding it.
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	release, err := lifecycle.Enter(ctx, true)
	if err != nil {
		http.Error(w, "Workspace busy. Retry shortly.", 503)
		return
	}
	defer release()
	rows, err := m.list(ctx, user, &req)
	if err != nil || len(rows) != 1 || !m.allowed(ctx, user, rows[0]) {
		http.Error(w, "Preview unavailable or reference changed.", 409)
		return
	}
	p := rows[0]
	_, published, pubErr := m.docService.AudienceDocument(ctx, p.DocumentID)
	if pubErr != nil || published != p.Published || req.Set != p.Set || req.DocumentID != p.DocumentID || req.Base != p.Base {
		http.Error(w, "Preview changed.", 409)
		return
	}
	type editKey struct {
		id   int
		kind string
	}
	allowed := map[editKey]doc.Edit{}
	for _, e := range p.Edits {
		allowed[editKey{e.ID, e.Kind}] = e
	}
	for i, e := range req.Edits {
		key := editKey{e.ID, e.Kind}
		original, ok := allowed[key]
		if slices.Contains(p.Dismissed, e.ID) || !ok || original.Before != e.Before || e.Before == "" || p.ReviewMode == reviewOnly {
			http.Error(w, "Edit outside preview.", 422)
			return
		}
		delete(allowed, key)
		if e.Kind == doc.RestoreStructure {
			if p.Revert == "" || len(req.Edits) != 1 || e.After != original.After {
				http.Error(w, "Invalid rollback.", 422)
				return
			}
			source := doc.MaintenanceWrite{Set: p.Revert, DocumentID: p.DocumentID}
			before, err1 := m.docService.GetDocumentVersion(ctx, source.BeforeID(user))
			after, err2 := m.docService.GetDocumentVersion(ctx, source.Receipt(user))
			if err1 != nil || err2 != nil || before == nil || after == nil || before.DocumentID != p.DocumentID || after.DocumentID != p.DocumentID {
				http.Error(w, "Missing rollback checkpoints.", 409)
				return
			}
			inverse, err := doc.StructuralInverse(before.Content, after.Content, after.Content)
			if err != nil || inverse.Before != original.Before || inverse.After != original.After {
				http.Error(w, "Rollback checkpoints changed.", 409)
				return
			}
			req.Edits[i] = inverse
		}
	}
	if payload.Version != p.Version {
		http.Error(w, "Review changed. Reopen the latest decisions from Change Sets.", 409)
		return
	}
	if m.hub != nil {
		m.hub.RLock()
		room := m.hub.Rooms[p.DocumentID]
		active := room != nil && len(room.Clients) > 0
		m.hub.RUnlock()
		if active {
			http.Error(w, "Page open. Close other sessions before retrying.", 409)
			return
		}
	}
	service, ok := m.docService.(*doc.DocumentService)
	if !ok {
		http.Error(w, "Maintenance unavailable", 503)
		return
	}
	err = service.ApplyMaintenance(ctx, user, req)
	if errors.Is(err, doc.ErrChanged) {
		http.Error(w, "Page changed or open. Close editors, wait 15 seconds and preview again.", 409)
		return
	}
	if err != nil {
		http.Error(w, "Could not commit change. Check history before retrying.", 500)
		return
	}
	privateJSON(w, map[string]string{"receipt": req.Receipt(user)})
}

func (m *maintenance) prepare(ctx context.Context, user string, q proposal) (preview, error) {
	p, err := m.ai.plan(ctx, user, q)
	if err != nil {
		return p, err
	}
	d, e := m.ai.page(ctx, user, p.DocumentID, true, false)
	if e != nil || doc.Revision(d) != p.Base || !m.allowed(ctx, user, p) {
		return p, doc.ErrChanged
	}
	return p, nil
}
