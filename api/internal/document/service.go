package document

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"kollab/api/internal/ai"
	"kollab/api/internal/domain"
	"kollab/api/internal/permissions"

	"github.com/google/uuid"
	goperm "github.com/wtiger001/go-permissions"
)

type DocumentService struct {
	repo          domain.DocumentRepository
	evaluator     *permissions.AccessEvaluator
	systemService domain.SystemService
	taskRepo      domain.TaskRepository
	teamRepo      domain.TeamRepository
	aiClient      domain.LLMClient
	meter         *ai.Meter
}

func NewDocumentService(repo domain.DocumentRepository, systemService domain.SystemService, taskRepo domain.TaskRepository, teamRepo domain.TeamRepository) *DocumentService {
	var client domain.LLMClient = ai.NewLLMClient()
	if systemService != nil {
		client = ai.Background{Client: client, Settings: systemService}
	}
	return &DocumentService{
		repo:          repo,
		systemService: systemService,
		taskRepo:      taskRepo,
		teamRepo:      teamRepo,
		aiClient:      client,
	}
}

func (s *DocumentService) SetAIMeter(m *ai.Meter)                            { s.meter = m }
func (s *DocumentService) SetAccessEvaluator(e *permissions.AccessEvaluator) { s.evaluator = e }

func (s *DocumentService) GetDocument(ctx context.Context, idOrSlug string) (*domain.Document, string, error) {
	return s.repo.GetByIDOrSlug(ctx, idOrSlug)
}

func (s *DocumentService) ListDocumentsByProject(ctx context.Context, projectId string) ([]*domain.Document, error) {
	if projectId == "" {
		return nil, errors.New("projectId is required")
	}
	return s.repo.GetByProjectID(ctx, projectId)
}

func (s *DocumentService) ListDocumentsByTeam(ctx context.Context, teamId string) ([]*domain.Document, error) {
	if teamId == "" {
		return nil, errors.New("teamId is required")
	}
	return s.repo.GetByTeamID(ctx, teamId)
}

func (s *DocumentService) CreateDocument(ctx context.Context, title string, slug string, projectId string, teamId string, parentId *string, userID string, content *string) (*domain.Document, error) {
	if title == "" {
		return nil, errors.New("title is required")
	}
	if teamId == "" && projectId == "" {
		return nil, errors.New("either teamId or projectId is required")
	}

	targetTeam := teamId
	if s.evaluator != nil {
		var err error
		targetTeam, projectId, err = s.evaluator.ResolveDestination(ctx, userID, teamId, projectId, parentId)
		if err != nil {
			return nil, err
		}
	} else if s.teamRepo != nil && userID != "" {
		teams, err := s.teamRepo.GetTeamsByUserID(ctx, userID)
		if err != nil {
			return nil, fmt.Errorf("failed to check team membership: %w", err)
		}

		if targetTeam == "" && projectId != "" {
			// If only projectId is provided, we need to find its team.
			// But for simplicity here if they pass projectId, we check if they have access to the project's team.
			proj, err := s.teamRepo.GetProjectByID(ctx, projectId)
			if err != nil {
				return nil, fmt.Errorf("invalid project: %w", err)
			}
			targetTeam = proj.TeamID
		}

		isMember := false
		for _, t := range teams {
			if t.ID == targetTeam {
				isMember = true
				break
			}
		}

		if !isMember {
			return nil, errors.New("unauthorized: must be a member of the team to create a document")
		}
	}

	docContent := `{"type":"doc","content":[{"type":"paragraph"}]}`
	if content != nil && *content != "" {
		if !json.Valid([]byte(*content)) {
			return nil, errors.New("invalid document JSON")
		}
		docContent = *content
	}

	doc := &domain.Document{
		ID:          uuid.New().String(),
		Title:       title,
		Slug:        s.GenerateUniqueSlug(ctx, slug, title, ""),
		Content:     docContent,
		ProjectID:   projectId,
		TeamID:      targetTeam,
		ParentID:    parentId,
		CreatedAt:   time.Now(),
		UpdatedAt:   time.Now(),
		CreatedByID: userID,
		UpdatedByID: userID,
	}

	if err := s.repo.WithDocumentWrite(ctx, doc.ID, s.taskRepo, func(repo domain.DocumentRepository, tasks domain.TaskRepository) error {
		if err := repo.Create(ctx, doc); err != nil {
			return err
		}
		return indexFields(ctx, repo, tasks, doc)
	}); err != nil {
		return nil, err
	}
	if userID != "" && permissions.DocumentPermissions != nil {
		if err := permissions.DocumentPermissions.GrantRole(ctx, "builtin.wiki.document.owner", goperm.PrincipalUser, userID, doc.ID); err != nil {
			_ = s.repo.DeletePermanently(ctx, doc.ID) // rollback
			return nil, fmt.Errorf("failed to grant permissions: %w", err)
		}
	}
	if s.systemService != nil {
		_ = s.systemService.RecordAuditLog(ctx, doc.ID, userID, "edit")
	}
	s.indexDocument(doc.ID, doc.Content)
	return s.repo.GetByID(ctx, doc.ID)
}

func (s *DocumentService) GenerateUniqueSlug(ctx context.Context, requestedSlug string, title string, currentDocID string) string {
	base := requestedSlug
	if base == "" {
		base = title
	}
	re := regexp.MustCompile("[^a-z0-9]+")
	slug := strings.Trim(re.ReplaceAllString(strings.ToLower(base), "-"), "-")
	if slug == "" {
		slug = "doc"
	}

	finalSlug := slug
	counter := 1
	for {
		doc, _, err := s.repo.GetByIDOrSlug(ctx, finalSlug)
		if err != nil || doc == nil {
			break // Slug is available
		}
		if doc.ID == currentDocID {
			break // This document already owns this slug
		}
		finalSlug = fmt.Sprintf("%s-%d", slug, counter)
		counter++
	}
	return finalSlug
}

