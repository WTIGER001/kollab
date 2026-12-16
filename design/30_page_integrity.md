# Page integrity and workspace behavior

This specification tracks the 17 interface findings and eight source findings in the December 2026 review. It describes the current shared installation. Clustered isolation remains a separate proposal.

## Editing and recovery (01, 03, 04, S2)

[EditorCanvas](../frontend/src/components/EditorCanvas.tsx) captures title, serialized editor JSON, optional summary and the save adapter together. A pending revision owns its own status. The one-second debounce applies to ordinary edits. Done waits for the pending write, and a named checkpoint bypasses the debounce. Identical flushes share one promise. A late completion cannot mark a newer edit saved.

```mermaid
sequenceDiagram
    participant E as Editor
    participant H as Document handler
    participant R as Document repository
    E->>H: PUT /api/documents/{id}
    H->>R: WithDocumentWrite
    R->>R: Lock page and read previous save
    R->>R: Write version, page, properties and tasks
    alt Any mandatory operation fails
        R-->>H: Roll back
        H-->>E: Error
        E->>E: Keep draft and offer Retry
    else Commit succeeds
        R-->>H: Saved page and optional checkpoint receipt
        H-->>E: 200 with document JSON
        E->>E: Confirm latest revision and summary
    end
```

A named request carries `{"title":"Launch","content":"{\"type\":\"doc\"}","changeSummary":"Ready for QA"}`. The response adds `"checkpoint":{"id":"…","changeSummary":"Ready for QA"}` to the document. Both [standard](../frontend/src/pages/DocumentPage.tsx) and [shared](../frontend/src/pages/SharedDocumentPage.tsx) views use [savePage](../frontend/src/services/api.ts). A missing or mismatched receipt leaves the checkpoint unconfirmed. A retry of the same title, slug, body, author and most recent named version reuses that version. This comparison covers immediate retries. It does not deduplicate across intervening edits.

[PostgreSQL](../api/internal/postgres/document.go) locks the page row before allocating a version. The prior explicit save comes from documents.content since the Yjs projection may already contain the edit. Version and property writes and task replacement share a transaction. Version restore also clears the collaboration state. [Memory](../api/internal/document/repository.go) stages the page, versions and properties under its write lock. Replacing tasks is the last fallible operation. Permission grants on creation still use compensating deletion. Audit, notifications and vector generation remain separate follow-up operations.

The WebSocket snapshot acknowledgement has its own pending and error indicators. A successful HTTP write alone cannot confirm collaboration delivery. On in-app unmount, a failed flush offers a downloadable JSON copy for the active session. Recovery lives in memory. Closing or reloading the tab can lose an unconfirmed draft.

[Assistant previews](../frontend/src/components/AIPromptBar.tsx) send the selection separately from the prompt. The server treats it as reference text and scans only the prompt for user-supplied URLs. The stored ProseMirror document and selection offsets must still match at acceptance. Replace uses a single text transaction. Cancel, failure, discard and regeneration never edit the document.

## Scope, navigation and recovery (02, 06, 07, 08, 10, 12, S3, S6)

- [resolveProject](../frontend/src/utils/projectScope.ts) first restricts candidates to the resolved team, then tries ID and abbreviation. The document route additionally checks the loaded page's team and project. Authorization remains on the server.
- The personal route resolves the signed-in user's personal team. The creation wizard derives the team from the selected project and resets the parent on a destination change. A new page requests edit mode, subject to capability and synchronization checks.
- The project portal and page tree share the scoped documents query. The project header retains natural height. Cards are links. The page tree separates expand, page and add actions. Workspace queues stay reachable without selecting a project.
- [MainLayout](../frontend/src/layouts/MainLayout.tsx) coalesces tree events over 250 ms. A visible portal without a document socket also refreshes on focus and every 30 seconds. Slugs resolve to the canonical query key when the list is available. Saves update both the active alias and ID caches.
- Deleted pages link to the current scope's Trash Bin. Restore and permanent deletion use the existing Trash flow and invalidate page and list queries. Unknown routes show Home and Search.
- [useRemoteList](../frontend/src/hooks/useRemoteList.ts) ignores superseded results. A failed refresh can retain data for the same key with an explicit warning and Retry. Welcome, empty and filtered-empty states require successful reads.

## Search, activity and collaboration (05, 09, 11, 14, 15, S1, S4, S5, S7, S8)

| Operation | Contract |
| --- | --- |
| Search | The URL owns q, mode and projectId. The page field works at every width. Results include the readable parent title and an excerpt near the first literal match, or opening text for semantic matches. |
| Embeddings | Creation, changed saves and restores schedule indexing. Writes require matching content and an active document. Changing the body invalidates the old vector immediately. Empty text clears it. Identical content may reuse the same vector. |
| Views | GET is side-effect free for analytics. A matched navigation posts once to /api/documents/{id}/views using the router location key and page ID for client deduplication. The server checks read access and records the authenticated account. |
| Recent pages | lastActivityAt and activityKind identify view or edit. Creation contributes its own timestamp if somebody else last edited. Both takes the newer qualifying event. Deleted pages are excluded before ordering and limiting to 50. The client preserves default order. |
| Sharing | Share defaults to organization, viewer, seven days. The text preview uses the published version number and body or falls back to the live page. The title stays live. Password challenges are separate from other failures. |
| Tasks | Parse picker mention usernames and literal @names on creation, update and restore. The task ID derives from document ID and checklist ordinal. Open in page matches the first equal task text, including mentions. Reordering can change IDs and identical text is ambiguous. |
| Comments | Opening the drawer without an anchor lists all comments. A thread targets an anchor. Highlight visibility is a separate action. |
| Watchers | Unchanged saves skip updates. Unread document_updated events from the same author for the same recipient and page coalesce within five minutes of the last update. Read events and other authors stay separate. |

## Layout and administration (13, 16, 17)

Recent pages collapse to title and metadata on phones. The template grid starts with Blank Page, tabs expose scroll controls, and Insert stays at the start of a scrollable formatting strip. Guidance uses text tokens, with focus and selection contrast checked in the four presets in both modes.

[Server settings](../frontend/src/components/ServerSettingsPage.tsx) send changed fields in the current section through PATCH /api/system/settings. The admin handler merges with stored values and preserves the encrypted credential when omitted. PUT remains available for full updates. Branding uses a separate request. The UI reports partial success if the following settings write fails. Local presets apply immediately. Backups and integrations own their actions.

## Regression checks

- [Dual-repository HTTP tests](../api/internal/http/handler/handler_test.go) cover rollback, named retries, structured tasks, activity, view accounting and settings merge. [PostgreSQL tests](../api/internal/postgres/postgres_test.go) exercise late embedding writes. [Service tests](../api/internal/document/service_test.go) cover watcher grouping.
- [Assistant tests](../frontend/src/components/AIPromptBar.test.tsx), [scope tests](../frontend/src/utils/projectScope.test.ts), [request ordering](../frontend/src/hooks/useRemoteList.test.ts), [API receipts](../frontend/src/services/api.test.ts) and [editor journeys](../frontend/tests/editor-modes.spec.ts) cover client behavior.
- Repeat the UI checks with an offline save, duplicate project abbreviations, a private first page, deleted links, browser Back and keyboard navigation. Check widths of 390, 820, 899 and 900 pixels and both modes of Default, Workbench, Editorial and Neobrutal.
