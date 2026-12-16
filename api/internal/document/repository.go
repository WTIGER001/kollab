package document

import (
	"context"
	"errors"
	"maps"
	"sort"
	"strings"
	"sync"
	"time"

	"kollab/api/internal/domain"
)

type InMemoryView struct {
	ID         string
	DocumentID string
	UserID     string
	ViewedAt   time.Time
}

type InMemoryFavorite struct {
	UserID     string
	DocumentID string
	CreatedAt  time.Time
}

type InMemoryDocumentWatch struct {
	UserID     string
	DocumentID string
	CreatedAt  time.Time
}

type InMemoryDocumentRepository struct {
	mu            sync.RWMutex
	documents     map[string]*domain.Document
	versions      map[string]*domain.DocumentVersion
	properties    map[string][]domain.DocumentProperty
	views         []InMemoryView
	favorites     []InMemoryFavorite
	watches       []InMemoryDocumentWatch
	reviews       map[string]*domain.DocumentReview
	publications  map[string]*domain.DocumentPublication
	imports       map[string]*domain.ConfluenceImportRecord
	notifications []*domain.DocumentNotification
}

// Stage writes under the lock. Updates mutate the document in place, while
// versions and property lists are replaced, so only the target needs a deep copy.
func (r *InMemoryDocumentRepository) WithDocumentWrite(ctx context.Context, id string, tasks domain.TaskRepository, write domain.DocumentWrite) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	staged := &InMemoryDocumentRepository{documents: maps.Clone(r.documents), versions: maps.Clone(r.versions), properties: maps.Clone(r.properties)}
	if current := r.documents[id]; current != nil {
		doc := *current
		staged.documents[id] = &doc
	}
	if err := write(staged, tasks); err != nil {
		return err
	}
	r.documents, r.versions, r.properties = staged.documents, staged.versions, staged.properties
	return nil
}

func NewInMemoryDocumentRepository() *InMemoryDocumentRepository {
	repo := &InMemoryDocumentRepository{
		documents:     make(map[string]*domain.Document),
		versions:      make(map[string]*domain.DocumentVersion),
		properties:    make(map[string][]domain.DocumentProperty),
		views:         make([]InMemoryView, 0),
		favorites:     make([]InMemoryFavorite, 0),
		watches:       make([]InMemoryDocumentWatch, 0),
		reviews:       make(map[string]*domain.DocumentReview),
		publications:  make(map[string]*domain.DocumentPublication),
		imports:       make(map[string]*domain.ConfluenceImportRecord),
		notifications: make([]*domain.DocumentNotification, 0),
	}
	repo.seed()
	return repo
}