func (s *DocumentService) UpdateDocument(ctx context.Context, id string, title string, slug string, content string, userID string, changeSummary string) (*domain.Document, error) {
	var saved *domain.Document
	var changed, committed bool
	err := s.repo.WithDocumentWrite(ctx, id, s.taskRepo, func(repo domain.DocumentRepository, tasks domain.TaskRepository) error {
		doc, err := repo.GetByID(ctx, id)
		if err != nil {
			return err
		}
		if base, ok := repo.(interface {
			SavedContent(context.Context, string) (string, error)
		}); ok {
			doc.Content, err = base.SavedContent(ctx, id)
			if err != nil {
				return err
			}
		}
		saved = doc
		if slug != "" || doc.Slug == "" {
			scoped := *s
			scoped.repo = repo
			slug = scoped.GenerateUniqueSlug(ctx, slug, title, id)
		} else {
			slug = doc.Slug
		}
		changed = doc.Title != title || doc.Content != content || doc.Slug != slug
		if !changed && changeSummary == "" {
			return nil
		}
		latest, err := repo.GetLatestVersion(ctx, id)
		if err != nil {
			return err
		}
		number := 1
		if latest != nil {
			number = latest.VersionNumber + 1
			// Retrying a committed named write after losing the response is safe.
			if !changed && latest.Content == content && latest.CreatedBy != nil && *latest.CreatedBy == userID && latest.ChangeSummary != nil && *latest.ChangeSummary == changeSummary {
				doc.Checkpoint = &domain.Checkpoint{ID: latest.ID, ChangeSummary: changeSummary}
				return nil
			}
		}
		named := changeSummary != ""
		var receipt *domain.Checkpoint
		if named || latest == nil || time.Since(latest.CreatedAt) > 5*time.Minute || latest.CreatedBy == nil || *latest.CreatedBy != userID {
			version := &domain.DocumentVersion{ID: uuid.NewString(), DocumentID: id, VersionNumber: number, CreatedAt: time.Now(), Content: content}
			if userID != "" {
				version.CreatedBy = &userID
			}
			if !named {
				version.Content = doc.Content
				changeSummary = "Auto-saved snapshot"
			}
			version.ChangeSummary = &changeSummary
			if latest != nil && latest.ChangeSummary != nil && *latest.ChangeSummary == "Auto-saved snapshot" {
				version.ID, version.VersionNumber = latest.ID, latest.VersionNumber
				err = repo.UpdateVersion(ctx, version)
			} else {
				err = repo.SaveVersion(ctx, version)
			}
			if err != nil {
				return err
			}
			if named {
				receipt = &domain.Checkpoint{ID: version.ID, ChangeSummary: changeSummary}
			}
		}
		doc.Title, doc.Content, doc.Slug = title, content, slug
		doc.UpdatedAt, doc.UpdatedByID = time.Now(), userID
		if err = repo.Update(ctx, doc); err != nil {
			return err
		}
		saved, err = repo.GetByID(ctx, id)
		if err != nil {
			return err
		}
		saved.Checkpoint = receipt
		committed = true
		return indexFields(ctx, repo, tasks, doc)
	})
	if err != nil {
		return nil, err
	}
	if committed && s.systemService != nil {
		_ = s.systemService.RecordAuditLog(ctx, id, userID, "edit")
	}
	if changed {
		s.notifyWatchers(ctx, saved, userID)
		s.indexDocument(id, content)
	}
	return saved, nil
}

func indexFields(ctx context.Context, repo domain.DocumentRepository, tasks domain.TaskRepository, doc *domain.Document) error {
	if err := repo.ReplaceProperties(ctx, doc.ID, extractDocumentProperties(doc.ID, doc.Content)); err != nil {
		return fmt.Errorf("index document properties: %w", err)
	}
	if tasks == nil {
		return nil
	}
	return tasks.SyncDocumentTasks(ctx, doc.ID, extractTasks(doc.ID, doc.Content))
}

func (s *DocumentService) DeleteDocument(ctx context.Context, id string) error {
	return s.repo.Delete(ctx, id)
}

func (s *DocumentService) ListTrashByProject(ctx context.Context, projectId string) ([]*domain.Document, error) {
	if projectId == "" {
		return nil, errors.New("projectId is required")
	}
	return s.repo.GetTrashByProjectID(ctx, projectId)
}

func (s *DocumentService) ListTrashByTeam(ctx context.Context, teamId string) ([]*domain.Document, error) {
	if teamId == "" {
		return nil, errors.New("teamId is required")
	}
	return s.repo.GetTrashByTeamID(ctx, teamId)
}

func (s *DocumentService) RestoreDocument(ctx context.Context, id string) (*domain.Document, error) {
	doc, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}

	// Check if parent is soft-deleted; if so, orphan this page to the root
	if doc.ParentID != nil {
		parent, err := s.repo.GetByID(ctx, *doc.ParentID)
		if err != nil || parent.DeletedAt != nil {
			doc.ParentID = nil
			if err := s.repo.Update(ctx, doc); err != nil {
				return nil, err
			}
		}
	}

	if err := s.repo.Restore(ctx, id); err != nil {
		return nil, err
	}

	return s.repo.GetByID(ctx, id)
}

