# 37. AI Capabilities and page maintenance

[Target design](35_ai_and_page_maintenance.md) · [Implementation plan](36_ai_implementation_plan.md) · [Administrator guide](../user_guide/ai_assistant.md) · [User walkthrough](../user_guide/ai_maintenance.md)

## Scope of the initial release

| Phase | Available | Remaining work |
| --- | --- | --- |
| 0 | Encrypted OpenAI key, endpoint and model, scoped switches, synthetic test, route inspection, loopback policy, best-effort redaction, persistent usage and a workspace budget | Versioned profiles, managed destination allowlist and dispatch auditing |
| 1 | Revision-bound previews, exact and regex text replacement, selective application, before and after checkpoints, retry, inverse edits and persisted review decisions | Assigned reviewers, transactional outbox, three-way merge UI |
| 2 | Review-only, targeted fixes with additions and grouped paragraph rewrites, review profiles, approved or checkpoint baseline, severity, comment draft and suggested edits, optional approved source, ten-target UI limit and individual refinement | Configurable pilot size, task conversion, per-run forecast and live evaluation |
| 4 | Ask about selected pages, a project or keyword matches with validated citation IDs and excerpts | Semantic passage index, multi-turn retrieval, formal evidence quality evaluation |
| 5 | Private saved selections and repeatable filters, reviewer instructions, approved reference, foreground and background batches, cross-page consistency | Dependency graph, shared standards, metadata, hierarchy and template migration, resumable large runs |
| 6 | Editor draft commands including native tasks, tables and constrained Mermaid, comment summaries and draft replies | Refreshable sourced blocks, attachment processing, inline completion, decision register and team digests |

Managed Gemini and Anthropic keys and continuous automation remain in phases 3 and 7. The pilot keeps new AI operations off by default. Enable one project before broadening access. Automated tests use synthetic providers.

## Policy and routing

The dedicated React route `/_admin/settings/ai` uses ServerSettingsPage, AICapabilities and AIStatus. The administrator can fetch names and IDs outside their memberships through `GET /api/admin/ai/spaces`. This directory does not grant page permissions. The directory, status, test and system settings routes require `system.admin`.

Example `PATCH /api/system/settings` for a single project pilot

```json
{
  "aiPolicy": "",
  "aiCapabilities": {
    "server": {"reviews": "off", "web": "block"},
    "team:team_support": {"authoring": "on"},
    "project:proj_docs": {"reviews": "on"}
  }
}
```

The PostgreSQL settings repository persists `ai_policy` and JSON-encoded `ai_capabilities`. Omitting the map preserves all entries. A supplied map replaces all scopes, including removals. Concurrent administrators should refresh before editing. The last saved map wins. In `domain.SystemSettings.Enabled`, start with assistant, web, summaries and indexing enabled and reviews, answers, authoring and discussion disabled. Resolve server, team (including personal), then project using canonical IDs. Missing entries inherit, on/off set a new default and block terminates evaluation. The server dropdown has three states. Space dropdowns add an empty value for inheritance. An upstream block locks the control and renders Blocked without overwriting the stored selection. Only access switches vary by space. The key, model, rate limit and processing policy are global.

- The [assistant configuration](ai_assistant.md) determines the interactive provider. An empty key keeps the previous value. A destination change requires a fresh key and new custom destinations require HTTPS. Setting `clearOpenaiKey` removes the encrypted key and clears the URL. Environment credentials can remain active.
- An empty policy uses configured providers. Local mode permits loopback Ollama only and blocks URL fetching. Disabled mode blocks dispatch. Summaries and embeddings retain the environment client. New per-page indexing is gated separately from workspace query embedding. Old vectors remain stored.
- `GET /api/admin/ai/status` returns destinations and in-process request, failure and input byte counts. `POST /api/admin/ai/test` exercises the saved interactive configuration with a synthetic prompt. Counters and the per-user minute limit are per replica. Secret-pattern masking cannot detect arbitrary sensitive text.
- `POST /api/ai/generate` accepts assistant, discussion or authoring as its feature. The handler resolves context from the authorized document. A standalone prompt uses server defaults. These switches control built-in workflows. They cannot prevent manually copying text into another prompt.

## Maintenance transactions

Migration `0023_maintenance.sql` adds private JSONB records in `maintenance_previews(owner_id, set_id, document_id, data, created_at)` and `maintenance_collections(id, owner_id, data)`. Previews include original text and proposals. They persist beyond the 100-row history window. Account deletion cascades to both tables and document deletion cascades to its previews. No timed purge is configured.

```mermaid
sequenceDiagram
  participant UI as MaintenancePage
  participant H as Maintenance handler
  participant AI as Provider
  participant DB as PostgreSQL
  UI->>H: Preview one page in a set
  H->>DB: Resolve roles, revision and optional evidence
  opt Review
    H->>AI: Bounded passages and instructions
    AI-->>H: JSON findings and proposals
  end
  H->>DB: Store authorized preview
  H-->>UI: Editable differences
  UI->>H: Apply explicitly selected edits
  H->>DB: Recheck access and preview under lifecycle gate
  H->>DB: Lock page, validate base and collaboration state
  H->>DB: Commit checkpoints, content and projections
  H-->>UI: Per-page receipt or conflict
```

