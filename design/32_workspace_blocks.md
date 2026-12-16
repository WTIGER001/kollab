# 32. Workspace blocks and conversion contracts

This is the implementation record for the [nine-app plan](31_confluence_plugin_requirements.md). The [operator guide](../user_guide/confluence_import_guide.md) covers archive handling and the [author guide](../user_guide/workspace_blocks.md) covers page blocks. Verification uses synthetic storage XML, JSON, spreadsheets, diagrams, mocked Jira responses and local databases. No restricted export or Jira tenant was available. No app is certified for cutover.

## Data flow and authority

```mermaid
flowchart LR
  ZIP[Source ZIP] --> P[Bounded parser and inventory]
  P --> R[Preview report]
  P --> I[Authorized import]
  I --> A[Original and manifest]
  I --> D[Documents and file attachments]
  I --> L[Import mappings and rollback receipts]
  D --> E[Page editor and reviewed views]
  E --> B[Document access checks]
  B --> C[Collection state]
  B --> V[Per-user Assets view]
  V --> J[Approved Jira endpoint]
  W[Due rule worker] --> C
  C --> H[Separate eligibility ledger]
```

[Migration 0019](../api/internal/postgres/migrations/0019_workspace_blocks.sql) adds four tables. They use the current PostgreSQL database. Team and project fields are logical scope checks. Physical isolation remains a separate proposal. The [database archive](../api/internal/postgres/archive.go) and [replication triggers](../api/internal/postgres/sync_tracking.go) discover public tables automatically. Treat full backups, replication logs, operators and replicas as privileged. The [scoped transfer allowlist](../api/internal/transfer/archive.go) excludes originals and independent collection state. A team ZIP or copied page alone is insufficient for disaster recovery.

### Import

[Handler](../api/internal/http/handler/migration.go) accepts multipart `backup` on POST `/api/migration/confluence/preview` and `/api/migration/confluence/import`. Import takes `teamId`, `projectId` and optional `previous` archive SHA-256. Limits are 51 MiB per HTTP body, 50 MiB per ZIP, 10,000 entries, 128 MiB expanded, 10 MiB per page or transferable file and 2 MiB per embedded drawing. Ambiguous filenames remain unresolved.

[Parser](../api/internal/migration/blocks.go) builds typed ProseMirror nodes from a bounded namespaced token tree. It inventories each occurrence before mapping. IDs are unique within a path. An unsupported parent blocks its descendants. The report includes a parent, requirement, outcome and available app key, app version and schema version. Raw parameters and script bodies stay out of the inventory. The full original, including unsupported bodies, is retained in `confluence_sources` before page creation on PostgreSQL. Approved page readers can see drawing source embedded in a converted page. A full ZIP can contain data from many audiences. Use a restricted destination.

[Reference ordering](../api/internal/migration/references.go) loads XML-only Page and BodyContent pairs, sorts parents and named excerpt sources before consumers and binds resolved includes to destination IDs. [Page fingerprints](../api/internal/migration/fingerprints.go) cover source digest, title, version, converted content, parent, include dependencies and referenced attachment hashes. A prior manifest must belong to the same importer and destination. The server loads it by digest and checks the space key. A generic space key cannot prove two exports belong to the same original space. Select a previous report only from that space. The local comparison is advisory.

Matching fingerprints reuse the scoped import mapping after another write-access check. New and changed paths create independent review copies. Absent paths remain untouched. The summary has `pages[].destinationId`, archive and file digests, warnings, batch ID and instance results. Sequential writes allow partial imports. Retry uses the existing digest/path/target ledger. There is no atomic multi-page cutover or concurrent import lock. Serialize pilots for the same destination. A failed receipt write requires manual review.

GET `/api/migration/confluence/source?sha256=…&teamId=…&projectId=…` requires the original importer and current destination write rights. [Rollback](../api/internal/http/handler/rollback.go) GET `/api/migration/confluence/rollback/{batch}` returns candidate IDs. POST with `{"count":1}` checks them again under a serializable transaction, verifies delete rights and moves unchanged new pages to Trash. Added children outside the batch, comments, collaboration state, collections, new attachments, changed timestamps or additional import mappings block rollback. It broadcasts `document-tree-updated`. Retained originals and import mappings survive soft deletion. Restore a trashed page before replay. There is no automatic source expiry.

