package handler

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	"kollab/api/internal/domain"
	"kollab/api/internal/http/middleware"
	"kollab/api/internal/permissions"

	goperm "github.com/wtiger001/go-permissions"
)

type TeamHandler struct {
	teamService domain.TeamService
}

func NewTeamHandler(teamService domain.TeamService) *TeamHandler {
	return &TeamHandler{
		teamService: teamService,
	}
}

// Attach per-request capabilities without mutating shared repository objects.
type teamSummary struct {
	*domain.Team
	CanCreatePage bool `json:"canCreatePage"`
}

type projectSummary struct {
	*domain.Project
	CanCreatePage bool `json:"canCreatePage"`
}

func (h *TeamHandler) ListTeams(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	teams, err := h.teamService.ListTeams(r.Context(), userID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "private, no-store")
	result := make([]teamSummary, 0, len(teams))
	for _, team := range teams {
		result = append(result, teamSummary{team, permissions.CanAccessScope(r.Context(), userID, "team", team.ID, "write")})
	}
	_ = json.NewEncoder(w).Encode(result)
}

func (h *TeamHandler) ListProjects(w http.ResponseWriter, r *http.Request) {
	teamID := r.URL.Query().Get("teamId")

	projects, err := h.teamService.ListProjects(r.Context(), teamID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	userID, _ := middleware.GetUserID(r.Context())
	w.Header().Set("Cache-Control", "private, no-store")
	visible := make([]projectSummary, 0, len(projects))
	teamWrites := map[string]bool{}
	for _, p := range projects {
		if permissions.CanAccessScope(r.Context(), userID, "project", p.ID, "read") || permissions.CanAccessScope(r.Context(), userID, "team", p.TeamID, "read") {
			allowed, ok := teamWrites[p.TeamID]
			if !ok {
				allowed = permissions.CanAccessScope(r.Context(), userID, "team", p.TeamID, "write")
				teamWrites[p.TeamID] = allowed
			}
			visible = append(visible, projectSummary{p, allowed || permissions.CanAccessScope(r.Context(), userID, "project", p.ID, "write")})
		}
	}
	_ = json.NewEncoder(w).Encode(visible)
}

func (h *TeamHandler) ListTeamUsers(w http.ResponseWriter, r *http.Request) {
	teamID := chi.URLParam(r, "teamId")
	if teamID == "" {
		http.Error(w, "Bad Request: teamId path parameter is required", http.StatusBadRequest)
		return
	}

	users, err := h.teamService.ListTeamUsers(r.Context(), teamID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(users)
}

func (h *TeamHandler) UpdateTeam(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	teamID := chi.URLParam(r, "id")
	if teamID == "" {
		http.Error(w, "Bad Request: id is required", http.StatusBadRequest)
		return
	}

	var req struct {
		Name         string `json:"name"`
		Abbreviation string `json:"abbreviation"`
		Description  string `json:"description"`
		LogoURL      string `json:"logoUrl"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Bad Request: invalid request body", http.StatusBadRequest)
		return
	}

	team := &domain.Team{
		ID:           teamID,
		Name:         req.Name,
		Abbreviation: req.Abbreviation,
		Description:  req.Description,
		LogoURL:      req.LogoURL,
	}

	if err := h.teamService.UpdateTeam(r.Context(), userID, team); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(team)
}

func (h *TeamHandler) UpdateProject(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	projectID := chi.URLParam(r, "id")
	if projectID == "" {
		http.Error(w, "Bad Request: id is required", http.StatusBadRequest)
		return
	}

	existing, err := h.teamService.GetProject(r.Context(), projectID)
	if err != nil {
		http.Error(w, "Project not found: "+err.Error(), http.StatusNotFound)
		return
	}

	var req struct {
		Name         string `json:"name"`
		LogoURL      string `json:"logoUrl"`
		Abbreviation string `json:"abbreviation"`
		Description  string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Bad Request: invalid request body", http.StatusBadRequest)
		return
	}

	project := &domain.Project{
		ID:           projectID,
		Name:         req.Name,
		TeamID:       existing.TeamID,
		LogoURL:      req.LogoURL,
		Abbreviation: req.Abbreviation,
		Description:  req.Description,
	}

	if err := h.teamService.UpdateProject(r.Context(), userID, project); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(project)
}

func (h *TeamHandler) GetTeamByAbbreviation(w http.ResponseWriter, r *http.Request) {
	abbr := chi.URLParam(r, "abbr")
	if abbr == "" {
		http.Error(w, "Bad Request: abbreviation is required", http.StatusBadRequest)
		return
	}

	team, err := h.teamService.GetTeamByAbbreviation(r.Context(), abbr)
	if err != nil {
		http.Error(w, "Team not found: "+err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(team)
}

func (h *TeamHandler) CreateTeam(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	var req struct {
		Name         string `json:"name"`
		Abbreviation string `json:"abbreviation"`
		Description  string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Bad Request: invalid request body", http.StatusBadRequest)
		return
	}

	team, err := h.teamService.CreateTeam(r.Context(), req.Name, req.Abbreviation, req.Description, userID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := permissions.TeamPermissions.GrantRole(r.Context(), permissions.TeamPermissions.OwnerRole.ID, goperm.PrincipalUser, userID, team.ID); err != nil {
		http.Error(w, "Failed to assign space owner role", http.StatusInternalServerError)
		return
	}

	if err := permissions.TeamPermissions.GrantRole(r.Context(), permissions.TeamPermissions.EditorRole.ID, goperm.PrincipalGroup, team.ID, team.ID); err != nil {
		http.Error(w, "Failed to assign member role", 500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(team)
}

func (h *TeamHandler) CreateProject(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	var req struct {
		TeamID       string `json:"teamId"`
		Name         string `json:"name"`
		LogoURL      string `json:"logoUrl"`
		Abbreviation string `json:"abbreviation"`
		Description  string `json:"description"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Bad Request: invalid request body", http.StatusBadRequest)
		return
	}

	if !permissions.CanAccessScope(r.Context(), userID, "team", req.TeamID, "write") {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	project, err := h.teamService.CreateProject(r.Context(), userID, req.TeamID, req.Name, req.LogoURL, req.Abbreviation, req.Description)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if err := permissions.ProjectPermissions.GrantRole(r.Context(), permissions.ProjectPermissions.OwnerRole.ID, goperm.PrincipalUser, userID, project.ID); err != nil {
		http.Error(w, "Failed to assign project owner role", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(project)
}

func (h *TeamHandler) AddTeamMember(w http.ResponseWriter, r *http.Request) {
	actorID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	teamID := chi.URLParam(r, "teamId")
	if teamID == "" {
		http.Error(w, "Bad Request: teamId is required", http.StatusBadRequest)
		return
	}

	var req struct {
		UserID string `json:"userId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Bad Request: invalid request body", http.StatusBadRequest)
		return
	}

	if err := h.teamService.AddTeamMember(r.Context(), actorID, teamID, req.UserID); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (h *TeamHandler) RemoveTeamMember(w http.ResponseWriter, r *http.Request) {
	actorID, ok := middleware.GetUserID(r.Context())
	if !ok {
		http.Error(w, "Unauthorized: User context not found", http.StatusUnauthorized)
		return
	}

	teamID := chi.URLParam(r, "teamId")
	userID := chi.URLParam(r, "userId")
	if teamID == "" || userID == "" {
		http.Error(w, "Bad Request: teamId and userId are required", http.StatusBadRequest)
		return
	}

	if err := h.teamService.RemoveTeamMember(r.Context(), actorID, teamID, userID); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (h *TeamHandler) ListAllUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.teamService.ListAllUsers(r.Context())
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(users)
}