- `POST /api/maintenance/preview` accepts a UUID set, documentId and mode replace, review or revert. The Go passage walker numbers eligible Tiptap text leaves from one and preserves unsupported nodes. Matches are literal or RE2 with literal replacement. Review output is parsed against eligible passage IDs. New previews do not change live pages.
- `POST /api/maintenance/apply` requires the owner, set, documentId, base and a nonempty subset of edits with matching original strings. Manual edits change only proposed text. The authenticated handler reads a bounded body before acquiring the exclusive lifecycle gate with an eight-second timeout. It checks reference access, publication presence and local rooms. PostgreSQL rejects recent presence or diverging collaborative content. The transaction invalidates matching collaboration state, so clients reload saved content on reconnect. There is no live WebSocket patch.
- Within WithDocumentWrite a revision mismatch stops the write. Deterministic version UUIDs derived from user, set and document provide a before snapshot and an application receipt. A retry must reproduce the recorded result. Each page commits separately. Audit, watcher and vector updates run after commit. Interrupted post-commit work has no durable retry guarantee.
- `GET /api/maintenance/history` rechecks access. Revert creates a separate inverse preview for unchanged passages and headings. Later conflicting edits require manual comparison in History. Existing publication pointers remain in place. A never-approved page may expose edits immediately. Authors must check the audience before copying material between pages.
- `GET` and `POST /api/maintenance/collections` list and create private saved selections or filters. `DELETE /api/maintenance/collections/{id}` removes a collection. The browser resolves filters and iterates the selected pages. Stopping the queue preserves committed results.

## Review modes and new content

MaintenancePage sends `mode: "review"` and an independent `reviewMode` to `POST /api/maintenance/preview`. Review mode is also stored in each new collection and preview JSONB record. No schema migration is required. Missing or empty modes resolve to `fixes` for new requests. An unknown value fails before model dispatch. Previously stored previews are read as originally generated.

| Mode | Server behavior |
| --- | --- |
| `reviewOnly` | Request findings and discard any generated edits. The apply handler also rejects attempts to edit this preview. |
| `fixes` | Request a complete replacement per affected text leaf and an optional `insertAfter` draft after an eligible top-level paragraph or heading. |
| `rewrite` | Offer the same additions and allow larger `rewriteSection` replacements. Group up to 12 consecutive plain paragraphs, combining up to 6,000 bytes. Existing headings and rich content form boundaries. |

Example review request

```json
{
  "mode": "review",
  "reviewMode": "fixes",
  "set": "1793e469-f1c6-486f-b194-906621878b93",
  "documentId": "doc_training",
  "profile": "General documentation",
  "instruction": "Clarify the introduction and add a worked example."
}
```

Two independently selectable edits for the same finding

```json
[
  {"id": 1, "before": "Highlight a tip.", "after": "Use a callout to highlight a tip."},
  {"id": 1, "kind": "insertAfter", "before": "Highlight a tip.", "after": "## Example\nTry a tip that explains a keyboard shortcut."}
]
```

The Go walker in `internal/document/review_blocks.go` calculates block positions from the original Tiptap document. Review units keep their original passage IDs, which may have gaps. Section boundaries and eligibility come from the server. The prompt accepts one finding per eligible ID with independent replacement and insertion strings. Questions, masked passages and review-only results produce no edits. The service validates the combined patch before saving a preview.

ReviewResults renders all edits per finding. The browser tracks each checkbox separately. The server validates the tuple of passage ID, kind and original text against the owned preview and rejects duplicate operations. An absent kind retains legacy replacement semantics. The patch builds new paragraphs and level 2 or 3 headings from nonempty lines, capped at 64 blocks per draft. Model output cannot supply Tiptap node types, raw attributes or executable markup. Reconstruction uses original positions before adding new blocks to avoid shifting later anchors.

For an unchanged tree shape, the existing per-passage inverse remains available. If checkpoint shapes differ, `restoreStructure` is a single read-only inverse for that page. Planning compares the live tree against the applied checkpoint. The server reloads the owner-bound checkpoint pair during application and rebuilds the original content from the saved version. Only the text comparison travels to the client. The normal revision check, collaboration fence and retry receipt still apply. Later changes require manual conflict resolution.

## Review progress and results

MaintenancePage snapshots the ordered target IDs and titles after excluding the reference. A browser-local Batch has a UUID, phase (running, finished or history), objective, review flag and errors keyed by page ID. ReviewResults replaces the setup columns for previews, including reopens and reverts. Closing preserves the setup form state. The default foreground run creates no server job or WebSocket event. Background runs use a separate persistent queue.

The sequential loop derives processed count from successful responses plus failures. The next index identifies the active request. Aborting leaves the active page and remaining queue unfinished. A provider may still finish an interrupted request. Check history before repeating work. The elapsed timer is local and the progress bar measures page responses only.