func (r *InMemoryDocumentRepository) seed() {
	now := time.Now()

	// Seed Engineering Wiki
	r.documents["doc_welcome_eng"] = &domain.Document{
		ID:        "doc_welcome_eng",
		Title:     "Welcome to Engineering Wiki",
		Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Welcome to the Engineering Wiki!"}]},{"type":"paragraph","content":[{"type":"text","text":"This is the collaborative home for all our software design specifications, API endpoints, and architectures. Use the '/' command to insert templates, status indicator widgets, and column layouts."}]}]}`,
		ProjectID: "proj_wiki",
		TeamID:    "team_eng",
		ParentID:  nil,
		CreatedAt: now,
		UpdatedAt: now,
	}
	r.documents["doc_guides_eng"] = &domain.Document{
		ID:        "doc_guides_eng",
		Title:     "Developer Style Guides",
		Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Coding Guidelines"}]},{"type":"paragraph","content":[{"type":"text","text":"Please follow clean architecture principles, write Go code that compiles cleanly, and ensure frontend layouts follow modern responsive design patterns."}]}]}`,
		ProjectID: "proj_wiki",
		TeamID:    "team_eng",
		ParentID:  nil,
		CreatedAt: now.Add(-time.Hour * 2),
		UpdatedAt: now,
	}

	// Seed Product Roadmap
	r.documents["doc_welcome_roadmap"] = &domain.Document{
		ID:        "doc_welcome_roadmap",
		Title:     "Product Roadmap Overview",
		Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Product Roadmap Q3/Q4"}]},{"type":"paragraph","content":[{"type":"text","text":"Below is our roadmap schedule mapping out critical features, database models, and target deployments."}]}]}`,
		ProjectID: "proj_roadmap",
		TeamID:    "team_eng",
		ParentID:  nil,
		CreatedAt: now,
		UpdatedAt: now,
	}

	// Seed Marketing Campaign
	r.documents["doc_welcome_mkt"] = &domain.Document{
		ID:        "doc_welcome_mkt",
		Title:     "Summer Launch 2026",
		Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"Summer Launch Campaign Kickoff"}]},{"type":"paragraph","content":[{"type":"text","text":"Review our key assets, marketing target audiences, and press releases for the upcoming launch event."}]}]}`,
		ProjectID: "proj_campaign",
		TeamID:    "team_mkt",
		ParentID:  nil,
		CreatedAt: now,
		UpdatedAt: now,
	}
}

func (r *InMemoryDocumentRepository) GetByID(ctx context.Context, id string) (*domain.Document, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	doc, exists := r.documents[id]
	if !exists {
		// Auto-generate root pages for team or project on-demand
		if strings.HasPrefix(id, "team_") || id == "team-1" || id == "team_eng" || id == "team_mkt" || id == "team_arkloud" {
			title := "Team Space Home"
			if id == "team-1" {
				title = "Mock Workspace"
			} else if id == "team_eng" {
				title = "Engineering Workspace"
			} else if id == "team_mkt" {
				title = "Marketing Workspace"
			} else if id == "team_arkloud" {
				title = "Arkloud Workspace"
			}
			newDoc := &domain.Document{
				ID:        id,
				Title:     title,
				Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"` + title + `"}]}]}`,
				ProjectID: "",
				TeamID:    id,
				CreatedAt: time.Now(),
				UpdatedAt: time.Now(),
			}
			r.documents[id] = newDoc
			docCopy := *newDoc
			return &docCopy, nil
		}

		if strings.HasPrefix(id, "proj_") || id == "proj-1" || id == "proj_wiki" || id == "proj_roadmap" || id == "proj_campaign" || id == "proj_kollab_test" {
			title := "Project Space Home"
			if id == "proj-1" {
				title = "Design Project"
			} else if id == "proj_wiki" {
				title = "Engineering Wiki"
			} else if id == "proj_roadmap" {
				title = "Product Roadmap"
			} else if id == "proj_campaign" {
				title = "Summer Launch 2026"
			} else if id == "proj_kollab_test" {
				title = "Kollab Test"
			}
			newDoc := &domain.Document{
				ID:        id,
				Title:     title,
				Content:   `{"type":"doc","content":[{"type":"heading","attrs":{"level":1},"content":[{"type":"text","text":"` + title + `"}]}]}`,
				ProjectID: id,
				TeamID:    "",
				CreatedAt: time.Now(),
				UpdatedAt: time.Now(),
			}
			if id == "proj_wiki" || id == "proj_roadmap" {
				newDoc.TeamID = "team_eng"
			} else if id == "proj_campaign" {
				newDoc.TeamID = "team_mkt"
			} else if id == "proj_kollab_test" {
				newDoc.TeamID = "team_arkloud"
			} else if id == "proj-1" {
				newDoc.TeamID = "team-1"
			}
			r.documents[id] = newDoc
			docCopy := *newDoc
			return &docCopy, nil
		}

		return nil, errors.New("document not found")
	}
	docCopy := *doc
	return &docCopy, nil
}

func (r *InMemoryDocumentRepository) GetByIDOrSlug(ctx context.Context, idOrSlug string) (*domain.Document, string, error) {
	r.mu.Lock()

	// 1. Try to find by exact ID match
	if doc, exists := r.documents[idOrSlug]; exists {
		r.mu.Unlock()
		return doc, "", nil
	}

	// 2. Try to find by current slug match
	for _, doc := range r.documents {
		if doc.Slug != "" && doc.Slug == idOrSlug {
			r.mu.Unlock()
			return doc, "", nil
		}
	}
	r.mu.Unlock()

	// 3. Fallback to GetByID to trigger auto-generation for in-memory repo
	doc, err := r.GetByID(ctx, idOrSlug)
	if err == nil && doc != nil {
		return doc, "", nil
	}

	return nil, "", errors.New("document not found by id or slug")
}

