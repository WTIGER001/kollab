# Technical Design: Metadata, Social, & Collaboration

This document specifies the technical design for document metadata and social features in Kollab, including comments, tasks, global tagging, and user avatars.

---

## 1. Document Comments & Nested Threads

> [!NOTE]
> **Status:** 🟢 Implemented

Comments are stored in PostgreSQL using a nested parent-child hierarchy to form threads.

```sql
CREATE TABLE IF NOT EXISTS comments (
    id VARCHAR(255) PRIMARY KEY,
    document_id VARCHAR(255) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    parent_id VARCHAR(255) REFERENCES comments(id) ON DELETE CASCADE,
    anchor_id VARCHAR(255),
    content TEXT NOT NULL,
    created_by VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_name VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    updated_at TIMESTAMP NOT NULL
);
```

### 1.1 Go Backend Domain Layer
- **Authorization**: When updating or deleting, the service verifies `comment.CreatedBy == userID`.
- **Endpoints**: Standard REST endpoints (`GET`, `POST`, `PUT`, `DELETE`) secured with OIDC tokens.

### 1.2 Frontend Rendering (`<CommentDrawer>`)
- Tiptap extension (`CommentMark`) creates `<span class="inline-comment-anchor" data-comment-id="...">` wrappers around commented text.
- `EditorFloatingMenus` displays a `SelectionBubbleMenu` with an "Add Comment" action when text is highlighted.
- Emits custom DOM events (`open-comment-drawer`) to globally invoke the `CommentDrawer`.
- `CommentDrawer` filters top-level comments and maps nested replies based on the active `anchorId`.
- **Deletion & Cleanup**: Users can delete their own comments. When the last comment in a group is deleted, `CommentDrawer` fires a `remove-comment-mark` event, prompting `EditorCanvas` to manually traverse the ProseMirror node tree and remove the orphaned `CommentMark` from the document.
- **Hide/Show Comments**: `EditorCanvas` maintains a `showComments` state toggled via `EditorHeader`. When hidden, a CSS class (`.hide-comments`) is applied to the editor container which visually suppresses the `inline-comment-anchor` styles.
- Provides read-only guards if the document is soft-deleted (in Trash Bin).

---

## 2. Task Synchronization & Dashboard

### 2.1 Assignment on save

The [document service](../api/internal/document/service.go) calls `indexFields` inside the document write on creation, changed saves and version restores. `SyncDocumentTasks` replaces the document's task rows in the same PostgreSQL transaction. Removing the only assignment drops the row on the next save. The task ID is derived from the document ID and the checklist item's ordinal, including unassigned items.

`extractTasks` visits each `taskItem` independently. `extractTaskFields` skips nested tasks, collects the display text and last inline date, and takes the first nonempty `mention.attrs.username` as the assignee. For example, inserting `{"type":"mention","attrs":{"id":"u1","username":"alice"}}` before a period produces display text ending in `@alice.` and assignee `alice`. Reading the attribute directly preserves usernames containing spaces or email addresses. Only items without a picker selection use the first typed `@username` token, excluding embedded email addresses and trailing periods.

### 2.2 My Tasks dashboard

[TasksView](../frontend/src/components/TasksView.tsx) requests `GET /api/tasks?username=...` and groups results by document. The [handler](../api/internal/http/handler/document.go) checks read access to each source document. A mention grants no extra access.

Leaving the editor flushes its debounced save. The dashboard's initial GET can finish before that write commits. After a successful save, [savePage](../frontend/src/services/api.ts) dispatches `kollab:page-saved` in the same window. A mounted dashboard requests the list again through `useRemoteList`, which ignores superseded responses. This refresh requires no WebSocket message.

---

## 3. Document Tagging (Labels)

> [!NOTE]
> **Status:** ⚪ Planned

The tagging system uses `tags` (global definitions) and `document_tags` (mapping associations).

### 3.1 Schema
```sql
CREATE TABLE IF NOT EXISTS tags (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    color VARCHAR(50),
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_tags (
    document_id VARCHAR(255) REFERENCES documents(id) ON DELETE CASCADE,
    tag_id VARCHAR(255) REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (document_id, tag_id)
);
```

### 3.2 Frontend Integration
- **Global Page**: `/my/tags` renders `TagsView` to manage tag definitions.
- **Document Tags**: Rendered in `DocumentTags.tsx` at the bottom of the page via a filterable MUI `Popover`, allowing on-the-fly tag creation.

---

## 4. User Initials Avatar

> [!NOTE]
> **Status:** ⚪ Planned

The `UserAvatar` component ensures a consistent, premium display of user profiles. It uses an algorithm to extract initials:
1. Split the trimmed display name by whitespace.
2. Extract the first character of each word.
3. Join, uppercase, and slice to a maximum of 3 characters.

```typescript
export const getInitials = (name: string): string => {
  if (!name) return "?";
  return name.trim().split(/\s+/).filter(Boolean).map(w => w.charAt(0)).join("").toUpperCase().slice(0, 3);
};
```
