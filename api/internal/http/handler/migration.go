package handler

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"
	"kollab/api/internal/domain"
	"kollab/api/internal/http/middleware"
	"kollab/api/internal/migration"
)

type MigrationHandler struct {
	documents         *DocumentHandler
	importer          *migration.ConfluenceImporter
	documentService   domain.DocumentService
	attachmentService domain.AttachmentService
}

func NewMigrationHandler(importer *migration.ConfluenceImporter, documentService domain.DocumentService, attachmentServices ...domain.AttachmentService) *MigrationHandler {
	var attachmentService domain.AttachmentService
	if len(attachmentServices) > 0 {
		attachmentService = attachmentServices[0]
	}
	return &MigrationHandler{
		importer:          importer,
		documentService:   documentService,
		attachmentService: attachmentService,
	}
}

func attachmentFiles(zipBytes []byte) (map[string][]*zip.File, error) {
	archive, err := zip.NewReader(bytes.NewReader(zipBytes), int64(len(zipBytes)))
	if err != nil {
		return nil, err
	}
	files := make(map[string][]*zip.File)
	for _, file := range archive.File {
		if file.FileInfo().IsDir() || !migration.ValidArchivePath(file.Name) || !strings.HasPrefix(strings.ToLower(file.Name), "attachments/") {
			continue
		}
		name := strings.ToLower(path.Base(file.Name))
		if name == "" || name == "." {
			continue
		}
		files[name] = append(files[name], file)
	}
	return files, nil
}

func readAttachmentFile(file *zip.File) ([]byte, error) {
	if file.UncompressedSize64 > 10<<20 {
		return nil, fmt.Errorf("attachment exceeds the 10 MiB import limit")
	}
	reader, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	data, err := io.ReadAll(io.LimitReader(reader, 10<<20+1))
	if err != nil {
		return nil, err
	}
	if len(data) > 10<<20 {
		return nil, fmt.Errorf("attachment exceeds the 10 MiB import limit")
	}
	return data, nil
}

