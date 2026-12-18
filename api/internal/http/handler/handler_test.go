package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
	"github.com/testcontainers/testcontainers-go/wait"

	inmematt "kollab/api/internal/attachment"
	"kollab/api/internal/blocks"
	inmemcomment "kollab/api/internal/comment"
	inmemdoc "kollab/api/internal/document"
	"kollab/api/internal/domain"
	apihttp "kollab/api/internal/http"
	"kollab/api/internal/http/handler"
	imgservice "kollab/api/internal/image"
	"kollab/api/internal/permissions"
	pgrepo "kollab/api/internal/postgres"
	"kollab/api/internal/storage"
	inmemsystem "kollab/api/internal/system"
	inmemtag "kollab/api/internal/tag"
	inmemtask "kollab/api/internal/task"
	inmemteam "kollab/api/internal/team"
	themepkg "kollab/api/internal/theme"
	inmemuser "kollab/api/internal/user"
	"kollab/api/internal/ws"

	goperm "github.com/wtiger001/go-permissions"
)

func TestInMemoryAuthAndProtectedEndpoints(t *testing.T) {
	t.Setenv("GEMINI_KEY", "mock-key")
	jwtSecret := "test-secret-key-inmem"

	// InMemory Repositories
	userRepo := inmemuser.NewInMemoryUserRepository()
	teamRepo := inmemteam.NewInMemoryTeamRepository()
	docRepo := inmemdoc.NewInMemoryDocumentRepository()
	imageRepo := imgservice.NewInMemoryImageRepository()
	themeRepo := themepkg.NewInMemoryThemeRepository()
	systemRepo := inmemsystem.NewInMemorySystemRepository()
	commentRepo := inmemcomment.NewInMemoryCommentRepository()
	attachmentRepo := inmematt.NewInMemoryAttachmentRepository()
	taskRepo := inmemtask.NewInMemoryTaskRepository()

	tmpDir, err := os.MkdirTemp("", "kollab-image-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	storageProvider, err := storage.NewLocalStorage(tmpDir)
	if err != nil {
		t.Fatalf("failed to create local storage: %v", err)
	}

	runIntegrationTests(t, nil, userRepo, teamRepo, docRepo, imageRepo, themeRepo, systemRepo, commentRepo, attachmentRepo, taskRepo, storageProvider, jwtSecret)
}

func TestPostgresAuthAndProtectedEndpoints(t *testing.T) {
	t.Setenv("GEMINI_KEY", "mock-key")
	if testing.Short() {
		t.Skip("skipping integration test in short mode")
	}

	ctx := context.Background()
	jwtSecret := "test-secret-key-postgres"

	// Start PostgreSQL container via testcontainers-go
	pgContainer, err := postgres.RunContainer(ctx,
		testcontainers.WithImage("pgvector/pgvector:pg16"),
		postgres.WithDatabase("kollab_test"),
		postgres.WithUsername("postgres"),
		postgres.WithPassword("postgres"),
		testcontainers.WithWaitStrategy(
			wait.ForLog("database system is ready to accept connections").
				WithOccurrence(2),
		),
	)
	if err != nil {
		t.Fatalf("failed to start postgres testcontainer: %v", err)
	}
	defer func() {
		if err := pgContainer.Terminate(ctx); err != nil {
			t.Errorf("failed to terminate container: %v", err)
		}
	}()

	connStr, err := pgContainer.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		t.Fatalf("failed to get connection string: %v", err)
	}

	db, err := pgxpool.New(ctx, connStr)
	if err != nil {
		t.Fatalf("failed to open database: %v", err)
	}
	defer db.Close()

	// Initialize schema & seed database
	if err := pgrepo.InitSchema(ctx, db); err != nil {
		t.Fatalf("failed to initialize schema: %v", err)
	}
	if err := pgrepo.InitSeeds(ctx, db); err != nil {
		t.Fatalf("failed to seed database: %v", err)
	}

	// Postgres Repositories
	userRepo := pgrepo.NewPostgresUserRepository(db)
	teamRepo := pgrepo.NewPostgresTeamRepository(db)
	docRepo := pgrepo.NewPostgresDocumentRepository(db)
	// templateRepo := pgrepo.NewTemplateRepository(db)
	// templateH := handler.NewTemplateHandler(templateRepo)

	// integrationRepo := pgrepo.NewIntegrationRepository(db)
	// integrationService := pgrepo.NewIntegrationService(integrationRepo)
	// integrationH := handler.NewIntegrationHandler(integrationService)
	systemRepo := pgrepo.NewPostgresSystemRepository(db)
	commentRepo := pgrepo.NewPostgresCommentRepository(db)
	attachmentRepo := pgrepo.NewPostgresAttachmentRepository(db)
	taskRepo := pgrepo.NewPostgresTaskRepository(db)

	tmpDir, err := os.MkdirTemp("", "kollab-postgres-image-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tmpDir)

	storageProvider, err := storage.NewLocalStorage(tmpDir)
	if err != nil {
		t.Fatalf("failed to create local storage: %v", err)
	}
	imageRepo := pgrepo.NewPostgresImageRepository(db)
	themeRepo := pgrepo.NewPostgresThemeRepository(db)
	runIntegrationTests(t, db, userRepo, teamRepo, docRepo, imageRepo, themeRepo, systemRepo, commentRepo, attachmentRepo, taskRepo, storageProvider, jwtSecret)
}

type mockSystemRepo struct {
	pingErr error
}

func (m *mockSystemRepo) GetSettings(ctx context.Context) (*domain.SystemSettings, error) {
	return nil, nil
}
func (m *mockSystemRepo) UpdateSettings(ctx context.Context, settings *domain.SystemSettings) error {
	return nil
}
func (m *mockSystemRepo) RecordAuditLog(ctx context.Context, log *domain.AuditLog) error {
	return nil
}
func (m *mockSystemRepo) GetAuditLogsForPage(ctx context.Context, docID string) ([]*domain.AuditLog, error) {
	return nil, nil
}
func (m *mockSystemRepo) EnsurePartitions(ctx context.Context) error {
	return nil
}
func (m *mockSystemRepo) PrunePartitions(ctx context.Context) error {
	return nil
}
func (m *mockSystemRepo) PruneTrash(ctx context.Context) error {
	return nil
}
func (m *mockSystemRepo) Ping(ctx context.Context) error {
	return m.pingErr
}
func (m *mockSystemRepo) ExportBackup(ctx context.Context) (map[string]interface{}, error) {
	return map[string]interface{}{}, nil
}
func (m *mockSystemRepo) GetSyncOperations(ctx context.Context, sinceID int) ([]map[string]interface{}, error) {
	return []map[string]interface{}{}, nil
}

type mockLLMClient struct {
	generateTextVal string
	generateTextErr error
	lastPrompt      string
}

func (m *mockLLMClient) GenerateText(ctx context.Context, prompt string) (string, error) {
	m.lastPrompt = prompt
	return m.generateTextVal, m.generateTextErr
}

func (m *mockLLMClient) GenerateTextEmbeddings(ctx context.Context, text string) ([]float32, error) {
	return []float32{0.1, 0.2, 0.3}, nil
}

func TestSystemHealthHandler(t *testing.T) {
	t.Setenv("GEMINI_KEY", "mock-gemini-key")

	// 1. Success case with Gemini
	repoSuccess := &mockSystemRepo{pingErr: nil}
	serviceSuccess := inmemsystem.NewSystemService(repoSuccess)
	hSuccess := handler.NewSystemHandler(serviceSuccess, nil)

	req := httptest.NewRequest("GET", "/health", nil)
	w := httptest.NewRecorder()
	hSuccess.Health(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected status 300, got %d", w.Code)
	}

	var payload map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if payload["status"] != "ok" {
		t.Errorf("expected status 'ok', got %v", payload["status"])
	}
	checks := payload["checks"].(map[string]interface{})
	if checks["database"] != "up" {
		t.Errorf("expected checks.database 'up', got %v", checks["database"])
	}
	if checks["ai"] != "optional" {
		t.Errorf("expected checks.ai 'Gemini', got %v", checks["ai"])
	}

	// 1b. Test with OpenAI
	t.Setenv("GEMINI_KEY", "")
	t.Setenv("OPENAI_KEY", "mock-openai-key")
	wOpenAI := httptest.NewRecorder()
	hSuccess.Health(wOpenAI, req)
	if wOpenAI.Code != http.StatusOK {
		t.Errorf("expected status 300 for OpenAI, got %d", wOpenAI.Code)
	}
	var payloadOpenAI map[string]interface{}
	_ = json.Unmarshal(wOpenAI.Body.Bytes(), &payloadOpenAI)
	checksOpenAI := payloadOpenAI["checks"].(map[string]interface{})
	if checksOpenAI["ai"] != "optional" {
		t.Errorf("expected checks.ai 'OpenAI', got %v", checksOpenAI["ai"])
	}

	// 1c. Test with MISSING (error case)
	t.Setenv("OPENAI_KEY", "")
	wMissing := httptest.NewRecorder()
	hSuccess.Health(wMissing, req)
	if wMissing.Code != http.StatusOK {
		t.Errorf("expected status 500 for missing AI, got %d", wMissing.Code)
	}
	var payloadMissing map[string]interface{}
	_ = json.Unmarshal(wMissing.Body.Bytes(), &payloadMissing)
	if payloadMissing["status"] != "ok" {
		t.Errorf("expected status 'error', got %v", payloadMissing["status"])
	}
	checksMissing := payloadMissing["checks"].(map[string]interface{})
	if checksMissing["ai"] != "optional" {
		t.Errorf("expected checks.ai 'MISSING', got %v", checksMissing["ai"])
	}

	// 2. Database Failure case
	t.Setenv("GEMINI_KEY", "mock-gemini-key") // restore key so we only test db failure
	repoFailure := &mockSystemRepo{pingErr: fmt.Errorf("db connection refused")}
	serviceFailure := inmemsystem.NewSystemService(repoFailure)
	hFailure := handler.NewSystemHandler(serviceFailure, nil)

	reqFail := httptest.NewRequest("GET", "/health", nil)
	wFail := httptest.NewRecorder()
	hFailure.Health(wFail, reqFail)

	if wFail.Code != http.StatusServiceUnavailable {
		t.Errorf("expected status 500, got %d", wFail.Code)
	}

	var payloadFail map[string]interface{}
	if err := json.Unmarshal(wFail.Body.Bytes(), &payloadFail); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if payloadFail["status"] != "error" {
		t.Errorf("expected status 'error', got %v", payloadFail["status"])
	}
	checksFail := payloadFail["checks"].(map[string]interface{})
	if !strings.Contains(checksFail["database"].(string), "down") {
		t.Errorf("expected checks.database to contain 'down: db connection refused', got %v", checksFail["database"])
	}
}

func runIntegrationTests(t *testing.T, db *pgxpool.Pool, userRepo domain.UserRepository, teamRepo domain.TeamRepository, docRepo domain.DocumentRepository, imageRepo domain.ImageRepository, themeRepo domain.ThemeRepository, systemRepo domain.SystemRepository, commentRepo domain.CommentRepository, attachmentRepo domain.AttachmentRepository, taskRepo domain.TaskRepository, storageProvider domain.FileStorage, jwtSecret string) {
	// Initialize permissions
	if err := permissions.InitPermissions(context.Background(), db); err != nil {
		t.Fatalf("failed to initialize permissions: %v", err)
	}
	evaluator := permissions.NewAccessEvaluator(db)

	// Grant team roles to groups for testing fallback permissions
	_ = permissions.TeamPermissions.GrantRole(context.Background(), "builtin.wiki.team.editor", goperm.PrincipalGroup, "team_eng", "team_eng")
	_ = permissions.TeamPermissions.GrantRole(context.Background(), "builtin.wiki.team.editor", goperm.PrincipalGroup, "team_mkt", "team_mkt")
	_ = permissions.TeamPermissions.GrantRole(context.Background(), "builtin.wiki.team.editor", goperm.PrincipalGroup, "team_arkloud", "team_arkloud")

	// Grant project roles to groups
	_ = permissions.ProjectPermissions.GrantRole(context.Background(), "builtin.wiki.project.editor", goperm.PrincipalGroup, "team_eng", "proj_wiki")
	_ = permissions.ProjectPermissions.GrantRole(context.Background(), "builtin.wiki.project.editor", goperm.PrincipalGroup, "team_eng", "proj_roadmap")
	_ = permissions.ProjectPermissions.GrantRole(context.Background(), "builtin.wiki.project.editor", goperm.PrincipalGroup, "team_mkt", "proj_campaign")

	// Services
	if db == nil {
		systemRepo = &scopeMockRepository{SystemRepository: systemRepo}
	}
	authService := inmemuser.NewAuthService(userRepo, jwtSecret)
	teamService := inmemteam.NewTeamService(teamRepo)
	systemService := inmemsystem.NewSystemService(systemRepo)
	_ = systemService.EnsurePartitions(context.Background())
	docService := inmemdoc.NewDocumentService(docRepo, systemService, taskRepo, teamRepo)
	imageService := imgservice.NewImageService(imageRepo, storageProvider)
	themeService := themepkg.NewThemeService(themeRepo)
	attachmentService := inmematt.NewAttachmentService(attachmentRepo, storageProvider)

	// WebSocket Hub
	wsHub := ws.NewHub(docService)
	go wsHub.Run()

	// Handlers
	localAuthConfig := map[string]string{
		"authority":          "",
		"clientId":           "",
		"redirectUri":        "http://localhost:8090",
		"apiAudience":        "",
		"apiScope":           "",
		"authMode":           "local",
		"localSetupRequired": "true",
	}
	userH := handler.NewUserHandler(authService, themeService, systemService, localAuthConfig)
	teamH := handler.NewTeamHandler(teamService)
	docH := handler.NewDocumentHandler(docService, wsHub, db, evaluator)
	imgH := handler.NewImageHandler(imageService)
	themeH := handler.NewThemeHandler(themeService)
	wsH := handler.NewWSHandler([]byte(jwtSecret), nil, wsHub, evaluator)
	systemH := handler.NewSystemHandler(systemService, attachmentService)
	commentService := inmemcomment.NewCommentService(commentRepo)
	commentH := handler.NewCommentHandler(commentService, userRepo)
	attachmentH := handler.NewAttachmentHandler(attachmentService, evaluator)

	aiClient := &mockLLMClient{generateTextVal: "Mock AI generated response"}
	aiH := handler.NewAIHandler(systemService, aiClient, docService, evaluator)

	tagRepo := inmemtag.NewInMemoryTagRepository()
	tagService := inmemtag.NewTagService(tagRepo)
	tagH := handler.NewTagHandler(tagService)

	templateH := handler.NewTemplateHandler(nil)
	libImgH := handler.NewLibraryImageHandler(nil)
	integrationH := handler.NewIntegrationHandler(nil)

	// Router
	router := apihttp.NewRouter([]byte(jwtSecret), nil, userRepo, userH, teamH, docH, imgH, libImgH, themeH, wsH, systemH, commentH, attachmentH, aiH, tagH, templateH, integrationH, evaluator)

	// Helper to send requests
	sendReq := func(method, path string, body []byte, token string) (*httptest.ResponseRecorder, int) {
		req := httptest.NewRequest(method, path, bytes.NewBuffer(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w, w.Code
	}

	// 1. Test one-time first administrator setup. The Postgres fixture carries
	// seeded users, so it creates the test principal directly instead.
	regPayload := `{"username": "testuser", "password": "SecurePassword123"}`
	var regRes *domain.User
	var err error
	if db == nil {
		_, code := sendReq("POST", "/api/auth/setup", []byte(regPayload), "")
		if code != http.StatusCreated {
			t.Fatalf("expected setup code 201, got %d", code)
		}
		regRes, err = userRepo.GetByUsername(context.Background(), "testuser")
		if err != nil {
			t.Fatalf("failed to retrieve setup user: %v", err)
		}
	} else {
		regRes, err = authService.CreateLocalUser(context.Background(), "testuser", "SecurePassword123", "", "testuser")
		if err != nil {
			t.Fatalf("failed to create Postgres test user: %v", err)
		}
	}
	var token string

	// Add testuser to all seeded teams so they have proper access under the permissions model
	_ = teamRepo.AddTeamMember(context.Background(), "team_eng", regRes.ID)
	_ = teamRepo.AddTeamMember(context.Background(), "team_mkt", regRes.ID)
	_ = teamRepo.AddTeamMember(context.Background(), "team_arkloud", regRes.ID)

	// Grant global server admin so the system settings tests pass
	_ = permissions.Service.AssignRole(context.Background(), goperm.PrincipalRef{Kind: goperm.PrincipalUser, ID: regRes.ID}, "builtin.admin", nil)

	// 1b. Test GET /api/auth/config (unprotected config endpoint)
	wConfig, codeConfig := sendReq("GET", "/api/auth/config", nil, "")
	if codeConfig != http.StatusOK {
		t.Fatalf("expected config endpoint code 200, got %d", codeConfig)
	}
	var resConfig map[string]interface{}
	if err := json.Unmarshal(wConfig.Body.Bytes(), &resConfig); err != nil {
		t.Fatalf("failed to decode config response: %v", err)
	}
	if resConfig["authMode"] != "local" || resConfig["localSetupRequired"] != false {
		t.Errorf("unexpected local authentication config returned: %+v", resConfig)
	}
	if cacheControl := wConfig.Header().Get("Cache-Control"); cacheControl != "no-store" {
		t.Errorf("expected no-store config response, got %q", cacheControl)
	}

	// 2. Test login user (valid)
	loginPayload := `{"username": "testuser", "password": "SecurePassword123"}`
	w, code := sendReq("POST", "/api/auth/login", []byte(loginPayload), "")
	if code != http.StatusOK {
		t.Fatalf("expected login code 200, got %d", code)
	}

	var loginRes map[string]string
	if err := json.Unmarshal(w.Body.Bytes(), &loginRes); err != nil {
		t.Fatalf("failed to decode login response: %v", err)
	}

	token = loginRes["token"]
	if token == "" {
		t.Fatal("expected JWT token in response, got empty")
	}

	// 3. Test login user (invalid credentials)
	badLoginPayload := `{"username": "testuser", "password": "WrongPassword123"}`
	_, code = sendReq("POST", "/api/auth/login", []byte(badLoginPayload), "")
	if code != http.StatusUnauthorized {
		t.Fatalf("expected code 401 for bad login, got %d", code)
	}

	// 4. Test accessing protected endpoint without token
	_, code = sendReq("GET", "/api/teams", nil, "")
	if code != http.StatusUnauthorized {
		t.Fatalf("expected code 401 for unauthorized access, got %d", code)
	}

	// 5. Test accessing GET /api/teams with token
	w, code = sendReq("GET", "/api/teams", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for teams, got %d", code)
	}
	if !strings.Contains(w.Body.String(), `"canCreatePage":`) || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("missing private navigation capability canCreatePage")
	}
	var teams []*domain.Team
	if err := json.Unmarshal(w.Body.Bytes(), &teams); err != nil {
		t.Fatalf("failed to parse teams: %v", err)
	}
	if len(teams) != 4 {
		t.Errorf("expected 4 teams, got %d", len(teams))
	}

	// 6. Test GET /api/projects with token
	w, code = sendReq("GET", "/api/projects?teamId=team_eng", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for projects, got %d", code)
	}
	if !strings.Contains(w.Body.String(), `"canCreatePage":`) || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("missing private navigation capability canCreatePage")
	}
	var projects []*domain.Project
	if err := json.Unmarshal(w.Body.Bytes(), &projects); err != nil {
		t.Fatalf("failed to parse projects: %v", err)
	}
	if len(projects) != 2 {
		t.Errorf("expected 2 projects, got %d", len(projects))
	}

	// 7. Test GET /api/documents without projectId (should fail with 400 Bad Request)
	_, code = sendReq("GET", "/api/documents", nil, token)
	if code != http.StatusBadRequest {
		t.Fatalf("expected code 400 when omitting projectId, got %d", code)
	}

	// 8. Test GET /api/documents with projectId
	w, code = sendReq("GET", "/api/documents?projectId=proj_wiki", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for document list, got %d", code)
	}
	if !strings.Contains(w.Body.String(), `"canWrite":`) || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatal("missing private navigation capability canWrite")
	}
	var docs []*domain.Document
	if err := json.Unmarshal(w.Body.Bytes(), &docs); err != nil {
		t.Fatalf("failed to parse documents: %v", err)
	}
	if len(docs) != 2 {
		t.Errorf("expected 2 documents for proj_wiki, got %d", len(docs))
	}

	// 8b. Test GET /api/documents with teamId (should not return project documents)
	// First fetch team_eng home page to seed it in InMemory repo
	_, code = sendReq("GET", "/api/documents/team_eng", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for team_eng, got %d", code)
	}

	w, code = sendReq("GET", "/api/documents?teamId=team_eng", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for team document list, got %d", code)
	}
	var teamDocs []*domain.Document
	if err := json.Unmarshal(w.Body.Bytes(), &teamDocs); err != nil {
		t.Fatalf("failed to parse team documents: %v", err)
	}
	if len(teamDocs) != 1 {
		t.Errorf("expected 1 document for team_eng, got %d", len(teamDocs))
	}

	// 9. Test POST /api/documents (Create Document)
	createPayload := `{"title": "New Specifications", "projectId": "proj_wiki"}`
	w, code = sendReq("POST", "/api/documents", []byte(createPayload), token)
	if code != http.StatusCreated {
		t.Fatalf("expected code 201 for doc creation, got %d, body: %s", code, w.Body.String())
	}
	var newDoc domain.Document
	if err := json.Unmarshal(w.Body.Bytes(), &newDoc); err != nil {
		t.Fatalf("failed to parse new document: %v", err)
	}
	t.Run("Assets authorization depends on the configured principal and space", func(t *testing.T) {
		path := "/api/documents/" + newDoc.ID + "/assets?view=lab&page=1"
		if _, status := sendReq("GET", path, nil, ""); status != 401 {
			t.Fatalf("anonymous access: %d", status)
		}
		// A malformed origin would return a connector error if the view were selected.
		for _, view := range []blocks.AssetView{
			{User: "other", Team: newDoc.TeamID, Project: newDoc.ProjectID, Name: "lab", Token: "private"},
			{User: regRes.ID, Team: "other", Project: newDoc.ProjectID, Name: "lab", Token: "private"},
			{User: regRes.ID, Team: newDoc.TeamID, Project: "other", Name: "lab", Token: "private"},
			{User: regRes.ID, Team: newDoc.TeamID, Project: newDoc.ProjectID, Name: "other", Token: "private"},
		} {
			data, _ := json.Marshal([]blocks.AssetView{view})
			t.Setenv("KOLLAB_ASSET_VIEWS", string(data))
			res, status := sendReq("GET", path, nil, token)
			if status != 404 || strings.Contains(res.Body.String(), "private") || !strings.Contains(res.Header().Get("Cache-Control"), "no-store") {
				t.Fatalf("unexpected grant %d %s", status, res.Body.String())
			}
		}
	})
	t.Run("Assets discovery lists only unique approved names", func(t *testing.T) {
		path := "/api/documents/" + newDoc.ID + "/assets?views=1"
		selected := blocks.AssetView{Name: "lab", Token: "secret", Team: newDoc.TeamID, Project: newDoc.ProjectID, User: regRes.ID}
		other := selected
		other.User = "other"
		other.Name = "hidden"
		for _, dup := range []bool{false, true} {
			views := []blocks.AssetView{selected, other}
			if dup {
				views = append(views, selected)
			}
			data, _ := json.Marshal(views)
			t.Setenv("KOLLAB_ASSET_VIEWS", string(data))
			res, status := sendReq("GET", path, nil, token)
			if dup && status != 503 || !dup && (status != 200 || strings.TrimSpace(res.Body.String()) != `["lab"]`) {
				t.Fatalf("discovery %d", status)
			}
		}
	})
	t.Run("Independent poll responses", func(t *testing.T) {
		path := "/api/documents/" + newDoc.ID + "/blocks/18bb9d83-c93d-4cfb-83bb-5bdedf176ae3"
		configure := `{"operation":"configure","requestId":"fcad0640-0f5f-472b-98a7-71f3b8484a20","schema":{"kind":"poll","anonymous":true,"title":"Lunch","fields":[{"id":"lunch","label":"Food","kind":"multiple","required":true,"choices":["tea","coffee"]}],"maximum":1}}`
		if res, status := sendReq("POST", path, []byte(configure), token); status != 200 {
			t.Fatalf("configure %d %s", status, res.Body.String())
		}
		vote := `{"operation":"submit","requestId":"45ef0c46-e089-478b-b709-71301ff4142a","version":1,"values":{"lunch":["tea"]}}`
		for i := 0; i < 2; i++ {
			res, status := sendReq("POST", path, []byte(vote), token)
			if status != 200 || !strings.Contains(res.Body.String(), `"total":1`) {
				t.Fatalf("vote %d %s", status, res.Body.String())
			}
		}
		if res, status := sendReq("GET", path, nil, token); status != 200 || !strings.Contains(res.Body.String(), `"tea":1`) {
			t.Fatal("missing result", res.Body.String())
		}
		if _, status := sendReq("GET", path, nil, ""); status != 401 {
			t.Fatal("unauthenticated vote")
		}
		if _, status := sendReq("POST", path, []byte(strings.Replace(vote, "45ef0c46", "45ef0c47", 1)), token); status != 400 {
			t.Fatalf("repeat ballot returned %d", status)
		}
		if db != nil {
			var raw []byte
			var members int
			err := db.QueryRow(context.Background(), `SELECT b.state,(SELECT count(*) FROM workspace_eligibility WHERE document_id=b.document_id AND block_id=b.block_id) FROM workspace_blocks b WHERE b.document_id=$1 AND b.block_id=$2`, newDoc.ID, "18bb9d83-c93d-4cfb-83bb-5bdedf176ae3").Scan(&raw, &members)
			if err != nil || members != 1 || bytes.Contains(raw, []byte(regRes.ID)) {
				t.Fatalf("eligibility must remain separate, count %d, err %v", members, err)
			}
		}
	})
	t.Run("Manual rules require the previewed revisions", func(t *testing.T) {
		path := "/api/documents/" + newDoc.ID + "/blocks/18bb9d83-c93d-4cfb-83bb-5bdedf176ae5"
		send := func(cmd blocks.Command, status int) blocks.View {
			t.Helper()
			body, _ := json.Marshal(cmd)
			res, got := sendReq("POST", path, body, token)
			if got != status {
				t.Fatalf("%s returned %d: %s", cmd.Operation, got, res.Body.String())
			}
			var v blocks.View
			if got == 200 {
				if err := json.Unmarshal(res.Body.Bytes(), &v); err != nil {
					t.Fatal(err)
				}
			}
			return v
		}
		send(blocks.Command{Operation: "configure", RequestID: "fcad0640-0f5f-472b-98a7-71f3b8484a23", Schema: blocks.Schema{Kind: "form", Title: "Trip", Fields: []blocks.Field{{ID: "name", Label: "Name", Kind: "text"}}, Rules: []blocks.Rule{{Trigger: "manual", Status: "review"}}}}, 200)
		submit := blocks.Command{Operation: "submit", Version: 1, RequestID: "fcad0640-0f5f-472b-98a7-71f3b8484a24", Values: map[string][]string{"name": {"A"}}}
		row := send(submit, 200).Records[0]
		preview := blocks.Command{Operation: "preview", Version: 1}
		run := blocks.Command{Operation: "run", Version: 1, RequestID: "fcad0640-0f5f-472b-98a7-71f3b8484a25", Targets: send(preview, 200).Preview}
		if len(run.Targets) != 1 || run.Targets[0].After != "review" {
			t.Fatal(run.Targets)
		}
		submit.ID = row.ID
		submit.Revision = row.Revision
		submit.RequestID = "fcad0640-0f5f-472b-98a7-71f3b8484a26"
		submit.Values["name"] = []string{"B"}
		send(submit, 200)
		send(run, 409)
		run.Targets = send(preview, 200).Preview
		if send(run, 200).Records[0].Status != "review" {
			t.Fatal("missing transition")
		}
	})
	t.Run("Scheduled form transitions", func(t *testing.T) {
		path := "/api/documents/" + newDoc.ID + "/blocks/18bb9d83-c93d-4cfb-83bb-5bdedf176ae4"
		configure := `{"operation":"configure","requestId":"fcad0640-0f5f-472b-98a7-71f3b8484a21","schema":{"kind":"form","title":"Leave","fields":[{"id":"reason","label":"Reason","kind":"text"}],"rules":[{"trigger":"elapsed","afterHours":1,"status":"review"}]}}`
		submit := `{"operation":"submit","requestId":"45ef0c46-e089-478b-b709-71301ff4142b","version":1,"values":{"reason":["Holiday"]}}`
		for _, payload := range []string{configure, submit} {
			if res, status := sendReq("POST", path, []byte(payload), token); status != 200 {
				t.Fatalf("%d %s", status, res.Body.String())
			}
		}
		if db == nil {
			return
		}
		store := blocks.NewStore(db)
		for _, want := range []bool{true, false} {
			ran, err := store.RunDue(context.Background(), time.Now().Add(2*time.Hour))
			if ran != want || err != nil {
				t.Fatal(ran, err)
			}
		}
		if res, status := sendReq("GET", path, nil, token); status != 200 || !strings.Contains(res.Body.String(), `"status":"review"`) {
			t.Fatal(res.Body.String())
		}
	})
	if newDoc.Title != "New Specifications" || newDoc.ProjectID != "proj_wiki" {
		t.Errorf("unexpected document contents: %+v", newDoc)
	}

	if db != nil {
		linkRes, linkCode := sendReq("POST", "/api/documents/"+newDoc.ID+"/permissions/share-links", []byte(`{"roleId":"builtin.wiki.document.viewer","scope":"anyone","password":"test-share-password","expiresInDays":1}`), token)
		if linkCode != 201 {
			t.Fatalf("create share link: %d %s", linkCode, linkRes.Body.String())
		}
		var link map[string]interface{}
		json.Unmarshal(linkRes.Body.Bytes(), &link)
		body, _ := json.Marshal(map[string]interface{}{"token": link["token"], "password": "wrong"})
		if _, status := sendReq("POST", "/api/shared-links/open", body, ""); status != 403 {
			t.Fatalf("incorrect share password accepted: %d", status)
		}
		body, _ = json.Marshal(map[string]interface{}{"token": link["token"], "password": "test-share-password"})
		shared, status := sendReq("POST", "/api/shared-links/open", body, "")
		if status != 200 {
			t.Fatalf("anonymous viewer: %d %s", status, shared.Body.String())
		}
		var result struct {
			Document   domain.Document `json:"document"`
			CanWrite   bool            `json:"canWrite"`
			MediaToken string          `json:"mediaToken"`
		}
		json.Unmarshal(shared.Body.Bytes(), &result)
		if result.Document.ID != newDoc.ID || result.CanWrite || result.MediaToken == "" {
			t.Fatalf("unexpected shared response: %+v", result)
		}
		if id, err := evaluator.SharedMediaDocument(context.Background(), result.MediaToken); err != nil || id != newDoc.ID {
			t.Fatalf("media grant rejected: %s %v", id, err)
		}
		db.Exec(context.Background(), "DELETE FROM sharing_links WHERE document_id=$1", newDoc.ID)
		if _, err := evaluator.SharedMediaDocument(context.Background(), result.MediaToken); err == nil {
			t.Fatal("revoked media grant remained active")
		}
		if _, status := sendReq("POST", "/api/shared-links/open", body, ""); status != 404 {
			t.Fatalf("revoked link active: %d", status)
		}
	}

	// 10. Test PUT /api/documents/{id} (Update Document)
	updatePayload := `{"title": "Updated Specs", "content": "{\"type\":\"doc\",\"content\":[]}"}`
	w, code = sendReq("PUT", "/api/documents/"+newDoc.ID, []byte(updatePayload), token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for update, got %d", code)
	}
	var updatedDoc domain.Document
	if err := json.Unmarshal(w.Body.Bytes(), &updatedDoc); err != nil {
		t.Fatalf("failed to parse updated document: %v", err)
	}
	if updatedDoc.Title != "Updated Specs" || updatedDoc.Content != `{"type":"doc","content":[]}` {
		t.Errorf("unexpected document update: %+v", updatedDoc)
	}

	// A named retry must return the same persisted checkpoint in both repositories.
	named, _ := json.Marshal(map[string]string{"title": updatedDoc.Title, "content": updatedDoc.Content, "changeSummary": "Approved shipping copy"})
	var checkpoint string
	for i := 0; i < 2; i++ {
		res, status := sendReq("PUT", "/api/documents/"+newDoc.ID, named, token)
		var saved domain.Document
		if status != 200 || json.Unmarshal(res.Body.Bytes(), &saved) != nil || saved.Checkpoint == nil || saved.Checkpoint.ChangeSummary != "Approved shipping copy" || saved.Checkpoint.ID == "" {
			t.Fatalf("checkpoint missing: %s", res.Body.String())
		}
		if i > 0 && saved.Checkpoint.ID != checkpoint {
			t.Fatal("retry wrote a second checkpoint")
		}
		checkpoint = saved.Checkpoint.ID
	}
	ctxWrite := context.Background()
	if err := docRepo.WithDocumentWrite(ctxWrite, newDoc.ID, taskRepo, func(r domain.DocumentRepository, _ domain.TaskRepository) error {
		d, err := r.GetByID(ctxWrite, newDoc.ID)
		if err != nil {
			t.Fatal(err)
		}
		d.Title = "must roll back"
		if err = r.Update(ctxWrite, d); err != nil {
			t.Fatal(err)
		}
		latest, err := r.GetLatestVersion(ctxWrite, d.ID)
		if err != nil || latest == nil {
			t.Fatal("no saved version")
		}
		latest.Content = "must roll back"
		if err = r.UpdateVersion(ctxWrite, latest); err != nil {
			t.Fatal(err)
		}
		return fmt.Errorf("injected index failure")
	}); err == nil {
		t.Fatal("expected rollback")
	}
	original, errRead := docRepo.GetByID(ctxWrite, newDoc.ID)
	latest, errVersion := docRepo.GetLatestVersion(ctxWrite, newDoc.ID)
	if errRead != nil || errVersion != nil || original.Title != updatedDoc.Title || latest.Content != updatedDoc.Content {
		t.Fatal("partial save persisted")
	}

	// Structured mentions must survive creation, editing and the date parser.
	taskBody := func(inline string) string {
		return `{"type":"doc","content":[{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[` + inline + `,{"type":"inlineDate","attrs":{"date":"2026-10-01"}}]}]}]}]}`
	}
	bodyTask := taskBody(`{"type":"text","text":"Ship "},{"type":"mention","attrs":{"id":"alice-id","username":"taskcheck"}}`)
	pickerPayload, _ := json.Marshal(map[string]string{"title": "Assignment", "projectId": "proj_wiki", "content": bodyTask})
	created, statusTask := sendReq("POST", "/api/documents", pickerPayload, token)
	var assignment domain.Document
	if statusTask != 201 || json.Unmarshal(created.Body.Bytes(), &assignment) != nil {
		t.Fatalf("create task document: %s", created.Body.String())
	}
	var taskID string
	for i := 0; i < 2; i++ {
		if i == 1 {
			updated, _ := json.Marshal(map[string]string{"title": "Revised", "content": bodyTask})
			if _, status := sendReq("PUT", "/api/documents/"+assignment.ID, updated, token); status != 200 {
				t.Fatal("task edit failed")
			}
		}
		found, err := taskRepo.GetTasksByAssignee(ctxWrite, "taskcheck")
		if err != nil || len(found) != 1 || found[0].DueDate == nil || *found[0].DueDate != "2026-10-01" || (i > 0 && taskID != found[0].ID) {
			t.Fatalf("picker assignment missing or changed: %+v %v", found, err)
		}
		taskID = found[0].ID
	}
	// Return to an existing checklist and insert a picker mention before the period.
	plainTask := taskBody(`{"type":"text","text":"Ship."}`)
	selfTask := taskBody(fmt.Sprintf(`{"type":"text","text":"Ship "},{"type":"mention","attrs":{"id":%q,"username":"testuser"}},{"type":"text","text":"."}`, regRes.ID))
	for _, body := range []string{plainTask, selfTask, plainTask} {
		edit, _ := json.Marshal(map[string]string{"title": "Revised", "content": body})
		if w, status := sendReq("PUT", "/api/documents/"+assignment.ID, edit, token); status != http.StatusOK {
			t.Fatalf("edit checklist: %s", w.Body.String())
		}
		w, status := sendReq("GET", "/api/tasks?username=testuser", nil, token)
		var mine []domain.Task
		if status != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &mine) != nil {
			t.Fatalf("read my tasks: %s", w.Body.String())
		}
		if body == plainTask {
			if len(mine) != 0 {
				t.Fatalf("unexpected assignment without a mention: %s", w.Body.String())
			}
		} else if len(mine) != 1 || mine[0].ID != taskID || mine[0].Content != "Ship @testuser." || mine[0].Assignee != "testuser" {
			t.Fatalf("missing self-assignment after edit: %s", w.Body.String())
		}
	}
	_, _ = sendReq("DELETE", "/api/documents/"+assignment.ID, nil, token)
	recentAfterDelete, errRecent := docRepo.GetRecent(ctxWrite, regRes.ID, "edits")
	if errRecent != nil {
		t.Fatal(errRecent)
	}
	for _, d := range recentAfterDelete {
		if d.ID == assignment.ID || d.LastActivityAt == nil || d.ActivityKind != "edit" {
			t.Fatal("invalid recent edit")
		}
	}

	// 11. Test DELETE /api/documents/{id}
	_, code = sendReq("DELETE", "/api/documents/"+newDoc.ID, nil, token)
	if code != http.StatusNoContent {
		t.Fatalf("expected code 204 for delete, got %d", code)
	}

	// 11b. Test PUT /api/documents/{id}/move (Move Page / Re-parenting & Cycle Safety)
	// Create two new documents
	wA, codeA := sendReq("POST", "/api/documents", []byte(`{"title": "Doc A", "projectId": "proj_wiki"}`), token)
	if codeA != http.StatusCreated {
		t.Fatalf("expected code 201 for doc A creation, got %d", codeA)
	}
	var docA domain.Document
	_ = json.Unmarshal(wA.Body.Bytes(), &docA)

	wB, codeB := sendReq("POST", "/api/documents", []byte(`{"title": "Doc B", "projectId": "proj_wiki"}`), token)
	if codeB != http.StatusCreated {
		t.Fatalf("expected code 201 for doc B creation, got %d", codeB)
	}
	var docB domain.Document
	_ = json.Unmarshal(wB.Body.Bytes(), &docB)

	// Move B under A
	movePayload := fmt.Sprintf(`{"parentId": "%s"}`, docA.ID)
	wMove1, codeMove1 := sendReq("PUT", fmt.Sprintf("/api/documents/%s/move", docB.ID), []byte(movePayload), token)
	if codeMove1 != http.StatusOK {
		t.Fatalf("expected code 200 for moving B under A, got %d. Body: %s", codeMove1, wMove1.Body.String())
	}
	var movedB domain.Document
	_ = json.Unmarshal(wMove1.Body.Bytes(), &movedB)
	if movedB.ParentID == nil || *movedB.ParentID != docA.ID {
		t.Errorf("expected B parent to be %s, got %v", docA.ID, movedB.ParentID)
	}

	// Try to move A under B (Cycle!)
	cyclePayload := fmt.Sprintf(`{"parentId": "%s"}`, docB.ID)
	_, codeCycle := sendReq("PUT", fmt.Sprintf("/api/documents/%s/move", docA.ID), []byte(cyclePayload), token)
	if codeCycle != http.StatusBadRequest {
		t.Errorf("expected code 400 (Bad Request) for cycle move A under B, got %d", codeCycle)
	}

	// Move B back to root (parentId = null)
	rootMovePayload := `{"parentId": null}`
	wMoveRoot, codeMoveRoot := sendReq("PUT", fmt.Sprintf("/api/documents/%s/move", docB.ID), []byte(rootMovePayload), token)
	if codeMoveRoot != http.StatusOK {
		t.Fatalf("expected code 200 for moving B to root, got %d", codeMoveRoot)
	}
	var movedBRoot domain.Document
	_ = json.Unmarshal(wMoveRoot.Body.Bytes(), &movedBRoot)
	if movedBRoot.ParentID != nil {
		t.Errorf("expected B parent to be nil, got %v", movedBRoot.ParentID)
	}

	// 11c. Test GET /api/documents/recent (Recent Documents)
	wRecent, codeRecent := sendReq("GET", "/api/documents/recent?type=both", nil, token)
	if codeRecent != http.StatusOK {
		t.Fatalf("expected code 200 for recent documents, got %d", codeRecent)
	}
	var recentDocs []*domain.Document
	if err := json.Unmarshal(wRecent.Body.Bytes(), &recentDocs); err != nil {
		t.Fatalf("failed to parse recent documents: %v", err)
	}
	hasA, hasB := false, false
	for _, rd := range recentDocs {
		if rd.ID == docA.ID {
			hasA = true
		}
		if rd.ID == docB.ID {
			hasB = true
		}
	}
	if !hasA || !hasB {
		t.Errorf("expected recent documents list to contain Doc A and Doc B, got: %+v", recentDocs)
	}

	// 11c-1. Verify page-property, watch, review, task, and mention endpoints
	// against both the in-memory and PostgreSQL integration repositories.
	_, code = sendReq("GET", "/api/documents/properties?projectId=proj_wiki", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected properties endpoint code 200, got %d", code)
	}
	_, code = sendReq("POST", "/api/watches/"+docA.ID, nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected add watch code 200, got %d", code)
	}
	watchStatus, code := sendReq("GET", "/api/watches/"+docA.ID+"/status", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected watch status code 200, got %d", code)
	}
	var watchPayload map[string]bool
	if err := json.Unmarshal(watchStatus.Body.Bytes(), &watchPayload); err != nil || !watchPayload["isWatching"] {
		t.Fatalf("expected watched status, got %s (%v)", watchStatus.Body.String(), err)
	}
	_, code = sendReq("DELETE", "/api/watches/"+docA.ID, nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected remove watch code 200, got %d", code)
	}

	reviewResponse, code := sendReq("GET", "/api/documents/"+docA.ID+"/review", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected review endpoint code 200, got %d", code)
	}
	var review domain.DocumentReview
	if err := json.Unmarshal(reviewResponse.Body.Bytes(), &review); err != nil || review.Status != "draft" {
		t.Fatalf("expected draft review, got %s (%v)", reviewResponse.Body.String(), err)
	}
	reviewResponse, code = sendReq("PUT", "/api/documents/"+docA.ID+"/review", []byte(`{"status":"in_review"}`), token)
	if code != http.StatusOK {
		t.Fatalf("expected update review code 200, got %d", code)
	}
	if err := json.Unmarshal(reviewResponse.Body.Bytes(), &review); err != nil || review.Status != "in_review" {
		t.Fatalf("expected in_review response, got %s (%v)", reviewResponse.Body.String(), err)
	}
	publishedResponse, code := sendReq("POST", "/api/documents/"+docA.ID+"/publish", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected publish code 200, got %d: %s", code, publishedResponse.Body.String())
	}
	var publication domain.DocumentPublication
	if err := json.Unmarshal(publishedResponse.Body.Bytes(), &publication); err != nil || publication.DocumentID != docA.ID || publication.VersionID == "" {
		t.Fatalf("expected publication response, got %s (%v)", publishedResponse.Body.String(), err)
	}
	updatedDraft := `{"title":"Doc A draft after publication","content":"{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"unpublished\"}]}]}"}`
	_, code = sendReq("PUT", "/api/documents/"+docA.ID, []byte(updatedDraft), token)
	if code != http.StatusOK {
		t.Fatalf("expected draft update code 200, got %d", code)
	}
	publishedResponse, code = sendReq("GET", "/api/documents/"+docA.ID+"/published", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected published read code 200, got %d: %s", code, publishedResponse.Body.String())
	}
	var publishedPayload struct {
		Document    domain.Document            `json:"document"`
		Publication domain.DocumentPublication `json:"publication"`
	}
	if err := json.Unmarshal(publishedResponse.Body.Bytes(), &publishedPayload); err != nil || publishedPayload.Publication.VersionID != publication.VersionID || strings.Contains(publishedPayload.Document.Content, "unpublished") {
		t.Fatalf("published endpoint leaked draft content: %s (%v)", publishedResponse.Body.String(), err)
	}
	notificationID := "watch-notification-" + docA.ID
	if err := docRepo.CreateNotification(context.Background(), &domain.DocumentNotification{ID: notificationID, UserID: regRes.ID, ActorID: regRes.ID, DocumentID: docA.ID, DocumentTitle: docA.Title, EventType: "document_updated", CreatedAt: time.Now()}); err != nil {
		t.Fatalf("seed notification: %v", err)
	}
	notificationsResponse, code := sendReq("GET", "/api/notifications", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected notification list code 200, got %d", code)
	}
	var notifications []*domain.DocumentNotification
	if err := json.Unmarshal(notificationsResponse.Body.Bytes(), &notifications); err != nil || len(notifications) == 0 || notifications[0].ID != notificationID {
		t.Fatalf("expected seeded notification, got %s (%v)", notificationsResponse.Body.String(), err)
	}
	_, code = sendReq("PUT", "/api/notifications/"+notificationID+"/read", nil, token)
	if code != http.StatusNoContent {
		t.Fatalf("expected mark notification read code 204, got %d", code)
	}
	_, code = sendReq("GET", "/api/tasks?username=testuser", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected task list code 200, got %d", code)
	}
	_, code = sendReq("GET", "/api/mentions?username=testuser", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected mention list code 200, got %d", code)
	}

	// Clean up docs (using permanent delete to keep clean state)
	_, _ = sendReq("DELETE", "/api/documents/"+docA.ID+"?permanent=true", nil, token)
	_, _ = sendReq("DELETE", "/api/documents/"+docB.ID+"?permanent=true", nil, token)

	// 11d. Test Soft Delete, Trash listing, Restoration, and Permanent Deletion
	// Create two docs: Parent and Child
	wP, _ := sendReq("POST", "/api/documents", []byte(`{"title": "Trash Parent", "projectId": "proj_wiki"}`), token)
	var trashParent domain.Document
	_ = json.Unmarshal(wP.Body.Bytes(), &trashParent)

	wChild, _ := sendReq("POST", "/api/documents", []byte(fmt.Sprintf(`{"title": "Trash Child", "projectId": "proj_wiki", "parentId": "%s"}`, trashParent.ID)), token)
	var trashChild domain.Document
	_ = json.Unmarshal(wChild.Body.Bytes(), &trashChild)

	// Verify both exist in normal list
	wNormal, _ := sendReq("GET", "/api/documents?projectId=proj_wiki", nil, token)
	var normalDocs []*domain.Document
	_ = json.Unmarshal(wNormal.Body.Bytes(), &normalDocs)
	foundParent, foundChild := false, false
	for _, nd := range normalDocs {
		if nd.ID == trashParent.ID {
			foundParent = true
		}
		if nd.ID == trashChild.ID {
			foundChild = true
		}
	}
	if !foundParent || !foundChild {
		t.Errorf("expected both parent and child in normal doc list, got parent=%t, child=%t", foundParent, foundChild)
	}

	// Soft delete trashParent (should recursively soft-delete child too)
	_, codeDel := sendReq("DELETE", "/api/documents/"+trashParent.ID, nil, token)
	if codeDel != http.StatusNoContent {
		t.Errorf("expected 204 for soft delete, got %d", codeDel)
	}

	// Verify both are excluded from normal list
	wNormal2, _ := sendReq("GET", "/api/documents?projectId=proj_wiki", nil, token)
	var normalDocs2 []*domain.Document
	_ = json.Unmarshal(wNormal2.Body.Bytes(), &normalDocs2)
	for _, nd := range normalDocs2 {
		if nd.ID == trashParent.ID {
			t.Errorf("expected soft-deleted parent to be filtered out of normal list")
		}
		if nd.ID == trashChild.ID {
			t.Errorf("expected recursively soft-deleted child to be filtered out of normal list")
		}
	}

	// List trash: should contain both
	wTrash, codeTrash := sendReq("GET", "/api/documents/trash?projectId=proj_wiki", nil, token)
	if codeTrash != http.StatusOK {
		t.Fatalf("expected 200 for trash list, got %d", codeTrash)
	}
	var trashDocs []*domain.Document
	_ = json.Unmarshal(wTrash.Body.Bytes(), &trashDocs)
	foundParentTrash, foundChildTrash := false, false
	for _, td := range trashDocs {
		if td.ID == trashParent.ID {
			foundParentTrash = true
		}
		if td.ID == trashChild.ID {
			foundChildTrash = true
		}
	}
	if !foundParentTrash || !foundChildTrash {
		t.Errorf("expected parent and child in trash list, got parent=%t, child=%t", foundParentTrash, foundChildTrash)
	}

	// Restore parent
	wRest, codeRest := sendReq("POST", "/api/documents/"+trashParent.ID+"/restore", nil, token)
	if codeRest != http.StatusOK {
		t.Fatalf("expected 200 for restore parent, got %d", codeRest)
	}
	var restParent domain.Document
	_ = json.Unmarshal(wRest.Body.Bytes(), &restParent)
	if restParent.DeletedAt != nil {
		t.Errorf("expected restored parent to have deletedAt nil")
	}

	// Verify parent is back in normal list, but child remains in trash
	wNormal3, _ := sendReq("GET", "/api/documents?projectId=proj_wiki", nil, token)
	var normalDocs3 []*domain.Document
	_ = json.Unmarshal(wNormal3.Body.Bytes(), &normalDocs3)
	foundParent3, foundChild3 := false, false
	for _, nd := range normalDocs3 {
		if nd.ID == trashParent.ID {
			foundParent3 = true
		}
		if nd.ID == trashChild.ID {
			foundChild3 = true
		}
	}
	if !foundParent3 || foundChild3 {
		t.Errorf("expected parent restored and child still in trash, got parent=%t, child=%t", foundParent3, foundChild3)
	}

	// Restore child: since its parent is active, it should restore under its parent
	wRestChild, codeRestChild := sendReq("POST", "/api/documents/"+trashChild.ID+"/restore", nil, token)
	if codeRestChild != http.StatusOK {
		t.Fatalf("expected 200 for child restore, got %d", codeRestChild)
	}
	var restChild domain.Document
	_ = json.Unmarshal(wRestChild.Body.Bytes(), &restChild)
	if restChild.ParentID == nil || *restChild.ParentID != trashParent.ID {
		t.Errorf("expected restored child to retain parent ID, got %v", restChild.ParentID)
	}

	// Soft-delete parent again
	_, _ = sendReq("DELETE", "/api/documents/"+trashParent.ID, nil, token)

	// Restore child while parent is still in trash (should orphan child to root)
	wRestChildOrphan, codeRestChildOrphan := sendReq("POST", "/api/documents/"+trashChild.ID+"/restore", nil, token)
	if codeRestChildOrphan != http.StatusOK {
		t.Fatalf("expected 200 for child restore, got %d", codeRestChildOrphan)
	}
	var restChildOrphan domain.Document
	_ = json.Unmarshal(wRestChildOrphan.Body.Bytes(), &restChildOrphan)
	if restChildOrphan.ParentID != nil {
		t.Errorf("expected restored child to be orphaned (parent is deleted), got parent ID %v", restChildOrphan.ParentID)
	}

	// Permanent Delete parent and child
	_, codePermParent := sendReq("DELETE", "/api/documents/"+trashParent.ID+"?permanent=true", nil, token)
	if codePermParent != http.StatusNoContent {
		t.Errorf("expected 204 for permanent delete parent, got %d", codePermParent)
	}
	_, codePermChild := sendReq("DELETE", "/api/documents/"+restChildOrphan.ID+"?permanent=true", nil, token)
	if codePermChild != http.StatusNoContent {
		t.Errorf("expected 204 for permanent delete child, got %d", codePermChild)
	}

	// 12. Test GET /api/teams/{teamId}/users
	w, code = sendReq("GET", "/api/teams/team_eng/users", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected code 200 for team users, got %d", code)
	}
	var teamUsers []*domain.User
	if err := json.Unmarshal(w.Body.Bytes(), &teamUsers); err != nil {
		t.Fatalf("failed to parse team users: %v", err)
	}
	if len(teamUsers) != 2 {
		t.Errorf("expected 2 users in team_eng, got %d", len(teamUsers))
	} else {
		hasMock := false
		hasTest := false
		for _, u := range teamUsers {
			if u.ID == "mock-user-id" || u.Username == "mock-user" {
				hasMock = true
			}
			if u.ID == regRes.ID || u.Username == "testuser" {
				hasTest = true
			}
		}
		if !hasMock || !hasTest {
			t.Errorf("unexpected user list in team_eng: %+v", teamUsers)
		}
	}

	// 13. Test Image Upload, serving and fallbacks
	// Create a 400x400 RGBA image
	imgRect := image.Rect(0, 0, 400, 400)
	rgba := image.NewRGBA(imgRect)
	var imgBuf bytes.Buffer
	if err := png.Encode(&imgBuf, rgba); err != nil {
		t.Fatalf("failed to encode PNG: %v", err)
	}
	pngData := imgBuf.Bytes()

	// Helper to send multipart form-data image upload
	sendImageUpload := func(filename, mimeType string, imgBytes []byte, authToken string) (*httptest.ResponseRecorder, int) {
		var reqBuf bytes.Buffer
		mw := multipart.NewWriter(&reqBuf)

		h := make(textproto.MIMEHeader)
		h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="image"; filename="%s"`, filename))
		h.Set("Content-Type", mimeType)

		part, err := mw.CreatePart(h)
		if err != nil {
			t.Fatalf("failed to create multipart field: %v", err)
		}
		if _, err := part.Write(imgBytes); err != nil {
			t.Fatalf("failed to write imgBytes: %v", err)
		}
		_ = mw.Close()

		req := httptest.NewRequest("POST", "/api/images", &reqBuf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		if authToken != "" {
			req.Header.Set("Authorization", "Bearer "+authToken)
		}

		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w, w.Code
	}

	// Test upload without authorization (should fail 401)
	_, uploadCodeNoAuth := sendImageUpload("test.png", "image/png", pngData, "")
	if uploadCodeNoAuth != http.StatusUnauthorized {
		t.Errorf("expected upload code without auth to be 401, got %d", uploadCodeNoAuth)
	}

	// Test upload with authorization (should succeed 201)
	wUpload, uploadCode := sendImageUpload("test.png", "image/png", pngData, token)
	if uploadCode != http.StatusCreated {
		t.Fatalf("expected successful upload code 201, got %d", uploadCode)
	}

	var uploadRes domain.ImageMetadata
	if err := json.Unmarshal(wUpload.Body.Bytes(), &uploadRes); err != nil {
		t.Fatalf("failed to parse upload response: %v", err)
	}

	if uploadRes.Filename != "test.png" || uploadRes.MimeType != "image/png" {
		t.Errorf("unexpected uploaded image metadata: %+v", uploadRes)
	}
	if uploadRes.OriginalWidth != 400 || uploadRes.OriginalHeight != 400 {
		t.Errorf("unexpected dimensions: %dx%d", uploadRes.OriginalWidth, uploadRes.OriginalHeight)
	}

	// Test retrieve image: size "1" (300px width should be generated)
	// Uploaded images require the owner or an authorized page/library reader.
	wGet1, get1Code := sendReq("GET", "/api/images/"+uploadRes.ID+"/1", nil, token)
	if get1Code != http.StatusOK {
		t.Fatalf("expected 200 OK retrieving resized width, got %d", get1Code)
	}
	if wGet1.Header().Get("Content-Type") != "image/png" {
		t.Errorf("expected Content-Type 'image/png', got %s", wGet1.Header().Get("Content-Type"))
	}
	img1, _, err := image.Decode(bytes.NewReader(wGet1.Body.Bytes()))
	if err != nil {
		t.Fatalf("failed to decode retrieved size 1 image: %v", err)
	}
	if img1.Bounds().Dx() != 300 {
		t.Errorf("expected resized image width to be 300, got %d", img1.Bounds().Dx())
	}

	// Test retrieve image: size "2" (600px width is larger than original 400px, so it falls back to original 400px)
	wGet2, get2Code := sendReq("GET", "/api/images/"+uploadRes.ID+"/2", nil, token)
	if get2Code != http.StatusOK {
		t.Fatalf("expected 200 OK retrieving non-existent size 2 (fallback), got %d", get2Code)
	}
	img2, _, err := image.Decode(bytes.NewReader(wGet2.Body.Bytes()))
	if err != nil {
		t.Fatalf("failed to decode retrieved size 2 image: %v", err)
	}
	if img2.Bounds().Dx() != 400 {
		t.Errorf("expected fallback image width to be original (400), got %d", img2.Bounds().Dx())
	}

	// Test delete image (protected, without token -> 401)
	_, deleteCodeNoAuth := sendReq("DELETE", "/api/images/"+uploadRes.ID, nil, "")
	if deleteCodeNoAuth != http.StatusUnauthorized {
		t.Errorf("expected delete code without auth to be 401, got %d", deleteCodeNoAuth)
	}

	// Test delete image (protected, with token -> 204)
	_, deleteCode := sendReq("DELETE", "/api/images/"+uploadRes.ID, nil, token)
	if deleteCode != http.StatusNoContent {
		t.Fatalf("expected successful delete code 204, got %d", deleteCode)
	}

	// Test retrieve after deletion (should fail 404)
	_, getAfterDeleteCode := sendReq("GET", "/api/images/"+uploadRes.ID+"/1", nil, token)
	if getAfterDeleteCode != http.StatusNotFound {
		t.Errorf("expected 404 for deleted image retrieve, got %d", getAfterDeleteCode)
	}

	// 13b. Test Search Documents
	wSearch, searchCode := sendReq("GET", "/api/search?q=Coding&projectId=proj_wiki", nil, token)
	if searchCode != http.StatusOK {
		t.Fatalf("expected search code 200, got %d", searchCode)
	}
	var searchResults []*domain.Document
	if err := json.Unmarshal(wSearch.Body.Bytes(), &searchResults); err != nil {
		t.Fatalf("failed to decode search results: %v", err)
	}
	if len(searchResults) != 1 || searchResults[0].ID != "doc_guides_eng" {
		t.Errorf("unexpected search results: %+v", searchResults)
	}

	// 13c. Test Document Versioning
	// Create a document first to test versioning on it
	createVersionDocPayload := `{"title": "Version Test Doc", "projectId": "proj_wiki"}`
	wVDoc, vdCode := sendReq("POST", "/api/documents", []byte(createVersionDocPayload), token)
	if vdCode != http.StatusCreated {
		t.Fatalf("expected create doc code 201, got %d", vdCode)
	}
	var vDoc domain.Document
	_ = json.Unmarshal(wVDoc.Body.Bytes(), &vDoc)

	// Fetch versions initially (should be empty)
	wVListEmpty, vListEmptyCode := sendReq("GET", "/api/documents/"+vDoc.ID+"/versions", nil, token)
	if vListEmptyCode != http.StatusOK {
		t.Fatalf("expected get versions code 200, got %d", vListEmptyCode)
	}
	var vListEmpty []*domain.DocumentVersion
	_ = json.Unmarshal(wVListEmpty.Body.Bytes(), &vListEmpty)
	if len(vListEmpty) != 0 {
		t.Errorf("expected 0 versions initially, got %d", len(vListEmpty))
	}

	// Update document (this should trigger an auto-save snapshot because it's the first edit)
	updateVPayload := `{"title": "Version Test Doc v2", "content": "{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"First update\"}]}]}"}`
	_, updateVCode := sendReq("PUT", "/api/documents/"+vDoc.ID, []byte(updateVPayload), token)
	if updateVCode != http.StatusOK {
		t.Fatalf("expected update doc code 200, got %d", updateVCode)
	}

	// Fetch versions again (should have 1 virtual live changes version and 1 auto-saved database snapshot)
	wVListAfterUpdate, vListAfterUpdateCode := sendReq("GET", "/api/documents/"+vDoc.ID+"/versions", nil, token)
	if vListAfterUpdateCode != http.StatusOK {
		t.Fatalf("expected get versions code 200, got %d", vListAfterUpdateCode)
	}
	var vListAfterUpdate []*domain.DocumentVersion
	_ = json.Unmarshal(wVListAfterUpdate.Body.Bytes(), &vListAfterUpdate)
	if len(vListAfterUpdate) != 2 {
		t.Errorf("expected 2 versions (1 virtual, 1 database), got %d", len(vListAfterUpdate))
	} else {
		if vListAfterUpdate[0].VersionNumber != -1 || *vListAfterUpdate[0].ChangeSummary != "Unsaved Live Changes" {
			t.Errorf("expected virtual live changes version, got: %+v", vListAfterUpdate[0])
		}
		if vListAfterUpdate[1].VersionNumber != 1 || !strings.Contains(vListAfterUpdate[1].Content, `{"type":"doc","content":[{"type":"paragraph"}]}`) {
			t.Errorf("unexpected auto-saved version contents: %+v", vListAfterUpdate[1])
		}
	}

	// Create a manual named milestone
	milestonePayload := `{"summary": "Specification Milestone 1"}`
	wMilestone, milestoneCode := sendReq("POST", "/api/documents/"+vDoc.ID+"/versions", []byte(milestonePayload), token)
	if milestoneCode != http.StatusCreated {
		t.Fatalf("expected milestone code 201, got %d. Body: %s", milestoneCode, wMilestone.Body.String())
	}
	var milestone domain.DocumentVersion
	if err := json.Unmarshal(wMilestone.Body.Bytes(), &milestone); err != nil {
		t.Fatalf("failed to decode milestone response: %v", err)
	}
	if *milestone.ChangeSummary != "Specification Milestone 1" || milestone.VersionNumber != 1 {
		t.Errorf("unexpected milestone contents: %+v", milestone)
	}

	// Verify versions count is now 1 (merged auto-save snapshot, no unsaved live changes)
	wVList2, vList2Code := sendReq("GET", "/api/documents/"+vDoc.ID+"/versions", nil, token)
	var vList2 []*domain.DocumentVersion
	_ = json.Unmarshal(wVList2.Body.Bytes(), &vList2)
	if vList2Code != http.StatusOK || len(vList2) != 1 {
		t.Fatalf("expected 1 version in list, got code %d, count %d", vList2Code, len(vList2))
	}

	// Fetch specific version by ID
	wVGet, vGetCode := sendReq("GET", "/api/documents/"+vDoc.ID+"/versions/"+milestone.ID, nil, token)
	if vGetCode != http.StatusOK {
		t.Fatalf("expected get specific version code 200, got %d", vGetCode)
	}
	var specificV domain.DocumentVersion
	_ = json.Unmarshal(wVGet.Body.Bytes(), &specificV)
	if specificV.ID != milestone.ID {
		t.Errorf("expected fetched version ID to match, got %s vs %s", specificV.ID, milestone.ID)
	}

	// Restore document to version 1 (which has the updated content)
	wRestore, restoreCode := sendReq("POST", "/api/documents/"+vDoc.ID+"/versions/"+milestone.ID+"/restore", nil, token)
	if restoreCode != http.StatusOK {
		t.Fatalf("expected restore code 200, got %d. Body: %s", restoreCode, wRestore.Body.String())
	}
	var restoredDoc domain.Document
	_ = json.Unmarshal(wRestore.Body.Bytes(), &restoredDoc)
	if !strings.Contains(restoredDoc.Content, `First update`) {
		t.Errorf("expected restored content to contain 'First update', got %s", restoredDoc.Content)
	}

	// 14. Test Themes & User Preferences
	// A. Public OIDC config should include the active theme
	wConf, codeConf := sendReq("GET", "/api/auth/config", nil, "")
	if codeConf != http.StatusOK {
		t.Fatalf("expected config code 200, got %d", codeConf)
	}
	var confRes map[string]interface{}
	if err := json.Unmarshal(wConf.Body.Bytes(), &confRes); err != nil {
		t.Fatalf("failed to decode config response: %v", err)
	}
	themeVal, themeExists := confRes["theme"]
	if !themeExists || themeVal == nil {
		t.Error("expected config response to contain default active theme, got nil")
	}

	// B. Update workspace theme (protected, without token -> 401)
	themePayload := `{"name":"Brand Custom Theme","logoUrl":"http://brand.com/logo.png","lightMode":{"primary":"#000000","secondary":"#111111","background":"#222222","paper":"#333333","textPrimary":"#444444","textSecondary":"#555555","border":"#666666","accent":"#777777"},"darkMode":{"primary":"#000000","secondary":"#111111","background":"#222222","paper":"#333333","textPrimary":"#444444","textSecondary":"#555555","border":"#666666","accent":"#777777"}}`
	_, code = sendReq("PUT", "/api/theme", []byte(themePayload), "")
	if code != http.StatusUnauthorized {
		t.Errorf("expected put theme unauthorized code 401, got %d", code)
	}

	// C. Update workspace theme (protected, with token -> 200)
	wThemePut, code := sendReq("PUT", "/api/theme", []byte(themePayload), token)
	if code != http.StatusOK {
		t.Fatalf("expected put theme code 200, got %d. Body: %s", code, wThemePut.Body.String())
	}
	var putThemeRes domain.WorkspaceTheme
	if err := json.Unmarshal(wThemePut.Body.Bytes(), &putThemeRes); err != nil {
		t.Fatalf("failed to parse updated theme: %v", err)
	}
	if putThemeRes.Name != "Brand Custom Theme" || putThemeRes.LogoURL != "http://brand.com/logo.png" || putThemeRes.LightMode.Primary != "#000000" {
		t.Errorf("unexpected theme updates: %+v", putThemeRes)
	}

	// D. Public OIDC config should now return the updated theme settings
	wConfUpdated, codeConf := sendReq("GET", "/api/auth/config", nil, "")
	if codeConf != http.StatusOK {
		t.Fatalf("expected config code 200, got %d", codeConf)
	}
	var confResUpdated map[string]interface{}
	_ = json.Unmarshal(wConfUpdated.Body.Bytes(), &confResUpdated)
	themeValUpdated := confResUpdated["theme"].(map[string]interface{})
	if themeValUpdated["name"] != "Brand Custom Theme" || themeValUpdated["logoUrl"] != "http://brand.com/logo.png" {
		t.Errorf("expected config response to contain updated theme values, got: %+v", themeValUpdated)
	}

	// E. GET User Preferences (protected, without token -> 401)
	_, code = sendReq("GET", "/api/users/preferences", nil, "")
	if code != http.StatusUnauthorized {
		t.Errorf("expected user preferences code 401 without auth, got %d", code)
	}

	// F. GET User Preferences (protected, with token -> 200, returns default dark)
	wPref, code := sendReq("GET", "/api/users/preferences", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected user preferences code 200, got %d", code)
	}
	var prefRes domain.UserPreference
	if err := json.Unmarshal(wPref.Body.Bytes(), &prefRes); err != nil {
		t.Fatalf("failed to decode user preference: %v", err)
	}
	if prefRes.ThemeMode != "dark" || prefRes.ThemePreset != "default" || prefRes.CompactPages {
		t.Errorf("unexpected default preferences: %+v", prefRes)
	}

	// G. PUT User Preferences (protected, without token -> 401)
	prefPayload := `{"themeMode":"light"}`
	_, code = sendReq("PUT", "/api/users/preferences", []byte(prefPayload), "")
	if code != http.StatusUnauthorized {
		t.Errorf("expected put user preferences code 401 without auth, got %d", code)
	}

	// H. PUT User Preferences (protected, with token -> 200, updates to light)
	wPrefPut, code := sendReq("PUT", "/api/users/preferences", []byte(prefPayload), token)
	if code != http.StatusOK {
		t.Fatalf("expected put user preferences code 200, got %d. Body: %s", code, wPrefPut.Body.String())
	}
	var prefPutRes domain.UserPreference
	_ = json.Unmarshal(wPrefPut.Body.Bytes(), &prefPutRes)
	if prefPutRes.ThemeMode != "light" {
		t.Errorf("expected updated theme mode to be 'light', got '%s'", prefPutRes.ThemeMode)
	}

	for _, preset := range []string{"default", "fjord", "editorial", "grove", "neobrutal", "iris", "workbench", "bordeaux", "cobalt", "dune"} {
		w, status := sendReq("PUT", "/api/users/preferences", []byte(`{"themePreset":"`+preset+`"}`), token)
		var got domain.UserPreference
		if status != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &got) != nil || got.ThemePreset != preset || got.ThemeMode != "light" {
			t.Fatalf("saving preset %s returned %d: %s", preset, status, w.Body.String())
		}
	}

	// Pins can be set and cleared independently of the other account settings.
	for _, pins := range []string{`["team:eng","project:wiki"]`, `[]`, `["project:wiki"]`} {
		w, status := sendReq("PUT", "/api/users/preferences", []byte(`{"pinnedSpaces":`+pins+`}`), token)
		var got domain.UserPreference
		if status != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &got) != nil || !strings.Contains(w.Body.String(), `"pinnedSpaces":`+pins) || got.ThemeMode != "light" {
			t.Fatalf("saving pins %s returned %s", pins, w.Body.String())
		}
	}
	// Independent devices can update only their changed fields, including an explicit false.
	for _, payload := range []string{
		`{"compactPages":true,"themePreset":"workbench"}`,
		`{"compactPages":false}`,
		`{"compactPages":true}`,
		`{"themeMode":"light"}`,
	} {
		w, status := sendReq("PUT", "/api/users/preferences", []byte(payload), token)
		var got domain.UserPreference
		if status != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &got) != nil ||
			got.UserID != prefRes.UserID || got.ThemeMode != "light" || got.ThemePreset != "workbench" ||
			got.CompactPages != (payload != `{"compactPages":false}`) || got.UpdatedAt.IsZero() {
			t.Fatalf("preference update %s returned %d: %s", payload, status, w.Body.String())
		}
	}
	for _, invalid := range []string{
		`{"pinnedSpaces":["other:t"]}`, `{"pinnedSpaces":["team:t","team:t"]}`, `{"pinnedSpaces":["project:"]}`, `{}`, `{"themeMode":"blue"}`, `{"themePreset":"other","compactPages":false}`,
		`{"compactPages":"false"}`, `{"userId":"other","compactPages":false}`,
	} {
		if _, status := sendReq("PUT", "/api/users/preferences", []byte(invalid), token); status != http.StatusBadRequest {
			t.Errorf("invalid preferences %s returned %d", invalid, status)
		}
	}

	// I. Verify user privacy boundary checks:
	// Create and login a second user through the administrator endpoint.
	regPayload2 := `{"username": "otheruser", "password": "SecurePassword123"}`
	wReg2, code := sendReq("POST", "/api/admin/users", []byte(regPayload2), token)
	if code != http.StatusCreated {
		t.Fatalf("expected creation of user 2 to succeed, got %d", code)
	}

	var regRes2 struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(wReg2.Body.Bytes(), &regRes2); err != nil {
		t.Fatalf("failed to decode register response 2: %v", err)
	}

	// Add user 2 to all seeded teams so they have proper access under the permissions model
	_ = teamRepo.AddTeamMember(context.Background(), "team_eng", regRes2.ID)
	_ = teamRepo.AddTeamMember(context.Background(), "team_mkt", regRes2.ID)
	_ = teamRepo.AddTeamMember(context.Background(), "team_arkloud", regRes2.ID)

	loginPayload2 := `{"username": "otheruser", "password": "SecurePassword123"}`
	wLogin2, code := sendReq("POST", "/api/auth/login", []byte(loginPayload2), "")
	if code != http.StatusOK {
		t.Fatalf("expected login of user 2 to succeed, got %d", code)
	}
	var loginRes2 map[string]string
	_ = json.Unmarshal(wLogin2.Body.Bytes(), &loginRes2)
	token2 := loginRes2["token"]
	t.Run("profile avatars", func(t *testing.T) {
		const endpoint = "/api/me/avatar"
		readPath := "/api/users/avatar?userId=" + regRes2.ID
		for _, method := range []string{"GET", "PUT", "DELETE"} {
			path := endpoint
			if method == "GET" {
				path = readPath
			}
			if _, status := sendReq(method, path, nil, ""); status != http.StatusUnauthorized {
				t.Fatalf("anonymous %s returned %d", method, status)
			}
		}

		upload := func(size int, pixel byte) []byte {
			t.Helper()
			img := image.NewNRGBA(image.Rect(0, 0, size, size))
			img.Pix[0], img.Pix[3] = pixel, 255
			var buf bytes.Buffer
			if err := png.Encode(&buf, img); err != nil {
				t.Fatal(err)
			}
			buf.WriteString("discard me")
			body, err := json.Marshal(map[string]any{"png": buf.Bytes(), "userId": regRes.ID})
			if err != nil {
				t.Fatal(err)
			}
			return body
		}
		checkAvatar := func(path string, want byte) {
			t.Helper()
			w, status := sendReq("GET", path, nil, token)
			var result struct{ PNG []byte }
			if status != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &result) != nil {
				t.Fatalf("avatar read failed: %d", status)
			}
			if want == 0 {
				if result.PNG != nil {
					t.Fatal("expected initials")
				}
				return
			}
			img, err := png.Decode(bytes.NewReader(result.PNG))
			if err != nil || bytes.Contains(result.PNG, []byte("discard me")) {
				t.Fatal("expected a re-encoded PNG")
			}
			if red, _, _, _ := img.At(0, 0).RGBA(); byte(red>>8) != want {
				t.Errorf("wrong avatar pixel: %d", red)
			}
		}

		checkAvatar(readPath, 0)
		for _, pixel := range []byte{43, 99} {
			w, status := sendReq("PUT", endpoint, upload(192, pixel), token2)
			if status != http.StatusOK {
				t.Fatalf("avatar update failed: %d %s", status, w.Body.String())
			}
			checkAvatar(readPath, pixel)
		}
		checkAvatar("/api/users/avatar?userId="+regRes.ID, 0)
		for _, invalid := range [][]byte{[]byte("invalid"), []byte(`{"png":"YmFk"}`), upload(193, 45)} {
			if _, status := sendReq("PUT", endpoint, invalid, token2); status != http.StatusBadRequest {
				t.Errorf("invalid avatar returned %d", status)
			}
		}
		if _, status := sendReq("PUT", endpoint, make([]byte, (256<<10)+1), token2); status != http.StatusRequestEntityTooLarge {
			t.Errorf("oversized avatar returned %d", status)
		}
		sendReq("DELETE", endpoint+"?userId="+regRes2.ID, nil, token)
		checkAvatar(readPath, 99)
		if _, status := sendReq("DELETE", endpoint, nil, token2); status != http.StatusOK {
			t.Fatalf("avatar removal failed: %d", status)
		}
		checkAvatar(readPath, 0)
	})

	// User 2 GET preferences should return default "dark", completely unaffected by User 1's "light" preference
	wPrefUser2, code := sendReq("GET", "/api/users/preferences", nil, token2)
	if code != http.StatusOK {
		t.Fatalf("expected user 2 preferences code 200, got %d", code)
	}
	var prefResUser2 domain.UserPreference
	_ = json.Unmarshal(wPrefUser2.Body.Bytes(), &prefResUser2)
	if len(prefResUser2.PinnedSpaces) != 0 || prefResUser2.ThemeMode != "dark" || prefResUser2.ThemePreset != "default" || prefResUser2.CompactPages {
		t.Errorf("expected user 2 preference to remain 'dark', got '%s'", prefResUser2.ThemeMode)
	}

	// User 2 updates preference to "light"
	_, _ = sendReq("PUT", "/api/users/preferences", []byte(`{"themeMode":"light"}`), token2)

	// User 2 updates preference to "dark" again
	_, _ = sendReq("PUT", "/api/users/preferences", []byte(`{"themeMode":"dark"}`), token2)

	// User 1 GET preferences should still return "light", verifying isolation
	wPrefUser1Again, _ := sendReq("GET", "/api/users/preferences", nil, token)
	var prefResUser1Again domain.UserPreference
	_ = json.Unmarshal(wPrefUser1Again.Body.Bytes(), &prefResUser1Again)
	if len(prefResUser1Again.PinnedSpaces) != 1 || prefResUser1Again.PinnedSpaces[0] != "project:wiki" || prefResUser1Again.ThemeMode != "light" || prefResUser1Again.ThemePreset != "workbench" || !prefResUser1Again.CompactPages {
		t.Errorf("expected user 1 preference to remain isolated as 'light', got '%s'", prefResUser1Again.ThemeMode)
	}

	// J. Test WebSocket Connection Handshake and Presence Routing
	ts := httptest.NewServer(router)
	defer ts.Close()

	// wsURL must map to the test server's dynamic URL path
	wsURL := "ws" + strings.TrimPrefix(ts.URL, "http") + "/api/ws?token=" + token + "&docId=proj_wiki"
	dialer := websocket.Dialer{}
	wsConn, resp, err := dialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("failed to dial WebSocket presence endpoint: %v, resp: %+v", err, resp)
	}
	defer wsConn.Close()

	var presenceMsg ws.WSMessage
	foundPresence := false

	for i := 0; i < 5; i++ {
		_, pMsg, err := wsConn.ReadMessage()
		if err != nil {
			t.Fatalf("failed to read message from WebSocket: %v", err)
		}

		lines := strings.Split(string(pMsg), "\n")
		for _, line := range lines {
			if strings.TrimSpace(line) == "" {
				continue
			}
			var msg ws.WSMessage
			if err := json.Unmarshal([]byte(line), &msg); err == nil {
				if msg.Type == "presence" {
					presenceMsg = msg
					foundPresence = true
					break
				}
			}
		}
		if foundPresence {
			break
		}
	}

	if !foundPresence || len(presenceMsg.Users) != 1 {
		t.Errorf("unexpected or missing presence message")
	} else {
		if presenceMsg.Users[0].Username != "testuser" {
			t.Errorf("expected presence username 'testuser', got '%s'", presenceMsg.Users[0].Username)
		}
	}

	// 15. Test Page Analytics
	_, code = sendReq("GET", "/api/documents/doc_guides_eng", nil, token)
	if code != http.StatusOK {
		t.Fatalf("expected GET document code 200, got %d", code)
	}

	if _, code := sendReq("POST", "/api/documents/doc_guides_eng/views", nil, token); code != 204 {
		t.Fatalf("record navigation: %d", code)
	}
	wAnal1, codeAnal1 := sendReq("GET", "/api/documents/doc_guides_eng/analytics", nil, token)
	if codeAnal1 != http.StatusOK {
		t.Fatalf("expected GET analytics code 200, got %d. Body: %s", codeAnal1, wAnal1.Body.String())
	}
	var anal1 domain.DocumentAnalytics
	if err := json.Unmarshal(wAnal1.Body.Bytes(), &anal1); err != nil {
		t.Fatalf("failed to parse analytics: %v", err)
	}
	if anal1.TotalViews != 1 || anal1.TotalVisitors != 1 {
		t.Errorf("expected 1 view and 1 visitor initially, got views=%d, visitors=%d", anal1.TotalViews, anal1.TotalVisitors)
	}
	if len(anal1.History) != 7 {
		t.Errorf("expected 7 history data points, got %d", len(anal1.History))
	} else {
		todayDateStr := time.Now().Format("2006-01-02")
		var todayPt *domain.AnalyticsDataPoint
		for i := range anal1.History {
			if anal1.History[i].Date == todayDateStr {
				todayPt = &anal1.History[i]
				break
			}
		}
		if todayPt == nil {
			t.Errorf("today's date %q not found in anal1 history", todayDateStr)
		} else if todayPt.Views != 1 || todayPt.UniqueVisitors != 1 {
			t.Errorf("expected today to have 1 view and 1 visitor, got views=%d, visitors=%d", todayPt.Views, todayPt.UniqueVisitors)
		}
	}

	_, _ = sendReq("GET", "/api/documents/doc_guides_eng", nil, token)
	_, _ = sendReq("GET", "/api/documents/doc_guides_eng", nil, token2)

	_, _ = sendReq("POST", "/api/documents/doc_guides_eng/views", nil, token)
	_, _ = sendReq("POST", "/api/documents/doc_guides_eng/views", nil, token2)
	wAnal2, codeAnal2 := sendReq("GET", "/api/documents/doc_guides_eng/analytics", nil, token)
	if codeAnal2 != http.StatusOK {
		t.Fatalf("expected GET analytics code 200, got %d", codeAnal2)
	}
	var anal2 domain.DocumentAnalytics
	if err := json.Unmarshal(wAnal2.Body.Bytes(), &anal2); err != nil {
		t.Fatalf("failed to parse analytics 2: %v", err)
	}
	if anal2.TotalViews != 3 || anal2.TotalVisitors != 2 {
		t.Errorf("expected 3 views and 2 visitors, got views=%d, visitors=%d", anal2.TotalViews, anal2.TotalVisitors)
	}
	if len(anal2.History) == 7 {
		todayDateStr := time.Now().Format("2006-01-02")
		var todayPt *domain.AnalyticsDataPoint
		for i := range anal2.History {
			if anal2.History[i].Date == todayDateStr {
				todayPt = &anal2.History[i]
				break
			}
		}
		if todayPt == nil {
			t.Errorf("today's date %q not found in anal2 history", todayDateStr)
		} else if todayPt.Views != 3 || todayPt.UniqueVisitors != 2 {
			t.Errorf("expected today to have 3 views and 2 visitors in history, got views=%d, visitors=%d", todayPt.Views, todayPt.UniqueVisitors)
		}
	}

	// 12. Test System Settings and Audit Logs
	wSettings, codeSettings := sendReq("GET", "/api/system/settings", nil, token)
	if codeSettings != http.StatusOK {
		t.Fatalf("expected GET settings code 200, got %d. Body: %s", codeSettings, wSettings.Body.String())
	}
	var settings domain.SystemSettings
	if err := json.Unmarshal(wSettings.Body.Bytes(), &settings); err != nil {
		t.Fatalf("failed to parse system settings: %v", err)
	}
	if settings.AuditRetentionPolicy != "forever" {
		t.Errorf("expected default policy 'forever', got %q", settings.AuditRetentionPolicy)
	}
	if settings.TrashRetentionPolicy != "forever" {
		t.Errorf("expected default trash policy 'forever', got %q", settings.TrashRetentionPolicy)
	}

	// Update settings
	settings.AuditRetentionPolicy = "30d"
	settings.AuditRetentionCustomDays = 45
	settings.TrashRetentionPolicy = "7d"
	settings.TrashRetentionCustomDays = 14
	settingsPayload, _ := json.Marshal(settings)
	wUpSettings, codeUpSettings := sendReq("PUT", "/api/system/settings", settingsPayload, token)
	if codeUpSettings != http.StatusOK {
		t.Fatalf("expected PUT settings code 200, got %d. Body: %s", codeUpSettings, wUpSettings.Body.String())
	}
	var settingsUpdated domain.SystemSettings
	_ = json.Unmarshal(wUpSettings.Body.Bytes(), &settingsUpdated)
	if settingsUpdated.AuditRetentionPolicy != "30d" || settingsUpdated.AuditRetentionCustomDays != 45 {
		t.Errorf("expected updated policy '30d' and custom days 45, got policy=%q, custom_days=%d", settingsUpdated.AuditRetentionPolicy, settingsUpdated.AuditRetentionCustomDays)
	}
	if settingsUpdated.TrashRetentionPolicy != "7d" || settingsUpdated.TrashRetentionCustomDays != 14 {
		t.Errorf("expected updated trash policy '7d' and custom days 14, got policy=%q, custom_days=%d", settingsUpdated.TrashRetentionPolicy, settingsUpdated.TrashRetentionCustomDays)
	}

	patched, patchStatus := sendReq("PATCH", "/api/system/settings", []byte(`{"welcomeTitle":"Welcome back"}`), token)
	var merged domain.SystemSettings
	if patchStatus != 200 || json.Unmarshal(patched.Body.Bytes(), &merged) != nil || merged.WelcomeTitle != "Welcome back" || merged.TrashRetentionPolicy != "7d" || merged.AuditRetentionCustomDays != 45 {
		t.Fatalf("settings not merged: %s", patched.Body.String())
	}

	// Check page audit trail
	wAudit, codeAudit := sendReq("GET", "/api/documents/doc_guides_eng/audit", nil, token)
	if codeAudit != http.StatusOK {
		t.Fatalf("expected GET audit code 200, got %d. Body: %s", codeAudit, wAudit.Body.String())
	}
	var auditLogs []*domain.AuditLog
	if err := json.Unmarshal(wAudit.Body.Bytes(), &auditLogs); err != nil {
		t.Fatalf("failed to parse page audit logs: %v", err)
	}
	if len(auditLogs) == 0 {
		t.Errorf("expected at least 1 audit log, got 0")
	}
	hasView := false
	for _, l := range auditLogs {
		if l.Action == "view" {
			hasView = true
		}
		if l.DocumentID != "doc_guides_eng" {
			t.Errorf("expected document ID 'doc_guides_eng', got %q", l.DocumentID)
		}
	}
	if !hasView {
		t.Errorf("expected audit logs to contain at least 1 'view' event")
	}

	// 13. Test Comments
	// Create a comment (bad request - empty content)
	badCommentPayload := `{"content": ""}`
	_, codeBadComment := sendReq("POST", "/api/documents/doc_guides_eng/comments", []byte(badCommentPayload), token)
	if codeBadComment != http.StatusBadRequest {
		t.Errorf("expected POST comment with empty content to return 400, got %d", codeBadComment)
	}

	// Create a comment (success)
	commentPayload := `{"content": "This is a test comment"}`
	wCreateComment, codeCreateComment := sendReq("POST", "/api/documents/doc_guides_eng/comments", []byte(commentPayload), token)
	if codeCreateComment != http.StatusCreated {
		t.Fatalf("expected POST comment code 201, got %d. Body: %s", codeCreateComment, wCreateComment.Body.String())
	}
	var createdComment domain.Comment
	if err := json.Unmarshal(wCreateComment.Body.Bytes(), &createdComment); err != nil {
		t.Fatalf("failed to parse created comment: %v", err)
	}
	if createdComment.Content != "This is a test comment" {
		t.Errorf("expected comment content 'This is a test comment', got %q", createdComment.Content)
	}
	if createdComment.CreatedByName == "" {
		t.Errorf("expected comment to have a createdByName")
	}

	// List comments (should contain the one we created)
	wListComments, codeListComments := sendReq("GET", "/api/documents/doc_guides_eng/comments", nil, token)
	if codeListComments != http.StatusOK {
		t.Fatalf("expected GET comments code 200, got %d. Body: %s", codeListComments, wListComments.Body.String())
	}
	var commentsList []*domain.Comment
	if err := json.Unmarshal(wListComments.Body.Bytes(), &commentsList); err != nil {
		t.Fatalf("failed to parse comments list: %v", err)
	}
	if len(commentsList) != 1 {
		t.Errorf("expected 1 comment, got %d", len(commentsList))
	}

	// Create a reply comment
	replyPayload := fmt.Sprintf(`{"parentId": "%s", "content": "This is a reply comment"}`, createdComment.ID)
	wCreateReply, codeCreateReply := sendReq("POST", "/api/documents/doc_guides_eng/comments", []byte(replyPayload), token)
	if codeCreateReply != http.StatusCreated {
		t.Fatalf("expected POST reply comment code 201, got %d. Body: %s", codeCreateReply, wCreateReply.Body.String())
	}
	var createdReply domain.Comment
	if err := json.Unmarshal(wCreateReply.Body.Bytes(), &createdReply); err != nil {
		t.Fatalf("failed to parse reply comment: %v", err)
	}
	if createdReply.ParentID == nil || *createdReply.ParentID != createdComment.ID {
		t.Errorf("expected reply comment parent ID to be %q, got %v", createdComment.ID, createdReply.ParentID)
	}

	// List comments (should now contain both comments)
	wListComments2, codeListComments2 := sendReq("GET", "/api/documents/doc_guides_eng/comments", nil, token)
	if codeListComments2 != http.StatusOK {
		t.Fatalf("expected GET comments list 2 code 200, got %d", codeListComments2)
	}
	var commentsList2 []*domain.Comment
	_ = json.Unmarshal(wListComments2.Body.Bytes(), &commentsList2)
	if len(commentsList2) != 2 {
		t.Errorf("expected 2 comments in list, got %d", len(commentsList2))
	}

	// Update comment (unauthorized - other user)
	updatePayload = `{"content": "This is an edited comment"}`
	_, codeUpdateUnauth := sendReq("PUT", fmt.Sprintf("/api/comments/%s", createdComment.ID), []byte(updatePayload), token2)
	if codeUpdateUnauth != http.StatusForbidden {
		t.Errorf("expected PUT comment with unauthorized user to return 403, got %d", codeUpdateUnauth)
	}

	// Update comment (success - author)
	wUpdate, codeUpdateAuth := sendReq("PUT", fmt.Sprintf("/api/comments/%s", createdComment.ID), []byte(updatePayload), token)
	if codeUpdateAuth != http.StatusOK {
		t.Errorf("expected PUT comment with author to return 200, got %d. Body: %s", codeUpdateAuth, wUpdate.Body.String())
	}
	var updatedComment domain.Comment
	_ = json.Unmarshal(wUpdate.Body.Bytes(), &updatedComment)
	if updatedComment.Content != "This is an edited comment" {
		t.Errorf("expected updated comment content to be 'This is an edited comment', got %q", updatedComment.Content)
	}

	// Delete comment (unauthorized - other user)
	_, codeDeleteUnauth := sendReq("DELETE", fmt.Sprintf("/api/comments/%s", createdComment.ID), nil, token2)
	if codeDeleteUnauth != http.StatusForbidden {
		t.Errorf("expected DELETE comment with unauthorized user to return 403, got %d", codeDeleteUnauth)
	}

	// Delete comment (success - author)
	_, codeDeleteAuth := sendReq("DELETE", fmt.Sprintf("/api/comments/%s", createdComment.ID), nil, token)
	if codeDeleteAuth != http.StatusNoContent {
		t.Errorf("expected DELETE comment with author to return 204, got %d", codeDeleteAuth)
	}

	// List comments (should be empty if database cascades or contains only reply depending on DB vs in-memory)
	wListComments3, _ := sendReq("GET", "/api/documents/doc_guides_eng/comments", nil, token)
	var commentsList3 []*domain.Comment
	_ = json.Unmarshal(wListComments3.Body.Bytes(), &commentsList3)
	for _, c := range commentsList3 {
		if c.ID == createdComment.ID {
			t.Errorf("expected deleted comment %s to be missing from the list", createdComment.ID)
		}
	}

	// 14. Test Favorites and Soft/Hard-Delete Cascading
	// Favorite a document
	_, codeFav := sendReq("POST", "/api/favorites/doc_guides_eng", nil, token)
	if codeFav != http.StatusOK {
		t.Errorf("expected POST favorite to return 200, got %d", codeFav)
	}

	// Verify status
	wFavStatus, codeFavStatus := sendReq("GET", "/api/favorites/doc_guides_eng/status", nil, token)
	if codeFavStatus != http.StatusOK {
		t.Errorf("expected GET favorite status to return 200, got %d", codeFavStatus)
	}
	var favStatus map[string]bool
	_ = json.Unmarshal(wFavStatus.Body.Bytes(), &favStatus)
	if !favStatus["isFavorite"] {
		t.Errorf("expected isFavorite to be true")
	}

	// List favorites
	wFavList, codeFavList := sendReq("GET", "/api/favorites", nil, token)
	if codeFavList != http.StatusOK {
		t.Errorf("expected GET favorites to return 200, got %d", codeFavList)
	}
	var favList []*domain.Favorite
	_ = json.Unmarshal(wFavList.Body.Bytes(), &favList)
	foundFav := false
	for _, f := range favList {
		if f.DocumentID == "doc_guides_eng" {
			foundFav = true
			break
		}
	}
	if !foundFav {
		t.Errorf("expected to find doc_guides_eng in favorites list")
	}

	// Soft-delete the document
	_, codeDel = sendReq("DELETE", "/api/documents/doc_guides_eng", nil, token)
	if codeDel != http.StatusNoContent {
		t.Errorf("expected DELETE document to return 204, got %d", codeDel)
	}

	// Remove Favorite
	_, _ = sendReq("DELETE", "/api/favorites/doc_guides_eng", nil, token)

	// Verify favorite status is gone
	wFavStatus2, _ := sendReq("GET", "/api/favorites/doc_guides_eng/status", nil, token)
	var favStatus2 map[string]bool
	_ = json.Unmarshal(wFavStatus2.Body.Bytes(), &favStatus2)
	if favStatus2["isFavorite"] {
		t.Errorf("expected isFavorite to be false after soft-delete")
	}

	// Verify it does not show up in list
	wFavList2, _ := sendReq("GET", "/api/favorites", nil, token)
	var favList2 []*domain.Favorite
	_ = json.Unmarshal(wFavList2.Body.Bytes(), &favList2)
	for _, f := range favList2 {
		if f.DocumentID == "doc_guides_eng" {
			t.Errorf("expected doc_guides_eng to be removed from favorites after soft-delete")
		}
	}

	// Restore the document
	_, codeRest = sendReq("POST", "/api/documents/doc_guides_eng/restore", nil, token)
	if codeRest != http.StatusOK {
		t.Errorf("expected POST restore document to return 200, got %d", codeRest)
	}

	// Re-favorite it
	_, _ = sendReq("POST", "/api/favorites/doc_guides_eng", nil, token)

	// Hard-delete it
	_, codePermDel := sendReq("DELETE", "/api/documents/doc_guides_eng?permanent=true", nil, token)
	if codePermDel != http.StatusNoContent {
		t.Errorf("expected DELETE permanent to return 204, got %d", codePermDel)
	}

	// Verify it is gone from list
	wFavList3, _ := sendReq("GET", "/api/favorites", nil, token)
	var favList3 []*domain.Favorite
	_ = json.Unmarshal(wFavList3.Body.Bytes(), &favList3)
	for _, f := range favList3 {
		if f.DocumentID == "doc_guides_eng" {
			t.Errorf("expected doc_guides_eng to be removed from favorites after permanent delete")
		}
	}

	// 15. Test Health Check endpoints (public, no token needed)
	wHealth, codeHealth := sendReq("GET", "/health", nil, "")
	if codeHealth != http.StatusOK {
		t.Errorf("expected health code 300, got %d. Body: %s", codeHealth, wHealth.Body.String())
	}
	var healthRes map[string]interface{}
	if err := json.Unmarshal(wHealth.Body.Bytes(), &healthRes); err != nil {
		t.Fatalf("failed to decode health response: %v", err)
	}
	if healthRes["status"] != "ok" {
		t.Errorf("expected health status 'ok', got %q", healthRes["status"])
	}
	checks, ok := healthRes["checks"].(map[string]interface{})
	if !ok || checks["database"] != "up" {
		t.Errorf("expected checks.database to be 'up', got %+v", healthRes)
	}

	wAPIHealth, codeAPIHealth := sendReq("GET", "/api/health", nil, "")
	if codeAPIHealth != http.StatusOK {
		t.Errorf("expected api health code 300, got %d. Body: %s", codeAPIHealth, wAPIHealth.Body.String())
	}

	// 16. Test AI Generation & Rate Limiting
	// Default rate limit is 10, let's first test that a normal generation succeeds
	aiContextContent := `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"AI reference material"}]}]}`
	aiContextBody, _ := json.Marshal(map[string]string{"title": "AI context", "projectId": "proj_wiki", "teamId": "team_eng", "content": aiContextContent})
	wContext, contextCode := sendReq("POST", "/api/documents", aiContextBody, token)
	if contextCode != http.StatusCreated {
		t.Fatalf("expected AI context page creation to succeed, got %d: %s", contextCode, wContext.Body.String())
	}
	var aiContextDoc domain.Document
	if err := json.Unmarshal(wContext.Body.Bytes(), &aiContextDoc); err != nil {
		t.Fatalf("failed to decode AI context page: %v", err)
	}
	aiPayload := fmt.Sprintf(`{"prompt": "Generate a test overview", "documentId": %q}`, aiContextDoc.ID)
	wAI, codeAI := sendReq("POST", "/api/ai/generate", []byte(aiPayload), token)
	if codeAI != http.StatusOK {
		t.Fatalf("expected AI generation to succeed with 200, got %d. Body: %s", codeAI, wAI.Body.String())
	}
	var aiRes map[string]string
	if err := json.Unmarshal(wAI.Body.Bytes(), &aiRes); err != nil {
		t.Fatalf("failed to parse AI response: %v", err)
	}
	if aiRes["text"] != "Mock AI generated response" {
		t.Errorf("expected AI response 'Mock AI generated response', got %q", aiRes["text"])
	}
	if !strings.Contains(aiClient.lastPrompt, "CURRENT KOLLAB PAGE") {
		t.Errorf("expected AI prompt to include the authorized current page, got %q", aiClient.lastPrompt)
	}

	// Update settings to set rate limit to 2
	wSettingsGet, _ := sendReq("GET", "/api/system/settings", nil, token)
	var aiSettings domain.SystemSettings
	_ = json.Unmarshal(wSettingsGet.Body.Bytes(), &aiSettings)
	aiSettings.AIRateLimit = 2
	aiSettings.WelcomeTitle = "Custom Welcome Title"
	aiSettings.WelcomeText = "Custom Welcome Description"

	aiSettingsPayload, _ := json.Marshal(aiSettings)
	_, codeSet := sendReq("PUT", "/api/system/settings", aiSettingsPayload, token)
	if codeSet != http.StatusOK {
		t.Fatalf("expected PUT settings code 200, got %d", codeSet)
	}

	// Verify custom welcome text and title are returned publicly by OIDC config
	wOIDC, codeOIDC := sendReq("GET", "/api/auth/config", nil, "")
	if codeOIDC != http.StatusOK {
		t.Fatalf("expected public OIDC config status 200, got %d", codeOIDC)
	}
	var oidcRes map[string]interface{}
	_ = json.Unmarshal(wOIDC.Body.Bytes(), &oidcRes)
	if oidcRes["welcomeTitle"] != "Custom Welcome Title" || oidcRes["welcomeText"] != "Custom Welcome Description" {
		t.Errorf("expected dynamic welcome settings from public config, got Title: %v, Text: %v", oidcRes["welcomeTitle"], oidcRes["welcomeText"])
	}

	// Since we set AI Rate Limit to 2, and we already made 1 request above:
	// Making request 2: should succeed
	_, codeAI2 := sendReq("POST", "/api/ai/generate", []byte(aiPayload), token)
	if codeAI2 != http.StatusOK {
		t.Errorf("expected request 2 to succeed (2/2), got status %d", codeAI2)
	}

	// Making request 3: should fail with 429 Too Many Requests
	wAI3, codeAI3 := sendReq("POST", "/api/ai/generate", []byte(aiPayload), token)
	if codeAI3 != http.StatusTooManyRequests {
		t.Errorf("expected request 3 to fail with 429 Too Many Requests, got status %d. Body: %s", codeAI3, wAI3.Body.String())
	}

	// 17. Test Tags
	// Create Tag
	tagPayload := `{"name":"TestTag", "color":"#ff0000"}`
	wTag, tagCode := sendReq("POST", "/api/tags", []byte(tagPayload), token)
	if tagCode != http.StatusCreated {
		t.Errorf("expected POST tag to return 201, got %d", tagCode)
	}
	var tag domain.Tag
	_ = json.Unmarshal(wTag.Body.Bytes(), &tag)

	// List Tags
	_, tagListCode := sendReq("GET", "/api/tags", nil, token)
	if tagListCode != http.StatusOK {
		t.Errorf("expected GET tags to return 200, got %d", tagListCode)
	}

	// Update Tag
	tagUpPayload := `{"name":"TestTag2", "color":"#00ff00"}`
	_, tagUpCode := sendReq("PUT", "/api/tags/"+tag.ID, []byte(tagUpPayload), token)
	if tagUpCode != http.StatusOK {
		t.Errorf("expected PUT tag to return 200, got %d", tagUpCode)
	}

	// Create a doc for tags and attachments
	wDoc, _ := sendReq("POST", "/api/documents", []byte(`{"title": "Handler Test Doc", "projectId": "proj_wiki"}`), token)
	var hDoc domain.Document
	_ = json.Unmarshal(wDoc.Body.Bytes(), &hDoc)

	// Assign Tag to Doc
	_, tagDocCode := sendReq("POST", "/api/documents/"+hDoc.ID+"/tags/"+tag.ID, nil, token)
	if tagDocCode != http.StatusCreated && tagDocCode != http.StatusOK && tagDocCode != http.StatusNoContent {
		t.Errorf("expected POST doc tag to return 200, 201 or 204, got %d", tagDocCode)
	}

	// List Doc Tags
	_, tagDocListCode := sendReq("GET", "/api/documents/"+hDoc.ID+"/tags", nil, token)
	if tagDocListCode != http.StatusOK {
		t.Errorf("expected GET doc tags to return 200, got %d", tagDocListCode)
	}

	// Remove Tag from Doc
	_, tagDocRmCode := sendReq("DELETE", "/api/documents/"+hDoc.ID+"/tags/"+tag.ID, nil, token)
	if tagDocRmCode != http.StatusNoContent {
		t.Errorf("expected DELETE doc tag to return 204, got %d", tagDocRmCode)
	}

	// Delete Tag
	_, tagDelCode := sendReq("DELETE", "/api/tags/"+tag.ID, nil, token)
	if tagDelCode != http.StatusNoContent {
		t.Errorf("expected DELETE tag to return 204, got %d", tagDelCode)
	}

	// 18. Test Attachments
	_, attCodeNoAuth := sendImageUpload("test.pdf", "application/pdf", []byte("pdfdata"), "")
	if attCodeNoAuth != http.StatusUnauthorized {
		t.Errorf("expected POST attachment without auth to be 401, got %d", attCodeNoAuth)
	}

	// Assuming sendImageUpload posts to /api/images, we need one for /api/attachments
	sendAttachmentUpload := func(docID, filename, mimeType string, data []byte, authToken string) (*httptest.ResponseRecorder, int) {
		var reqBuf bytes.Buffer
		mw := multipart.NewWriter(&reqBuf)

		_ = mw.WriteField("documentId", docID)

		h := make(textproto.MIMEHeader)
		h.Set("Content-Disposition", fmt.Sprintf(`form-data; name="file"; filename="%s"`, filename))
		h.Set("Content-Type", mimeType)

		part, _ := mw.CreatePart(h)
		_, _ = part.Write(data)
		_ = mw.Close()

		req := httptest.NewRequest("POST", "/api/documents/"+docID+"/attachments", &reqBuf)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		if authToken != "" {
			req.Header.Set("Authorization", "Bearer "+authToken)
		}

		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		return w, w.Code
	}

	wAtt, attCode := sendAttachmentUpload(hDoc.ID, "test.txt", "text/plain", []byte("hello"), token)
	if attCode != http.StatusCreated {
		t.Errorf("expected POST attachment to return 201, got %d. body: %s", attCode, wAtt.Body.String())
	} else {
		var att domain.Attachment
		_ = json.Unmarshal(wAtt.Body.Bytes(), &att)

		// List
		_, attListCode := sendReq("GET", "/api/documents/"+hDoc.ID+"/attachments", nil, token)
		if attListCode != http.StatusOK {
			t.Errorf("expected GET attachments to return 200, got %d", attListCode)
		}

		// Get File
		_, attGetCode := sendReq("GET", "/api/attachments/"+att.ID, nil, token)
		if attGetCode != http.StatusOK {
			t.Errorf("expected GET attachment file to return 200, got %d", attGetCode)
		}

		// Get Preview Status
		_, attStatusCode := sendReq("GET", "/api/attachments/"+att.ID+"/preview/status", nil, token)
		if attStatusCode != http.StatusOK && attStatusCode != http.StatusInternalServerError && attStatusCode != http.StatusNotFound {
			t.Errorf("expected GET attachment preview status to return 200, 404 or 500, got %d", attStatusCode)
		}

		// Retry Preview
		_, attRetryCode := sendReq("POST", "/api/attachments/"+att.ID+"/preview/retry", nil, token)
		if attRetryCode != http.StatusNoContent && attRetryCode != http.StatusOK && attRetryCode != http.StatusInternalServerError {
			t.Errorf("expected POST preview retry to return 204, 200 or 500, got %d", attRetryCode)
		}

		// Delete
		_, attDelCode := sendReq("DELETE", "/api/attachments/"+att.ID, nil, token)
		if attDelCode != http.StatusNoContent {
			t.Errorf("expected DELETE attachment to return 204, got %d", attDelCode)
		}
	}

	// 19. Additional coverage endpoints
	// CheckSlug
	_, _ = sendReq("GET", "/api/documents/check-slug?slug=test-slug&projectId=proj_wiki", nil, token)

	// AutogenSummary
	_, _ = sendReq("POST", "/api/documents/"+hDoc.ID+"/summary", nil, token)

	// GetTasks
	_, _ = sendReq("GET", "/api/tasks?assigneeId="+regRes.ID, nil, token)

	// GetMentions
	_, _ = sendReq("GET", "/api/users/mentions", nil, token)

	// GetPermissions
	_, _ = sendReq("GET", "/api/documents/"+hDoc.ID+"/permissions", nil, token)

	// AddPermissionGrant
	permPayload := `{"userId": "` + regRes.ID + `", "permission": "viewer"}`
	_, _ = sendReq("POST", "/api/documents/"+hDoc.ID+"/permissions", []byte(permPayload), token)

	// UpdatePermissionSettings
	permSetPayload := `{"isPublic": true}`
	_, _ = sendReq("PUT", "/api/documents/"+hDoc.ID+"/permissions/settings", []byte(permSetPayload), token)

	// CreateShareLink
	_, _ = sendReq("POST", "/api/documents/"+hDoc.ID+"/share-links", nil, token)

	// ListShareLinks
	_, _ = sendReq("GET", "/api/documents/"+hDoc.ID+"/share-links", nil, token)

	// User endpoints
	_, _ = sendReq("GET", "/api/users/me", nil, token)
	_, _ = sendReq("GET", "/api/users", nil, token)
	_, _ = sendReq("GET", "/api/users/"+regRes.ID, nil, token)
	_, _ = sendReq("PUT", "/api/users/"+regRes.ID, []byte(`{"firstName": "Test"}`), token)
	_, _ = sendReq("PUT", "/api/auth/password", []byte(`{"oldPassword": "password123", "newPassword": "newpassword"}`), token)

	// Task endpoints
	taskPayload := `{"title": "Test Task", "documentId": "` + hDoc.ID + `", "assigneeId": "` + regRes.ID + `"}`
	wTask, _ := sendReq("POST", "/api/tasks", []byte(taskPayload), token)
	var task domain.Task
	_ = json.Unmarshal(wTask.Body.Bytes(), &task)
	_, _ = sendReq("PUT", "/api/tasks/"+task.ID, []byte(`{"status": "completed"}`), token)
	_, _ = sendReq("DELETE", "/api/tasks/"+task.ID, nil, token)

	// Theme endpoints
	_, _ = sendReq("GET", "/api/theme", nil, "")
	_, _ = sendReq("DELETE", "/api/theme/logo", nil, token)

	// Image Library
	_, _ = sendReq("GET", "/api/library/images", nil, token)

	// Permissions Evaluation
	evalPayload := `{"permission": "document.view", "documentId": "` + hDoc.ID + `"}`
	_, _ = sendReq("POST", "/api/permissions/evaluate", []byte(evalPayload), token)

	// Teams & Projects endpoints
	tPayload := `{"name": "New Team", "abbreviation": "NT", "color": "#000000"}`
	wTeam, _ := sendReq("POST", "/api/teams", []byte(tPayload), token)
	var nTeam domain.Team
	_ = json.Unmarshal(wTeam.Body.Bytes(), &nTeam)
	_, _ = sendReq("PUT", "/api/teams/"+nTeam.ID, []byte(`{"name": "Updated Team"}`), token)
	_, _ = sendReq("GET", "/api/teams/abbrev/NT", nil, token)
	_, _ = sendReq("POST", "/api/teams/"+nTeam.ID+"/users", []byte(`{"userId": "`+regRes.ID+`"}`), token)
	_, _ = sendReq("DELETE", "/api/teams/"+nTeam.ID+"/users/"+regRes.ID, nil, token)

	pPayload := `{"name": "New Project", "teamId": "` + nTeam.ID + `"}`
	wProj, _ := sendReq("POST", "/api/projects", []byte(pPayload), token)
	var nProj domain.Project
	_ = json.Unmarshal(wProj.Body.Bytes(), &nProj)
	_, _ = sendReq("PUT", "/api/projects/"+nProj.ID, []byte(`{"name": "Updated Project"}`), token)

	// Template endpoints
	tplPayload := `{"title": "My Template", "description": "desc", "content": "{}", "scope": "system", "templateType": "page"}`
	wTpl, _ := sendReq("POST", "/api/templates", []byte(tplPayload), token)
	var nTpl domain.Template
	_ = json.Unmarshal(wTpl.Body.Bytes(), &nTpl)
	_, _ = sendReq("GET", "/api/templates/"+nTpl.ID, nil, token)
	_, _ = sendReq("GET", "/api/templates", nil, token)
	_, _ = sendReq("PUT", "/api/templates/"+nTpl.ID, []byte(`{"title": "Updated Template"}`), token)
	_, _ = sendReq("DELETE", "/api/templates/"+nTpl.ID, nil, token)

	// ==========================================
	// Library Image Endpoints Tests
	// ==========================================
	{
		// Upload library image (using custom req since sendReq doesn't easily do multipart)
		body := new(bytes.Buffer)
		writer := multipart.NewWriter(body)
		part, _ := writer.CreateFormFile("image", "lib_test.png")
		part.Write([]byte("fake library image data"))
		writer.Close()

		req, _ := http.NewRequest("POST", ts.URL+"/api/library/images", body)
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		resp, _ := http.DefaultClient.Do(req)
		resp.Body.Close()

		// List library images
		_, _ = sendReq("GET", "/api/library/images", nil, token)

		// The ID could be anything, let's just attempt to update ID 1 for coverage
		updateBody := `{"name":"new name"}`
		_, _ = sendReq("PUT", "/api/library/images/1", []byte(updateBody), token)

		// Delete
		_, _ = sendReq("DELETE", "/api/library/images/1", nil, token)
	}

	// ==========================================
	// Extra Document Endpoints Tests
	// ==========================================

	// Create a new document just for these tests
	wTestDoc, _ := sendReq("POST", "/api/documents", []byte(`{"title": "Test Doc for Extra", "projectId": "proj_wiki"}`), token)
	var testDoc domain.Document
	_ = json.Unmarshal(wTestDoc.Body.Bytes(), &testDoc)

	// Export
	_, _ = sendReq("GET", "/api/documents/"+testDoc.ID+"/export", nil, token)

	// Import
	_, _ = sendReq("POST", "/api/documents/import", []byte(`{"projectId": "proj_wiki"}`), token)

	// Get Mentions
	_, _ = sendReq("GET", "/api/documents/mentions", nil, token)

	// Add Favorite
	_, _ = sendReq("POST", "/api/documents/"+testDoc.ID+"/favorite", nil, token)
	t.Run("Maintenance preview, cited answers and inverse", func(t *testing.T) {
		call := func(method, path string, body any, want int) []byte {
			t.Helper()
			data, _ := json.Marshal(body)
			resp, status := sendReq(method, "/api/"+path, data, token)
			if status != want {
				t.Fatalf("%s expected %d got %d %s", path, want, status, resp.Body.String())
			}
			return resp.Body.Bytes()
		}
		call("PATCH", "system/settings", map[string]any{"aiCapabilities": map[string]any{"server": map[string]string{"reviews": "on", "answers": "on"}}, "aiRateLimit": 40}, 200)
		call("GET", "admin/ai/status", nil, 200)
		directory := call("GET", "admin/ai/spaces", nil, 200)
		if db != nil && !bytes.Contains(directory, []byte("proj_wiki")) {
			t.Fatal("missing admin directory")
		}

		t.Setenv("OPENAI_API_KEY", "")
		t.Setenv("OPENAI_KEY", "")
		aiClient.lastPrompt = "untouched"
		call("POST", "admin/ai/test?provider=openai", nil, 409)
		if aiClient.lastPrompt != "untouched" {
			t.Fatal("OpenAI test dispatched to a fallback provider")
		}
		call("POST", "admin/ai/test", nil, 200)
		page := map[string]string{"title": "Upgrade", "projectId": "proj_wiki", "content": `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Require Java 17"}]}]}`}
		var target domain.Document
		if err := json.Unmarshal(call("POST", "documents", page, 201), &target); err != nil {
			t.Fatal(err)
		}
		var groups []struct{ ID string }
		_ = json.Unmarshal(call("POST", "maintenance/collections", map[string]any{"name": "Runbooks", "ids": []string{target.ID}}, 200), &groups)
		if len(groups) != 1 {
			t.Fatal("collection missing")
		}
		call("DELETE", "maintenance/collections/"+groups[0].ID, nil, 200)
		aiClient.generateTextVal = `{"answer":"Java 17 [1]","citations":[1]}`
		question := map[string]any{"ids": []string{target.ID}, "question": "Which Java?"}
		if !bytes.Contains(call("POST", "ai/answers", question, 200), []byte("Require Java 17")) {
			t.Fatal("source missing")
		}
		aiClient.generateTextVal = `{"answer":"wrong","citations":[700]}`
		call("POST", "ai/answers", question, 422)
		aiClient.generateTextVal = `{"findings":[{"id":1,"severity":"warning","reason":"check version","replacement":"Require Java 21"}]}`
		q := map[string]string{"mode": "review", "set": "885a0408-67ab-4092-8dc8-645799decc08", "documentId": target.ID}
		var review, exact, inverse inmemdoc.MaintenanceWrite
		_ = json.Unmarshal(call("POST", "maintenance/preview", q, 200), &review)
		if len(review.Edits) != 1 {
			t.Fatal("review edits missing")
		}
		q["mode"] = "replace"
		q["find"] = "17"
		q["replace"] = "21"
		q["set"] = "c7ebebee-bbb9-4081-89af-d1d7759c88e9"
		_ = json.Unmarshal(call("POST", "maintenance/preview", q, 200), &exact)
		call("POST", "maintenance/apply", exact, 200)
		call("POST", "maintenance/apply", exact, 200)
		call("POST", "maintenance/apply", review, 409)
		if !bytes.Contains(call("GET", "maintenance/history", nil, 200), []byte(`"applied":true`)) {
			t.Fatal("missing receipt")
		}
		q["mode"] = "revert"
		q["revert"] = exact.Set
		q["set"] = "e22ada59-74b3-4e89-bad9-9e37256a195a"
		_ = json.Unmarshal(call("POST", "maintenance/preview", q, 200), &inverse)
		if len(inverse.Edits) != 1 || inverse.Edits[0].After != "Require Java 17" {
			t.Fatal("invalid inverse")
		}
		call("POST", "maintenance/apply", inverse, 200)
		t.Run("Review modes, insertions, retry and rollback", func(t *testing.T) {
			req := map[string]string{"mode": "review", "documentId": target.ID}
			next := func(mode string, status int) inmemdoc.MaintenanceWrite {
				req["set"] = uuid.NewString()
				req["reviewMode"] = mode
				var item inmemdoc.MaintenanceWrite
				res := call("POST", "maintenance/preview", req, status)
				if status == 200 && json.Unmarshal(res, &item) != nil {
					t.Fatal("bad preview")
				}
				return item
			}
			aiClient.lastPrompt = ""
			next("arbitrary", 422)
			if aiClient.lastPrompt != "" {
				t.Fatal("invalid mode dispatched")
			}
			aiClient.generateTextVal = `{"findings":[{"id":1,"severity":"suggestion","reason":"Explain","replacement":"Java 17 required","insertAfter":"## Example\nUse a test workspace."}]}`
			readOnly := next("reviewOnly", 200)
			if len(readOnly.Edits) != 0 || !strings.Contains(aiClient.lastPrompt, "Review only.") {
				t.Fatal("read only produced edits")
			}
			fixes := next("", 200)
			if len(fixes.Edits) != 2 || fixes.Edits[1].Kind != "insertAfter" || !strings.Contains(aiClient.lastPrompt, "Review and propose fixes.") {
				t.Fatal("missing default proposals", fixes)
			}
			readOnly.Edits = fixes.Edits
			call("POST", "maintenance/apply", readOnly, 422)
			rewrite := next("rewrite", 200)
			if len(rewrite.Edits) != 2 || rewrite.Edits[0].Kind != "rewriteSection" || !strings.Contains(aiClient.lastPrompt, "Comprehensive rewrite.") {
				t.Fatal("missing comprehensive rewrite")
			}
			aiClient.generateTextVal = `{"findings":[{"id":1,"severity":"question","reason":"Which version?","insertAfter":"invented"}]}`
			if len(next("fixes", 200).Edits) != 0 {
				t.Fatal("question was applied")
			}
			forged := fixes
			forged.Edits = []inmemdoc.Edit{rewrite.Edits[0]}
			call("POST", "maintenance/apply", forged, 422)
			fixes.Edits[1].After = "## Example\nTry the sandbox."
			call("POST", "maintenance/apply", fixes, 200)
			call("POST", "maintenance/apply", fixes, 200)
			req["mode"] = "revert"
			req["revert"] = fixes.Set
			undo := next("", 200)
			if len(undo.Edits) != 1 || undo.Edits[0].Kind != "restoreStructure" || !strings.Contains(undo.Edits[0].Before, "Try the sandbox.") || undo.Edits[0].After != "Require Java 17" {
				t.Fatal("bad structural inverse", undo)
			}
			undo.Edits[0].After = "tampered"
			call("POST", "maintenance/apply", undo, 422)
			undo.Edits[0].After = "Require Java 17"
			call("POST", "maintenance/apply", undo, 200)
			call("POST", "maintenance/apply", undo, 200)
		})
		t.Run("Review sessions, jobs, consistency and spending", func(t *testing.T) {
			aiClient.generateTextVal = `{"findings":[{"id":1,"severity":"question","reason":"Which version?"}]}`
			set := uuid.NewString()
			payload := map[string]any{"set": set, "mode": "review", "documentId": target.ID}
			call("POST", "maintenance/preview", payload, 200)
			payload["passage"] = 1
			payload["feedback"] = "Use Java 21"
			aiClient.generateTextVal = `{"findings":[{"id":1,"severity":"suggestion","reason":"Clarify","replacement":"Use Java 21"}]}`
			var refined inmemdoc.MaintenanceWrite
			if json.Unmarshal(call("POST", "maintenance/session", payload, 200), &refined) != nil || len(refined.Edits) != 1 || !strings.Contains(aiClient.lastPrompt, "Use Java 21") {
				t.Fatal("No refinement")
			}
			call("POST", "maintenance/session", payload, 409)
			payload["version"] = 1
			payload["passage"] = 0
			payload["edits"] = []map[string]any{{"id": 1, "after": "Install Java 21", "accept": true}}
			call("POST", "maintenance/session", payload, 200)
			saved := call("GET", "maintenance/history", nil, 200)
			if !bytes.Contains(saved, []byte(`"accepted":[true]`)) || !bytes.Contains(saved, []byte("Install Java 21")) {
				t.Fatal("Session not saved")
			}
			call("POST", "maintenance/apply", refined, 409)
			payload["version"] = 2
			payload["dismissed"] = []int{1}
			if !bytes.Contains(call("POST", "maintenance/session", payload, 200), []byte(`"accepted":[false]`)) {
				t.Fatal("Dismissed selection")
			}
			call("POST", "maintenance/apply", refined, 422)
			var other domain.Document
			page["title"] = "Onboarding"
			page["content"] = strings.ReplaceAll(page["content"], "17", "21")
			if json.Unmarshal(call("POST", "documents", page, 201), &other) != nil {
				t.Fatal("second page")
			}
			ids := []string{target.ID, other.ID}
			aiClient.generateTextVal = `{"conflicts":[{"kind":"facts","reason":"Version mismatch","left":1,"right":2}]}`
			if !bytes.Contains(call("POST", "maintenance/consistency", map[string]any{"ids": ids}, 200), []byte("Require Java 21")) {
				t.Fatal("missing conflict evidence")
			}
			aiClient.generateTextVal = `{"conflicts":[{"kind":"facts","reason":"Mismatch","left":1,"right":1}]}`
			call("POST", "maintenance/consistency", map[string]any{"ids": ids}, 422)
			var job struct{ ID string }
			if json.Unmarshal(call("POST", "maintenance/jobs", map[string]any{"action": "start", "ids": ids}, 200), &job) != nil {
				t.Fatal("missing job")
			}
			control := func(action string) {
				call("POST", "maintenance/jobs", map[string]string{"id": job.ID, "action": action}, 200)
			}
			process := func(want bool) {
				t.Helper()
				if ok, e := docH.ProcessReview(context.Background()); ok != want || e != nil {
					t.Fatalf("worker %v %v", ok, e)
				}
			}
			control("pause")
			process(false)
			control("resume")
			aiClient.generateTextVal = "invalid"
			process(true)
			aiClient.generateTextVal = `{"findings":[]}`
			process(true)
			if !bytes.Contains(call("GET", "maintenance/jobs", nil, 200), []byte(`"failed":1`)) {
				t.Fatal("missing failed page")
			}
			control("retry")
			process(true)
			process(false)
			if !bytes.Contains(call("GET", "maintenance/jobs", nil, 200), []byte(`"done":2`)) || !bytes.Contains(call("GET", "maintenance/jobs?unread", nil, 200), []byte(`"count":1`)) {
				t.Fatal("missing completion")
			}
			if rows := call("GET", "maintenance/history?set="+job.ID, nil, 200); bytes.Count(rows, []byte(job.ID)) != 2 {
				t.Fatal("job result filtering failed")
			}
			control("read")
			if !bytes.Contains(call("GET", "maintenance/jobs?unread", nil, 200), []byte(`"count":0`)) {
				t.Fatal("did not clear notification")
			}
			if !bytes.Contains(call("GET", "admin/ai/usage", nil, 200), []byte("Consistency")) {
				t.Fatal("usage missing")
			}
			call("POST", "admin/ai/usage", map[string]float64{"input": 0, "output": 1, "limit": 1}, 400)
			call("POST", "admin/ai/usage", map[string]float64{"input": 10, "output": 30, "limit": 0.01}, 200)
			aiClient.lastPrompt = "untouched"
			call("POST", "admin/ai/test", nil, 429)
			if aiClient.lastPrompt != "untouched" {
				t.Fatal("dispatched over budget")
			}
			call("POST", "admin/ai/usage", map[string]float64{"input": 10, "output": 30, "limit": 0}, 200)
		})
		call("PATCH", "system/settings", map[string]string{"aiPolicy": "disabled"}, 200)
		call("POST", "ai/answers", question, 403)
		call("PATCH", "system/settings", map[string]string{"aiPolicy": ""}, 200)
		rules := domain.AICapabilities{"server": {"assistant": "on", "reviews": "on", "answers": "on"}, "project:proj_wiki": {"assistant": "off", "reviews": "off", "answers": "off"}}
		call("PATCH", "system/settings", map[string]any{"aiCapabilities": rules}, 200)
		aiClient.lastPrompt = "no dispatch"
		call("POST", "ai/answers", question, 403)
		call("POST", "ai/generate", map[string]string{"documentId": target.ID, "prompt": "summarize"}, 403)
		q["mode"] = "review"
		call("POST", "maintenance/preview", q, 422)
		if aiClient.lastPrompt != "no dispatch" {
			t.Fatal("disabled project sent content")
		}
		delete(rules, "project:proj_wiki")
		call("PATCH", "system/settings", map[string]any{"aiCapabilities": rules}, 200)
		call("POST", "ai/generate", map[string]string{"documentId": target.ID, "prompt": "summarize"}, 200)
		systemH.SetSettingsEncryptionKey([]byte("synthetic"))
		key := "sample-credential-never-return"
		res := call("PATCH", "system/settings", map[string]string{"openaiApiKey": key}, 200)
		if bytes.Contains(res, []byte(key)) || bytes.Contains(call("GET", "system/settings", nil, 200), []byte(key)) {
			t.Fatal("credential echoed")
		}
		checkSource := func(data []byte, want string) {
			t.Helper()
			var result domain.SystemSettings
			if json.Unmarshal(data, &result) != nil || result.OpenAIKeySource != want || result.OpenAIAPIKeyConfigured != (want != "") || result.OpenAIAPIKey != "" {
				t.Fatalf("expected key source %q", want)
			}
		}
		checkSource(res, "saved")
		checkSource(call("PATCH", "system/settings", map[string]string{"openaiModel": "gpt-6.2-sol"}, 200), "saved")
		call("PATCH", "system/settings", map[string]string{"openaiBaseUrl": "https://example.com/v1"}, 400)
		t.Setenv("OPENAI_KEY", "synthetic")
		checkSource(call("GET", "system/settings", nil, 200), "saved")
		checkSource(call("PATCH", "system/settings", map[string]bool{"clearOpenaiKey": true}, 200), "environment")
		t.Setenv("OPENAI_KEY", "")
		checkSource(call("GET", "system/settings", nil, 200), "")
	})
	runScopeTransferEndpoints(t, router, token, regRes.ID)
	t.Run("Confluence pilot", func(t *testing.T) { pilotFixture(t, router, token, db != nil) })
}

func (m *mockSystemRepo) RestoreBackup(ctx context.Context, data map[string]interface{}) error {
	return nil
}
func (m *mockSystemRepo) ApplySyncOperations(ctx context.Context, ops []map[string]interface{}) error {
	return nil
}
