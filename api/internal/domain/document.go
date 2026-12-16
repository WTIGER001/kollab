package domain

import (
	"context"
	"time"
)

type Checkpoint struct {
	ID            string `json:"id"`
	ChangeSummary string `json:"changeSummary"`
}

type Document struct {
	ParentTitle      string      `json:"parentTitle,omitempty"`
	PublishedVersion int         `json:"publishedVersion,omitempty"`
	Checkpoint       *Checkpoint `json:"checkpoint,omitempty"`
	LastActivityAt   *time.Time  `json:"lastActivityAt,omitempty"`
	ActivityKind     string      `json:"activityKind,omitempty"`
	ID               string      `json:"id"`
	Title            string      `json:"title"`
	Slug             string      `json:"slug"`
	Content          string      `json:"content"` // JSON string representation of Tiptap content
	ProjectID        string      `json:"projectId"`
	TeamID           string      `json:"teamId"`
	ParentID         *string     `json:"parentId"`
	CreatedAt        time.Time   `json:"createdAt"`
	UpdatedAt        time.Time   `json:"updatedAt"`
	CreatedBy        string      `json:"createdBy"`   // display name or username
	UpdatedBy        string      `json:"updatedBy"`   // display name or username
	CreatedByID      string      `json:"createdById"` // user ID
	UpdatedByID      string      `json:"updatedById"` // user ID
	DeletedAt        *time.Time  `json:"deletedAt,omitempty"`
}

type DocumentVersion struct {
	ID            string    `json:"id"`
	DocumentID    string    `json:"documentId"`
	Content       string    `json:"content"`
	VersionNumber int       `json:"versionNumber"`
	CreatedBy     *string   `json:"createdBy"`
	ChangeSummary *string   `json:"changeSummary"`
	CreatedAt     time.Time `json:"createdAt"`
}