### Collections and status rules

[Block handler](../api/internal/http/handler/workspace_blocks.go) uses signed-in, independent document access. GET and POST `/api/documents/{id}/blocks/{blockUUID}` return private, non-cacheable views. The page stores a `macroBlock` type and `config.blockId`. The server keys state by document ID, block ID and the document's current team and project. A copied ID on a different page cannot select the original rows. Repeated IDs within a page select the same collection. A block UUID is an identifier. Page permissions are the authority. Removing the node does not delete the record. Hard deletion of its document cascades.

```json
{
  "operation": "configure",
  "requestId": "15d72d03-0e45-47ec-800c-2d895fd540ab",
  "version": 0,
  "schema": {
    "kind": "form",
    "title": "Equipment",
    "fields": [{"id":"item","label":"Item","kind":"text","required":true}],
    "reviewers": ["reviewer-id"],
    "rules": [{"trigger":"elapsed","afterHours":24,"status":"review"}]
  }
}
```

[State transitions](../api/internal/blocks/records.go) validate a maximum of 64 fields, 16 rules and 8 MiB serialized state. Use `submit` with a fresh request UUID, schema version and `values` keyed by field ID with string arrays. Updates include record ID and revision. `review`, `remove` and `undo` check revision. `open`, `close`, `configure`, `archive`, `preview` and `run` are editor commands. A manual run must match every preview target including revision and both statuses. Historical JSON uses `{schema, history?, records}`. Archives validate values against the corresponding question version, preserve positive revisions, default missing revisions to 1, disable rules and reader grants and stay closed. See [the follow-up contracts](34_plugin_extensions.md). Keep vendor history separately.

Readers see their own entries. Editors see all rows. Named reviewers can read non-private fields on other requests and change status. Results readers receive allowed aggregates. Membership lists and rules are removed from non-manager responses. `participants` optionally restricts submission. Name omission strips owner and creation time. [Store](../api/internal/blocks/store.go) locks the PostgreSQL row, checks capacity and persists both state and a scoped SHA-256 eligibility digest in a separate table in the same transaction. This limits direct disclosure. Privileged observers can correlate activity and recompute digests. Confidential voting needs independent privacy approval.

[Scheduler](../api/internal/blocks/schedule.go) indexes the next pending deadline. Every minute each API process handles up to 100 due rows within 30 seconds using `FOR UPDATE SKIP LOCKED`. The next deadline and status transition commit together. Failed runs log a generic error and retry on the next pass. Access also evaluates elapsed rules. Status history records actor and revision. No arbitrary code, remote actions or imported scripts run. Collection changes use HTTP refresh and stay outside the collaborative document and its WebSocket updates.

### Editor and external connections

[Editor registry](../frontend/src/components/EditorCanvas.tsx) inserts page nodes. [Macro view](../frontend/src/components/MacroBlockView.tsx) dispatches to [themed components](../frontend/src/components/workspace). Table reports bind `tableId` and header `columnId` and listen for editor updates. Reader filters are local. Sheets are document data. The bounded evaluator accepts arithmetic, relative and absolute A1 references, cross-sheet ranges, SUM, COUNT, COUNTA, ROUND, ABS, MIN, MAX and AVERAGE. ExcelJS handles XLSX with size and cell limits. Keep originals for unsupported features.

[Drawing previews](../frontend/src/components/workspace/Diagram.tsx) render selected XML attributes into local SVG primitives. The optional Caddy image build argument `VITE_DRAWIO_SCOPES` accepts comma-separated `project:ID` or team-only `team:ID`. Empty disables hosted editing. Approval sends XML to `https://embed.diagrams.net` when an editor opens the frame. Messages must match both origin and frame. Comparing the open session XML to the latest rendered XML detects intervening changes. This client check cannot serialize racing writes. A named excerpt can carry a diagram. The include stores the chosen drawing page and layer. [Shared rendering](../api/internal/http/handler/shared.go) checks the source independently and returns excerpt text only.

GET `/api/documents/{id}/assets?view=lab&page=1` selects a [server-side definition](../api/internal/blocks/assets.go) by exact team, project, user and view name. Configure `KOLLAB_ASSET_VIEWS` only on the API replicas through protected configuration. Compose forwards it and defaults to an empty list. Use an individually authorized, read-only token and a trusted HTTPS origin. The following is a fictional example.

