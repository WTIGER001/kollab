package handler_test

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	inmematt "kollab/api/internal/attachment"
	documentService "kollab/api/internal/document"
	"kollab/api/internal/http/handler"
	"kollab/api/internal/migration"
	"kollab/api/internal/storage"
)

func TestConfluencePreviewUsesUploadedArchive(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	page, err := archiveWriter.Create("docs/overview.xhtml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = page.Write([]byte(`<title>Archive-derived title</title><ac:structured-macro ac:name="info"/>`))
	_ = archiveWriter.Close()

	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(archiveBuffer.Bytes())
	_ = form.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/preview", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), nil).PreviewConfluenceSpace(response, req)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	var report migration.PreflightReport
	if err := json.NewDecoder(response.Body).Decode(&report); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if report.TotalPages != 1 || len(report.Pages) != 1 || report.Pages[0].Title != "Archive-derived title" {
		t.Fatalf("preview did not reflect uploaded archive: %#v", report)
	}
}

func TestConfluenceImportCreatesArchiveDerivedPages(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	page, err := archiveWriter.Create("docs/overview.xhtml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = page.Write([]byte(`<title>Imported architecture</title><p>Content from the archive</p>`))
	_ = archiveWriter.Close()

	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(archiveBuffer.Bytes())
	_ = form.WriteField("teamId", "team-1")
	_ = form.Close()

	repo := documentService.NewInMemoryDocumentRepository()
	docs := documentService.NewDocumentService(repo, nil, nil, nil)
	req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), docs).ImportConfluenceSpace(response, req)

	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	var summary migration.MigrationSummary
	if err := json.NewDecoder(response.Body).Decode(&summary); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if summary.SuccessCount != 1 || summary.SkippedCount != 0 {
		t.Fatalf("unexpected summary: %#v", summary)
	}
	created, err := repo.GetByTeamID(req.Context(), "team-1")
	if err != nil || len(created) != 1 || created[0].Title != "Imported architecture" {
		t.Fatalf("import did not create the expected document: %#v, %v", created, err)
	}
}

func TestConfluenceImportPreservesHTMLIndexHierarchy(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	for _, pageSpec := range []struct{ name, body string }{
		{"guides/index.xhtml", "<title>Guides</title>"},
		{"guides/setup.xhtml", "<title>Setup</title>"},
	} {
		page, err := archiveWriter.Create(pageSpec.name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = page.Write([]byte(pageSpec.body))
	}
	_ = archiveWriter.Close()

	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(archiveBuffer.Bytes())
	_ = form.WriteField("teamId", "team-1")
	_ = form.Close()

	repo := documentService.NewInMemoryDocumentRepository()
	docs := documentService.NewDocumentService(repo, nil, nil, nil)
	req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), docs).ImportConfluenceSpace(response, req)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	created, err := repo.GetByTeamID(req.Context(), "team-1")
	if err != nil || len(created) != 2 {
		t.Fatalf("expected two documents, got %#v, %v", created, err)
	}
	byTitle := map[string]string{}
	for _, document := range created {
		if document.ParentID != nil {
			byTitle[document.Title] = *document.ParentID
		} else {
			byTitle[document.Title] = ""
		}
	}
	parent, err := repo.GetByID(req.Context(), byTitle["Setup"])
	if err != nil || parent.Title != "Guides" {
		t.Fatalf("expected Setup to be a child of Guides, got parent %q (%v)", byTitle["Setup"], err)
	}
}

