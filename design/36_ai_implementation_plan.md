# 36. Phased implementation plan for AI and page maintenance

**Roadmap · December 2026** · [Release status by phase](37_ai_maintenance_release.md)

[Technical design](35_ai_and_page_maintenance.md) · [User walkthrough](../user_guide/ai_maintenance.md) · [Current assistant](ai_assistant.md)

**Start with OpenAI.** The first pilot should let an author review a page and a maintainer safely update a small group of related pages. Build the Change Set data model before adding reviewers or bulk AI actions. Reuse the existing OpenAI integration for this pilot. Preserve existing Gemini and Ollama installations throughout. Add Google Gemini as the second fully managed provider, then Anthropic Claude.

## Release sequence

| Phase | Usable outcome | Dependencies | Relative effort |
| --- | --- | --- | --- |
| 0. Provider controls | An admin can test OpenAI and see exactly where each feature sends data. | Existing assistant and settings | Medium |
| 1. Change Sets | A maintainer previews, applies and reverts an exact change across selected pages with AI off. | Page transaction and collaboration changes | High |
| 2. OpenAI pilot | An author reviews one page or proposes coordinated edits to a small selection. | 0 and 1 | High |
| 3. Provider expansion | Admins can manage Google keys, then Anthropic keys, and select models by feature. | 0 and the pilot evaluation suite | Medium per provider |
| 4. Cited knowledge | Readers can ask a page, project or workspace a question and inspect the evidence. | 0 and authorized passage retrieval | High |
| 5. Maintenance at scale | Teams can manage collections, standards, dependencies and large maintenance runs. | 1, 2 and 4 | High |
| 6. Authoring and collaboration | Users can turn source material into native blocks, tasks, decisions and reports. | 2 and 4, plus 5 for shared dependencies | High |
| 7. Continuous maintenance | Teams receive scheduled reviews, health reports and proposed updates. | 5 and durable scheduling, plus 6 for refreshed blocks | High |

Effort describes integration risk and breadth. The numbers give a recommended delivery order. Provider expansion and retrieval can proceed independently after the pilot. A new adapter should pass the same behavior tests before being enabled for a feature.

## First milestone delivery backlog

Each row is a separately testable work item. Keep all new operations off by default until the pilot gate passes.

| ID | Build in order | Completion evidence |
| --- | --- | --- |
| 0.1 | Capture existing assistant, indexing, query embedding and checkpoint routing fixtures. Split generation from embedding in Go. | Environment-only, encrypted-key-only, mixed and local installations preserve their effective destinations. |
| 0.2 | Add versioned profiles, feature assignments, encrypted secret lifecycle and the AI settings page. Wire the OpenAI adapter and approved gateways. | A synthetic key test succeeds. A revoked key, wrong model or changed host fails visibly without leaking secrets or routing to another vendor. |
| 0.3 | Enforce local-only and disabled policies, redaction, quotas, request accounting and audit events on every dispatch. | A restricted test page generates zero external requests, including background indexing. Usage identifies model and feature. |
| 1.1 | Implement selected-page scope, exact text transform, typed patches, dry run, original hashes, exclusions and immutable evidence. | A preview lists matched, skipped and unchanged passages. Saving a preview changes no pages. |
| 1.2 | Build the Change Set route, per-edit and per-page decisions, editable proposals, reviewer assignments and keyboard-accessible diffs. | A manual edit invalidates the earlier approval. Reviewers only see authorized items. |
| 1.3 | Add the durable jobs, collaboration fence, per-page transaction, receipts, outbox and results view. | Concurrent saves conflict safely. An interrupted retry produces one applied edit, one receipt and one pair of checkpoints. |
| 1.4 | Implement inverse sets, three-way comparison, partial retry, cancellation and history links. | Undo restores an untouched page. A later edit requires a reviewed merge. A failed page can be retried independently. |
| 2.1 | Add OpenAI review profiles for general documentation and technical procedures. Review a full page or compare with the last approval or named checkpoint. | Findings identify a supported passage, explain the issue and show a suggested correction or question. No model action changes the page. |
| 2.2 | Add the review panel, severity filters, dismiss, regenerate, follow-up checks and explicit conversion into a comment or task. | Findings remain distinct from discussions. A proposed fix enters the same review flow as an exact change. |
| 2.3 | Extend the pilot to an explicit list of up to ten pages and one designated approved reference. Show expected usage, ask for confirmation and produce per-page contextual diffs. | The worked scenario in the [design](35_ai_and_page_maintenance.md) passes, including a historical reference, missing evidence and concurrent edit. |