func (h *MigrationHandler) ImportConfluenceSpace(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 51<<20)
	err := r.ParseMultipartForm(8 << 20) // 50MB max file size
	if err != nil {
		http.Error(w, "Failed to parse multipart form: "+err.Error(), http.StatusBadRequest)
		return
	}

	file, _, err := r.FormFile("backup")
	if err != nil {
		http.Error(w, "Form file 'backup' is required: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer file.Close()

	zipBytes, err := io.ReadAll(io.LimitReader(file, (50<<20)+1))
	if len(zipBytes) > 50<<20 {
		http.Error(w, "Archive exceeds 50 MiB", 413)
		return
	}
	if err != nil {
		http.Error(w, "Failed to read uploaded backup file: "+err.Error(), http.StatusInternalServerError)
		return
	}

	teamID := r.FormValue("teamId")
	projectID := r.FormValue("projectId")
	if teamID == "" && projectID == "" {
		http.Error(w, "A target teamId or projectId is required", http.StatusBadRequest)
		return
	}

	report, err := h.importer.Preflight(r.Context(), zipBytes)
	if err != nil {
		http.Error(w, "Confluence import failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	for _, issue := range report.Issues {
		if issue.Level == "error" {
			http.Error(w, "Confluence import preflight failed: "+issue.Message, http.StatusUnprocessableEntity)
			return
		}
	}
	if h.documentService == nil {
		http.Error(w, "Confluence import is not configured with a document service", http.StatusServiceUnavailable)
		return
	}

	userID, _ := middleware.GetUserID(r.Context())
	startedAt := time.Now()
	archiveDigest := sha256.Sum256(zipBytes)
	archiveSHA256 := hex.EncodeToString(archiveDigest[:])
	sourceSaved := false
	prior := r.FormValue("previous")
	previous := map[string]string{}
	if prior != "" && (h.documents == nil || h.documents.db == nil) {
		http.Error(w, "Previous imports require PostgreSQL", 409)
		return
	}
	if d := h.documents; d != nil && d.db != nil {
		if d.evaluator == nil || userID == "" {
			http.Error(w, "Restricted archive", 403)
			return
		}
		teamID, projectID, err = d.evaluator.ResolveDestination(r.Context(), userID, teamID, projectID, nil)
		if err != nil {
			http.Error(w, "Destination unavailable", 403)
			return
		}
		if prior != "" {
			var data []byte
			var base migration.PreflightReport
			err = d.db.QueryRow(r.Context(), `SELECT manifest FROM confluence_sources WHERE archive_sha256=$1 AND team_id=$2 AND project_id=$3 AND owner_id=$4`, prior, teamID, projectID, userID).Scan(&data)
			if err != nil || json.Unmarshal(data, &base) != nil || base.SpaceKey != report.SpaceKey {
				http.Error(w, "Previous archive unavailable in this destination", 409)
				return
			}
			for _, p := range base.Pages {
				if p.Fingerprint != "" {
					previous[p.SourcePath] = p.Fingerprint
				}
			}
		}
		manifest, _ := json.Marshal(report)
		_, err = d.db.Exec(r.Context(), `INSERT INTO confluence_sources(archive_sha256,team_id,project_id,owner_id,archive,manifest) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, archiveSHA256, teamID, projectID, userID, zipBytes, manifest)
		if err != nil {
			http.Error(w, "Could not retain the original archive. Import cancelled.", 500)
			return
		}
		sourceSaved = true
	}
	archiveAttachments, archiveErr := attachmentFiles(zipBytes)
	if archiveErr != nil {
		http.Error(w, "Confluence import failed: "+archiveErr.Error(), http.StatusUnprocessableEntity)
		return
	}

	// Document creation is intentionally sequential: if one page is rejected by
	// target-space authorization, the response identifies the exact source entry
	// and does not conceal partial progress behind a fabricated success count.
	batchID := ""
	if sourceSaved {
		batchID = uuid.NewString()
	}
	created := 0
	warnings := make([]string, 0)
	createdPages := make(map[string]string, len(report.Pages))
	for index, page := range report.Pages {
		existing, lookupErr := h.documentService.FindConfluenceImport(r.Context(), archiveSHA256, page.SourcePath, teamID, projectID)
		reuse := existing == nil && lookupErr == nil && prior != "" && prior != archiveSHA256 && page.Fingerprint != "" && previous[page.SourcePath] == page.Fingerprint
		if reuse {
			existing, lookupErr = h.documentService.FindConfluenceImport(r.Context(), prior, page.SourcePath, teamID, projectID)
			if existing == nil && lookupErr == nil {
				warnings = append(warnings, page.SourcePath+" has no prior target. Review separately.")
				continue
			}
		}
		if lookupErr != nil {
			warnings = append(warnings, fmt.Sprintf("%s could not be checked for an earlier import: %v", page.SourcePath, lookupErr))
			continue
		}
		var documentID string
		var newPage *domain.Document
		if existing != nil {
			if d := h.documents; d != nil && d.evaluator != nil {
				ok, _, accessErr := d.evaluator.EvaluateDocumentAccess(r.Context(), userID, existing.DocumentID, "write", "", "")
				doc, _, getErr := d.docService.GetDocument(r.Context(), existing.DocumentID)
				if accessErr != nil || !ok || getErr != nil || doc == nil || doc.DeletedAt != nil || doc.TeamID != teamID || doc.ProjectID != projectID {
					warnings = append(warnings, page.SourcePath+" previous destination unavailable")
					continue
				}
			}
			if reuse {
				alias := *existing
				alias.ArchiveSHA256 = archiveSHA256
				alias.CreatedAt = time.Now()
				if h.documentService.RecordConfluenceImport(r.Context(), &alias) != nil {
					warnings = append(warnings, page.SourcePath+" could not be linked to the earlier page.")
					continue
				}
			}
			createdPages[page.SourcePath] = existing.DocumentID
			documentID = existing.DocumentID
			if reuse {
				report.Pages[index].DestinationID = documentID
				warnings = append(warnings, page.SourcePath+" reused without overwriting the earlier page.")
				continue
			}
			warnings = append(warnings, fmt.Sprintf("%s was skipped because this archive page was already imported.", page.SourcePath))
		} else {
			var parentID *string
			if page.ParentSourcePath != "" {
				createdParentID, found := createdPages[page.ParentSourcePath]
				if !found {
					warnings = append(warnings, fmt.Sprintf("%s was imported at the root because its parent %s could not be created.", page.SourcePath, page.ParentSourcePath))
				} else {
					parentID = &createdParentID
				}
			}
			page.Content = page.ResolveSources(createdPages, report.Instances)
			createdDocument, createErr := h.documentService.CreateDocument(r.Context(), page.Title, "", projectID, teamID, parentID, userID, &page.Content)
			if createErr != nil {
				warnings = append(warnings, fmt.Sprintf("%s was not created: %v", page.SourcePath, createErr))
				continue
			}
			newPage = createdDocument
			documentID = createdDocument.ID
			createdPages[page.SourcePath] = documentID
			if recordErr := h.documentService.RecordConfluenceImport(r.Context(), &domain.ConfluenceImportRecord{ArchiveSHA256: archiveSHA256, SourcePath: page.SourcePath, TeamID: teamID, ProjectID: projectID, DocumentID: documentID, CreatedAt: time.Now()}); recordErr != nil {
				warnings = append(warnings, fmt.Sprintf("%s was created but could not be marked as imported: %v", page.SourcePath, recordErr))
			}
			created++
		}
		report.Pages[index].DestinationID = documentID
		if h.attachmentService != nil {
			existingAttachments, listErr := h.attachmentService.ListAttachments(r.Context(), documentID)
			if listErr != nil {
				warnings = append(warnings, fmt.Sprintf("%s attachments could not be checked for an earlier import: %v", page.SourcePath, listErr))
			}
			for _, attachmentName := range page.AttachmentNames {
				matchingFiles := migration.PageFiles(archiveAttachments[strings.ToLower(path.Base(attachmentName))], page.SourceID)
				if len(matchingFiles) == 0 {
					warnings = append(warnings, fmt.Sprintf("%s references attachment %q, but no matching archive file was found.", page.SourcePath, attachmentName))
					continue
				}
				if len(matchingFiles) > 1 {
					warnings = append(warnings, fmt.Sprintf("%s references attachment %q, but it matches %d archive files and was not imported.", page.SourcePath, attachmentName, len(matchingFiles)))
					continue
				}
				archiveFile := matchingFiles[0]
				data, readErr := readAttachmentFile(archiveFile)
				if readErr != nil {
					warnings = append(warnings, fmt.Sprintf("%s attachment %q was not imported: %v", page.SourcePath, attachmentName, readErr))
					continue
				}
				mimeType := mime.TypeByExtension(path.Ext(attachmentName))
				if mimeType == "" {
					mimeType = "application/octet-stream"
				}
				alreadyImported := false
				for _, existingAttachment := range existingAttachments {
					if !strings.EqualFold(existingAttachment.Filename, attachmentName) {
						continue
					}
					existingData, _, existingErr := h.attachmentService.GetAttachmentFile(r.Context(), existingAttachment.ID)
					if existingErr == nil && bytes.Equal(existingData, data) {
						alreadyImported = true
						break
					}
				}
				if alreadyImported {
					continue
				}
				if _, uploadErr := h.attachmentService.UploadAttachment(r.Context(), documentID, attachmentName, mimeType, data, userID); uploadErr != nil {
					warnings = append(warnings, fmt.Sprintf("%s attachment %q was not imported: %v", page.SourcePath, attachmentName, uploadErr))
				}
			}
		}
		if newPage != nil && batchID != "" {
			_, recordErr := h.documents.db.Exec(r.Context(), `INSERT INTO confluence_pilot_pages(batch_id,document_id,owner_id,original_update) VALUES($1,$2,$3,$4)`, batchID, newPage.ID, userID, newPage.UpdatedAt)
			if recordErr != nil {
				warnings = append(warnings, "Automatic rollback unavailable for this batch. Review the destination manually.")
				batchID = ""
			}
		}

	}
	for _, issue := range report.Issues {
		if issue.Level != "info" {
			warnings = append(warnings, issue.Message)
		}
	}
	if report.TotalAttachments > 0 && h.attachmentService == nil {
		warnings = append(warnings, fmt.Sprintf("%d attachment file(s) were detected but attachment import is not configured.", report.TotalAttachments))
	}
	for _, inst := range report.Instances {
		if createdPages[inst.SourcePath] == "" {
			inst.Outcome = "blocked"
			inst.Reason = "Page unavailable"
		}
	}
	if created == 0 {
		batchID = ""
	}
	summary := &migration.MigrationSummary{BatchID: batchID, Pages: report.Pages, Files: report.Files,
		ArchiveSHA256: archiveSHA256, Instances: report.Instances, SourceSaved: sourceSaved,
		SpaceKey: report.SpaceKey, SpaceName: report.SpaceName,
		TotalPages: report.TotalPages, TotalAttachments: report.TotalAttachments,
		SuccessCount: created, SkippedCount: report.TotalPages - created,
		Warnings: warnings, Issues: report.Issues, StartedAt: startedAt, DurationMs: time.Since(startedAt).Milliseconds(),
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(summary)
}

func (h *MigrationHandler) PreviewConfluenceSpace(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 51<<20)
	err := r.ParseMultipartForm(8 << 20)
	if err != nil {
		http.Error(w, "Failed to parse multipart form: "+err.Error(), http.StatusBadRequest)
		return
	}
	file, _, err := r.FormFile("backup")
	if err != nil {
		http.Error(w, "Form file 'backup' is required: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer file.Close()
	zipBytes, err := io.ReadAll(io.LimitReader(file, (50<<20)+1))
	if len(zipBytes) > 50<<20 {
		http.Error(w, "Archive exceeds 50 MiB", 413)
		return
	}
	if err != nil {
		http.Error(w, "Failed to read uploaded backup file: "+err.Error(), http.StatusInternalServerError)
		return
	}
	payload, err := h.importer.Preflight(r.Context(), zipBytes)
	if err != nil {
		http.Error(w, "Confluence preflight failed: "+err.Error(), http.StatusUnprocessableEntity)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(payload)
}
func (h *MigrationHandler) UseDocuments(d *DocumentHandler) { h.documents = d }
func (h *MigrationHandler) Original(w http.ResponseWriter, r *http.Request) {
	d := h.documents
	uid, _ := middleware.GetUserID(r.Context())
	if uid == "" || d == nil || d.db == nil || d.evaluator == nil {
		http.NotFound(w, r)
		return
	}
	q := r.URL.Query()
	team, proj, err := d.evaluator.ResolveDestination(r.Context(), uid, q.Get("teamId"), q.Get("projectId"), nil)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	var data []byte
	err = d.db.QueryRow(r.Context(), "SELECT archive FROM confluence_sources WHERE owner_id=$1 AND team_id=$2 AND project_id=$3 AND archive_sha256=$4", uid, team, proj, q.Get("sha256")).Scan(&data)
	if err != nil || fmt.Sprintf("%x", sha256.Sum256(data)) != q.Get("sha256") {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", "attachment; filename=confluence-source.zip")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Write(data)
}
