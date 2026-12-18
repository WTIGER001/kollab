# Maintained Kollab handbook archive

The [showcase source directory](../examples/kollab-team/README.md) produces an additive `kollab.scope.v1` team transfer ZIP and a separate full-server `kollab.database.v2` backup, each containing a Kollab team and three projects. It exercises existing APIs, editor schemas, and restore semantics using the existing production export, preview, import, and restore endpoints.

## Build pipeline

```mermaid
flowchart LR
  Docs[User guides and design references] --> Builder[Markdown and macro converter]
  Pages[Curated pages and catalog] --> Builder
  Slides[Slide source] --> Deck[Validated editable PPTX]
  Deck --> Builder
  Builder --> JSON[Generated content and manifest]
  JSON --> Schema[Real editor schema validation]
  JSON --> PG[Disposable PostgreSQL]
  PG --> Export[Production ZIP export handler]
  Export --> Restore[Production restore handler]
  Restore --> Check[Compare tables and uploaded bytes]
  Check --> TeamExport[Production team export]
  TeamExport --> TeamImport[Preview and additive team import]
  TeamImport --> TeamCheck[Re-export and compare content and files]
  TeamCheck --> Artifact[Team ZIP and separate full-server recovery files]
```

## Source model and identity

`catalog.json` identifies the team, project metadata, and selected reference pages. Curated Markdown pages use stable source keys. `build.mjs` derives deterministic UUIDs from those keys and resolves `page:key`, `id:key`, and `asset:key` references before serialization. Titles can change without changing identity. Changing a key creates a new identity and requires reference review.

Ordinary Markdown becomes native Tiptap blocks and marks. A `mermaid` fence becomes a `macroBlock` with `attrs.type=mermaid`. The converter adds Mermaid configuration that disables HTML labels, retaining native SVG text labels through the application sanitizer, which intentionally removes `foreignObject`. A `kollab` fence contains an explicit native editor node, supporting containers such as `cardsGrid`, `tabsContainer`, `details`, and `layoutSection`, alongside atom macros. The converter respects code-mark exclusions and preserves text when ProseMirror normalizes adjacent text nodes.

The generated `kollab.showcase.content.v1` file is a build input, **not an import payload for a production endpoint**. It contains a closed set of authored table rows, asset source paths, hashes, and page metadata. No credentials, provider connections, or global settings are accepted from this content model.

## Macro Showcase

[showcase.mjs](../examples/kollab-team/showcase.mjs) groups 32 `macroBlock` types and 15 native editor examples. Its `showcase(id)` function emits Markdown and fenced editor JSON. The directory uses the stable key `macro-showcase` beneath `features-home`. Every `macro-<type>` page is a direct child. Categories are headings, so a category change preserves URLs. A collapsed Children Display on the directory demonstrates the populated case for this otherwise flat hierarchy.

[build.mjs](../examples/kollab-team/build.mjs) omits the standard properties header and source footer on showcase pages. It indexes the real Page Properties example under `Workshop room`, which drives the sibling Properties Report. Excerpt Include resolves `id:macro-excerpt` and excerpt `arrival` within Features. The table report targets `tableId=workshop` and the header IDs `track` and `minutes`. The file examples have three dedicated attachment records because lookup is scoped to the active page.

The exported `collections` object contains starter questions only. The page stores a stable `config.blockId` UUID. To initialize the examples in an existing project, resolve the destination document IDs, then use the [collection configuration contract](32_workspace_blocks.md) with the corresponding kind, a fresh request UUID and version zero on each new collection. Never overwrite an existing collection. A scoped ZIP does not carry these records or participants. Each new installation must configure them separately. Editor access governs management and page readers can participate. The generator never contacts external providers.

[showcase.test.ts](../frontend/src/editor/showcase.test.ts) checks the rendered macro branches, grouped workspace types and editor insertions against the dedicated examples. It also verifies navigation in both directions, callout coverage, report input columns, workbook results and Gliffy conversion. Add a matching example when registering another renderer. Update the explicit native list for a new native node.

### Guided navigation

The builder flattens the category keys in display order. It inserts a native `aura-action` in the directory introduction and at the end of each example. The last button returns to the directory. The builder resolves each `page:macro-…` reference into a relative team/project document path in `config.url`. The [transfer planner](../api/internal/transfer/plan.go) remaps this field during import. The page title supplies the visible destination. The examples remain usable without a navigation API or a special sidebar sort order.