func (r *InMemoryDocumentRepository) GetByProjectID(ctx context.Context, projectId string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	for _, doc := range r.documents {
		if doc.ProjectID == projectId && doc.DeletedAt == nil {
			docCopy := *doc
			list = append(list, &docCopy)
		}
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) GetByTeamID(ctx context.Context, teamId string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	for _, doc := range r.documents {
		if doc.TeamID == teamId && doc.ProjectID == "" && doc.DeletedAt == nil {
			docCopy := *doc
			list = append(list, &docCopy)
		}
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) GetDescendants(ctx context.Context, documentID string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	children := make(map[string][]*domain.Document)
	for _, document := range r.documents {
		if document.DeletedAt != nil || document.ParentID == nil {
			continue
		}
		children[*document.ParentID] = append(children[*document.ParentID], document)
	}

	var descendants []*domain.Document
	var visit func(string)
	visit = func(parentID string) {
		for _, child := range children[parentID] {
			copy := *child
			descendants = append(descendants, &copy)
			visit(child.ID)
		}
	}
	visit(documentID)
	return descendants, nil
}

func (r *InMemoryDocumentRepository) Create(ctx context.Context, doc *domain.Document) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if _, exists := r.documents[doc.ID]; exists {
		return errors.New("document already exists")
	}

	if doc.TeamID == "" && doc.ProjectID != "" {
		if doc.ProjectID == "proj_wiki" || doc.ProjectID == "proj_roadmap" {
			doc.TeamID = "team_eng"
		} else if doc.ProjectID == "proj_campaign" {
			doc.TeamID = "team_mkt"
		} else if doc.ProjectID == "proj_kollab_test" {
			doc.TeamID = "team_arkloud"
		} else if doc.ProjectID == "proj-1" {
			doc.TeamID = "team-1"
		}
	}

	r.documents[doc.ID] = doc
	return nil
}

func (r *InMemoryDocumentRepository) Update(ctx context.Context, doc *domain.Document) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	existing, exists := r.documents[doc.ID]
	if !exists {
		return errors.New("document not found")
	}

	existing.Title = doc.Title
	existing.Slug = doc.Slug
	existing.Content = doc.Content
	existing.ProjectID = doc.ProjectID
	existing.TeamID = doc.TeamID
	existing.ParentID = doc.ParentID
	existing.DeletedAt = doc.DeletedAt
	existing.UpdatedByID = doc.UpdatedByID
	existing.UpdatedAt = time.Now()

	return nil
}

func (r *InMemoryDocumentRepository) Delete(ctx context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if _, exists := r.documents[id]; !exists {
		return errors.New("document not found")
	}

	now := time.Now()
	deletedIDs := make(map[string]bool)

	var markDeleted func(string)
	markDeleted = func(parentID string) {
		if doc, ok := r.documents[parentID]; ok {
			doc.DeletedAt = &now
			deletedIDs[parentID] = true
		}
		for _, doc := range r.documents {
			if doc.ParentID != nil && *doc.ParentID == parentID {
				markDeleted(doc.ID)
			}
		}
	}
	markDeleted(id)

	// Clean up favorites
	newFavs := make([]InMemoryFavorite, 0)
	for _, fav := range r.favorites {
		if !deletedIDs[fav.DocumentID] {
			newFavs = append(newFavs, fav)
		}
	}
	r.favorites = newFavs

	return nil
}