func TestConfluenceImportIsIdempotentForTheSameArchiveAndTarget(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	page, err := archiveWriter.Create("docs/overview.xhtml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = page.Write([]byte(`<title>Idempotent import</title>`))
	_ = archiveWriter.Close()

	repo := documentService.NewInMemoryDocumentRepository()
	docs := documentService.NewDocumentService(repo, nil, nil, nil)
	importer := handler.NewMigrationHandler(migration.NewConfluenceImporter(), docs)
	for attempt := 0; attempt < 2; attempt++ {
		body := new(bytes.Buffer)
		form := multipart.NewWriter(body)
		file, err := form.CreateFormFile("backup", "space.zip")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = file.Write(archiveBuffer.Bytes())
		_ = form.WriteField("teamId", "team-1")
		_ = form.Close()
		req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		response := httptest.NewRecorder()
		importer.ImportConfluenceSpace(response, req)
		if response.Code != http.StatusOK {
			t.Fatalf("attempt %d expected 200, got %d: %s", attempt+1, response.Code, response.Body.String())
		}
		var summary migration.MigrationSummary
		if err := json.NewDecoder(response.Body).Decode(&summary); err != nil {
			t.Fatal(err)
		}
		if attempt == 0 && summary.SuccessCount != 1 {
			t.Fatalf("first import should create one page: %#v", summary)
		}
		if attempt == 1 && (summary.SuccessCount != 0 || summary.SkippedCount != 1) {
			t.Fatalf("second import should skip the existing page: %#v", summary)
		}
	}
	created, err := repo.GetByTeamID(context.Background(), "team-1")
	if err != nil || len(created) != 1 {
		t.Fatalf("expected exactly one page after retry, got %#v (%v)", created, err)
	}
}

func TestConfluenceImportUploadsReferencedAttachments(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	page, err := archiveWriter.Create("pages/architecture.xhtml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = page.Write([]byte(`<title>Architecture</title><ri:attachment ri:filename="diagram.png"/>`))
	attachment, err := archiveWriter.Create("attachments/assets/diagram.png")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = attachment.Write([]byte("png-bytes"))
	_ = archiveWriter.Close()

	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(archiveBuffer.Bytes())
	_ = form.WriteField("teamId", "team-1")
	_ = form.Close()

	temporaryDirectory, err := os.MkdirTemp("", "kollab-confluence-attachments-*")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(temporaryDirectory)
	fileStorage, err := storage.NewLocalStorage(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	attachmentService := inmematt.NewAttachmentService(inmematt.NewInMemoryAttachmentRepository(), fileStorage)
	documentRepository := documentService.NewInMemoryDocumentRepository()
	documents := documentService.NewDocumentService(documentRepository, nil, nil, nil)
	req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), documents, attachmentService).ImportConfluenceSpace(response, req)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	created, err := documentRepository.GetByTeamID(context.Background(), "team-1")
	if err != nil || len(created) != 1 {
		t.Fatalf("expected one document, got %#v (%v)", created, err)
	}
	attachments, err := attachmentService.ListAttachments(context.Background(), created[0].ID)
	if err != nil || len(attachments) != 1 || attachments[0].Filename != "diagram.png" {
		t.Fatalf("expected mapped attachment, got %#v (%v)", attachments, err)
	}
	data, _, err := attachmentService.GetAttachmentFile(context.Background(), attachments[0].ID)
	if err != nil || string(data) != "png-bytes" {
		t.Fatalf("expected preserved attachment bytes, got %q (%v)", string(data), err)
	}

	// A retry reuses both the page and its byte-identical attachment.
	retryBody := new(bytes.Buffer)
	retryForm := multipart.NewWriter(retryBody)
	retryFile, err := retryForm.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = retryFile.Write(archiveBuffer.Bytes())
	_ = retryForm.WriteField("teamId", "team-1")
	_ = retryForm.Close()
	retryRequest := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", retryBody)
	retryRequest.Header.Set("Content-Type", retryForm.FormDataContentType())
	retryResponse := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), documents, attachmentService).ImportConfluenceSpace(retryResponse, retryRequest)
	if retryResponse.Code != http.StatusOK {
		t.Fatalf("retry expected 200, got %d: %s", retryResponse.Code, retryResponse.Body.String())
	}
	attachments, err = attachmentService.ListAttachments(context.Background(), created[0].ID)
	if err != nil || len(attachments) != 1 {
		t.Fatalf("expected retry to preserve one attachment, got %#v (%v)", attachments, err)
	}
}