func (s *DocumentService) DeleteDocumentPermanently(ctx context.Context, id string) error {
	if id == "" {
		return errors.New("document id is required")
	}
	return s.repo.DeletePermanently(ctx, id)
}

func (s *DocumentService) GetDocumentVersions(ctx context.Context, docID string) ([]*domain.DocumentVersion, error) {
	doc, err := s.repo.GetByID(ctx, docID)
	if err != nil {
		return nil, err
	}

	versions, err := s.repo.GetVersions(ctx, docID)
	if err != nil {
		return nil, err
	}

	var latestContent string
	if len(versions) > 0 {
		latestContent = versions[0].Content
	} else {
		latestContent = `{"type":"doc","content":[{"type":"paragraph"}]}`
	}

	if doc.Content != latestContent {
		summary := "Unsaved Live Changes"
		liveVersion := &domain.DocumentVersion{
			ID:            "live-changes-virtual-id",
			DocumentID:    docID,
			Content:       doc.Content,
			VersionNumber: -1,
			ChangeSummary: &summary,
			CreatedAt:     doc.UpdatedAt,
		}
		versions = append([]*domain.DocumentVersion{liveVersion}, versions...)
	}

	return versions, nil
}

func (s *DocumentService) GetDocumentVersion(ctx context.Context, versionID string) (*domain.DocumentVersion, error) {
	return s.repo.GetVersionByID(ctx, versionID)
}

func (s *DocumentService) GetPublishedDocument(ctx context.Context, documentID string) (*domain.Document, *domain.DocumentPublication, error) {
	if documentID == "" {
		return nil, nil, errors.New("document ID is required")
	}
	publication, err := s.repo.GetPublication(ctx, documentID)
	if err != nil {
		return nil, nil, err
	}
	if publication == nil {
		return nil, nil, errors.New("document has not been published")
	}
	version, err := s.repo.GetVersionByID(ctx, publication.VersionID)
	if err != nil {
		return nil, nil, err
	}
	if version.DocumentID != documentID {
		return nil, nil, errors.New("published version does not belong to document")
	}
	document, err := s.repo.GetByID(ctx, documentID)
	if err != nil {
		return nil, nil, err
	}
	document.Content = version.Content
	document.PublishedVersion = version.VersionNumber
	return document, publication, nil
}

func (s *DocumentService) PublishDocument(ctx context.Context, documentID string, userID string) (*domain.DocumentPublication, error) {
	if documentID == "" || userID == "" {
		return nil, errors.New("document ID and user ID are required")
	}
	document, err := s.repo.GetByID(ctx, documentID)
	if err != nil {
		return nil, err
	}
	latest, err := s.repo.GetLatestVersion(ctx, documentID)
	if err != nil {
		return nil, err
	}
	versionNumber := 1
	if latest != nil {
		versionNumber = latest.VersionNumber + 1
	}
	summary := "Published version"
	publisher := userID
	version := &domain.DocumentVersion{ID: uuid.New().String(), DocumentID: documentID, Content: document.Content, VersionNumber: versionNumber, CreatedBy: &publisher, ChangeSummary: &summary, CreatedAt: time.Now()}
	if err := s.repo.SaveVersion(ctx, version); err != nil {
		return nil, err
	}
	publication := &domain.DocumentPublication{DocumentID: documentID, VersionID: version.ID, PublishedBy: userID, PublishedAt: time.Now()}
	if err := s.repo.SavePublication(ctx, publication); err != nil {
		return nil, err
	}
	return publication, nil
}

func (s *DocumentService) RestoreDocumentVersion(ctx context.Context, docID string, versionID string, userID string) (*domain.Document, error) {
	var doc *domain.Document
	err := s.repo.WithDocumentWrite(ctx, docID, s.taskRepo, func(repo domain.DocumentRepository, tasks domain.TaskRepository) error {
		version, err := repo.GetVersionByID(ctx, versionID)
		if err != nil {
			return err
		}
		if version.DocumentID != docID {
			return errors.New("version does not belong to document")
		}

		doc, err = repo.GetByID(ctx, docID)
		if err != nil {
			return err
		}

		// Before restoring, create a snapshot of the CURRENT state so no work is lost
		latest, err := repo.GetLatestVersion(ctx, docID)
		if err != nil {
			return err
		}
		versionNum := 1
		if latest != nil {
			versionNum = latest.VersionNumber + 1
		}

		var createdBy *string
		if userID != "" {
			createdBy = &userID
		}

		snapshotSummary := "Snapshot before restore"
		currentSnapshot := &domain.DocumentVersion{
			ID:            uuid.New().String(),
			DocumentID:    docID,
			Content:       doc.Content,
			VersionNumber: versionNum,
			CreatedBy:     createdBy,
			ChangeSummary: &snapshotSummary,
			CreatedAt:     time.Now(),
		}
		doc.Content = version.Content
		doc.UpdatedAt = time.Now()
		doc.UpdatedByID = userID
		if restorer, ok := repo.(interface {
			RestoreSnapshot(context.Context, *domain.Document, *domain.DocumentVersion) error
		}); ok {
			if err := restorer.RestoreSnapshot(ctx, doc, currentSnapshot); err != nil {
				return err
			}
		} else {
			if err := repo.SaveVersion(ctx, currentSnapshot); err != nil {
				return err
			}
			if err := repo.Update(ctx, doc); err != nil {
				return err
			}
		}

		return indexFields(ctx, repo, tasks, doc)
	})
	if err != nil {
		return nil, err
	}
	// Re-index restored content
	s.indexDocument(docID, doc.Content)

	return doc, nil
}

