# 31. Confluence plugin replacement plan

**Decision draft · 16 December 2026 · Kollab baseline `6a3bc1e`**

[Space owner checklist](../user_guide/confluence_plugin_pilot.md) · [Tracking sheet](../user_guide/confluence_plugin_tracker.md) · [Migration engine](21_confluence_migration_engine.md) · [Macro roadmap](26_macro_roadmap.md) · [Verification evidence](#verification-evidence)

**Implementation update.** The findings below describe the original baseline. See [current implementation and open acceptance criteria](32_workspace_blocks.md) for the code delivered since that review.

**Recommendation.** Start with a read-only inventory and a reversible conversion pilot. Four products have meaningful overlap with Kollab today. Five need new functionality or an external system. None of the nine is cleared for complete replacement. Keep each original service available until its owner accepts the workflows and the migrated records.

The goal is to reproduce the work people do with these products. Running Atlassian binaries, executing imported scripts and matching a vendor's entire catalog are outside the proposed scope. Research covers vendor-documented capabilities across editions. The screenshot identifies products only. Versions, enabled features, actual macro names, usage counts, contracts and data locations are unknown. Assume **AURA** means appanvil's formatting suite and **Assets** means Atlassian's Jira Service Management Data Center macro. Confirm both in inventory.

## Decisions by product

| Product | What a Kollab user can do today | Main obstacle to switching | Proposed path |
| --- | --- | --- | --- |
| [draw.io](#drawio) | Insert a diagram block with XML and a preview | Hosted editor dependency, import and editing reliability | Validate embed, preserve originals and prove round trips |
| [Gliffy](#gliffy) | Attach an exported image | Editable source, revision history and references | Test conversion to one common diagram format |
| [Multivote & Enterprise Survey](#multivote) | No ballot or survey workflow identified | Voting rules, anonymity and historical responses | Build polling first, then questionnaires |
| [Table Filter, Charts & Spreadsheets](#tables) | Edit tables, preview files and render a configured chart | Live data binding, aggregation and workbooks | Split reporting from spreadsheet editing |
| [ScriptRunner](#scriptrunner) | Use product-specific actions and APIs | No general user-defined automation runtime | Rebuild required jobs as controlled actions |
| [AURA](#aura) | Compose tabs, cards, panels, banners and statuses | Converting nested content and specialized components | Map common macros to native blocks |
| [ConfiForms](#confiforms) | Record page properties and review pages | Independent records, permissions and workflows | Build a record service, then add actions |
| [MultiExcerpt](#multiexcerpt) | Select an excerpt by ID and display its text | Rich content, named references and reliable refresh | Extend native excerpts with stable references |
| [Assets – Confluence Macro](#assets) | No live Assets query identified | JSM identity, object permissions and AQL | Connect read-only to the existing system of record |

**How to read the requirements.** **Observed** means a narrow behavior was exercised. **Partial** means relevant code exists with gaps. **Unverified** means a decisive test could not be completed. **Missing** means no implementation of that workflow was found in the reviewed paths. Every row is a proposed requirement. The last column is the acceptance test for that row. Selection of optional work depends on actual usage. Product-level support requires successful migration **and** operation under real permissions.

### Assessment totals

| Scope | Observed | Partial | Unverified | Missing | Requirements |
| --- | ---: | ---: | ---: | ---: | ---: |
| Product workflows | 3 | 12 | 1 | 32 | 48 |
| Shared migration controls | 0 | 3 | 0 | 2 | 5 |
| Total | 3 | 15 | 1 | 34 | 53 |

The three observed behaviors are tab switching, rendering saved chart data and selecting a particular excerpt. The broader acceptance checks in these rows are still open. The counts describe the proposed scope, not a percentage of functionality delivered.

## First release criteria

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| M1 | Discover each app instance and its dependencies | Partial | Extend preview to report edition, app key/version, source space/page/version, macro ID/name, nesting, referenced files and external data. Reconcile counts with Confluence and app inventories. Flag archives with no usable page bodies. |
| M2 | Preserve source before transforming it | Missing | Keep an access-controlled source copy, parameters, body and file versions with checksums. Round-trip an unknown nested macro and duplicate filenames without guessing. Show a readable placeholder and recovery action. |
| M3 | Measure conversion by instance | Missing | Return one outcome per instance. Require editable, read-only, blocked or explicitly retired outcomes to sum to the inventory. Never count recovered text as an editable macro. |
| M4 | Preserve identity, links and privileges | Partial | Map source IDs to scoped target IDs before resolving references. Verify renamed pages, attachments, restricted sources, revoked users, shares, exports and search. Unresolved access denies display. |
| M5 | Rehearse replay, cutover and rollback | Partial | Repeat a pilot without duplicate objects or outbound actions. Apply an incremental change and roll back only the pilot's artifacts. Compare page trees, record counts, checksums and owner-approved screenshots. |

**Why this comes first.** The [preflight and converter](../api/internal/migration/confluence.go) scan HTML, HTM and XHTML entries. `entities.xml` helps recover hierarchy. It does not supply the complete page bodies in this path. An HTML export may also flatten macros before Kollab sees them. Only info, note, warning, tip, expand, status and code are on the preflight allowlist. The converter strips `ac:` and `ri:` tags, then places the result inside a text node. The [import handler](../api/internal/http/handler/migration.go) persists that result. A referenced file can transfer separately if its name resolves uniquely. The [wizard](../frontend/src/components/import/ConfluenceImportPage.tsx) can display “source preserved” even when the original structured source is gone. Correct this claim together with M2 and M3.

### Proposed implementation

Extend the existing `POST /api/migration/confluence/preview` and `POST /api/migration/confluence/import` handlers. Keep page counts for compatibility. Add an instance manifest and an immutable evidence record per import. Archive names alone cannot establish app identity. Map aliases using source edition, installed app metadata and captured fixtures.

```json
{
  "scopeId": "space-A",
  "source": {"space": "ENG", "pageId": "102", "version": 4, "macroId": "m7", "name": "drawio"},
  "requirements": ["D1", "D4"],
  "outcome": "blocked",
  "reason": "missing-editable-source",
  "previewAvailable": true,
  "sourceRef": "restricted-import-object-17"
}
```

A preview may be readable while the requirement for an editable diagram remains blocked. When no stable macro ID exists, record the source version, structural path and content fingerprint for manual reconciliation. Store references in the page. Keep raw input, record data and credentials out of page JSON and search indexes.

```mermaid
flowchart LR
    A[Space and app exports] --> B[Inventory and checksum]
    B --> C[Map identities and permissions]
    C --> D[Resolve sources and convert]
    D --> E{Acceptance tests}
    E -->|Pass| F[Owner review]
    E -->|Incomplete| G[Keep original and report gap]
    F --> H[Release one space]
    G --> B
```

## draw.io

[Vendor overview](https://marketplace.atlassian.com/apps/1210933/draw-io-diagrams-uml-bpmn-aws-erd-flowcharts) · [Embed protocol](https://www.drawio.com/docs/reference/embed-mode/) · [Diagram reuse](https://www.drawio.com/docs/integrations/atlassian/confluence/confluence-cloud-embed-diagram/) · [Concurrent editing in Data Center](https://www.drawio.com/blog/collaborative-editing-confluence-dc/)

The [insert menu](../frontend/src/components/EditorCanvas.tsx) creates a `drawio` macro. The [renderer](../frontend/src/components/MacroBlockView.tsx) loads `embed.diagrams.net`, exchanges XML and requests SVG. Its offline description is inaccurate. External processing needs an explicit space policy before confidential use.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| D1 | Create, edit, save and reopen diagrams | Unverified | Test a flowchart and a multi-page architecture drawing with labels, connectors, links and layers. Reopen from a second browser and compare structure and preview. Cancel must retain the last save. |
| D2 | View diagrams when the editor is unavailable | Partial | Provide zoom, accessible description, exportable preview and a clear failure state. Block editor access and verify the saved drawing remains readable. |
| D3 | Reuse one drawing with page and layer selections | Missing | Resolve a stable source reference per viewer. Two embeds must show their selected layers and follow a permitted update. |
| D4 | Import and restore editable originals | Missing | Associate source XML, attachments, previews and revisions with the right page. Restore a prior version and edit it. Preserve image-only material as read-only. |
| D5 | Handle concurrent edits | Missing | Test two simultaneous writers. Preserve both edits or require explicit conflict resolution. A lock is an interim option and does not establish real-time parity. |
| D6 | Enforce deployment policy | Partial | Restrict messaging to the configured editor origin and window. When external editing is disabled, prove zero outbound diagram traffic. Evaluate a supported private deployment separately. |

## Gliffy

[Product](https://marketplace.atlassian.com/apps/254/gliffy-diagrams-for-confluence) · [Attachment storage](https://help.gliffy.com/confluence/Content/GliffyConfluence/Diagrams-on-attachments-page.htm) · [Revisions](https://help.gliffy.com/confluence/Content/GliffyCommon/Viewing-revision-history.htm) · [Links](https://help.gliffy.com/confluence/Content/GliffyCommon/Linking-shapes.htm) · [Data Center conversion option](https://www.drawio.com/docs/integrations/atlassian/confluence/confluence-server/mass-import-gliffy-confluence-server/)

Kollab has generic [file previews](../frontend/src/components/DocumentPreviewer.tsx), Excalidraw and Mermaid. No Gliffy reader was found. Evaluate vendor-assisted conversion on a test copy of Confluence before building a dedicated parser. Confirm licensing, edition and conversion fidelity first.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| G1 | Recover source, preview and history | Missing | Pair Gliffy JSON or legacy XML with its rendered image, original identifiers and available revisions. Recover two identically named diagrams on different pages. |
| G2 | Maintain editable shapes and structure | Missing | Compare an organization chart, UML model and layered network diagram with their source. Move a shape, edit labels, save and reopen with connectors intact. |
| G3 | Preserve navigation and reuse | Missing | Resolve shape links, linked diagrams and repeated references. Check a renamed target and a restricted target with two readers. |
| G4 | Make conversion loss explicit | Partial | Store original plus preview and a per-object issue list. Require owner approval for a static image. Mark any required edit or missing link as blocked. |

## Multivote

[TNG product](https://marketplace.atlassian.com/apps/1210786/multivote-enterprise-survey-for-confluence) · [Vote limits](https://documentation.appsbytng.com/multivote-enterprise-survey-for-confluence/v4.4/Data-Center/configure-a-multivote) · [Survey types](https://documentation.appsbytng.com/multivote-enterprise-survey-for-confluence/v5.0/Data-Center/survey) · [Privacy settings](https://documentation.appsbytng.com/multivote-enterprise-survey-for-confluence/v6.7/Data-Center/settings) · [Response export](https://documentation.appsbytng.com/multivote-enterprise-survey-for-confluence/v7.2/Data-Center/export-survey-responses)

The [API routes](../api/internal/http/router.go) and editor contain no dedicated poll or survey service. A status badge records a page value. It cannot enforce ballot eligibility. The referenced TNG documentation spans versions, so compare the installed configuration before selecting the rules below.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| V1 | Run a quick single or multiple-choice poll | Missing | Enforce eligibility, per-person and per-option limits, changes and close time on the server. Concurrent votes for the last slot must respect the limit. |
| V2 | Build branching questionnaires | Missing | Support required choice, text, rating and matrix questions, validation and conditional sections. A changed answer must remove inapplicable responses from totals. |
| V3 | Separate anonymous and identified collection | Missing | Separate voter eligibility from anonymous answers. Test duplicate prevention, irreversibility, permitted repeat responses and absence of identity in results, exports and logs. Require privacy review before enabling anonymity. |
| V4 | Manage results and voting rights | Missing | Define participant, manager and results-reader roles. Check closed polls, result visibility, optional delegation and restricted CSV export against a known tally. |
| V5 | Preserve historical evidence | Missing | Reconcile response counts, question versions, totals and privacy settings using authorized app exports. Archive unverifiable polls as closed. Never infer a voter from page history. |

## Tables

[Stiltsoft feature set](https://marketplace.atlassian.com/apps/27447/table-filter-charts-spreadsheets-for-confluence) · [Data Center guide](https://docs.stiltsoft.com/tfac/dc-server/welcome-to-table-filter-charts-spreadsheets-for-confluence-42239760.html) · [Table Transformer](https://docs.stiltsoft.com/tfac/cloud/table-transformer-42241552.html)

The [table controls](../frontend/src/components/TableBubbleToolbar.tsx) edit structure. The [chart renderer](../frontend/src/components/MacroBlockView.tsx) uses saved data. No corresponding chart insertion command was found in the editor menu. [File previews](../frontend/src/components/DocumentPreviewer.tsx) can display CSV or route Office files to a converter. The [HTML exporter](../api/internal/document/exporter.go) emits explanatory text for a chart.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| T1 | Filter and sort tables interactively | Partial | Add typed numeric, text, date and dropdown filters, multi-column sorting and reset. Two readers can use different views without rewriting source cells. |
| T2 | Create charts from saved values | Observed | A seeded two-bar chart rendered. Expose chart insertion, validate data and test bar, line and pie with legend, accessible values and export. |
| T3 | Bind live charts to tables and filters | Missing | Use stable table and column IDs. Change a row and a filter, then verify chart values and totals. Include Gantt when the source uses it. |
| T4 | Pivot, merge and transform multiple tables | Missing | Support grouping, aggregates, joins and equivalent calculations over permitted rows. Reproduce a reference report and explain unsupported SQL expressions. Use a bounded data evaluator. |
| T5 | Edit spreadsheets | Missing | Evaluate a workbook engine for XLSX import/export, sheets, formulas, cell references, dropdowns and range reuse. Recalculate a sample workbook and compare values, errors and formats after reopening. |
| T6 | Preserve live dependencies on import | Missing | Parse nested filters, charts, tables and workbook files. Modify one source after migration, verify affected reports update and ensure restricted rows never enter shared totals. |

## ScriptRunner

[Product](https://marketplace.atlassian.com/apps/1215215/scriptrunner-for-confluence) · [Data Center scripting](https://docs.adaptavist.com/sr4c/latest/get-started/scripting-resources/) · [Cloud and Data Center differences](https://docs.adaptavist.com/sr4cc/latest/migration/feature-parity/)

[Built-in routes](../api/internal/http/router.go) and [integration configuration](../api/internal/integration/service.go) provide useful actions. The WebAssembly model in [plugins.md](../plugins.md) is a design proposal. No installable ScriptRunner, Groovy or general script host was identified. Catalog actual scripts, execution identity, trigger, inputs, effects, frequency, last use and business owner. Only reimplement approved outcomes.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| S1 | Bulk administration and one-off maintenance | Partial | Offer approved operations with preview, scope and change log. Compare a label or page cleanup with an expected target list and verify rollback. |
| S2 | Scheduled jobs and event listeners | Missing | Run rules against page, review or schedule events. Replaying an event after a worker restart must cause one effect, with retries and a visible failure record. |
| S3 | Custom macros and interface extensions | Missing | Map existing macros, panels and conditions to reviewed components with typed inputs. Verify reader/editor behavior, export fallback and administrator disablement. |
| S4 | Custom endpoints and integrations | Missing | Inventory REST contracts, callers and authentication. Recreate necessary operations with scoped permissions, limits and audited calls. Test a valid call, denied caller and duplicate delivery. |
| S5 | Retire or replace each legacy script | Missing | Preserve source in restricted storage without running it. Compare legacy and replacement output using a dry run. Every enabled script needs an owner, replacement or signed retirement. |

**Decision.** Direct execution of imported Groovy is excluded. If exact code portability is mandatory, retain the workflow on its existing platform until its owner approves a replacement.

## AURA

[Formatting suite](https://marketplace.atlassian.com/apps/1221974/aura-content-formatting-macros-tabs-latex-html-in-confluence) · [Edition and nesting differences](https://appanvil.atlassian.net/wiki/spaces/AC/pages/1919778822/What%2Bare%2Bthe%2Bdifferences%2Bbetween%2BAura%2BData%2BCenter%2BAura%2BCloud)

Start with [layout nodes](../frontend/src/editor/extensions/LayoutNodes.ts), [callouts](../frontend/src/editor/extensions/CalloutPanel.ts), [status](../frontend/src/editor/extensions/InlineStatus.ts) and the [editor menu](../frontend/src/components/EditorCanvas.tsx). Reuse native blocks where the source behavior matches. Check hierarchy and actions as well as appearance.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| A1 | Switch between tabbed sections | Observed | Two synthetic tabs switched in read mode. Test keyboard navigation, child tabs, links into a tab and retained content after save. |
| A2 | Present panels, expandable sections and dividers | Partial | Map panel intent and body, heading, open state and nesting. Compare a panel inside a tab with the original on mobile and desktop. |
| A3 | Build landing pages with cards, buttons, heroes and backgrounds | Partial | Reuse cards and hero blocks. Verify each target, icon, call to action, responsive order and approved style against a real landing page. |
| A4 | Display statuses, progress and countdowns | Partial | Map statuses and dropdown options. Add progress and time-based blocks where used. Test read-only access, timezone changes and expired dates. |
| A5 | Handle advanced content | Missing | Inventory numbered headings, LaTeX, embeds and custom HTML individually. Render supported cases safely and provide a labeled fallback for disallowed content. Never execute imported active markup. |
| A6 | Convert designs and reusable templates | Missing | Preserve nesting, links and reading order with theme tokens. Validate default, Workbench, Editorial and Neobrutal in light and dark modes plus printable output. |

## ConfiForms

[Forms and workflows](https://marketplace.atlassian.com/apps/1211860/confiforms-data-forms-workflows-for-confluence) · [Edition guidance](https://confiforms.com/) · [Forms, views and workflows](https://confiforms.com/confiforms-forms-basics) · [Jira actions](https://confiforms.com/jira-issues-in-confluence-with-confiforms)

[Properties, reports and reviews](../frontend/src/components/MacroBlockView.tsx) operate on documents. A form requires independent submissions. Define versioned form schemas, records, file associations, permissions and workflow history within the owning space. Share field definitions with surveys while keeping anonymous responses separate.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| F1 | Design forms and conditional rules | Missing | Create required text, number, date, selection, person, file and lookup fields. Enforce conditional visibility, defaults and validation on the server. Retain earlier schema versions. |
| F2 | Submit and manage independent records | Missing | Create, read, update and delete records with stable IDs, ownership, revision checks and file links. Two submissions on one page must survive edits and page rollback. |
| F3 | Apply form, record and field permissions | Missing | Test submitter, owner, reviewer and administrator access. Enforce equal restrictions in direct reads, attachments, views, notifications, search and exports. |
| F4 | Offer multiple views of the same records | Partial | Reuse report and calendar presentation where appropriate. Update one approved record and verify consistent table, card, calendar and chart results. |
| F5 | Automate approvals and downstream actions | Missing | Rebuild used rules for approval, Jira requests, page creation, email and web services. Simulate a timeout and retry without creating two tickets. |
| F6 | Migrate data and integration contracts | Missing | Obtain schema, records, relationships, files and rules from authorized app exports or APIs. Reconcile counts and representative linked records. Import with notifications and actions off. |

## MultiExcerpt

[Appfire overview](https://marketplace.atlassian.com/apps/169/multiexcerpt) · [Data Center user guide](https://appfire.atlassian.net/wiki/spaces/ME/pages/289476830/User%2BGuide%2B-%2BServer%2Band%2BData%2BCenter) · [Cloud enhanced permissions](https://appfire.atlassian.net/wiki/spaces/ME/pages/3642327046/MultiExcerpt%2BEnhanced%2BPermissions%2B-%2BCloud)

The [excerpt node](../frontend/src/editor/extensions/Excerpt.ts) accepts rich blocks and an `excerptId`. The [include UI](../frontend/src/components/MacroBlockView.tsx) lists excerpts from a selected page in the current document tree and resolves text by ID. It prefers a reviewed source and can fall back to live content. [Shared rendering](../api/internal/http/handler/shared.go) uses the [document service](../api/internal/document/service.go) to substitute text. A successful UI test alone cannot prove backend authorization.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| E1 | Select multiple excerpts from a source page | Observed | The second of two test excerpts rendered. Add explicit unique display names and keep IDs stable through rename, reorder and copying. |
| E2 | Embed rich content in block and inline modes | Partial | Preserve lists, links, formatting, tables and authorized media. Validate allowed inline content and prevent recursive includes. |
| E3 | Update all permitted consumers | Partial | Define draft, reviewed and pinned behavior. Invalidate stale includes after publish, edit, delete or revoke. Verify two open pages and exported copies against the intended version. |
| E4 | Reuse content across pages and spaces safely | Partial | Check both source and destination for direct and shared access. Test revoked, denied and anonymous readers through real endpoints. Default to same-space references. Require an explicit release policy for isolated destinations. |
| E5 | Migrate excerpt names and include relationships | Missing | Resolve legacy space, page and name to a durable ID after target creation. Verify two pages with identical names, a moved source, a missing excerpt and a cycle. Never silently substitute the first excerpt for a broken named reference. |

## Assets

[Atlassian Assets macro](https://marketplace.atlassian.com/apps/1216074/assets-confluence-macro?hosting=datacenter&tab=overview) · [Data Center configuration](https://confluence.atlassian.com/servicemanagementserver/setting-up-assets-confluence-macro-1528531054.html)

The [Jira adapter](../api/internal/integration/jira.go) returns example issue data. Jira issue queries and Assets object queries are separate capabilities. Treat Jira Service Management (JSM) as authoritative. Confirm deployment edition, version, schema IDs, authentication, user mapping and network access. If the source is Cloud, reassess its API and authorization before implementation.

| ID | Requirement | Today | Work and acceptance |
| --- | --- | --- | --- |
| J1 | Establish read-only, space-scoped connectivity | Missing | Validate a permitted account and a denied account against a test schema. Keep credentials out of pages and browser responses. Disable the connector and verify cached restricted results disappear. |
| J2 | Query objects or select fixed keys | Missing | Select a schema and run Assets Query Language (AQL). A newly matching object appears in a dynamic list while a fixed selection keeps its membership. Verify pagination and empty results. |
| J3 | Show object details, lists and CSV | Missing | Configure attributes including inherited and referenced fields. Compare object values, ordering, links and permitted CSV columns for two viewers. |
| J4 | Explore dependencies and related issues | Missing | Render inbound and outbound references and related Jira issues. Suppress inaccessible nodes, counts and links. Handle cycles and offline states. |
| J5 | Migrate saved views with freshness controls | Missing | Map legacy schema and attribute IDs, query text and selected keys. Compare results with JSM. Display last successful refresh, restrict caches by viewer and space and deny access when authorization is unknown. |

## Delivery sequence

Start discovery for **all nine** immediately. Use the [workflow tracking sheet](../user_guide/confluence_plugin_tracker.md) to capture decisions by space. Rank each workflow by active users, affected pages, business impact, confidentiality, external dependencies and availability of a fallback. A single critical approval can outrank hundreds of decorative panels. The sequence below assumes that readable content, editing continuity and recovery come first. Promote any business-critical dependency before its space moves.

| Stage | Accountable role | Scope and dependency | Exit decision |
| --- | --- | --- | --- |
| 0. Inventory | Migration lead and space owners | M1. Collect the [pilot evidence](../user_guide/confluence_plugin_pilot.md) and record exact editions and must-have outcomes. Start the JSM access and diagram editor feasibility checks here. | Every used app, script and dataset has a named owner and known source. |
| 1. Preserve | Import and platform engineers | M2–M5. Create fixtures, source storage, identity map, scoped authorization, conversion report and rollback. | A repeat import loses no source and produces no duplicate records or external actions. |
| 2. Reuse native blocks | Editor and import engineers | A1–A6 and E1–E5. Implement common formatting, then reference resolution and authorization. | One landing page and one restricted reuse chain pass owner review and export tests. |
| 3. Diagrams | Editor and integration engineers | D1–D6, then G1–G4. Resolve hosted versus private editing before converting Gliffy at scale. | Compare source and converted drawings. Approve editable results or record exceptions. |
| 4. Data and reporting | Data and editor engineers | T1–T4 and T6. Build shared typed views. Evaluate T5 as a separate workbook dependency. J1–J5 may proceed independently once the access model is proven. | Reports reconcile with the source. Every required workbook and asset view passes its own tests. |
| 5. Records and automation | Application and platform engineers | F1–F4, V1–V5 and S1–S4. Reuse validated fields, role checks and durable job handling. Finish F5–F6 and S5 before enabling outbound actions. | Reconcile submissions, permissions, survey privacy and dry-run outputs. Owner approves each enabled action. |
| 6. Space cutover | Space owner and operations | Rehearse the final delta and rollback. Freeze or reconcile source writes, import once, then enable approved connectors and jobs individually. | Retire the source only after acceptance and recovery sign-off. |

### Decisions that require evidence

- **Diagram deployment.** Test the supported embedded editor in the intended network. If a space disallows external processing, keep editing disabled until an approved private option passes D6. Do not promise offline support.
- **Workbook engine.** Evaluate a maintained component against the actual formulas, formats, file sizes, license and private deployment requirements before estimating T5. Preserve the workbook if compatibility is insufficient.
- **Automation.** Prefer a versioned catalog of limited actions. Assign each run an initiating identity, space, idempotency key, timeout and audit record. Keep secrets in scoped connector storage. Require separate approval for any general code execution capability.
- **Space isolation.** The current release uses shared infrastructure. Design new records, files, caches and jobs with explicit space ownership and a replaceable storage boundary. Under future database-per-space operation, avoid direct cross-database joins and shared credentials. Default cross-space reads to denied. Use explicitly approved, revocable publication for reusable material. See [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
- **Product choice.** For every required workflow select native support, conversion, a maintained connector, an approved read-only archive or continued use of the source. Record unsupported requirements and owner decisions individually. Do not infer a feature percentage from these rows.

## Verification evidence

All checks used local code at the baseline above. No production edits, customer exports, user ballots or live Jira records were used.

| Check | Result | What it establishes |
| --- | --- | --- |
| Backend packages | Migration and document suites passed. All six existing Confluence handler tests passed. | Existing checks cover preview, page creation, hierarchy, retry, referenced file transfer and ambiguous names. |
| Synthetic HTTP import | 10 pages created, HTTP 200, nine warnings, zero interactive conversions. | Import success can coexist with complete loss of interactive macro behavior. |
| Frontend tests | 56 passed in [mode checks](../frontend/src/components/MacroBlockView.modes.test.tsx), [macro behavior](../frontend/src/components/MacroBlockView.test.tsx) and [handbook tests](../frontend/src/editor/showcase.test.ts). | These include mocked dependencies. They do not certify external integrations. |
| Local browser, mocked API | Switched between two tabs, rendered two chart bars from supplied data, displayed the second excerpt, then displayed an unavailable state after a simulated 403 and reload. | Narrow read paths for A1, T2 and E1. A real authorization and revocation test remains outstanding. |
| Embedded diagram editor | The editor dialog opened. The frame request to `https://embed.diagrams.net/` returned HTTP 403 in the test environment. | D1 remains unverified. The cause and production behavior are unknown. |

### Repeat the checks

From the repository root, run the following commands in their respective directories.

```sh
(cd api && go test -count=1 ./internal/migration ./internal/document)
(cd api && go test -count=1 ./internal/http/handler -run '^TestConfluence')
(cd frontend && npx vitest run src/components/MacroBlockView.test.tsx src/components/MacroBlockView.modes.test.tsx src/editor/showcase.test.ts)
```

The additional one-off probe used the in-memory repository and HTTP test recorder from [migration tests](../api/internal/http/handler/migration_test.go). It is separate from the commands above. Recreate a ZIP with ten XHTML files, each containing a distinct title and one block of this shape.

```xml
<ac:structured-macro ac:name="drawio" ac:macro-id="id-0">
  <ac:parameter ac:name="mode">marker0</ac:parameter>
  <ac:rich-text-body><p>Sample 0</p></ac:rich-text-body>
</ac:structured-macro>
```

Use the synthetic names `drawio`, `gliffy`, `multivote`, `table-filter`, `scriptrunner`, `aura-tabs`, `confiforms`, `multiexcerpt`, `assets` and `info`. These are synthetic inputs. Confirm the actual vendor identifiers from the source instance. Call preflight and post the archive as `backup` with `teamId` to the import handler. Inspect the stored node types and original parameter names. All ten bodies became paragraph text, including the allowlisted info panel. No original structured macro element survived. Check actual exports separately for aliases, rendered-only HTML and plugin data held outside pages.

For implementation, turn owner-approved fixtures into regression tests using both in-memory and PostgreSQL repositories, React component tests and browser flows. Test with two roles and two spaces. Include source revocation, nested content, deleted files, duplicate identifiers, external outages, export, restore and replay. Keep backend statement coverage above 60%.

### Sign-off record

Record one row per owner-designated workflow. A critical failure keeps the affected space on its source. An archive is acceptable only when the owner explicitly accepts losing interactivity.

| Space and owner | App, edition and version | Requirement IDs | Source sample and expected result | Evidence and disposition | Owner decision and date |
| --- | --- | --- | --- | --- | --- |
| Pending inventory | Pending inventory | M1–M5 plus applicable IDs | Awaiting representative exports | Open | Pending |