Ten pages is a proposed pilot limit for quality and cost evaluation. Make it configurable. No workspace-wide scans or unattended writes in this release. The pilot can use the existing Chat Completions adapter. Add native Responses support behind a separate profile after compatibility tests.

### Pilot acceptance exercise

Use synthetic documents and a mock provider in automated tests. Run an opt-in live OpenAI check only with an operator-provided test key, approved budget and synthetic text.

1. Create an approved requirement and four target pages from the Java upgrade example. Include a comment mark, checklist, excerpt, link, embedded block and a separate inaccessible page.
2. Run a review. Expect a proposed prerequisite change, an unchanged historical note and a question about the missing image tag. Confirm that restricted content is absent from requests, logs, counts, previews and citations.
3. Edit one target after preview. Approve the other eligible changes and retry the request after simulating a lost response. Verify exactly one commit per item, a clear conflict and unchanged publication pointers.
4. Edit a committed page, then request revert. Inspect the three-way diff. Confirm that both the unrelated edit and the original publication survive. Repeat with a never-approved page and verify the visibility warning.
5. Disable the model. Verify exact replacements, existing history and undo remain available. Revoke a reviewer's access and verify old result links and queued actions cease to expose material.

**Release gate** — no unauthorized disclosures, blind overwrites, duplicate commits, silent provider switches or unreviewed writes in the suite. Require every proposed edit to resolve against its cited base. Sample suggestions with maintainers and record false positives, missed issues, acceptance, median cost per page and time to review before raising the limit.

## Phase 3. Managed Google and Anthropic keys

| Increment | Scope | Exit gate |
| --- | --- | --- |
| 3A. Google Gemini | Add save, rotate, clear, test and model selection for Gemini API keys. Keep existing environment aliases. Move legacy query-string authentication to headers as early as phase 0. Validate generation, safety blocks, truncation, embedding dimensions and accounting. | A Gemini-only installation completes the pilot and indexes permitted passages. Logs and error URLs contain no key. OpenAI can remain configured for a different feature. |
| 3B. Anthropic Claude | Add direct Messages integration, versioned headers, usage mapping, text block parsing, refusal handling and a write-only admin key. | A Claude-only installation completes the pilot without an embedding credential. Keyword results work. A separate compatible embedder is used only after explicit assignment. |
| 3C. Mixed installations | Exercise multiple profiles, server and project restrictions, local Ollama, custom gateways, model changes and key rotation across replicas. | Routing tests verify the exact destination for every feature. Changing an embedding model builds a separate index. A blocked provider never triggers silent fallback. |

## Phases 4–7. Capability map and release gates

### Phase 4. Cited knowledge and discovery

| Workstream | Deliverables |
| --- | --- |
| Retrieval | Audience-specific passage indexing, permission-filtered keyword and vector ranking, citation checks, coverage warnings and keyword fallback. |
| Answers | Ask This Page in reading mode, Explain Selection, Ask This Project, Ask Kollab, follow-up questions, multi-document comparisons and referenced research drafts with opt-in external sources. |
| Discovery | Related pages, contextual glossary, knowledge map and optional expert suggestions based on visible contributions. Let users inspect why a person or page was suggested. |

**Exit gate** — demonstrate different answers for an editor and a reader of an approved page. Verify every citation opens the correct authorized passage. Reject invented references, withhold answers after revocation, show competing evidence and abstain when sources are insufficient. Benchmark against a curated question set including unanswerable questions.

### Phase 5. Collections, standards and large maintenance runs

| Workstream | Deliverables |
| --- | --- |
| Scope and scale | Static and dynamic collections, saved searches, team and multi-project operations, subtrees, template lineage, owners, dates, tags and review filters. Add paged previews, progress, pause, resume, quotas, failure lists and targeted retry. |
| Standards and reviews | All review personas, custom prompts, reusable terminology, readability, completeness, challenge assumptions, sensitive information checks, fact verification, cross-page consistency, bulk reviews and pre-publication follow-up. |
| Bulk updates | Whole-word, case-sensitive and regular expression replacement, semantic edits, metadata, tags, review dates, non-approval states, consistent formatting, template upgrades, link repair, translation and synchronization. |
| Dependencies | Authoritative pages and sections, explicit and inferred dependencies, change impact, corrective drafts, drift, duplicates, consolidation and extraction into shared excerpts. |
| Organization | Suggested page placement, hierarchy changes and archival. Require an access-difference preview, redirect or reference plan and a tested inverse for each move or merge. Keep archive suggestion-only until an archive lifecycle exists. |