func (s *DocumentService) MoveDocument(ctx context.Context, id string, parentID *string, projectID string, teamID string) (*domain.Document, error) {
	doc, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}

	// 1. Cycle detection and parent resolution
	if parentID != nil {
		if *parentID == id {
			return nil, errors.New("cannot move a page inside itself")
		}

		// Traverse up target parent hierarchy to find if we encounter this document's ID
		currParentID := parentID
		for currParentID != nil {
			parentDoc, err := s.repo.GetByID(ctx, *currParentID)
			if err != nil {
				return nil, fmt.Errorf("failed to fetch parent document: %v", err)
			}
			if parentDoc.ID == id {
				return nil, errors.New("cannot move a page inside one of its sub-pages")
			}
			currParentID = parentDoc.ParentID
		}

		// Inherit spaces from parent
		parentDoc, err := s.repo.GetByID(ctx, *parentID)
		if err != nil {
			return nil, err
		}
		doc.ParentID = parentID
		doc.ProjectID = parentDoc.ProjectID
		doc.TeamID = parentDoc.TeamID
	} else {
		// Moving to root level of space
		doc.ParentID = nil
		// Omitted destination IDs mean re-parenting at the current space's root.
		// A personal-space move supplies its personal_<user> team ID explicitly.
		if teamID != "" || projectID != "" {
			doc.TeamID = teamID
			doc.ProjectID = projectID
		}
	}

	doc.UpdatedAt = time.Now()

	if repository, ok := s.repo.(interface {
		MoveHierarchy(context.Context, *domain.Document) error
	}); ok {
		if err := repository.MoveHierarchy(ctx, doc); err != nil {
			return nil, err
		}
		return doc, nil
	}

	// 2. Perform document update
	if err := s.repo.Update(ctx, doc); err != nil {
		return nil, err
	}

	// 3. Propagate space changes recursively to all descendants
	if err := s.propagateSpaceChange(ctx, doc.ID, doc.ProjectID, doc.TeamID); err != nil {
		return nil, fmt.Errorf("failed to move descendants: %w", err)
	}

	return doc, nil
}

func (s *DocumentService) propagateSpaceChange(ctx context.Context, parentID string, newProjectID string, newTeamID string) error {
	allDocs, err := s.repo.GetDescendants(ctx, parentID)
	if err != nil {
		return err
	}

	for _, d := range allDocs {
		d.ProjectID = newProjectID
		d.TeamID = newTeamID
		d.UpdatedAt = time.Now()
		if err := s.repo.Update(ctx, d); err != nil {
			return err
		}
	}
	return nil
}

func (s *DocumentService) CreateManualMilestone(ctx context.Context, docID string, summary string, userID string) (*domain.DocumentVersion, error) {
	doc, err := s.repo.GetByID(ctx, docID)
	if err != nil {
		return nil, err
	}

	latest, err := s.repo.GetLatestVersion(ctx, docID)
	if err != nil {
		return nil, err
	}
	versionNum := 1
	if latest != nil {
		versionNum = latest.VersionNumber + 1
	}

	var createdBy *string
	if userID != "" {
		createdBy = &userID
	}

	changeSummary := summary
	if changeSummary == "" {
		changeSummary = "Named milestone"
	}

	// If the latest version in the database is an "Auto-saved snapshot",
	// update it in-place instead of creating a new version.
	if latest != nil && latest.ChangeSummary != nil && *latest.ChangeSummary == "Auto-saved snapshot" {
		latest.Content = doc.Content
		latest.CreatedAt = time.Now()
		latest.CreatedBy = createdBy
		latest.ChangeSummary = &changeSummary
		if err := s.repo.UpdateVersion(ctx, latest); err != nil {
			return nil, err
		}
		return latest, nil
	}

	version := &domain.DocumentVersion{
		ID:            uuid.New().String(),
		DocumentID:    docID,
		Content:       doc.Content,
		VersionNumber: versionNum,
		CreatedBy:     createdBy,
		ChangeSummary: &changeSummary,
		CreatedAt:     time.Now(),
	}

	if err := s.repo.SaveVersion(ctx, version); err != nil {
		return nil, err
	}

	return version, nil
}

func (s *DocumentService) SearchDocuments(ctx context.Context, query string, projectId string, mode string) ([]*domain.Document, error) {
	if query == "" {
		if projectId == "" || projectId == "all" || projectId == "*" {
			return []*domain.Document{}, nil
		}
		if strings.HasPrefix(projectId, "team_") || strings.HasPrefix(projectId, "team-") {
			return s.repo.GetByTeamID(ctx, projectId)
		}
		return s.repo.GetByProjectID(ctx, projectId)
	}

	var embedding []float32
	var err error

	scopeTeam, scopeProject := "", projectId
	if strings.HasPrefix(projectId, "team_") || strings.HasPrefix(projectId, "team-") {
		scopeTeam, scopeProject = projectId, ""
	} else if projectId != "" && projectId != "all" && s.teamRepo != nil {
		if p, e := s.teamRepo.GetProjectByID(ctx, projectId); e == nil && p != nil {
			scopeTeam = p.TeamID
		} else {
			mode = "keyword"
		}
	}
	if mode != "keyword" && s.allowedAI(ctx, "indexing", scopeTeam, scopeProject) {
		embedding, err = s.aiClient.GenerateTextEmbeddings(ai.WithSpace(ai.WithMeter(ctx, s.meter), ai.Space(scopeTeam, scopeProject)), query)
		if err != nil {
			log.Printf("Search query embedding generation failed, falling back to database keyword search: %v", err)
			embedding = nil
		}
	}

	return s.repo.Search(ctx, query, projectId, embedding)
}