func (r *InMemoryDocumentRepository) GetTrashByProjectID(ctx context.Context, projectId string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	for _, doc := range r.documents {
		if doc.ProjectID == projectId && doc.DeletedAt != nil {
			docCopy := *doc
			list = append(list, &docCopy)
		}
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) GetTrashByTeamID(ctx context.Context, teamId string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	for _, doc := range r.documents {
		if doc.TeamID == teamId && doc.ProjectID == "" && doc.DeletedAt != nil {
			docCopy := *doc
			list = append(list, &docCopy)
		}
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) Restore(ctx context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	doc, exists := r.documents[id]
	if !exists {
		return errors.New("document not found")
	}
	doc.DeletedAt = nil
	doc.UpdatedAt = time.Now()
	return nil
}

func (r *InMemoryDocumentRepository) DeletePermanently(ctx context.Context, id string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if _, exists := r.documents[id]; !exists {
		return errors.New("document not found")
	}

	deletedIDs := make(map[string]bool)

	var deleteRec func(string)
	deleteRec = func(parentID string) {
		delete(r.documents, parentID)
		deletedIDs[parentID] = true
		for _, doc := range r.documents {
			if doc.ParentID != nil && *doc.ParentID == parentID {
				deleteRec(doc.ID)
			}
		}
	}
	deleteRec(id)

	// Clean up favorites
	newFavs := make([]InMemoryFavorite, 0)
	for _, fav := range r.favorites {
		if !deletedIDs[fav.DocumentID] {
			newFavs = append(newFavs, fav)
		}
	}
	r.favorites = newFavs

	return nil
}

func (r *InMemoryDocumentRepository) SaveVersion(ctx context.Context, version *domain.DocumentVersion) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	r.versions[version.ID] = version
	return nil
}

func (r *InMemoryDocumentRepository) UpdateVersion(ctx context.Context, version *domain.DocumentVersion) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	r.versions[version.ID] = version
	return nil
}

func (r *InMemoryDocumentRepository) GetVersions(ctx context.Context, docID string) ([]*domain.DocumentVersion, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.DocumentVersion
	for _, v := range r.versions {
		if v.DocumentID == docID {
			vCopy := *v
			list = append(list, &vCopy)
		}
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].VersionNumber > list[j].VersionNumber
	})

	return list, nil
}

func (r *InMemoryDocumentRepository) GetVersionByID(ctx context.Context, versionID string) (*domain.DocumentVersion, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	v, exists := r.versions[versionID]
	if !exists {
		return nil, errors.New("version not found")
	}
	vCopy := *v
	return &vCopy, nil
}

func (r *InMemoryDocumentRepository) GetLatestVersion(ctx context.Context, docID string) (*domain.DocumentVersion, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var latest *domain.DocumentVersion
	for _, v := range r.versions {
		if v.DocumentID == docID {
			if latest == nil || v.VersionNumber > latest.VersionNumber {
				latest = v
			}
		}
	}

	if latest == nil {
		return nil, nil
	}

	vCopy := *latest
	return &vCopy, nil
}

func (r *InMemoryDocumentRepository) UpdateEmbedding(ctx context.Context, docID, content string, embedding []float32) error {
	return nil
}

func (r *InMemoryDocumentRepository) Search(ctx context.Context, query string, projectId string, embedding []float32) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	pattern := strings.ToLower(query)
	isAll := projectId == "" || projectId == "all" || projectId == "*"
	isTeam := !isAll && (strings.HasPrefix(projectId, "team_") || strings.HasPrefix(projectId, "team-"))
	for _, doc := range r.documents {
		matchScope := false
		if isAll {
			matchScope = true
		} else if isTeam {
			matchScope = doc.TeamID == projectId
		} else {
			matchScope = doc.ProjectID == projectId
		}
		if matchScope && doc.DeletedAt == nil {
			if pattern == "" || strings.Contains(strings.ToLower(doc.Title), pattern) || strings.Contains(strings.ToLower(doc.Content), pattern) {
				docCopy := *doc
				list = append(list, &docCopy)
			}
		}
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) RecordView(ctx context.Context, id string, documentID string, userID string, viewedAt time.Time) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	r.views = append(r.views, InMemoryView{
		ID:         id,
		DocumentID: documentID,
		UserID:     userID,
		ViewedAt:   viewedAt,
	})
	return nil
}

