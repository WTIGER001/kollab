package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"kollab/api/internal/ai"
	doc "kollab/api/internal/document"
	"kollab/api/internal/http/middleware"
)

// A session can change decisions and proposal text, never the target,
// source passage, operation kind, or authorization for an edit.
type sessionRequest struct {
	Set, DocumentID string
	Version         int
	Dismissed       []int
	Edits           []struct {
		ID          int
		Kind, After string
		Accept      bool
	}
	Passage  int
	Feedback string
}

func (m *maintenance) replacePreview(ctx context.Context, user string, p preview) bool {
	raw, err := json.Marshal(p)
	if err != nil || len(raw) > 1<<20 {
		return false
	}
	if m.db != nil {
		tag, err := m.db.Exec(ctx, `UPDATE maintenance_previews SET data=$4 WHERE owner_id=$1 AND set_id=$2 AND document_id=$3 AND coalesce((data->>'version')::int,0)=$5`, user, p.Set, p.DocumentID, raw, p.Version-1)
		return err == nil && tag.RowsAffected() == 1
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	key := p.Receipt(user)
	old, ok := m.items[user][key]
	if !ok || old.Version != p.Version-1 {
		return false
	}
	m.items[user][key] = p
	return true
}

func (q sessionRequest) decisions(p *preview) bool {
	if len(q.Edits) != len(p.Edits) || len(q.Dismissed) > len(p.Findings) {
		return false
	}
	for _, id := range q.Dismissed {
		if !slices.ContainsFunc(p.Findings, func(f finding) bool { return f.ID == id }) {
			return false
		}
	}
	p.Dismissed = q.Dismissed
	p.Edits = slices.Clone(p.Edits)
	p.Accepted = make([]bool, len(q.Edits))
	for i, e := range q.Edits {
		orig := &p.Edits[i]
		if orig.ID != e.ID || orig.Kind != e.Kind || strings.ContainsRune(e.After, 0) {
			return false
		}
		orig.After = e.After
		p.Accepted[i] = e.Accept && !slices.Contains(p.Dismissed, e.ID) && strings.TrimSpace(e.After) != ""
	}
	return true
}

func (m *maintenance) session(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	var q sessionRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&q) != nil || len(q.Feedback) > 6000 || q.Set == "" || q.DocumentID == "" {
		http.Error(w, "Invalid review session.", 400)
		return
	}
	rows, err := m.list(ctx, user, &doc.MaintenanceWrite{Set: q.Set, DocumentID: q.DocumentID})
	if err != nil || len(rows) != 1 || rows[0].ReviewMode == "" || rows[0].Version != q.Version || !m.allowed(ctx, user, rows[0]) {
		http.Error(w, "Review unavailable or changed. Reopen it from Change Sets.", 409)
		return
	}
	p := rows[0]
	current := func() bool {
		d, err := m.ai.page(ctx, user, p.DocumentID, true, false)
		return err == nil && doc.Revision(d) == p.Base
	}
	if !current() {
		http.Error(w, "Page changed. Run a new review.", 409)
		return
	}
	if q.Passage != 0 {
		if err := m.refine(ctx, user, &p, q); err != nil {
			http.Error(w, err.Error(), 422)
			return
		}
		if !current() || !m.allowed(ctx, user, p) {
			http.Error(w, "Evidence changed. Run a new review.", 409)
			return
		}
	} else if !q.decisions(&p) {
		http.Error(w, "Invalid review decisions.", 400)
		return
	}
	p.Version++
	if !m.replacePreview(ctx, user, p) {
		http.Error(w, "Could not save. Reopen the latest review from Change Sets.", 409)
		return
	}
	privateJSON(w, p)
}

func (m *maintenance) refine(ctx context.Context, user string, p *preview, q sessionRequest) error {
	i := slices.IndexFunc(p.Findings, func(f finding) bool { return f.ID == q.Passage })
	if i < 0 || slices.Contains(p.Dismissed, q.Passage) {
		return fmt.Errorf("Choose an active finding.")
	}
	d, err := m.ai.page(ctx, user, p.DocumentID, true, false)
	if err != nil || doc.Revision(d) != p.Base {
		return fmt.Errorf("Page changed.")
	}
	passages, err := doc.ReviewPassages(d.Content, p.ReviewMode == comprehensive)
	j := slices.IndexFunc(passages, func(a doc.Passage) bool { return a.ID == q.Passage })
	if err != nil || j < 0 {
		return fmt.Errorf("Passage unavailable.")
	}
	var draft []string
	keep := []doc.Edit{}
	accepts := []bool{}
	for k, e := range p.Edits {
		if e.ID == q.Passage {
			draft = append(draft, e.After)
			continue
		}
		keep = append(keep, e)
		accepts = append(accepts, k < len(p.Accepted) && p.Accepted[k])
	}
	prior, _ := json.Marshal(draft)
	instruction := fmt.Sprintf("Reconsider just this finding and return one revised finding for the supplied ID. Use the author's answer where relevant. Original goal %q. Previous finding %q. Previous drafts %s. Feedback or answer %q.", p.Objective, p.Findings[i].Reason, prior, q.Feedback)
	next := preview{ReviewMode: p.ReviewMode}
	err = m.ai.review(ctx, user, proposal{Profile: p.Profile, Instruction: instruction, Reference: p.Reference, Baseline: p.Baseline}, d, passages[j:j+1], &next)
	if err != nil {
		return err
	}
	if len(next.Findings) != 1 || next.ReferenceBase != p.ReferenceBase {
		return fmt.Errorf("No verified alternative. Your proposal was kept.")
	}
	if len(next.Edits) > 0 {
		if _, err := doc.Patch(d.Content, next.Edits); err != nil {
			return fmt.Errorf("Invalid alternative. Your proposal was kept.")
		}
	}
	p.Findings = slices.Clone(p.Findings)
	p.Findings[i] = next.Findings[0]
	p.Edits = append(keep, next.Edits...)
	p.Accepted = append(accepts, make([]bool, len(next.Edits))...)
	return nil
}

