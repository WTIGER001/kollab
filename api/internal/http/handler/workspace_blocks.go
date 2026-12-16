package handler

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strconv"

	"kollab/api/internal/blocks"
	"kollab/api/internal/domain"
	"kollab/api/internal/http/middleware"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func (h *DocumentHandler) blockAccess(r *http.Request) (*domain.Document, string, bool) {
	uid, _ := middleware.GetUserID(r.Context())
	id := chi.URLParam(r, "id")
	if uid == "" || id == "" || h.evaluator == nil {
		return nil, "", false
	}
	d, _, err := h.docService.GetDocument(r.Context(), id)
	if err != nil || d == nil || d.ID != id || d.DeletedAt != nil {
		return nil, "", false
	}
	ok, _, err := h.evaluator.EvaluateDocumentAccess(r.Context(), uid, id, "read", "", "")
	if !ok || err != nil {
		return nil, "", false
	}
	manager, _, err := h.evaluator.EvaluateDocumentAccess(r.Context(), uid, id, "write", "", "")
	return d, uid, manager && err == nil
}

func (h *DocumentHandler) WorkspaceBlock(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	d, uid, manager := h.blockAccess(r)
	blockID := chi.URLParam(r, "block")
	if _, err := uuid.Parse(blockID); err != nil || d == nil {
		http.NotFound(w, r)
		return
	}
	var cmd blocks.Command
	if r.Method == http.MethodPost {
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&cmd); err != nil || cmd.Operation == "" || dec.Decode(&struct{}{}) != io.EOF {
			http.Error(w, "Invalid block request", 400)
			return
		}
	}
	result, err := h.blocks.Execute(r.Context(), blocks.Scope{Document: d.ID, Block: blockID, Team: d.TeamID, Project: d.ProjectID}, uid, manager, cmd)
	if err != nil {
		var invalid *blocks.Invalid
		switch {
		case errors.Is(err, blocks.ErrDenied):
			http.Error(w, "Permission denied", 403)
		case errors.Is(err, blocks.ErrConflict):
			http.Error(w, err.Error(), 409)
		case errors.As(err, &invalid):
			http.Error(w, invalid.Error(), 400)
		default:
			http.Error(w, "Could not update block", 500)
		}
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}

func (h *DocumentHandler) Assets(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	d, uid, _ := h.blockAccess(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	var views []blocks.AssetView
	if json.Unmarshal([]byte(os.Getenv("KOLLAB_ASSET_VIEWS")), &views) != nil {
		http.Error(w, "Assets connection unavailable", 503)
		return
	}
	allowed := make(map[string]blocks.AssetView)
	names := []string{}
	for _, v := range views {
		if v.Team != d.TeamID || v.Project != d.ProjectID || v.User != uid || v.Name == "" {
			continue
		}
		if _, ok := allowed[v.Name]; ok {
			http.Error(w, "Ambiguous Assets configuration", 503)
			return
		}
		allowed[v.Name] = v
		names = append(names, v.Name)
	}
	if r.URL.Query().Get("views") == "1" {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(names)
		return
	}
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if v, ok := allowed[r.URL.Query().Get("view")]; ok {
		count := 1
		if r.URL.Query().Get("window") == "3" {
			count = 3
		}
		rows, err := v.ReadPages(r.Context(), http.DefaultClient, page, count)
		if err != nil {
			http.Error(w, "Assets view unavailable", 502)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if key := r.URL.Query().Get("tickets"); key != "" {
			for _, row := range rows {
				if row.Key != key || !row.CanShowTickets {
					continue
				}
				tickets, ticketErr := v.Related(r.Context(), http.DefaultClient, row)
				if ticketErr != nil {
					http.Error(w, "Jira issues unavailable", 502)
					return
				}
				json.NewEncoder(w).Encode(tickets)
				return
			}
			http.NotFound(w, r)
			return
		}
		json.NewEncoder(w).Encode(rows)
		return
	}
	http.NotFound(w, r)
}