func TestConfluenceImportDoesNotGuessBetweenDuplicateAttachmentNames(t *testing.T) {
	archiveBuffer := new(bytes.Buffer)
	archiveWriter := zip.NewWriter(archiveBuffer)
	page, err := archiveWriter.Create("pages/architecture.xhtml")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = page.Write([]byte(`<title>Architecture</title><ri:attachment ri:filename="diagram.png"/>`))
	for _, entry := range []struct {
		name string
		data string
	}{
		{"attachments/diagrams/diagram.png", "first-copy"},
		{"attachments/legacy/diagram.png", "second-copy"},
	} {
		file, err := archiveWriter.Create(entry.name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = file.Write([]byte(entry.data))
	}
	_ = archiveWriter.Close()

	body := new(bytes.Buffer)
	form := multipart.NewWriter(body)
	file, err := form.CreateFormFile("backup", "space.zip")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = file.Write(archiveBuffer.Bytes())
	_ = form.WriteField("teamId", "team-1")
	_ = form.Close()

	temporaryDirectory, err := os.MkdirTemp("", "kollab-confluence-duplicate-attachments-*")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(temporaryDirectory)
	fileStorage, err := storage.NewLocalStorage(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	attachmentService := inmematt.NewAttachmentService(inmematt.NewInMemoryAttachmentRepository(), fileStorage)
	documentRepository := documentService.NewInMemoryDocumentRepository()
	documents := documentService.NewDocumentService(documentRepository, nil, nil, nil)
	req := httptest.NewRequest(http.MethodPost, "/api/migration/confluence/import", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.NewMigrationHandler(migration.NewConfluenceImporter(), documents, attachmentService).ImportConfluenceSpace(response, req)
	if response.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", response.Code, response.Body.String())
	}
	var summary migration.MigrationSummary
	if err := json.NewDecoder(response.Body).Decode(&summary); err != nil {
		t.Fatal(err)
	}
	if len(summary.Warnings) == 0 || !strings.Contains(summary.Warnings[0], "matches 2 archive files") {
		t.Fatalf("expected an ambiguity warning, got %#v", summary.Warnings)
	}
	created, err := documentRepository.GetByTeamID(context.Background(), "team-1")
	if err != nil || len(created) != 1 {
		t.Fatalf("expected one document, got %#v (%v)", created, err)
	}
	attachments, err := attachmentService.ListAttachments(context.Background(), created[0].ID)
	if err != nil || len(attachments) != 0 {
		t.Fatalf("expected ambiguous attachment to be skipped, got %#v (%v)", attachments, err)
	}
}

func pilotFixture(t *testing.T, router http.Handler, token string, postgres bool) {
	var data bytes.Buffer
	archive := zip.NewWriter(&data)
	file, _ := archive.Create("pilot.xhtml")
	file.Write([]byte(`<title>Migration pilot</title><ac:structured-macro ac:name="info"><ac:rich-text-body><p>Test</p></ac:rich-text-body></ac:structured-macro><ac:structured-macro ac:name="confiforms"/>`))
	archive.Close()
	send := func(req *http.Request, expected int) *httptest.ResponseRecorder {
		t.Helper()
		req.Header.Set("Authorization", "Bearer "+token)
		response := httptest.NewRecorder()
		router.ServeHTTP(response, req)
		if response.Code != expected {
			t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
		}
		return response
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, _ := form.CreateFormFile("backup", "test.zip")
	part.Write(data.Bytes())
	form.WriteField("teamId", "team_eng")
	form.WriteField("projectId", "proj_wiki")
	form.Close()
	const prefix = "/api/migration/confluence/"
	req := httptest.NewRequest("POST", prefix+"import", &body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	var result migration.MigrationSummary
	if json.Unmarshal(send(req, 200).Body.Bytes(), &result) != nil || result.SuccessCount != 1 || len(result.Instances) != 2 || result.SourceSaved != postgres {
		t.Fatalf("%+v", result)
	}
	get := prefix + "source?teamId=team_eng&projectId=proj_wiki&sha256=" + result.ArchiveSHA256
	if !postgres {
		send(httptest.NewRequest("GET", get, nil), 404)
		return
	}
	got := send(httptest.NewRequest("GET", get, nil), 200)
	if !bytes.Equal(got.Body.Bytes(), data.Bytes()) {
		t.Fatal("archive bytes changed")
	}
	if len(result.Pages) != 1 || result.Pages[0].DestinationID == "" || result.Pages[0].Fingerprint == "" {
		t.Fatalf("missing page mappings: %+v", result.Pages)
	}
	// Use a changed copy of the archive after the rollback checks on the first batch.
	if result.BatchID == "" {
		t.Fatal("missing rollback receipt")
	}
	rollback := prefix + "rollback/" + result.BatchID
	send(httptest.NewRequest("GET", rollback, nil), 200)
	send(httptest.NewRequest("POST", rollback, strings.NewReader(`{"count":2}`)), 409)
	send(httptest.NewRequest("POST", rollback, strings.NewReader(`{"count":1}`)), 204)
	send(httptest.NewRequest("GET", rollback, nil), 404)
	importPages := func(text, base string) migration.MigrationSummary {
		var zipData, formData bytes.Buffer
		z := zip.NewWriter(&zipData)
		for _, name := range []string{"stable", "changed"} {
			file, _ := z.Create(name + ".xhtml")
			value := name
			if name == "changed" {
				value = text
			}
			file.Write([]byte("<title>" + name + "</title><p>" + value + "</p>"))
		}
		z.Close()
		form := multipart.NewWriter(&formData)
		part, _ := form.CreateFormFile("backup", "increment.zip")
		part.Write(zipData.Bytes())
		form.WriteField("previous", base)
		form.WriteField("teamId", "team_eng")
		form.WriteField("projectId", "proj_wiki")
		form.Close()
		req := httptest.NewRequest("POST", prefix+"import", &formData)
		req.Header.Set("Content-Type", form.FormDataContentType())
		var summary migration.MigrationSummary
		if json.Unmarshal(send(req, 200).Body.Bytes(), &summary) != nil || len(summary.Pages) != 2 {
			t.Fatal(summary)
		}
		return summary
	}
	first := importPages("before", "")
	next := importPages("after", first.ArchiveSHA256)
	if first.SuccessCount != 2 || next.SuccessCount != 1 || first.Pages[1].DestinationID != next.Pages[1].DestinationID || first.Pages[0].DestinationID == next.Pages[0].DestinationID {
		t.Fatal(first, next)
	}
	send(httptest.NewRequest("GET", prefix+"rollback/"+first.BatchID, nil), 409)
	send(httptest.NewRequest("POST", prefix+"rollback/"+next.BatchID, strings.NewReader(`{"count":1}`)), 204)

}