func (r *InMemoryDocumentRepository) GetAnalytics(ctx context.Context, documentID string) (*domain.DocumentAnalytics, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	now := time.Now()
	todayMidnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())

	history := make([]domain.AnalyticsDataPoint, 7)
	for i := 0; i < 7; i++ {
		d := todayMidnight.AddDate(0, 0, -6+i)
		history[i] = domain.AnalyticsDataPoint{
			Date:           d.Format("2006-01-02"),
			Views:          0,
			UniqueVisitors: 0,
		}
	}

	viewsThisWeek := 0
	viewsPrevWeek := 0
	uniqueVisitorsThisWeek := make(map[string]bool)

	for _, v := range r.views {
		if v.DocumentID != documentID {
			continue
		}

		diff := now.Sub(v.ViewedAt)
		if diff >= 0 && diff <= 7*24*time.Hour {
			viewsThisWeek++
			uniqueVisitorsThisWeek[v.UserID] = true

			for i := 0; i < 7; i++ {
				vDay := v.ViewedAt.Format("2006-01-02")
				if vDay == history[i].Date {
					history[i].Views++
				}
			}
		} else if diff > 7*24*time.Hour && diff <= 14*24*time.Hour {
			viewsPrevWeek++
		}
	}

	for i := 0; i < 7; i++ {
		dayUsers := make(map[string]bool)
		for _, v := range r.views {
			if v.DocumentID == documentID && v.ViewedAt.Format("2006-01-02") == history[i].Date {
				dayUsers[v.UserID] = true
			}
		}
		history[i].UniqueVisitors = len(dayUsers)
	}

	var trendPercentage float64
	if viewsPrevWeek == 0 {
		if viewsThisWeek > 0 {
			trendPercentage = 100.0
		} else {
			trendPercentage = 0.0
		}
	} else {
		trendPercentage = float64(viewsThisWeek-viewsPrevWeek) / float64(viewsPrevWeek) * 100.0
	}

	return &domain.DocumentAnalytics{
		TotalViews:      viewsThisWeek,
		TotalVisitors:   len(uniqueVisitorsThisWeek),
		TrendPercentage: trendPercentage,
		History:         history,
	}, nil
}

func (r *InMemoryDocumentRepository) AddFavorite(ctx context.Context, userID string, documentID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, fav := range r.favorites {
		if fav.UserID == userID && fav.DocumentID == documentID {
			return nil
		}
	}

	r.favorites = append(r.favorites, InMemoryFavorite{
		UserID:     userID,
		DocumentID: documentID,
		CreatedAt:  time.Now(),
	})
	return nil
}

func (r *InMemoryDocumentRepository) RemoveFavorite(ctx context.Context, userID string, documentID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	newFavs := make([]InMemoryFavorite, 0)
	for _, fav := range r.favorites {
		if fav.UserID == userID && fav.DocumentID == documentID {
			continue
		}
		newFavs = append(newFavs, fav)
	}
	r.favorites = newFavs
	return nil
}

func (r *InMemoryDocumentRepository) IsFavorite(ctx context.Context, userID string, documentID string) (bool, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, fav := range r.favorites {
		if fav.UserID == userID && fav.DocumentID == documentID {
			return true, nil
		}
	}
	return false, nil
}

func (r *InMemoryDocumentRepository) AddWatch(ctx context.Context, userID string, documentID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	for _, watch := range r.watches {
		if watch.UserID == userID && watch.DocumentID == documentID {
			return nil
		}
	}
	r.watches = append(r.watches, InMemoryDocumentWatch{UserID: userID, DocumentID: documentID, CreatedAt: time.Now()})
	return nil
}

func (r *InMemoryDocumentRepository) RemoveWatch(ctx context.Context, userID string, documentID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	remaining := r.watches[:0]
	for _, watch := range r.watches {
		if watch.UserID != userID || watch.DocumentID != documentID {
			remaining = append(remaining, watch)
		}
	}
	r.watches = remaining
	return nil
}

func (r *InMemoryDocumentRepository) IsWatching(ctx context.Context, userID string, documentID string) (bool, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	for _, watch := range r.watches {
		if watch.UserID == userID && watch.DocumentID == documentID {
			return true, nil
		}
	}
	return false, nil
}

func (r *InMemoryDocumentRepository) ListWatchers(ctx context.Context, documentID string) ([]string, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	watchers := make([]string, 0)
	for _, watch := range r.watches {
		if watch.DocumentID == documentID {
			watchers = append(watchers, watch.UserID)
		}
	}
	return watchers, nil
}