**Exit gate** — run a synthetic collection of 1,000 pages with overlapping scopes, mixed permissions, concurrent edits, worker restarts and a changed authoritative source. Reconcile every accessible item with a terminal result or outstanding decision. No duplicates, uncontrolled spend or obsolete approvals. Verify an interrupted excerpt migration leaves original copies available.

### Phase 6. Authoring, collaboration and native blocks

| Workstream | Deliverables |
| --- | --- |
| Authoring | Guided template interviews, optional inline completion with Tab acceptance, smart paste, document transformations, audience adaptation, attachment conversion, native tables and compound layouts, editable Mermaid generation and diagram explanations. |
| Collaboration | Meeting minutes, proposed task extraction with explicit owners and dates, comment summaries, draft replies, unanswered questions, reviewer suggestions, decisions with source links, handover drafts and a searchable decision register. |
| Personal and team updates | Watched-page catch-up, grouped notifications, project briefs, highlighted blockers and suggested next steps. Use only activity the recipient can still see. |

Implement the earlier [AI block proposal](04_search_and_ai.md) as one typed `aiContentBlock` with a preset, prompt revision, scope reference, source IDs, refresh policy and output reference. Keep restricted generated content outside shared Tiptap JSON. Validate outputs against allowed native nodes. Prevent self-references and recursive refresh. Store source versions, generation time and stale state. Refresh manually first. Viewing a page never starts a paid call.

| Proposed slash commands | Output |
| --- | --- |
| `/ai-summary`, `/ai-question`, `/ai-faq` | Cited summary, answer or frequently asked questions |
| `/ai-review`, `/ai-risks`, `/ai-decisions` | Latest review, proposed risk register or sourced decisions |
| `/ai-report`, `/ai-comparison`, `/ai-changelog` | Multi-page report, comparison or version-based release notes |
| `/ai-glossary`, `/ai-diagram`, `/ai-insights` | Definitions, diagram or analysis of permitted table, spreadsheet and survey data |

**Exit gate** — round-trip supported editor nodes and preserve links, comments and embedded records. Render diagrams safely. Respect file access, private response fields, ballot confidentiality and minimum group sizes. Test viewer changes, exports and shared links. Unknown owners or deadlines stay unassigned. Generating a reply, task or decision never posts it automatically.

### Phase 7. Continuous maintenance and governance

- Add scheduled and source-change refresh, recurring reviews, policy-driven review intervals, stale-content checks, dependency alerts and weekly project briefs. Coalesce repeated events and prevent refresh loops.
- Build the Maintenance Center overview with drill-down lists for overdue or unowned pages, contradictions, duplication, broken references, missing documentation and unresolved decisions. Detect gaps from aggregated unsuccessful searches only when permitted. Show scan coverage and last successful run beside counts.
- Add cost trends, failure rates, budgets by team and feature, retention controls, run history and operator pause controls. Dispatch scoped notifications with links to current results. A schedule may propose a Change Set. Applying it still requires a person.

**Exit gate** — test duplicate schedule delivery on two replicas, missed schedules, owner suspension, permissions changes, budget exhaustion, cancellation and restore. Confirm that a burst of edits yields bounded work and that a scheduled run cannot approve, publish, assign, move or delete content.

## Verification and rollout for every phase

- **Go** — exercise handler contracts through `runIntegrationTests` with memory and PostgreSQL via testcontainers. Use fake HTTP providers for authentication, invalid payloads, timeouts, rate limits, cancellation and partial responses. For backend changes run the required coverage command from `api/` and maintain more than 60% statement coverage.

  ```sh
  go test -coverpkg=./... -coverprofile=coverage.out ./... && go tool cover -func=coverage.out | grep total
  ```

- **React** — use Vitest and React Testing Library in Mock Mode. Cover empty, denied, failed, partial, stale and success states. Verify keyboard and mobile flows and light and dark modes in Default, Workbench, Editorial and Neobrutal.
- **Quality** — maintain a versioned evaluation set with expected evidence, unchanged passages, conflicting references and embedded malicious instructions. Re-run on every provider, model or prompt change. Track unsupported claims, missed conflicts, edit acceptance, latency, token use and actual cost separately by feature.
- **Deployment** — use additive migrations, deploy compatible readers before writers and gate each capability independently by installation and team. Start with an internal collection. Expand only after the phase gate passes. Keep [user instructions](../user_guide/ai_maintenance.md) and the [design](35_ai_and_page_maintenance.md) synchronized as each capability ships.
- **Rollback** — disable affected features, stop new dispatches, drain or cancel work, preserve receipts and restore the previous approved routing and index. Keep committed page changes visible in history. Offer a reviewed inverse set for content rollback. Never drop audit or recovery data during a software rollback.
