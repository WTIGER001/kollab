# 35. AI reviews, knowledge discovery and multi-page maintenance

**Target design · December 2026** · [Implemented subset and limits](37_ai_maintenance_release.md)

[Phased implementation plan](36_ai_implementation_plan.md) · [Proposed user experience](../user_guide/ai_maintenance.md) · [Current assistant](ai_assistant.md)

Kollab should help a team answer three questions. Which pages need attention? What should change, and why? Can we apply those changes together and undo them safely?

A **finding** records an observation against a specific passage. A **Change Set** groups proposed edits under one objective. A **collection** defines which pages to consider on repeated runs. These objects let an author review one page, a maintainer update hundreds, and a scheduled scan flag drift without creating separate editing systems.

**Release order** — start with OpenAI for page reviews and a limited multi-page pilot. Keep existing Gemini and Ollama configurations working. Extend the same controls to Google Gemini, then Anthropic Claude. The contracts below describe the target system across all phases.

## A maintenance run from start to finish

Engineering raises the minimum Java version from 17 to 21. A maintainer selects the approved Platform Requirements page as evidence, targets the Runbooks collection and excludes archived projects. Kollab resolves the scope, estimates cost, and shows the page list before calling a model. A literal match finds version numbers. A contextual review distinguishes installation requirements from historical references.

| Example page | Evidence and proposal | Outcome |
| --- | --- | --- |
| Installation | Prerequisites conflict with the approved requirement. Replace one sentence. | Reviewer accepts the edit. |
| Upgrade history | Java 17 describes a past release. | Keep the passage and record the reason. |
| CI configuration | An example still uses 17. The source gives no replacement image tag. | Ask the build team for a verified image. |
| Quick start | An editor saves a revision after preview. | Hold this page for a new diff and decision. |

The maintainer applies only approved items. Each successful page gets a checkpoint and a link to the set. The results page separates applied, unchanged, excluded, conflicted and failed pages. Reverting the set proposes inverse edits for successful items. A later unrelated author edit must survive.

## Existing integration points

| Current behavior in this checkout | Proposed change |
| --- | --- |
| The [factory](../api/internal/ai/factory.go) selects OpenAI, Gemini or Ollama from the environment. The [HTTP handler](../api/internal/http/handler/ai.go) also resolves encrypted OpenAI settings for the editor. | Inject the same policy and provider resolver into every path. Maintain separate assignments for generation and embedding. |
| The [document service](../api/internal/document/service.go) creates its own client for search, indexing and change summaries. [LLMClient](../api/internal/domain/llm.go) requires both methods. | Split capabilities. A server with only a Claude key can review text and answer from keyword results. |
| [Ask AI](../frontend/src/components/AIPromptBar.tsx) previews text with a selection guard. [Page saves](30_page_integrity.md) coordinate versions, properties and tasks. | Keep the immediate, single-editor preview. Persist reviewed or batch proposals separately and reuse the save invariants. |
| [Search](04_search_and_ai.md) uses page vectors and keyword fallback. [Publication](../user_guide/content_reviews.md) selects an approved body for specific audiences. | Index separately authorized passages for cited answers. Preserve version and audience boundaries through retrieval and rendering. |
| [Comments](../user_guide/comments.md), [tasks](../user_guide/tasks.md), [excerpts and responses](../user_guide/workspace_blocks.md) have distinct ownership rules. | Keep AI findings separate. Explicit human actions create comments and tasks. Never copy private response records into editor JSON. |

## Architecture and ownership

```mermaid
flowchart TD
    UI["Editor, Search, Maintenance Center"] --> API["Authenticated Go handlers"]
    API --> Scope["Scope, access and publication checks"]
    Scope --> Sources["Authorized versions and evidence"]
    Sources --> Rules["Exact transforms and checks"]
    Sources --> Policy["Provider policy, redaction and budgets"]
    Policy --> Models["OpenAI, Google Gemini, Anthropic Claude, Ollama"]
    Models --> Validate["Validate citations and proposed edits"]
    Rules --> Validate
    Validate --> Results["Answers, findings and Change Sets"]
    Results --> Review["Human review and apply"]
    Review --> Writer["Guarded document transaction"]
    Writer --> Events["Outbox, collaboration reset and indexing"]
    Events --> UI
```

Keep orchestration in the Go API and its workers. Extend `internal/ai` with adapters, capability discovery and routing. Add `internal/maintenance` for scope resolution, rules, review runs, Change Sets and jobs. Keep page mutation in `internal/document`. Models receive bounded inputs and return data. Only authenticated Kollab services can invoke commands. Exact replacements, link checks and metadata operations work with AI disabled.