func (r *InMemoryDocumentRepository) CreateNotification(ctx context.Context, notification *domain.DocumentNotification) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if notification.EventType == "document_updated" {
		for i, n := range r.notifications {
			if !n.IsRead && n.EventType == notification.EventType && n.UserID == notification.UserID && n.ActorID == notification.ActorID && n.DocumentID == notification.DocumentID && n.CreatedAt.After(notification.CreatedAt.Add(-5*time.Minute)) {
				r.notifications = append(r.notifications[:i], r.notifications[i+1:]...)
				break
			}
		}
	}
	copy := *notification
	r.notifications = append(r.notifications, &copy)
	return nil
}

func (r *InMemoryDocumentRepository) ListNotifications(ctx context.Context, userID string) ([]*domain.DocumentNotification, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	result := make([]*domain.DocumentNotification, 0)
	for index := len(r.notifications) - 1; index >= 0; index-- {
		notification := r.notifications[index]
		if notification.UserID == userID {
			copy := *notification
			result = append(result, &copy)
		}
	}
	return result, nil
}

func (r *InMemoryDocumentRepository) MarkNotificationRead(ctx context.Context, userID string, notificationID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, notification := range r.notifications {
		if notification.ID == notificationID && notification.UserID == userID {
			notification.IsRead = true
			return nil
		}
	}
	return errors.New("notification not found")
}

func (r *InMemoryDocumentRepository) GetReview(ctx context.Context, documentID string) (*domain.DocumentReview, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if _, exists := r.documents[documentID]; !exists {
		return nil, errors.New("document not found")
	}
	review, exists := r.reviews[documentID]
	if !exists {
		return &domain.DocumentReview{DocumentID: documentID, Status: "draft"}, nil
	}
	copy := *review
	return &copy, nil
}

func (r *InMemoryDocumentRepository) SaveReview(ctx context.Context, review *domain.DocumentReview) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.documents[review.DocumentID]; !exists {
		return errors.New("document not found")
	}
	copy := *review
	r.reviews[review.DocumentID] = &copy
	return nil
}

func (r *InMemoryDocumentRepository) GetPublication(ctx context.Context, documentID string) (*domain.DocumentPublication, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	publication, exists := r.publications[documentID]
	if !exists {
		return nil, nil
	}
	copy := *publication
	return &copy, nil
}

func (r *InMemoryDocumentRepository) SavePublication(ctx context.Context, publication *domain.DocumentPublication) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.documents[publication.DocumentID]; !exists {
		return errors.New("document not found")
	}
	if _, exists := r.versions[publication.VersionID]; !exists {
		return errors.New("version not found")
	}
	copy := *publication
	r.publications[publication.DocumentID] = &copy
	return nil
}

func confluenceImportKey(archiveSHA256, sourcePath, teamID, projectID string) string {
	return strings.Join([]string{archiveSHA256, sourcePath, teamID, projectID}, "\x00")
}

func (r *InMemoryDocumentRepository) FindConfluenceImport(ctx context.Context, archiveSHA256, sourcePath, teamID, projectID string) (*domain.ConfluenceImportRecord, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	record, exists := r.imports[confluenceImportKey(archiveSHA256, sourcePath, teamID, projectID)]
	if !exists {
		return nil, nil
	}
	copy := *record
	return &copy, nil
}

func (r *InMemoryDocumentRepository) RecordConfluenceImport(ctx context.Context, record *domain.ConfluenceImportRecord) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.documents[record.DocumentID]; !exists {
		return errors.New("document not found")
	}
	key := confluenceImportKey(record.ArchiveSHA256, record.SourcePath, record.TeamID, record.ProjectID)
	if _, exists := r.imports[key]; exists {
		return nil
	}
	copy := *record
	r.imports[key] = &copy
	return nil
}