// DocumentProperty is a typed, indexed value projected from a page-properties
// macro. The source of truth remains the collaborative document JSON.
type DocumentProperty struct {
	DocumentID string    `json:"documentId"`
	Title      string    `json:"title,omitempty"`
	ProjectID  string    `json:"projectId,omitempty"`
	TeamID     string    `json:"teamId,omitempty"`
	Key        string    `json:"key"`
	Value      string    `json:"value"`
	ValueType  string    `json:"valueType"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

type Favorite struct {
	UserID         string    `json:"userId"`
	DocumentID     string    `json:"documentId"`
	Title          string    `json:"title"`
	SpaceType      string    `json:"spaceType"` // "team" | "project" | "personal"
	SpaceName      string    `json:"spaceName"` // name of team or project
	TeamID         string    `json:"teamId"`
	ProjectID      string    `json:"projectId"`
	LastAccessedAt time.Time `json:"lastAccessedAt"`
	CreatedAt      time.Time `json:"createdAt"`
}

// DocumentWatch records an explicit subscription to changes on one page.
// Container-level inheritance and notification delivery are intentionally
// separate concerns so a page subscription remains cheap to query.
type DocumentWatch struct {
	UserID     string    `json:"userId"`
	DocumentID string    `json:"documentId"`
	CreatedAt  time.Time `json:"createdAt"`
}

// DocumentReview is independent from document JSON so review state can be
// queried and made stale without rewriting collaborative content.
type DocumentReview struct {
	DocumentID   string     `json:"documentId"`
	Status       string     `json:"status"`
	NextReviewAt *time.Time `json:"nextReviewAt,omitempty"`
	UpdatedByID  string     `json:"updatedById,omitempty"`
	UpdatedAt    time.Time  `json:"updatedAt"`
}

// DocumentPublication points to the immutable version readers may use as the
// approved published representation while authors continue editing the draft.
type DocumentPublication struct {
	DocumentID  string    `json:"documentId"`
	VersionID   string    `json:"versionId"`
	PublishedBy string    `json:"publishedBy"`
	PublishedAt time.Time `json:"publishedAt"`
}

// DocumentNotification is an in-app event generated for a user watching a page.
type DocumentNotification struct {
	ID            string    `json:"id"`
	UserID        string    `json:"userId"`
	ActorID       string    `json:"actorId"`
	DocumentID    string    `json:"documentId"`
	DocumentTitle string    `json:"documentTitle"`
	EventType     string    `json:"eventType"`
	IsRead        bool      `json:"isRead"`
	CreatedAt     time.Time `json:"createdAt"`
}

// ConfluenceImportRecord maps a page inside one archive to the durable target
// document it created. It makes retries safe without relying on page titles.
type ConfluenceImportRecord struct {
	ArchiveSHA256 string    `json:"archiveSha256"`
	SourcePath    string    `json:"sourcePath"`
	TeamID        string    `json:"teamId"`
	ProjectID     string    `json:"projectId"`
	DocumentID    string    `json:"documentId"`
	CreatedAt     time.Time `json:"createdAt"`
}

// DocumentWrite runs against an isolated document, its versions and derived indexes.
type DocumentWrite func(DocumentRepository, TaskRepository) error

type DocumentRepository interface {
	WithDocumentWrite(context.Context, string, TaskRepository, DocumentWrite) error
	GetByID(ctx context.Context, id string) (*Document, error)
	GetByIDOrSlug(ctx context.Context, idOrSlug string) (*Document, string, error) // Returns doc, requested_slug (if alias), err
	GetByProjectID(ctx context.Context, projectId string) ([]*Document, error)
	GetByTeamID(ctx context.Context, teamId string) ([]*Document, error)
	// GetDescendants returns every non-deleted child below a page, irrespective of
	// the project or team the child currently belongs to. It is used when moving
	// a tree between spaces.
	GetDescendants(ctx context.Context, documentID string) ([]*Document, error)
	Create(ctx context.Context, doc *Document) error
	Update(ctx context.Context, doc *Document) error
	Delete(ctx context.Context, id string) error

	// Trash & Permanent Deletion
	GetTrashByProjectID(ctx context.Context, projectId string) ([]*Document, error)
	GetTrashByTeamID(ctx context.Context, teamId string) ([]*Document, error)
	Restore(ctx context.Context, id string) error
	DeletePermanently(ctx context.Context, id string) error

	// Versioning
	SaveVersion(ctx context.Context, version *DocumentVersion) error
	UpdateVersion(ctx context.Context, version *DocumentVersion) error
	GetVersions(ctx context.Context, docID string) ([]*DocumentVersion, error)
	GetVersionByID(ctx context.Context, versionID string) (*DocumentVersion, error)
	GetLatestVersion(ctx context.Context, docID string) (*DocumentVersion, error)

	// Search
	Search(ctx context.Context, query string, projectId string, embedding []float32) ([]*Document, error)
	UpdateEmbedding(ctx context.Context, docID, content string, embedding []float32) error

	// Analytics
	RecordView(ctx context.Context, id string, documentID string, userID string, viewedAt time.Time) error
	GetAnalytics(ctx context.Context, documentID string) (*DocumentAnalytics, error)
	GetRecent(ctx context.Context, userID string, filterType string) ([]*Document, error)

	// Favorites
	AddFavorite(ctx context.Context, userID string, documentID string) error
	RemoveFavorite(ctx context.Context, userID string, documentID string) error
	GetFavorites(ctx context.Context, userID string) ([]*Favorite, error)
	IsFavorite(ctx context.Context, userID string, documentID string) (bool, error)
	GetDocumentsWithMention(ctx context.Context, username string) ([]*Document, error)

	// Watches
	AddWatch(ctx context.Context, userID string, documentID string) error
	RemoveWatch(ctx context.Context, userID string, documentID string) error
	IsWatching(ctx context.Context, userID string, documentID string) (bool, error)
	ListWatchers(ctx context.Context, documentID string) ([]string, error)
	CreateNotification(ctx context.Context, notification *DocumentNotification) error
	ListNotifications(ctx context.Context, userID string) ([]*DocumentNotification, error)
	MarkNotificationRead(ctx context.Context, userID string, notificationID string) error

	// Content lifecycle
	GetReview(ctx context.Context, documentID string) (*DocumentReview, error)
	SaveReview(ctx context.Context, review *DocumentReview) error
	GetPublication(ctx context.Context, documentID string) (*DocumentPublication, error)
	SavePublication(ctx context.Context, publication *DocumentPublication) error

	// Confluence migration idempotency
	FindConfluenceImport(ctx context.Context, archiveSHA256, sourcePath, teamID, projectID string) (*ConfluenceImportRecord, error)
	RecordConfluenceImport(ctx context.Context, record *ConfluenceImportRecord) error

	// Structured knowledge projection
	ReplaceProperties(ctx context.Context, documentID string, properties []DocumentProperty) error
	ListProperties(ctx context.Context, projectID string, teamID string, key string) ([]DocumentProperty, error)
}

type DocumentService interface {
	GetDocument(ctx context.Context, idOrSlug string) (*Document, string, error)
	ListDocumentsByProject(ctx context.Context, projectId string) ([]*Document, error)
	ListDocumentsByTeam(ctx context.Context, teamId string) ([]*Document, error)
	CreateDocument(ctx context.Context, title string, slug string, projectId string, teamId string, parentId *string, userID string, content *string) (*Document, error)
	UpdateDocument(ctx context.Context, id string, title string, slug string, content string, userID string, changeSummary string) (*Document, error)
	MoveDocument(ctx context.Context, id string, parentID *string, projectID string, teamID string) (*Document, error)
	DeleteDocument(ctx context.Context, id string) error
	ListRecentDocuments(ctx context.Context, userID string, filterType string) ([]*Document, error)

	// Trash & Permanent Deletion
	ListTrashByProject(ctx context.Context, projectId string) ([]*Document, error)
	ListTrashByTeam(ctx context.Context, teamId string) ([]*Document, error)
	RestoreDocument(ctx context.Context, id string) (*Document, error)
	DeleteDocumentPermanently(ctx context.Context, id string) error

	// Versioning
	GetDocumentVersions(ctx context.Context, docID string) ([]*DocumentVersion, error)
	GetDocumentVersion(ctx context.Context, versionID string) (*DocumentVersion, error)
	GetPublishedDocument(ctx context.Context, documentID string) (*Document, *DocumentPublication, error)
	PublishDocument(ctx context.Context, documentID string, userID string) (*DocumentPublication, error)
	AudienceDocument(ctx context.Context, documentID string) (*Document, bool, error)
	AudienceProperties(ctx context.Context, documentID string, sample DocumentProperty) ([]DocumentProperty, bool, error)
	InlineReviewedExcerpts(ctx context.Context, content string) (string, error)
	ForReader(ctx context.Context, doc *Document, query string) (*Document, error)
	RestoreDocumentVersion(ctx context.Context, docID string, versionID string, userID string) (*Document, error)
	CreateManualMilestone(ctx context.Context, docID string, summary string, userID string) (*DocumentVersion, error)
	GenerateSummary(ctx context.Context, title string, oldContent string, newContent string) (string, error)

	// Search
	SearchDocuments(ctx context.Context, query string, projectId string, mode string) ([]*Document, error)

	// Analytics
	RecordView(ctx context.Context, documentID string, userID string) error
	GetAnalytics(ctx context.Context, documentID string) (*DocumentAnalytics, error)

	// Favorites
	AddFavorite(ctx context.Context, userID string, documentID string) error
	RemoveFavorite(ctx context.Context, userID string, documentID string) error
	ListFavorites(ctx context.Context, userID string) ([]*Favorite, error)
	IsFavorite(ctx context.Context, userID string, documentID string) (bool, error)
	GetTasksByAssignee(ctx context.Context, username string) ([]*Task, error)
	GetDocumentsWithMention(ctx context.Context, username string) ([]*Document, error)
	AddWatch(ctx context.Context, userID string, documentID string) error
	RemoveWatch(ctx context.Context, userID string, documentID string) error
	IsWatching(ctx context.Context, userID string, documentID string) (bool, error)
	ListNotifications(ctx context.Context, userID string) ([]*DocumentNotification, error)
	MarkNotificationRead(ctx context.Context, userID string, notificationID string) error
	GetDocumentReview(ctx context.Context, documentID string) (*DocumentReview, error)
	UpdateDocumentReview(ctx context.Context, documentID string, status string, nextReviewAt *time.Time, userID string) (*DocumentReview, error)
	FindConfluenceImport(ctx context.Context, archiveSHA256, sourcePath, teamID, projectID string) (*ConfluenceImportRecord, error)
	RecordConfluenceImport(ctx context.Context, record *ConfluenceImportRecord) error
	ListDocumentProperties(ctx context.Context, projectID string, teamID string, key string) ([]DocumentProperty, error)
}

type AnalyticsDataPoint struct {
	Date           string `json:"date"`
	Views          int    `json:"views"`
	UniqueVisitors int    `json:"uniqueVisitors"`
}

type DocumentAnalytics struct {
	TotalViews      int                  `json:"totalViews"`
	TotalVisitors   int                  `json:"totalVisitors"`
	TrendPercentage float64              `json:"trendPercentage"`
	History         []AnalyticsDataPoint `json:"history"`
}