Native details elements group results by document. Findings and proposals share the passage ID within a single document. Original and proposed text stack below the container breakpoint. A severity filter scopes bulk selection and disables application while any accepted edit is hidden by that filter. Local draft changes still clear acceptance. Approval, authorization and commit checks stay in the existing API.

## Answers and drafts

`POST /api/ai/answers` checks access and capability per source. Readers use the approved snapshot when available. The handler ranks eligible passages lexically, bounds the evidence and rechecks it before returning excerpts. It accepts up to 20 explicit pages and limits the prompt to 32 passages and 30,000 passage bytes. Valid source IDs establish provenance but cannot establish that a claim follows from the text.

Editor commands in `aiDrafts.ts` use the existing suggestion bar and require explicit insertion. Tables, tasks and diagrams are constructed from validated data. Ordinary text remains editable. Discussion actions use visible thread content and leave posting to the user.

## Saved sessions and interactive review

`POST /api/maintenance/session` accepts the owner-bound set, document ID and preview version. The handler checks current write access, the target revision and any approved reference, then updates the existing JSONB preview by compare-and-swap. The in-memory repository applies the same version check under its mutex. A missing version in legacy JSON means zero. The apply handler compares the preview version under its exclusive gate and rejects dismissed passages.

```json
{"set":"c7ebebee-bbb9-4081-89af-d1d7759c88e9","documentId":"doc-a","version":2,"dismissed":[2],"edits":[{"id":1,"kind":"","after":"Install Java 21.","accept":true}]}
```

The server matches edits by position, passage and kind. Only draft text, accepted flags and dismissed IDs are mutable. The React hook serializes outstanding saves and coalesces successive changes to each page. Saving fails closed on a version conflict. The results view blocks apply until outstanding writes finish. Refreshing history restores decisions, including individual correction and insertion checkboxes.

A positive `passage` and optional `feedback` request refinement instead of a decision write. The server reconstructs one passage from the current document with the original review mode, profile, reference and baseline. The prompt includes the prior finding, drafts and feedback. A replacement must pass the same ID, severity, text and patch checks as a first review. Only that passage loses acceptance. Feedback and unposted comments are transient. Review-only output stays read-only.

## Background reviews and notifications

[Migration 0025](../api/internal/postgres/migrations/0025_review_workflow.sql) adds `review_jobs`. `POST /api/maintenance/jobs` action `start` creates a server UUID with 1–10 distinct editable targets. JSONB stores settings, pending IDs, successes and failures. The API worker claims one target at a time with `FOR UPDATE SKIP LOCKED`, an expiring two-minute lease and a 90-second operation timeout. It skips inactive accounts, checks the page and policy at processing time and writes only previews. The shared lifecycle gate coordinates with restore. No SQL transaction spans a provider call.

```mermaid
stateDiagram-v2
    [*] --> queued: start
    queued --> paused: pause after current page
    paused --> queued: resume
    queued --> finished: all targets processed
    finished --> queued: retry failed IDs
    finished --> finished: mark read
```

A saved preview keyed by owner, job and page is the recovery marker after a crash. An interruption before saving can repeat a billable request. Completion marks the job unread. The top bar polls `GET /api/maintenance/jobs?unread` every 30 seconds. Change Sets polls the owner’s job list every three seconds while active. Actions `pause`, `resume`, `retry` and `read` require the owner's job ID. `GET /api/maintenance/history?set=UUID` rechecks access before returning previews. Account removal cascades to jobs. Completion uses in-app notifications without an email or WebSocket broadcast.

## Cross-page checks

`POST /api/maintenance/consistency` takes 2–10 distinct IDs and an optional instruction. All pages require edit access and the reviews capability. The server assigns global numeric IDs to editable passages and rejects an oversized prompt. It requires each pair to refer to two different documents and resolves excerpts from the server records. Accepted categories are instructions, terminology and facts. All revisions, permissions and policies are checked again before returning a temporary report. Reports cannot write changes or post comments.

## Usage accounting

`GET /api/admin/ai/usage?month=YYYY-MM` and POST on the same endpoint require system administration. POST takes `input` and `output` in USD per million tokens and a monthly `limit` in USD. Zero disables the cap. The current rates reprice all months. Rates start unset. These estimates do not reconcile provider invoices.

The shared meter wraps assistant generation, reviews, answers, comparisons, tests, summaries and embeddings. Migration 0025 stores a single `ai_budget` row and aggregates `ai_usage` by UTC month, actor, space and capability, without prompts or responses. The target space receives review charges. Multi-space questions and comparisons count once under Multiple spaces. Unattributed background activities use Background. These aggregate records persist independently of account deletion.

A short transaction locks the budget row, checks the current month including reservations and records a reservation of input bytes plus 32 and up to 4096 output tokens (zero output for embeddings). Settlement replaces the reservation with provider counts where available or an estimate of one token per four UTF-8 bytes rounded up. Unknown failed requests keep their reservation as estimated usage. Interrupted settlements stay pending for that month. Unavailable accounting blocks dispatch. The existing rate limiter and diagnostic request counters remain replica-local.