[Presentation](../frontend/src/components/workspace/Presentation.tsx) uses React Router’s `Link` for relative and same-origin team document paths with an optional project segment. A normal click changes the active document while keeping the workspace layout and sidebar mounted. External web addresses and views outside the router use ordinary anchors. Internal buttons can request an `arrow-right` or `return` icon. The icon is decorative and the button uses the theme’s primary color and contrasting text. The [handbook tests](../frontend/src/editor/showcase.test.ts) compare the directory lists with the full path through the examples and exclude navigation buttons from macro coverage.

## Materialized relationships

The builder emits teams, projects, document hierarchy, version checkpoints, page properties, review state, tags, comments, tasks, attachments, image metadata/library membership, and reusable templates. It creates the normalized property index explicitly because inserting document rows does not invoke the document-save service. An assigned task includes a textual `@username` that the current task extractor recognizes, plus a native mention for the inline user control.

Every page receives a named `Training baseline` version. Review metadata begins in draft, except the collaboration laboratory's illustrative in-review state. The package does not fabricate approvals, page-usage analytics, external issues, or AI results. Fixed September 2026 dates are illustrative source content.

Attachments use ordinary `attachments/<id>_<filename>` storage keys. The course-cover image also has an image-service original key and a team library record. Hashes bind metadata to exact source bytes. The archive test checks every stored asset after restoration.

## Archive construction and security boundary

`TestKollabShowcaseArchive` in [showcase_archive_test.go](../api/internal/http/handler/showcase_archive_test.go) initializes a disposable pgvector/PostgreSQL container with the actual migrations, permission bootstrap, and sync tracking. It deliberately accepts no database URL. Authored columns are inserted using parameterized JSON conversion, leaving omitted columns to current database defaults. A closed table allowlist constrains source insertion.

The test creates one local demo administrator with a cryptographically random password and a bcrypt hash. It assigns the standard administrator and scoped ownership roles through the permission service. No fixed demo password is committed. Private outputs use mode 0600 and an ignored `dist/` directory.

The production `SystemHandler.Backup` creates the archive. Verification changes document titles and inserts an unrelated upload, then invokes `SystemHandler.Restore` through a multipart request. It compares every exported table as canonical unordered row sets, verifies upload hashes and removal of the unrelated file, and checks the restored password and administrator role. The same test then calls `ExportScope` for the complete source team, decodes the resulting `kollab.scope.v1` ZIP, and sends multipart requests through `PreviewScope` and `ImportScope` with an existing local owner. It re-exports the new team, compares every portable table count and the multiset of uploaded-file hashes, and verifies that the source team and accounts remain intact. Only a passing run writes both ZIPs, full-server credentials, and SHA-256 checksums.

These handler calls exercise serialization and restore directly; they do not replace the separate router authorization tests or a browser integration test. No Go server needs to run for this archive verification.

## Archive selection

`dist/kollab-handbook-team.zip` contains `scope.json` and `files/`, and is the default demonstration installation path through Team & project transfer. It excludes credentials, source ACLs, and installation configuration. Each import creates new identities and rewrites included resource links; it does not update a previous import.

`dist/kollab-handbook.zip` retains `database_seed.json` and `uploads/` for full-server recovery tests. Passing it to the scope decoder produces `unexpected ZIP entry`. Keeping distinct filenames prevents a ZIP extension from implying that these contracts are interchangeable.

## Compatibility and update policy

The archive contains the actual schema migration ledger and permission tables from the tested revision. It excludes installation coordination state according to the production exporter. Restore requires a matching table set and migration version/checksums. Rebuild after schema changes; do not relabel an old archive as compatible.

Source hashes detect stale reference pages, curated pages, catalog, converter, and slide source. Asset hashes detect a regenerated deck or image that needs content regeneration. The frontend test loads every generated document and template through the registered editor schema, checks text preservation, internal URLs, excerpt targets, attachment ownership, macro renderer availability, project names, and populated properties.

The publication workflow is one-way: Git sources generate a demonstration snapshot. A restored workspace can be edited, but it does not automatically synchronize those edits back to the repository. Additive team import is supported; updating or merging into an earlier imported team remains outside this package's contract.

See the [user guide](../user_guide/kollab_handbook.md) for restore and teaching instructions.

## AI guides in Features

The optional `intro` field on a reference group selects a curated Markdown parent. The builder records its source hash and uses the same stable page key as a generated parent. The [AI walkthrough](../examples/kollab-team/pages/ai-maintenance.md) links to the two guide children using their source keys. The catalog, editor JSON and version baselines remain deterministic. Installation-specific release identifiers belong on the deployed copy only. See the [review workflow](37_ai_maintenance_release.md).