// Helper methods
type tiptapNode struct {
	Type    string       `json:"type"`
	Text    string       `json:"text,omitempty"`
	Content []tiptapNode `json:"content,omitempty"`
}

func extractText(node tiptapNode) string {
	if node.Text != "" {
		return node.Text
	}
	var res []string
	for _, child := range node.Content {
		t := extractText(child)
		if t != "" {
			res = append(res, t)
		}
	}
	return strings.Join(res, " ")
}

func ExtractTextFromJSON(contentJSON string) string {
	if contentJSON == "" {
		return ""
	}
	var root tiptapNode
	if err := json.Unmarshal([]byte(contentJSON), &root); err != nil {
		return contentJSON
	}
	return extractText(root)
}

type aiScopeKey struct{}

func WithAIScope(ctx context.Context, team, project string) context.Context {
	return context.WithValue(ctx, aiScopeKey{}, [2]string{team, project})
}
func (s *DocumentService) allowedAI(ctx context.Context, feature, team, project string) bool {
	if s.systemService == nil {
		return true
	}
	settings, err := s.systemService.GetSettings(ctx)
	return err == nil && settings.Enabled(feature, team, project)
}
func (s *DocumentService) indexDocument(docID string, content string) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		d, e := s.repo.GetByID(ctx, docID)
		if e != nil || d == nil || d.DeletedAt != nil || !s.allowedAI(ctx, "indexing", d.TeamID, d.ProjectID) {
			return
		}
		plainText := ExtractTextFromJSON(content)
		if strings.TrimSpace(plainText) == "" {
			_ = s.repo.UpdateEmbedding(ctx, docID, content, nil)
			return
		}

		if s.aiClient == nil {
			return
		}
		embedding, err := s.aiClient.GenerateTextEmbeddings(ai.WithSpace(ai.WithMeter(ctx, s.meter), ai.Space(d.TeamID, d.ProjectID)), plainText)
		if err != nil {
			log.Printf("Background AI indexing failed for document %s: %v", docID, err)
			return
		}

		if err := s.repo.UpdateEmbedding(ctx, docID, content, embedding); err != nil {
			log.Printf("Failed to update database embedding for document %s: %v", docID, err)
		}
	}()
}

func (s *DocumentService) RecordView(ctx context.Context, documentID string, userID string) error {
	if documentID == "" || userID == "" {
		return errors.New("document ID and user ID are required to record view")
	}
	id := uuid.New().String()
	err := s.repo.RecordView(ctx, id, documentID, userID, time.Now())
	if err != nil {
		return err
	}
	if s.systemService != nil {
		_ = s.systemService.RecordAuditLog(ctx, documentID, userID, "view")
	}
	return nil
}

func (s *DocumentService) GetAnalytics(ctx context.Context, documentID string) (*domain.DocumentAnalytics, error) {
	if documentID == "" {
		return nil, errors.New("document ID is required")
	}
	return s.repo.GetAnalytics(ctx, documentID)
}

func (s *DocumentService) GenerateSummary(ctx context.Context, title string, oldContent string, newContent string) (string, error) {
	oldText := ExtractTextFromJSON(oldContent)
	newText := ExtractTextFromJSON(newContent)

	prompt := fmt.Sprintf(
		"Analyze the following changes made to the document titled \"%s\".\n\n"+
			"Original Text:\n\"\"\"\n%s\n\"\"\"\n\n"+
			"New Text:\n\"\"\"\n%s\n\"\"\"\n\n"+
			"Write a concise, active-voice summary of the changes in a single sentence (maximum 15 words). Do not include any prefix or explanations, just output the summary directly.",
		title, oldText, newText,
	)

	scope, _ := ctx.Value(aiScopeKey{}).([2]string)
	var summary string
	err := errors.New("disabled by server policy")
	if s.allowedAI(ctx, "summaries", scope[0], scope[1]) {
		summary, err = s.aiClient.GenerateText(ai.WithSpace(ai.WithMeter(ctx, s.meter), ai.Space(scope[0], scope[1])), prompt)
	}
	if err != nil {
		log.Printf("AI summary generation failed: %v, falling back to word count comparison", err)
		// Fallback to word-count comparison
		oldWords := len(strings.Fields(oldText))
		newWords := len(strings.Fields(newText))
		diff := newWords - oldWords
		if diff > 0 {
			return fmt.Sprintf("Added text (+%d words)", diff), nil
		} else if diff < 0 {
			return fmt.Sprintf("Removed text (%d words)", diff), nil
		}
		return "Modified content", nil
	}

	return strings.TrimSpace(summary), nil
}

func (s *DocumentService) AddFavorite(ctx context.Context, userID string, documentID string) error {
	if userID == "" || documentID == "" {
		return errors.New("userID and documentID are required")
	}
	return s.repo.AddFavorite(ctx, userID, documentID)
}

func (s *DocumentService) RemoveFavorite(ctx context.Context, userID string, documentID string) error {
	if userID == "" || documentID == "" {
		return errors.New("userID and documentID are required")
	}
	return s.repo.RemoveFavorite(ctx, userID, documentID)
}

func (s *DocumentService) ListFavorites(ctx context.Context, userID string) ([]*domain.Favorite, error) {
	if userID == "" {
		return nil, errors.New("userID is required")
	}
	return s.repo.GetFavorites(ctx, userID)
}

func (s *DocumentService) IsFavorite(ctx context.Context, userID string, documentID string) (bool, error) {
	if userID == "" || documentID == "" {
		return false, errors.New("userID and documentID are required")
	}
	return s.repo.IsFavorite(ctx, userID, documentID)
}