// Compare selected pages together, returning only server-resolved evidence.
// No cross-page text is converted to a publishable edit or comment.
func (m *maintenance) consistency(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, _ := middleware.GetUserID(ctx)
	var q struct {
		IDs         []string
		Instruction string
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16000)).Decode(&q) != nil || len(q.IDs) < 2 || len(q.IDs) > 10 || len(q.Instruction) > 6000 {
		http.Error(w, "Select 2 to 10 pages.", 400)
		return
	}
	settings, err := m.ai.systemService.GetSettings(ctx)
	if err != nil {
		http.Error(w, "Settings unavailable.", 503)
		return
	}
	revisions := map[string]string{}
	type evidence struct {
		ID         int    `json:"id"`
		DocumentID string `json:"documentId"`
		Title      string `json:"title"`
		Passage    int    `json:"passage"`
		Text       string `json:"text"`
	}
	sources := []evidence{}
	space := ""
	for _, id := range q.IDs {
		d, e := m.ai.page(ctx, user, id, true, false)
		if e != nil || revisions[id] != "" || !settings.Enabled("reviews", d.TeamID, d.ProjectID) {
			http.Error(w, "Choose distinct editable pages with reviews enabled.", 403)
			return
		}
		space = ai.MergeSpace(space, ai.Space(d.TeamID, d.ProjectID))
		revisions[id] = doc.Revision(d)
		passages, e := doc.Passages(d.Content)
		if e != nil || len(passages) == 0 {
			http.Error(w, "Each page needs editable text.", 422)
			return
		}
		for _, a := range passages {
			sources = append(sources, evidence{len(sources) + 1, id, d.Title, a.ID, ai.Redact(a.Text)})
		}
	}
	raw, _ := json.Marshal(sources)
	type conflict struct {
		Kind   string `json:"kind"`
		Reason string `json:"reason"`
		Left   int    `json:"left"`
		Right  int    `json:"right"`
	}
	var response struct {
		Conflicts []conflict `json:"conflicts"`
	}
	prompt := fmt.Sprintf(`Compare these pages. Identify contradictory instructions, outdated or inconsistent terminology and conflicting facts. Distinguish historical notes and different contexts. Do not assume which page is correct. Focus: %q. Return {"conflicts":[{"kind":"instructions","reason":"explain the discrepancy","left":1,"right":2}]} using top-level IDs from different pages. Kind must be instructions, terminology or facts. At most 30 conflicts, empty array if none. Evidence %s`, q.Instruction, raw)
	if err := m.ai.run(ai.WithSpace(ctx, space), user, "Consistency", prompt, &response); err != nil {
		http.Error(w, err.Error(), 422)
		return
	}
	if response.Conflicts == nil || len(response.Conflicts) > 30 {
		http.Error(w, "Invalid comparison.", 422)
		return
	}
	out := []map[string]any{}
	for _, c := range response.Conflicts {
		if c.Left < 1 || c.Right < 1 || c.Left > len(sources) || c.Right > len(sources) || sources[c.Left-1].DocumentID == sources[c.Right-1].DocumentID || !slices.Contains([]string{"instructions", "terminology", "facts"}, c.Kind) || strings.TrimSpace(c.Reason) == "" {
			http.Error(w, "Unverified comparison. Retry.", 422)
			return
		}
		out = append(out, map[string]any{"kind": c.Kind, "reason": ai.Redact(c.Reason), "left": sources[c.Left-1], "right": sources[c.Right-1]})
	}
	settings, err = m.ai.systemService.GetSettings(ctx)
	for id, rev := range revisions {
		d, e := m.ai.page(ctx, user, id, true, false)
		if err != nil || e != nil || doc.Revision(d) != rev || !settings.Enabled("reviews", d.TeamID, d.ProjectID) {
			http.Error(w, "Sources changed. Check again.", 409)
			return
		}
	}
	privateJSON(w, map[string]any{"conflicts": out, "pages": len(revisions), "passages": len(sources)})
}
