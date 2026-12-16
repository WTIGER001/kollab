# 34. Editor fix and plugin audit follow-up

16 December 2026 · Local changes after the [eight-app audit](33_confluence_plugin_audit.md)

The [acceptance ledger](32_workspace_blocks.md#acceptance-ledger) tracks outstanding requirements. [Author instructions](../user_guide/workspace_blocks.md) cover the current controls. The items below describe the local implementation. Testing used synthetic documents, archived examples and test servers.

## Shared editor fix

[EditorCanvas](../frontend/src/components/EditorCanvas.tsx) previously suppressed the update event on mode changes. Mounted node views kept their previous editable state until a selection transaction. [useEditorMode](../frontend/src/hooks/useIsEditable.ts) synchronizes an existing live editor in a layout effect and lets Tiptap emit its update. The unchanged document fails the autosave predicate. [The regression test](../frontend/src/hooks/useIsEditable.test.ts) checks the editor state object, update, transaction and save behavior across both transitions.

## Existing blocks extended

| Requirements | Behavior and implementation | Still open |
| --- | --- | --- |
| AURA A1–A2 | [Tabs](../frontend/src/components/editor/TabsNodeView.tsx) copy the current path and `#tab=<tabId>`, excluding the query. On load or hash change each ancestor selects the panel containing the target. The slash menu exposes the existing Team Calendar and Roadmap Planner renderers. | Imported template fidelity, advanced embeds, math and mobile sign-off. |
| MultiExcerpt E1–E4 | [Paste handling](../frontend/src/editor/extensions/copiedBlocks.ts) preserves unique IDs, replaces collisions and suffixes duplicate names. [Name edits](../frontend/src/components/ExcerptView.tsx) compare trimmed, case-insensitive names without changing the ID. An optional numeric `requiredPublication` compares the current approved version in the [page](../frontend/src/components/MacroBlockView.tsx) and [shared text](../api/internal/document/service.go). Unpublished or changed sources are unavailable under this guard. | No archived snapshot lookup, immediate revocation guarantee, arbitrary media, cross-space release or placement inside a paragraph. |
| Table Filter, Charts & Spreadsheets T1, T3–T6 | [Reports](../frontend/src/components/workspace/TableReport.tsx) bind `leftKey` and `rightKey` to column IDs. Old reports default to first columns. Missing selected keys require rebinding. View-local filters and sorting follow IDs. Exact filters list distinct values. The [calculator](../frontend/src/components/workspace/calculations.ts) supports absolute A1 syntax, ABS, ROUND and COUNTA. Min and max extend grouping. The [importer](../api/internal/migration/blocks.go) keeps a nested single-table report and flags saved chart or pivot semantics for review. | Composite joins, SQL translation, full workbook fidelity and arbitrary dependency chains. |
| Gliffy G1–G4 | [Conversion](../frontend/src/components/workspace/gliffy.ts) flattens group offsets, maps recognized layers, carries one validated HTTP(S) shape URL and reports losses. The [review](../frontend/src/components/workspace/Diagram.tsx) requires acknowledgement when warnings exist and keeps them in `conversionIssues` alongside the original JSON and converted XML. [PageFiles](../api/internal/migration/fingerprints.go) matches known page IDs against attachment directories for conversion, hashing and upload. Ambiguous matches stay unresolved. | Legacy XML, linked diagrams, revision pairing and exact rotations or complex shapes. Hidden content can become visible. Review in a restricted destination. |
| Multivote V3–V5 | [Collection state](../api/internal/blocks/records.go) gates totals for all non-managers with `resultsAfterClose`. An archived collection stays closed. Question versions and per-version response counts are available to managers. | Name omission allows inference. Confidential elections, delegation and vendor reconciliation remain open. |
| ConfiForms F1–F6 | [Collection](../frontend/src/components/workspace/Collection.tsx) uses the existing [calendar localizer](../frontend/src/components/workspace/calendar.ts) and only the viewer’s filtered records. Each date becomes a local all-day event. The optional `related` field on repeatable forms references another submission by this owner in this collection. The server rejects foreign and self links and deletion of referenced targets. Reviewers receive only allowed field values. | Cross-form relationships, binary fields per submission, directory-backed people and external actions. |
| ScriptRunner S1–S2 | Manual rules reuse the collection transaction and approval history. A change in the target records, revisions or transitions invalidates a preview. | General page administration, custom listeners and external endpoints require an explicit contract. Imported scripts stay inert. |
| Assets J1–J4 | [Discovery](../api/internal/http/handler/workspace_blocks.go) returns only matching view names. [Projection](../api/internal/blocks/assets.go) resolves references within up to three approved pages. | Live Jira grants, inherited fields, arbitrary graph traversal and saved-query migration. |

## API and data compatibility

POST `/api/documents/{id}/blocks/{block}` still uses the existing schema version and request ID. A manager sends `operation: "preview"` and echoes the returned `preview` array as `targets` for `run`. The server recomputes the entire list under the collection lock. Stale previews return HTTP 409. Refresh and preview again. Each target has this shape.

```json
{"id":"record-7","revision":3,"before":"review","after":"approved"}
```

Deploy the UI and API together. Earlier clients sent string IDs. No new SQL migration is required beyond the [existing workspace block tables](../api/internal/postgres/migrations/0019_workspace_blocks.sql). Collection data continues to use HTTP and the existing JSON state. Editing a view, selecting a month or previewing a rule does not create document history.

Manager exports can include `history` alongside `schema` and `records`. Historical definitions exclude rule and membership lists. Imports clear grants and actions, validate each row against its referenced schema and reject missing or duplicate versions. Missing row versions default to the current schema. Missing revisions default to 1. A source with only one schema can still be imported. Keep the original vendor archive separately.

GET `/api/documents/{id}/assets?views=1` checks document access and the configured user, team and project. Duplicate names in that scope fail closed. With `view=lab&page=1&window=3` the API issues up to three sequential requests for 25 objects each. An invalid response or duplicate key fails the window. Both ends of a reference must pass the same projection. Ticket lookups repeat the projection. Credentials and raw saved queries stay on the server.

## Macro Showcase

Keep the [showcase entries](../examples/kollab-team/showcase.mjs) and [generated content checks](../frontend/src/editor/showcase.test.ts) current when adding a workflow. New block types get a dedicated page. Changes to an existing type extend its exercise. The directory, tour links and page keys stay stable.

The [workshop presets](../frontend/src/components/workspace/workshop.json) supply both the handbook setup notes and the editor’s unsaved defaults when `config.workshopExample === true`. A manager still has to save the collection settings. A configured server schema takes precedence. No answers or permissions ship with examples. The builder hashes the presets. The [collection test](../api/internal/blocks/records_test.go) submits linked Studio and Library requests in memory and expects one proposed transition.

Roadmap and calendar insertion reuse the existing saved JSON blocks. Calendar dates are validated before rendering. Timeline rows use whole months with a nonnegative start and a positive duration. Long timelines use up to 24 column labels. The calendar and live form month view share theme tokens and the date localizer.

## Verification

- [Editor](../frontend/src/hooks/useIsEditable.test.ts), [paste](../frontend/src/editor/extensions/copiedBlocks.test.ts) and [workspace](../frontend/src/components/workspace/workspace.test.tsx) regressions cover the mode switch, IDs, report keys, formulas, drawing warnings, calendar and request picker.
- [Handler tests](../api/internal/http/handler/handler_test.go) exercise view discovery and stale previews in memory and PostgreSQL. [Collection tests](../api/internal/blocks/records_test.go) cover archive versions, delayed totals, related records and a TLS Assets fixture. [Migration](../api/internal/migration/blocks_test.go) and [document](../api/internal/document/service_test.go) tests cover source ownership, nested reports, approved versions and duplicate IDs.
- Browser checks used a local synthetic page in Default, Workbench, Editorial and Neobrutal, each in light and dark modes. The five observed controls were Add Tab, Review Gliffy JSON, Source table, Approved view and Add row. Each appeared on Edit and disappeared on Done with no intervening document click and zero page saves. Separate checks exercised nested tab links, calendar selection, Assets suggestions and the three-page control. No restricted export, live Jira instance or deployed Kollab server was used.