func (s *DocumentService) AddWatch(ctx context.Context, userID string, documentID string) error {
	if userID == "" || documentID == "" {
		return errors.New("userID and documentID are required")
	}
	return s.repo.AddWatch(ctx, userID, documentID)
}

func (s *DocumentService) RemoveWatch(ctx context.Context, userID string, documentID string) error {
	if userID == "" || documentID == "" {
		return errors.New("userID and documentID are required")
	}
	return s.repo.RemoveWatch(ctx, userID, documentID)
}

func (s *DocumentService) IsWatching(ctx context.Context, userID string, documentID string) (bool, error) {
	if userID == "" || documentID == "" {
		return false, errors.New("userID and documentID are required")
	}
	return s.repo.IsWatching(ctx, userID, documentID)
}

func (s *DocumentService) notifyWatchers(ctx context.Context, document *domain.Document, actorID string) {
	if actorID == "" {
		return
	}
	watchers, err := s.repo.ListWatchers(ctx, document.ID)
	if err != nil {
		return
	}
	for _, watcherID := range watchers {
		if watcherID == "" || watcherID == actorID {
			continue
		}
		_ = s.repo.CreateNotification(ctx, &domain.DocumentNotification{
			ID: uuid.New().String(), UserID: watcherID, ActorID: actorID,
			DocumentID: document.ID, DocumentTitle: document.Title,
			EventType: "document_updated", CreatedAt: time.Now(),
		})
	}
}

func (s *DocumentService) ListNotifications(ctx context.Context, userID string) ([]*domain.DocumentNotification, error) {
	if userID == "" {
		return nil, errors.New("userID is required")
	}
	return s.repo.ListNotifications(ctx, userID)
}

func (s *DocumentService) MarkNotificationRead(ctx context.Context, userID string, notificationID string) error {
	if userID == "" || notificationID == "" {
		return errors.New("userID and notificationID are required")
	}
	return s.repo.MarkNotificationRead(ctx, userID, notificationID)
}

var validReviewStatuses = map[string]bool{
	"draft": true, "in_review": true, "approved": true, "stale": true,
}

func (s *DocumentService) GetDocumentReview(ctx context.Context, documentID string) (*domain.DocumentReview, error) {
	if documentID == "" {
		return nil, errors.New("documentID is required")
	}
	review, err := s.repo.GetReview(ctx, documentID)
	if err != nil {
		return nil, err
	}
	if review.NextReviewAt != nil && review.NextReviewAt.Before(time.Now()) && review.Status == "approved" {
		review.Status = "stale"
	}
	return review, nil
}

func (s *DocumentService) UpdateDocumentReview(ctx context.Context, documentID string, status string, nextReviewAt *time.Time, userID string) (*domain.DocumentReview, error) {
	if documentID == "" || userID == "" {
		return nil, errors.New("documentID and userID are required")
	}
	if !validReviewStatuses[status] {
		return nil, errors.New("invalid review status")
	}
	review := &domain.DocumentReview{DocumentID: documentID, Status: status, NextReviewAt: nextReviewAt, UpdatedByID: userID, UpdatedAt: time.Now()}
	if err := s.repo.SaveReview(ctx, review); err != nil {
		return nil, err
	}
	if status == "approved" {
		if _, err := s.PublishDocument(ctx, documentID, userID); err != nil {
			return nil, err
		}
	}
	return s.GetDocumentReview(ctx, documentID)
}

// AudienceDocument returns the last approved snapshot. The live page remains
// the workspace document; this snapshot is only for share links, excerpt
// includes, and readers who cannot edit.
func (s *DocumentService) AudienceDocument(ctx context.Context, documentID string) (*domain.Document, bool, error) {
	document, _, err := s.GetPublishedDocument(ctx, documentID)
	if err != nil {
		if err.Error() == "document has not been published" {
			return nil, false, nil
		}
		return nil, false, err
	}
	return document, true, nil
}

// ForReader replaces a search hit with its approved snapshot. A hit that
// exists only in the unpublished draft is omitted so read-only search does
// not reveal it. Pages that have never been approved stay on the live content.
func (s *DocumentService) ForReader(ctx context.Context, doc *domain.Document, query string) (*domain.Document, error) {
	if doc == nil {
		return nil, nil
	}
	snapshot, ok, err := s.AudienceDocument(ctx, doc.ID)
	if err != nil || !ok {
		return doc, err
	}
	if query != "" {
		haystack := strings.ToLower(snapshot.Title + " " + ExtractTextFromJSON(snapshot.Content))
		if !strings.Contains(haystack, strings.ToLower(query)) {
			return nil, nil
		}
	}
	copy := *doc
	copy.Content = snapshot.Content
	return &copy, nil
}

func (s *DocumentService) FindConfluenceImport(ctx context.Context, archiveSHA256, sourcePath, teamID, projectID string) (*domain.ConfluenceImportRecord, error) {
	if archiveSHA256 == "" || sourcePath == "" || (teamID == "" && projectID == "") {
		return nil, errors.New("archive SHA, source path, and target are required")
	}
	return s.repo.FindConfluenceImport(ctx, archiveSHA256, sourcePath, teamID, projectID)
}

func (s *DocumentService) RecordConfluenceImport(ctx context.Context, record *domain.ConfluenceImportRecord) error {
	if record == nil || record.ArchiveSHA256 == "" || record.SourcePath == "" || record.DocumentID == "" || (record.TeamID == "" && record.ProjectID == "") {
		return errors.New("complete confluence import record and target are required")
	}
	if record.CreatedAt.IsZero() {
		record.CreatedAt = time.Now()
	}
	return s.repo.RecordConfluenceImport(ctx, record)
}