### Provider profiles and credentials

Use server-managed profiles first. Multiple profiles may coexist, including different models for quick suggestions and long reviews. A feature assignment selects a profile and model. Keys stay on the server after entry. Google means the Gemini Developer API using a Google AI Studio key. Personal keys, Vertex AI and cloud-specific Claude deployments are outside the first release.

| Provider | Key sources and model settings | Adapter contract |
| --- | --- | --- |
| **OpenAI** | Encrypted profile or `OPENAI_API_KEY`, legacy `OPENAI_KEY`. Preserve `OPENAI_MODEL`, `OPENAI_EMBED_MODEL` and approved `OPENAI_BASE_URL` gateways. | Use bearer auth. Support [Responses](https://developers.openai.com/api/docs/guides/migrate-to-responses) for new native profiles, retain Chat Completions for existing profiles and gateways. Probe [embeddings](https://developers.openai.com/api/docs/guides/embeddings) separately. |
| **Google Gemini** | Encrypted profile or `GEMINI_API_KEY`, legacy `GEMINI_KEY`, then explicitly enabled `GOOGLE_API_KEY` alias. Preserve `GEMINI_MODEL` and `GEMINI_EMBED_MODEL`. | Move both [generation](https://ai.google.dev/api/generate-content) and [embedding](https://ai.google.dev/gemini-api/docs/embeddings) requests from URL parameters to the [Google API key header](https://ai.google.dev/gemini-api/docs/api-key) `x-goog-api-key`. |
| **Anthropic Claude** | Encrypted profile or `ANTHROPIC_API_KEY`, with `ANTHROPIC_MODEL`. | Implement native [Messages](https://platform.claude.com/docs/en/api/messages/create) with a pinned `anthropic-version` and [API key authentication](https://platform.claude.com/docs/en/api/overview). Use a separately approved embedder or keyword retrieval. Anthropic [does not supply an embedding model](https://platform.claude.com/docs/en/build-with-claude/embeddings). |
| **Ollama** | Preserve [local configuration](../api/internal/ai/ollama.go). | Verify each configured model and endpoint separately. Only operator-approved local destinations qualify for local-only processing. |

```go
type Generator interface {
    Generate(context.Context, GenerationRequest) (GenerationResult, error)
}
type Embedder interface {
    Embed(context.Context, EmbeddingRequest) (EmbeddingResult, error)
}
```

A request carries a model ID, task version, bounded source fragments, output limit, deadline and optional schema. Responses normalize text or structured output, finish reason, token counts when available, provider request ID and sanitized errors. Probe capabilities per model with synthetic text. Gate structured output, images, streaming and embedding dimensions independently. Reject truncated, refused or invalid results before creating edits. A validated text-to-JSON path may serve models without native schema support.

**Configuration lifecycle**

1. Add a dedicated **Server Settings → AI** page. Admins select the provider and credential source, test a model, save a profile, and assign features. Display the effective destination for assistant, summaries, reviews, answers, indexing and scheduled jobs. Test calls are explicit and may incur cost.
2. Bind each credential to a provider and approved origin. Encrypt saved credentials using the installation settings key and authenticated encryption, with a key version for rotation. Environment references use a fixed allowlist. Never accept an arbitrary environment variable name. Reject redirects, unsafe destinations and attempts to reuse an existing key on a changed host. Require explicit operator approval for private gateways.
3. An unchanged key field preserves the stored value. Replacement and deletion are distinct audited operations. Reads return configuration status, source and revision only. Never include keys in URLs, job payloads, exports, telemetry or errors. Invalidate cached clients across replicas on rotation. Block dependent jobs if a profile is disabled or cannot decrypt.
4. Import existing editor and document-service assignments separately, preserving their effective destinations. A saved OpenAI key can currently coexist with local indexing. **Do not turn on cloud indexing during migration.** Show any divergence and require an admin to opt into new destinations. New installs explicitly select defaults. Never send data to another provider on failure.

### Policy, retrieval and evidence

- Intersect server, team, project, feature and source restrictions before any external request, including embeddings, user queries and scheduled work. Disabled wins. Local-only disallows remote models, URL retrieval and remote telemetry containing content. Split incompatible scopes into separate runs or decline the combined task. Apply configurable secret and personal-data detection before dispatch. Block uncertain sensitive material under strict policy.
- Resolve every page through the access evaluator. Use the editor's live version for authorized editing. For reader answers follow `AudienceDocument` and `ForReader` semantics, using the approved body when available and the live body only for a never-approved page. Exclude trash, anonymous shares and inaccessible references. Apply independent checks to attachments, comments, embedded sources, form fields and survey results.
- Build passage IDs from page ID, exact version or content digest, heading path and block range. Chunk within headings. Rank authorized passages by keyword and compatible vector similarity, deduplicate overlapping chunks and cap context. Report omitted sections and incomplete scans. Never interpret missing evidence as a passing review.
- The current [schema](../api/internal/postgres/init.sql) uses `vector(768)`. Start with verified 768-dimensional embeddings. Partition indexes by provider, model, dimensions, preprocessing version and audience. Never mix model spaces, even with equal dimensions. Rebuild beside the current index, switch only after validation, and use keyword retrieval when no permitted index is ready. Remove superseded inputs on deletion, restriction or policy change.
- Cite page, section, version and exact supporting range. Resolve citation IDs against the supplied evidence. Show competing sources together and abstain when support is insufficient. A valid citation pointer alone cannot prove a claim. Treat prompts inside pages, files and URLs as untrusted text. Retain the [public URL safeguards](ai_assistant.md) and require explicit permission for external research.
- Recheck all contributing sources on result reads, follow-ups, exports and notifications. Recompute or withhold derived content after revocation, including counts, titles and cached answers. Before inserting a suggestion, verify that the destination audience can access its sources, including share and excerpt audiences. Block broader disclosure when access equivalence cannot be established. Keep restricted results viewer-specific.

## Reviews and the Maintenance Center

Use full routes under `/maintenance`, `/teams/:teamId/maintenance` and `/projects/:projectId/maintenance`. Give Overview, Change Sets, Bulk Operations, Collections, Reviews, Dependencies, Issues, Standards, Automations and History distinct subroutes. Deep-link a finding to its source passage and show the diff beside the proposal. The editor can open a focused review alongside Comments and History. Use injected theme variables, keyboard navigation, text labels for severity and a stacked mobile diff.

A review profile combines a persona, checklist, required sections, terminology, evidence rules, severity thresholds and a versioned prompt. Ship general, architecture, product requirements, security/privacy, procedures, executive, customer and copy-editing presets. Teams can fork profiles. Review the page, selection, changes since approval or a named checkpoint, or every page in a scope. Without a baseline offer a full review.

| Finding | Example | Allowed response |
| --- | --- | --- |
| Critical | A retention period conflicts with approved policy. | Compare evidence and request a decision. |
| Major | No rollback procedure exists. | Suggest a section or propose a task. |
| Warning | A diagram references a retired service. | Inspect the source and propose a correction. |
| Suggestion | A long paragraph describes sequential steps. | Preview a numbered list. |
| Question | No owner is named. | Ask a reviewer and record the answer. |

Store findings separately from human threads. Track open, dismissed with reason, proposed, addressed and rechecked states. Re-anchor only on an unambiguous match. Recheck changed passages and prior findings before publication. A team may require a human disposition for critical findings. A model cannot approve content, post a reply, resolve a human discussion or assign a task.

### Collections, standards and dependencies

A scope combines explicit IDs, subtrees, projects, teams, workspace, saved searches and collections with tag, owner, template, review state and date predicates. Union selected roots, intersect filters, subtract exclusions, deduplicate and apply permissions. Show the resolved list before execution. Freeze IDs, revisions and exclusions for each run. Newly matching pages wait for a new preview. Protected pages require a separate authorized operation.

Static collections store membership. Dynamic collections store a versioned filter. Both can overlap and carry maintainers, review schedules, instructions and quality rules. Add explicit owner and template lineage where missing. Do not infer ownership from the last editor. Mark missing lineage as unknown.

Designate a page or section and approved revision as authoritative for a topic. Record explicit, link, excerpt, template, rule and inferred semantic edges with provenance. On approval, compare changed ranges against dependent passages. Traverse with a visited set and depth and cost limits. Flag conflicting authorities for maintainers. Inferred links suggest investigation and never establish authority. Prefer [shared excerpts](../user_guide/workspace_blocks.md) for repeated authoritative text. Preserve pinned approvals and source access. Recheck dependencies when a source changes during review.

### Change Set lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Previewing
    Previewing --> InReview
    InReview --> Applying: Human approves selected items and requests apply
    Applying --> Applied: All selected items committed
    Applying --> Partial: Some skipped, failed or conflicted
    Partial --> InReview: Replan remaining items
    Applied --> RevertProposed
    Partial --> RevertProposed
    RevertProposed --> [*]: Linked inverse set created
    InReview --> Cancelled
```

1. **Plan** — parse natural language into a typed operation and show it for confirmation. Exact, case-sensitive, whole-word and bounded Go regular expression replacements run locally. AI receives only relevant passages and allowed evidence. Estimate the page count, input and maximum output tokens, price range and provider before generation. Missing prices display as unknown.
2. **Preview** — produce typed edits anchored to a validated Tiptap path, original text hash and surrounding text. Show before/after, rationale, risk, source and affected audiences. Exact text operations skip code, URLs, mentions, comment boundaries, macros and embedded data unless a specific adapter supports them. Preserve marks, node IDs and non-target attributes. Reject overlapping, ambiguous or structurally invalid edits.
3. **Decide** — assign authorized reviewers, accept or reject individual edits, exclude pages, edit manually or regenerate a subset. Recompute the combined page diff. Bind each decision to its digest, base revision, evidence revisions and policy version. Any change invalidates affected approvals. A reviewer assignment grants no access.
4. **Apply** — use a page transaction per selected item. Independent pages can succeed separately. Group dependent operations in order, such as creating an excerpt before replacing its copies. Skip dependents if prerequisites fail. Hold moves, merges, archive and metadata operations until their own authorization, preview and inverse adapters exist.
5. **Recover** — retry only eligible failures. Replan conflicts. Revert through a linked, reviewable inverse set using the recorded before and after state. If the page changed again, show a three-way comparison and require a fresh decision. Preserve later work and keep both operations in history.

**Publication boundary.** Applying a set edits live pages. It cannot set Approved or change the publication pointer. Existing approved bodies remain in use for read-only shares, includes and reader search. Never-approved pages can expose edits immediately. Titles remain live. Highlight both cases during preview. Evaluate moves for inherited permission changes before allowing them.

## Persistence, API and concurrency

Use [append-only migrations](23_database_migrations.md) and equivalent in-memory repositories. The following logical relations show key fields. Use existing text identifiers for document and user references, UTC timestamps, optimistic revisions and scope indexes. Enforce foreign keys, state checks and unique constraints in storage.

| Proposed relation | Essential fields and invariants |
| --- | --- |
| `ai_profiles`, `ai_bindings` | Provider, approved origin, credential reference or ciphertext, key version, model capabilities, revision. Unique binding per scope and feature. |
| `ai_rules`, `ai_collections`, `ai_dependencies` | Versioned prompts, filters, static members, owner, schedule, source and dependent section IDs, evidence type and authority revision. |
| `ai_passages` | Document, audience, source digest, passage range, embedding profile version and vector. Reject late indexing writes for stale digests. |
| `maintenance_runs`, `maintenance_jobs` | Initiator, frozen scope, policy revision, job type, attempt, lease owner, expiry, next retry, cancellation flag, estimated and actual usage. |
| `ai_findings` | Run, document, anchor, severity, rule version, evidence IDs, state, disposition and assignee. |
| `change_sets`, `change_items` | Objective, creator, inverse parent, set revision, document, base digest, ops, evidence, proposed digest, risk and status. Unique item per set and document. |
| `change_decisions`, `change_receipts` | Actor, reviewed digest, decision, item revision, before/after checkpoint IDs, metadata snapshots and commit time. Unique receipt per item revision. |
| `ai_usage`, `maintenance_events` | Scope, actor, feature, provider/model, token counts, cost basis, request ID, event sequence and delivery state. Keep raw prompts and keys out of operational logs. |

Example preview request to `POST /api/maintenance/change-sets` with an `Idempotency-Key` header. The server resolves versions, actor, model and policy.

```json
{
  "objective": "Update the minimum supported Java version",
  "scope": {
    "collectionIds": ["runbooks"],
    "tagsAll": ["deployment"],
    "excludeProjectIds": ["archive"]
  },
  "operation": {"kind": "semanticReplace", "from": "Java 17", "to": "Java 21"},
  "evidence": [{"documentId": "platform-requirements", "audience": "approved"}]
}
```

Creation returns a draft ID, revision and authorized estimate. Example item after preview, with digests shortened for display.

```json
{
  "itemId": "item-5",
  "documentId": "install",
  "baseDigest": "b62f",
  "proposalDigest": "748a",
  "operations": [
    {"kind": "replaceText", "path": [3, 0], "start": 8, "end": 15,
     "expected": "Java 17", "replacement": "Java 21"}
  ],
  "citations": [{"documentId": "platform-requirements", "versionId": "v42", "passageId": "p8"}],
  "status": "in_review"
}
```

Use UTF-16 offsets within the identified text node, matching ProseMirror. Reject split surrogate pairs. Bind the expected text and node hash to the digest. Fall back to a finding when a safe edit cannot be represented.

| Proposed REST surface under `/api` | Contract |
| --- | --- |
| `GET/POST /admin/ai/profiles`, `PATCH/DELETE /admin/ai/profiles/{id}`, `POST /admin/ai/profiles/{id}/test` | Admin lifecycle, synthetic capability probe and redacted status. Manage assignments at `/admin/ai/bindings`. |
| `POST /ai/answers`, `POST /ai/reviews`, `PATCH /ai/findings/{id}` | Scoped cited answers, review run creation and versioned human disposition. Keep existing `/ai/generate` compatible. |
| `GET/POST /maintenance/collections`, `POST /maintenance/scopes/resolve` | Save or resolve filters, exclusions, accessible counts and estimates. |
| `POST /maintenance/change-sets`, `GET /maintenance/change-sets/{id}` | Create draft and retrieve paged, authorized diffs and receipts. |
| `POST /maintenance/change-sets/{id}/preview`, `PATCH /maintenance/change-sets/{id}/items/{itemId}` | Queue a dry run or change an item decision using `If-Match`. |
| `POST /maintenance/change-sets/{id}/apply` or `/revert` on the same set | Supply explicit selected item IDs and reviewed digests. Revert creates an inverse draft. |
| `GET /maintenance/jobs/{id}`, `POST /maintenance/jobs/{id}/actions` | Return progress or request pause, resume, cancel or retry failed items. |

Long operations return `202` and a job ID. Scope idempotency keys to actor, route and request hash. A replay returns the existing result. Reject changed payloads with `409`, stale preconditions with `412`, invalid edits with `422` and quota exhaustion with `429`. Hide inaccessible objects. Send authorized WebSocket hints such as `{"type":"maintenance.updated","jobId":"j7","sequence":18}`. Refetch on reconnect or sequence gaps. Never broadcast diffs or findings to a whole room.

### Write protocol

```mermaid
sequenceDiagram
    participant W as Worker
    participant C as Collaboration coordinator
    participant D as Document service
    participant DB as Repository
    W->>C: Acquire document fence across replicas
    C-->>W: Quiescent generation or conflict
    W->>D: Apply reviewed item and revision
    D->>DB: Lock item and document in one transaction
    DB->>DB: Recheck authority, base, evidence and receipt
    alt Valid and current
        DB->>DB: Save snapshots, content, projections, receipt and outbox
        DB-->>D: Commit and advance collaboration generation
        D->>C: Invalidate old sessions and reload
    else Conflict or failure
        DB-->>D: No document changes
    end
    W->>C: Release fence
```

Extend `WithDocumentWrite` so receipt, audit outbox and page writes share the same transaction. Read explicit saved content and compare the collaboration projection. Include title, slug, relevant metadata, body and generation in the base check. Use a durable generation token honored by HTTP saves and WebSocket writers across replicas. Hold an item if active editors, unsaved state or an unavailable coordinator make quiescence uncertain. Never discard a draft to force a batch through. Recheck initiator, approver and applying actor rights and relevant policy revisions at commit.

Write immutable before and after checkpoints outside auto-save coalescing. Rebuild document properties and tasks, invalidate obsolete collaboration state and vectors, and persist the receipt atomically. Deliver the [hub reset](../api/internal/ws/hub.go), watcher events, audit and reindex work from the outbox after commit. Deduplicate consumers by receipt. An interrupted worker can recover a committed receipt without reapplying. Run no provider calls under a page lock.

### Operations and limits

Use leased database jobs, bounded concurrency per provider and team, backoff with jitter for temporary failures, and explicit retry ceilings. Workers renew leases and reject stale owners. Revalidate the initiating account and current policy before each dispatch. Reserve estimated tokens against user, project, team and server limits, then reconcile actual usage. Enforce token caps even if pricing is unknown. Pause and cancel between items. Explain that committed work remains and in-flight provider calls may be billed.

Retain only necessary evidence and diffs under source access controls. Expire previews and cached answers under configurable retention, purge inaccessible derivatives, and disclose the rollback window before applying. Retain minimal audit records separately from content. After inverse data expires, disable automated revert and direct users to available history. Backups and replicas must preserve credential boundaries and item receipts. Restoring a backup pauses schedules and invalidates outstanding leases pending reconciliation.
