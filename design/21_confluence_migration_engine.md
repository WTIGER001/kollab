# Technical Design: Confluence Space Backup Importer & Migration Engine

See [workspace blocks and conversion contracts](32_workspace_blocks.md) for the current parser, original archive storage, incremental comparison and rollback.

---

## 1. Architecture Overview

> [!NOTE]
> **Status:** 🟡 Page migration, archive preflight, HTML directory-index and `entities.xml` hierarchy recovery, archive-scoped idempotency, and referenced attachment transfer are implemented.

The migration engine accepts supported export structures. Vendor editions have yet to be certified.

```mermaid
flowchart TD
    Upload["Upload Confluence Space Export (.zip)"]
    Unzip["Unzip Archive & Extract Files"]

    Preflight["Archive preflight<br/>- Safe entry paths and size limits<br/>- Page, attachment, macro, and link findings"]

    TransformXHTML["Confluence XHTML Storage Transformer<br/>- Convert callout macros (info/note/warning/tip)<br/>- Convert expand blocks & status badges<br/>- Convert code blocks & attachments"]

    BuildAST["Generate Tiptap ProseMirror AST JSON"]
    ImportPages["Create authorized Kollab pages<br/>through DocumentService"]
    Repair["Review link and macro exception report"]

    Upload --> Unzip
    Unzip --> Preflight
    Preflight --> TransformXHTML
    TransformXHTML --> BuildAST
    BuildAST --> ImportPages
    ImportPages --> Repair
```

---

## 2. Confluence XHTML Macro Mapping Matrix

| Confluence Macro Tag | Kollab Block Node | Tiptap node |
| :--- | :--- | :--- |
| `<ac:structured-macro ac:name="info">` | Callout Info Panel | `calloutPanel` |
| `<ac:structured-macro ac:name="note">` | Callout Note Panel | `calloutPanel` |
| `<ac:structured-macro ac:name="warning">` | Callout Warning Panel | `calloutPanel` |
| `<ac:structured-macro ac:name="tip">` | Callout Tip Panel | `calloutPanel` |
| `<ac:structured-macro ac:name="expand">` | Expandable Details | `details` |
| `<ac:structured-macro ac:name="status">` | Status Badge Widget | `inlineStatus` |
| `<ac:structured-macro ac:name="code">` | Code Block Node | `codeBlock` |

---

## 3. Archive preflight and migration summary

`POST /api/migration/confluence/preview` accepts the archive as multipart field `backup` and returns facts from that archive. It rejects unsafe entries, caps the archive at 10,000 entries and source pages at 10 MiB, detects supported and unsupported macros, and reports missing local HTML links. It does not create documents.

Imports calculate a SHA-256 digest of the uploaded archive and write one record per source path to `confluence_import_records` (migration `0007`). The record is scoped to the requested team/project target and target document ID. Retrying the identical archive in the same target safely returns the earlier page as skipped; it does not create another page based on the same source path.

For each page, preflight retains unique `<ri:attachment ri:filename="…">` references. Import matches those filenames to safe entries below `attachments/` and sends their bytes through `AttachmentService`, preserving the page association and normal storage/preview behavior. An unmatched, oversized, unreadable, or duplicate-name reference is a per-page warning, not a hidden partial success. A duplicate basename is deliberately skipped rather than selecting an arbitrary archive file.

`POST /api/migration/confluence/import` runs the same preflight and only creates pages if it has no error-level findings. The handler calls `DocumentService.CreateDocument`, preserving normal membership checks, owner grants, versioning, and audit events. A page that cannot be created is listed in `warnings`; the response does not report it as a success.

For HTML exports, `directory/index.html`, `directory/index.htm`, or `directory/index.xhtml` is treated as the parent of pages in the same directory and of nested directory index pages. Parent documents are created first and their Kollab IDs are passed to child creation. The importer emits no fabricated hierarchy when an archive lacks those index pages.

When an archive includes `entities.xml`, the importer reads Confluence `Page` object IDs, titles, and parent IDs. A relationship overrides the HTML-directory fallback only where both page titles map to exactly one XHTML page; ambiguous mappings become a visible warning rather than a guessed hierarchy.

Referenced attachment files are copied through the normal attachment service and verified by byte comparison on retries. Returning the archive count and per-page warnings lets the operator reconcile any unreferenced, missing, duplicate-name, or unreadable files.

Upon completion, the engine returns a detailed `MigrationSummary` JSON response:
```json
{
  "spaceKey": "CONF",
  "totalPages": 18,
  "totalAttachments": 12,
  "successCount": 17,
  "skippedCount": 1,
  "warnings": ["guides/legacy.xhtml was not created: unauthorized"],
  "issues": [{"level": "warning", "code": "unsupported-macro", "message": "2 of 2 Gliffy blocks need review. Retain the source archive."}]
}
```

---

## 4. Migration Wizard UI

Space owners and system administrators access the migration engine via the `/import/confluence` full page wizard.