func (s *DocumentService) ListRecentDocuments(ctx context.Context, userID string, filterType string) ([]*domain.Document, error) {
	if userID == "" {
		return nil, errors.New("userID is required")
	}
	return s.repo.GetRecent(ctx, userID, filterType)
}

type prosemirrorNode struct {
	Type    string             `json:"type"`
	Attrs   map[string]any     `json:"attrs,omitempty"`
	Content []*prosemirrorNode `json:"content,omitempty"`
	Text    string             `json:"text,omitempty"`
}

var typedTaskAssignee = regexp.MustCompile(`(?:^|[^\p{L}\p{N}_.+-])@([a-zA-Z0-9_.-]+)`)

func extractTasks(docID, contentJSON string) []*domain.Task {
	var root prosemirrorNode
	if json.Unmarshal([]byte(contentJSON), &root) != nil {
		return nil
	}
	var taskNodes []*prosemirrorNode
	findTaskNodes(&root, &taskNodes)

	var tasks []*domain.Task
	now := time.Now()

	for index, node := range taskNodes {
		var text strings.Builder
		task := &domain.Task{DocumentID: docID, CreatedAt: now, UpdatedAt: now}
		extractTaskFields(node, &text, task)
		task.Content = strings.TrimSpace(text.String())

		// A picker selection has an exact username. Only parse free text as a fallback.
		if task.Assignee == "" {
			if match := typedTaskAssignee.FindStringSubmatch(task.Content); match != nil {
				task.Assignee = strings.TrimRight(match[1], ".")
			}
		}
		if task.Assignee == "" {
			continue
		}
		task.ID = uuid.NewSHA1(uuid.NameSpaceOID, []byte(fmt.Sprintf("%s:%d", docID, index))).String()
		task.Completed, _ = node.Attrs["checked"].(bool)
		tasks = append(tasks, task)
	}

	return tasks
}

func findTaskNodes(node *prosemirrorNode, taskNodes *[]*prosemirrorNode) {
	if node == nil {
		return
	}
	if node.Type == "taskItem" {
		*taskNodes = append(*taskNodes, node)
	}
	for _, child := range node.Content {
		findTaskNodes(child, taskNodes)
	}
}

func extractTaskFields(node *prosemirrorNode, text *strings.Builder, task *domain.Task) {
	switch node.Type {
	case "text":
		text.WriteString(node.Text)
	case "mention":
		username, _ := node.Attrs["username"].(string)
		if username = strings.TrimPrefix(username, "@"); username != "" {
			if task.Assignee == "" {
				task.Assignee = username
			}
			text.WriteString("@" + username)
		}
	case "inlineDate":
		if date, ok := node.Attrs["date"].(string); ok {
			task.DueDate = &date
		}
	}
	for _, child := range node.Content {
		if child != nil && child.Type != "taskItem" {
			extractTaskFields(child, text, task)
		}
	}
}

func (s *DocumentService) GetTasksByAssignee(ctx context.Context, username string) ([]*domain.Task, error) {
	if s.taskRepo == nil {
		return nil, errors.New("task repository is not configured")
	}
	tasks, err := s.taskRepo.GetTasksByAssignee(ctx, username)
	if err != nil {
		return nil, err
	}
	visible := tasks[:0]
	for _, task := range tasks {
		// In-memory storage has no document join. Apply the same visibility and
		// navigation metadata as the SQL repository before returning task results.
		if task.TeamID == "" {
			doc, err := s.repo.GetByID(ctx, task.DocumentID)
			if err != nil {
				return nil, err
			}
			if doc.DeletedAt != nil {
				continue
			}
			task.TeamID, task.DocTitle = doc.TeamID, doc.Title
			if doc.ProjectID != "" {
				task.ProjectID = &doc.ProjectID
			}
		}
		visible = append(visible, task)
	}
	return visible, nil
}

func (s *DocumentService) GetDocumentsWithMention(ctx context.Context, username string) ([]*domain.Document, error) {
	return s.repo.GetDocumentsWithMention(ctx, username)
}

func (s *DocumentService) ListDocumentProperties(ctx context.Context, projectID string, teamID string, key string) ([]domain.DocumentProperty, error) {
	if projectID == "" && teamID == "" {
		return nil, errors.New("projectId or teamId is required")
	}
	return s.repo.ListProperties(ctx, projectID, teamID, strings.TrimSpace(key))
}

// AudienceProperties returns the properties stored in the approved snapshot.
// The second result is false when the page has never been approved.
func (s *DocumentService) AudienceProperties(ctx context.Context, documentID string, sample domain.DocumentProperty) ([]domain.DocumentProperty, bool, error) {
	snapshot, ok, err := s.AudienceDocument(ctx, documentID)
	if err != nil || !ok {
		return nil, ok, err
	}
	extracted := extractDocumentProperties(documentID, snapshot.Content)
	for i := range extracted {
		extracted[i].Title = sample.Title
		extracted[i].ProjectID = sample.ProjectID
		extracted[i].TeamID = sample.TeamID
	}
	return extracted, true, nil
}

type sourceAccessKey struct{}

// WithExcerptAccess requires source-level access, independent of any destination link.
func WithExcerptAccess(ctx context.Context, allowed func(string) bool) context.Context {
	return context.WithValue(ctx, sourceAccessKey{}, allowed)
}

