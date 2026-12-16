package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"kollab/api/internal/http/middleware"
	"kollab/api/internal/ws"
)

// Only receipts for this user's newly created documents are eligible. Never use
// recursive subtree deletion for a pilot since someone may have added children.
func (h *MigrationHandler) Rollback(w http.ResponseWriter, r *http.Request) {
	d := h.documents
	uid, _ := middleware.GetUserID(r.Context())
	batch, err := uuid.Parse(chi.URLParam(r, "batch"))
	if err != nil || d == nil || d.db == nil || d.evaluator == nil || uid == "" {
		http.NotFound(w, r)
		return
	}
	ctx := r.Context()
	tx, err := d.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		http.Error(w, "Rollback unavailable", 503)
		return
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `SELECT d.id, (d.updated_at=p.original_update AND d.deleted_at IS NULL AND d.created_by=p.owner_id
 AND (SELECT count(*) FROM confluence_import_records other WHERE other.document_id=d.id)=1
 AND d.team_id=l.team_id AND COALESCE(d.project_id,'')=l.project_id
 AND NOT EXISTS(SELECT 1 FROM documents c WHERE c.parent_id=d.id AND c.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM confluence_pilot_pages x WHERE x.document_id=c.id AND x.batch_id=p.batch_id))
 AND NOT EXISTS(SELECT 1 FROM comments WHERE document_id=d.id)
 AND NOT EXISTS(SELECT 1 FROM collaborative_states WHERE document_id=d.id)
 AND NOT EXISTS(SELECT 1 FROM workspace_blocks WHERE document_id=d.id)
 AND NOT EXISTS(SELECT 1 FROM attachments WHERE document_id=d.id AND uploaded_at>p.recorded_at))
 FROM confluence_pilot_pages p JOIN documents d ON p.document_id=d.id
 JOIN confluence_import_records l ON l.document_id=d.id
 WHERE p.batch_id=$1 AND p.owner_id=$2 AND p.rolled_back_at IS NULL
 ORDER BY d.id FOR UPDATE OF p,d`, batch, uid)
	if err != nil {
		http.Error(w, "Cannot verify pages", 409)
		return
	}
	var ids []string
	for rows.Next() {
		var id string
		var clean bool
		if rows.Scan(&id, &clean) != nil || !clean {
			rows.Close()
			http.Error(w, "A page changed or has additional content. Review manually in the destination.", 409)
			return
		}
		ids = append(ids, id)
	}
	if rows.Err() != nil || len(ids) == 0 {
		http.NotFound(w, r)
		return
	}
	for _, id := range ids {
		allowed, _, err := d.evaluator.EvaluateDocumentAccess(ctx, uid, id, "delete", "", "")
		if err != nil || !allowed {
			http.Error(w, "Delete permission required on all pages", 403)
			return
		}
	}
	if r.Method == http.MethodGet {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"ids": ids})
		return
	}
	var body struct {
		Count int `json:"count"`
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body) != nil || body.Count != len(ids) {
		http.Error(w, "Review the current page count before rollback", 409)
		return
	}
	if _, err = tx.Exec(ctx, "DELETE FROM user_favorites WHERE document_id=ANY($1)", ids); err == nil {
		_, err = tx.Exec(ctx, "UPDATE documents SET deleted_at=now() WHERE id=ANY($1)", ids)
	}
	if err == nil {
		_, err = tx.Exec(ctx, "UPDATE confluence_pilot_pages SET rolled_back_at=now() WHERE document_id=ANY($1)", ids)
	}
	if err != nil || tx.Commit(ctx) != nil {
		http.Error(w, "Rollback conflict. Review again.", 409)
		return
	}
	if d.hub != nil {
		d.hub.BroadcastToAll(ws.WSMessage{Type: "document-tree-updated"})
	}
	w.WriteHeader(http.StatusNoContent)
}