func (r *InMemoryDocumentRepository) GetFavorites(ctx context.Context, userID string) ([]*domain.Favorite, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	list := make([]*domain.Favorite, 0)
	for _, fav := range r.favorites {
		if fav.UserID != userID {
			continue
		}

		doc, exists := r.documents[fav.DocumentID]
		if !exists {
			continue
		}

		spaceType := "personal"
		spaceName := "Personal Space"
		if doc.ProjectID != "" {
			spaceType = "project"
			spaceName = doc.ProjectID
		} else if doc.TeamID != "" && !strings.HasPrefix(doc.TeamID, "personal_") {
			spaceType = "team"
			spaceName = doc.TeamID
		}

		// Find last accessed date
		var lastAccessed time.Time
		for _, v := range r.views {
			if v.DocumentID == fav.DocumentID && v.UserID == userID {
				if v.ViewedAt.After(lastAccessed) {
					lastAccessed = v.ViewedAt
				}
			}
		}
		if lastAccessed.IsZero() {
			lastAccessed = doc.UpdatedAt
		}

		list = append(list, &domain.Favorite{
			UserID:         userID,
			DocumentID:     fav.DocumentID,
			Title:          doc.Title,
			SpaceType:      spaceType,
			SpaceName:      spaceName,
			TeamID:         doc.TeamID,
			ProjectID:      doc.ProjectID,
			LastAccessedAt: lastAccessed,
			CreatedAt:      fav.CreatedAt,
		})
	}
	return list, nil
}

func (r *InMemoryDocumentRepository) GetRecent(ctx context.Context, userID string, filterType string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	views := map[string]time.Time{}
	for _, v := range r.views {
		if v.UserID == userID && v.ViewedAt.After(views[v.DocumentID]) {
			views[v.DocumentID] = v.ViewedAt
		}
	}
	list := []*domain.Document{}
	for _, d := range r.documents {
		if d.DeletedAt != nil {
			continue
		}
		var at time.Time
		kind := "edit"
		if filterType != "views" {
			if d.UpdatedByID == userID {
				at = d.UpdatedAt
			} else if d.CreatedByID == userID {
				at = d.CreatedAt
			}
		}
		if t := views[d.ID]; filterType != "edits" && t.After(at) {
			at = t
			kind = "view"
		}
		if at.IsZero() {
			continue
		}
		doc := *d
		doc.LastActivityAt = &at
		doc.ActivityKind = kind
		doc.Content = ""
		list = append(list, &doc)
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].LastActivityAt.Equal(*list[j].LastActivityAt) {
			return list[i].ID < list[j].ID
		}
		return list[i].LastActivityAt.After(*list[j].LastActivityAt)
	})
	return list[:min(50, len(list))], nil
}

func (r *InMemoryDocumentRepository) GetDocumentsWithMention(ctx context.Context, username string) ([]*domain.Document, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var list []*domain.Document
	mentionMarker := `"type":"mention"`
	usernameMarker := `"username":"` + username + `"`

	for _, doc := range r.documents {
		if doc.DeletedAt == nil &&
			strings.Contains(doc.Content, mentionMarker) &&
			strings.Contains(doc.Content, usernameMarker) {
			docCopy := *doc
			list = append(list, &docCopy)
		}
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].UpdatedAt.After(list[j].UpdatedAt)
	})

	return list, nil
}

func (r *InMemoryDocumentRepository) ReplaceProperties(ctx context.Context, documentID string, properties []domain.DocumentProperty) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.documents[documentID]; !exists {
		return errors.New("document not found")
	}
	copyOfProperties := make([]domain.DocumentProperty, len(properties))
	copy(copyOfProperties, properties)
	r.properties[documentID] = copyOfProperties
	return nil
}

func (r *InMemoryDocumentRepository) ListProperties(ctx context.Context, projectID string, teamID string, key string) ([]domain.DocumentProperty, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	properties := []domain.DocumentProperty{}
	for documentID, values := range r.properties {
		document, exists := r.documents[documentID]
		if !exists || document.DeletedAt != nil || (projectID != "" && document.ProjectID != projectID) || (teamID != "" && document.TeamID != teamID) {
			continue
		}
		for _, property := range values {
			if key != "" && property.Key != key {
				continue
			}
			property.Title = document.Title
			property.ProjectID = document.ProjectID
			property.TeamID = document.TeamID
			properties = append(properties, property)
		}
	}
	return properties, nil
}