```json
[{"team":"t","project":"p","user":"u","name":"lab","server":"https://jira.example.invalid","token":"REPLACE_IN_SERVER_CONFIGURATION","schema":7,"keys":["LAB-1"],"attributes":{"12":"Service"},"tickets":false}]
```

Use `query` for administrator-approved AQL or `keys` for a fixed set. Keys take precedence. The [Data Center AQL request](https://developer.atlassian.com/server/jira-servicedesk/rest/v1005/api-group-assets---aql/) uses pages of 25, a ten-second timeout, no redirects, a schema check and explicit field projection. References resolve only within the current window of one or up to three pages. With `tickets:true`, adding `tickets=LAB-1` reruns the authorized query and uses its numeric object ID for [connected tickets](https://developer.atlassian.com/server/jira-servicedesk/rest/v1102/api-group-assets---object-connected-tickets/). Issue visibility depends on the configured Jira identity. The UI refreshes on focus or every minute. Verify response formats and grants against the deployed version before enabling any view.


## Acceptance ledger

Each row links implementation evidence to the [original criteria](31_confluence_plugin_requirements.md). The final column is still open unless a local test is identified as passing. A native alternative and a data migration are separate decisions.

| IDs | Delivered behavior | Remaining acceptance work |
| --- | --- | --- |
| M1, M2 | Occurrence inventory, nesting, available version attributes, source ZIP, file and page hashes, original download | Real edition and app inventory, external dependencies and file revision associations |
| M3 | One of editable, read-only or blocked per occurrence. Owner review CSV | Local reconciliation passes. Retirement and sign-off are external decisions |
| M4, M5 | Scoped mappings, excerpt dependencies, retry, optional previous manifest comparison, checked Trash rollback | Source ACL reconstruction, general link remapping, simultaneous imports and production cutover |
| D1, D2 | Local XML import, export, multipage preview, simple shapes, connections, zoom, layer filter, SVG download, optional hosted session | Full fidelity, accessible complex drawings and a live hosted save/reopen test |
| D3, D4 | Put a drawing in a named excerpt. Each include saves its own page/layer selection. Original ZIP retained | Layer groups, image-only pairings, revision-by-revision restore and multi-reader refresh rehearsal |
| D5, D6 | Local review and hosted session conflict checks, frame and origin checks, explicit build allowlist | Simultaneous writer races and assessment of a private editor deployment |
| G1, G2 | Page-aware source match, group flattening, layer mapping, labels and connectors to drawing XML | Legacy XML, history, UML, complex groups, precise rendering and duplicate filenames |
| G3, G4 | HTTP(S) shape links, reuse via excerpt, warning acknowledgement and stored warnings with original source | Internal linked-diagram navigation, exhaustive loss detection and signed static exceptions |
| V1 | Server capacity and closing checks, change identified votes, request retries | Concurrent final-slot test passes locally. Confirm source voting policies |
| V2 | Required choices, typed inputs, conditional questions, matrices built from adjacent 1–5 rating fields | Multi-section skip logic and vendor-specific validation |
| V3, V4 | Name omission, separate voting ledger, participant and results-reader lists, delayed reader totals, manager exports | Confidential anonymity review, delegated votes and source entitlement comparison |
| V5 | Manager-only, closed JSON archive with validated answers and question versions | Match historical versions, ballot policy and counts from an authorized source |
| T1, T2, T3 | Text, exact, date and number comparisons, sorting, standalone charts and live table aggregation by stored IDs | Merged and irregular cells, shared filter presets and representative chart comparisons |
| T4 | Bounded selectable-key left join, append and count/sum/average/min/max grouping | Composite keys, cross-page transforms and migration of used SQL expressions |
| T5 | XLSX and CSV output, XLSX import, literal dropdowns, formula subset, named excerpt range selection up to 1,000 cells | Workbook formatting, larger models, validation references and additional functions |
| T6 | A filter wrapped in a chart or pivot retains a single source and report. Complex configurations carry review warnings | Multi-level macro dependencies, workbook attachment conversion and formula comparisons |
| S1, S2 | Scoped form status preview with revision and status checks, undo, submit events and scheduled transitions | General page cleanup jobs, page/review listener coverage, operator-facing failure history |
| S3, S4, S5 | Typed native page components, authorized APIs and non-executing script inventory with review checklist | Rebuild specific interface extensions and endpoint contracts, compare dry runs and obtain owner decisions. No Groovy runtime |
| A1, A2 | Nested tab links, calendar and roadmap insertion, selected tabs, panel bodies, details and dividers | Keyboard and mobile acceptance, retained expand state |
| A3, A4 | Selected cards, heroes, web buttons, statuses, progress and UTC countdowns | Complex backgrounds, icons, configurable status dropdowns and visual sign-off |
| A5, A6 | Unsupported macro fallback, active markup excluded, native templates available and themed blocks | Numbered headings, LaTeX, approved embeds, design-template translation and print parity |
| F1, F2 | Versioned fields, typed defaults, conditional answers, stable records, revision checks, owner edits, same-form links and removal | Directory lookups, record-level binary files and cross-form relationships |
| F3, F4 | Owner, reviewer, editor projections, private field suppression, status board, table, agenda, month calendar, aggregate bars and CSV | Attachment policies, granular administrative roles and parity across vendor views |
| F5, F6 | Local approval rules, review history, manual simulation, inert mapped JSON import | Authorized ticket, mail, page and service actions, downstream replay checks, links between forms and contract reconciliation |
| E1, E2 | Unique names on edit and paste, stable IDs, block formatting, safe links, lists, tables, diagrams, workbook ranges and text-only display | Inline placement within a paragraph and authorized media |
| E3, E4 | Reviewed then live content, focus and interval refresh, separate source rights in shared rendering, same-space defaults and current publication guard | Historical pins, immediate revocation, full export checks and administrator-approved cross-space release |
| E5 | Unique page title and excerpt-name binding, unavailable sources fail closed | Space-qualified references, legacy aliases and rename/deletion rehearsals with real exports |
| J1, J2 | Scoped name discovery, exact per-user/view configuration, fixed keys or AQL behind document access | Version-specific Jira authentication, schema and add/remove testing |
| J3, J4 | Projected attributes, window CSV, reference navigation across up to three pages and opt-in ticket lookup | Inherited fields, full authorized dependency graph, live issue filtering and comparison |
| J5 | Named views, refresh timing and unavailable states | Legacy query and attribute ID migration, freshness and outage acceptance with an approved environment |

## Reproducible checks

- [Build the two fictional ZIPs and the closed poll](../examples/confluence-pilot/build.py) with `python3 examples/confluence-pilot/build.py`. [Pilot instructions](../user_guide/confluence_plugin_pilot.md) include expected outcomes.
- [Parser fixtures](../api/internal/migration/blocks_test.go) cover converted and blocked nested instances, duplicate IDs, dependencies, XML-only pages and drawing association. [Handler integration tests](../api/internal/http/handler/handler_test.go) run against both repositories. The [PostgreSQL pilot](../api/internal/http/handler/migration_test.go) verifies byte-for-byte original retrieval, rollback counts, reuse, changed copies and rollback exclusion.
- [State tests](../api/internal/blocks/records_test.go) exercise collection limits, roles, status changes, archived records and TLS fixture projection. [Frontend tests](../frontend/src/components/workspace/workspace.test.tsx) cover polling retries, ratings, excerpt rendering, diagram selections, ranges, formulas, XLSX lists, joins, CSV and conversion results. [Macro tests](../frontend/src/components/MacroBlockView.test.tsx) cover same-space and denied excerpt resolution.
- The bounded browser run used mocked responses in Default, Workbench, Editorial and Neobrutal, each in light and dark mode. It checked sample rendering, text/background colors, filtering, an XLSX download and absence of hosted editor frames. This does not establish vendor fidelity, mobile or print acceptance.


### Local verification results

The full frontend suite passed 230 tests in 41 files, including the generated handbook. TypeScript and the production build passed. ESLint reported 313 warnings and zero errors. Vite flagged large output chunks. The Go suite measured 67.7% statement coverage across packages. Go vet and the race detector for the collection and migration packages passed. Docker Compose configuration validation passed.

The local Docker VM lacked free space for ordinary Testcontainers data volumes. The Go suite used an ephemeral `GOFLAGS` test overlay adding a 384 MiB temporary memory filesystem at the PostgreSQL data directory to the four existing test container setups. The repository test logic and production settings are unchanged by this workaround. This verifies PostgreSQL behavior during a run. Persistence across a container replacement was outside that test.