// InlineReviewedExcerpts replaces excerpt-include macros with the text of the
// approved source, falling back to the live page when it has never been approved.
func (s *DocumentService) InlineReviewedExcerpts(ctx context.Context, content string) (string, error) {
	var root map[string]interface{}
	if err := json.Unmarshal([]byte(content), &root); err != nil || root == nil {
		return content, nil
	}
	rewritten := s.rewriteExcerptIncludes(ctx, root)
	encoded, err := json.Marshal(rewritten)
	if err != nil {
		return content, err
	}
	return string(encoded), nil
}

func (s *DocumentService) rewriteExcerptIncludes(ctx context.Context, node map[string]interface{}) map[string]interface{} {
	if nodeType, _ := node["type"].(string); nodeType == "macroBlock" {
		if attrs, _ := node["attrs"].(map[string]interface{}); attrs != nil {
			if macroType, _ := attrs["type"].(string); macroType == "excerpt-include" {
				config, _ := attrs["config"].(map[string]interface{})
				pageID, _ := config["pageId"].(string)
				excerptID, _ := config["excerptId"].(string)
				text := s.reviewedExcerptText(ctx, pageID, excerptID, config["requiredPublication"])
				if text == "" {
					text = "The included excerpt is not available."
				}
				return map[string]interface{}{"type": "paragraph", "content": []interface{}{map[string]interface{}{"type": "text", "text": text}}}
			}
		}
	}
	if children, ok := node["content"].([]interface{}); ok {
		next := make([]interface{}, 0, len(children))
		for _, child := range children {
			childNode, ok := child.(map[string]interface{})
			if !ok {
				next = append(next, child)
				continue
			}
			next = append(next, s.rewriteExcerptIncludes(ctx, childNode))
		}
		node["content"] = next
	}
	return node
}

func (s *DocumentService) reviewedExcerptText(ctx context.Context, pageID string, excerptID string, required any) string {
	if pageID == "" {
		return ""
	}
	allowed, restricted := ctx.Value(sourceAccessKey{}).(func(string) bool)
	if restricted && !allowed(pageID) || !restricted && s.evaluator != nil {
		return ""
	}
	snapshot, ok, err := s.AudienceDocument(ctx, pageID)
	if err != nil {
		return ""
	}
	if required != nil && (!ok || snapshot.PublishedVersion < 1 || required != float64(snapshot.PublishedVersion)) {
		return ""
	}
	if !ok {
		document, _, err := s.GetDocument(ctx, pageID)
		if err != nil || document == nil {
			return ""
		}
		snapshot = document
	}
	var root map[string]interface{}
	if err := json.Unmarshal([]byte(snapshot.Content), &root); err != nil {
		return ""
	}
	var text string
	matches := 0
	var visit func(map[string]interface{})
	visit = func(node map[string]interface{}) {
		if matches > 1 || matches == 1 && excerptID == "" {
			return
		}
		if nodeType, _ := node["type"].(string); nodeType == "excerpt" {
			attrs, _ := node["attrs"].(map[string]interface{})
			id, _ := attrs["excerptId"].(string)
			if excerptID == "" || id == excerptID {
				matches++
				text = strings.TrimSpace(ExtractTextFromJSON(mustJSON(node)))
				return
			}
		}
		if children, ok := node["content"].([]interface{}); ok {
			for _, child := range children {
				if childNode, ok := child.(map[string]interface{}); ok {
					visit(childNode)
				}
			}
		}
	}
	visit(root)
	if matches > 1 {
		return ""
	}
	if !restricted && text == "" && excerptID == "" {
		text = strings.TrimSpace(ExtractTextFromJSON(snapshot.Content))
	}
	return text
}

func mustJSON(value interface{}) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		return ""
	}
	return string(encoded)
}

var indexedPropertyDate = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)

func normalizeIndexedPropertyType(rawType interface{}, rawValue interface{}) string {
	value, _ := rawValue.(string)
	value = strings.TrimSpace(value)
	valueType, _ := rawType.(string)
	switch strings.TrimSpace(valueType) {
	case "status":
		return "status"
	case "date":
		if value == "" || indexedPropertyDate.MatchString(value) {
			return "date"
		}
		return "text"
	default:
		return "text"
	}
}

func extractDocumentProperties(documentID string, content string) []domain.DocumentProperty {
	var root map[string]interface{}
	if err := json.Unmarshal([]byte(content), &root); err != nil {
		return []domain.DocumentProperty{}
	}
	properties := make(map[string]domain.DocumentProperty)
	var visit func(map[string]interface{})
	visit = func(node map[string]interface{}) {
		if nodeType, _ := node["type"].(string); nodeType == "macroBlock" {
			if attributes, ok := node["attrs"].(map[string]interface{}); ok {
				if macroType, _ := attributes["type"].(string); macroType == "page-properties" {
					if config, ok := attributes["config"].(map[string]interface{}); ok {
						if values, ok := config["properties"].([]interface{}); ok {
							for _, rawProperty := range values {
								property, ok := rawProperty.(map[string]interface{})
								if !ok {
									continue
								}
								key, _ := property["key"].(string)
								key = strings.TrimSpace(key)
								if key == "" {
									continue
								}
								value, _ := property["value"].(string)
								properties[key] = domain.DocumentProperty{DocumentID: documentID, Key: key, Value: strings.TrimSpace(value), ValueType: normalizeIndexedPropertyType(property["type"], value), UpdatedAt: time.Now()}
							}
						}
					}
				}
			}
		}
		if children, ok := node["content"].([]interface{}); ok {
			for _, child := range children {
				if childNode, ok := child.(map[string]interface{}); ok {
					visit(childNode)
				}
			}
		}
	}
	visit(root)
	result := make([]domain.DocumentProperty, 0, len(properties))
	for _, property := range properties {
		result = append(result, property)
	}
	return result
}
