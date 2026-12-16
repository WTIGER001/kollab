# Project Portal Design Specification

This document details the architectural implementation of the Project Portal view.

## Space navigator and page tree

[MainLayout](../frontend/src/layouts/MainLayout.tsx) resolves team and project IDs from the route. With no resolved destination, [Sidebar](../frontend/src/components/Sidebar.tsx) renders [SpaceNavigator](../frontend/src/components/SpaceNavigator.tsx). The global routes use existing team and project queries. A project is grouped strictly by its parent team ID. Search includes abbreviations and reveals matches without mutating expansion state. Personal Space uses the authenticated user's personal team ID.

The destination plus opens the existing page wizard with an explicit team and optional project, clearing any pending parent. It leaves the current route intact until the user submits. The wizard excludes non-writable destinations and parents. A recent document resolves its page ID or slug in the selected scope. The tree opens its ancestors and applies `aria-current="page"`. The sidebar is keyed by account and destination. [Expansion state](../frontend/src/hooks/useExpandedKeys.ts) uses browser storage keyed by account and tree scope, with an in-memory fallback.

### Account pins and permissions

[Migration 0022](../api/internal/postgres/migrations/0022_pinned_spaces.sql) adds `user_preferences.pinned_spaces TEXT[] NOT NULL DEFAULT '{}'`. The signed-in account's existing GET and partial PUT at `/api/users/preferences` carry the ordered keys. A change can send `{"pinnedSpaces":["team:team_eng","project:proj_wiki"]}`. An empty list clears the pins. Omitting the field preserves it. The server accepts up to 500 unique typed keys. [Preference synchronization](13_theming_and_design_system.md) handles account changes and queued writes. The last saved list wins across devices. Pins have no authorization effect. Only entries present in the current workspace lists are shown, so stale pins cannot reveal names.

The team and project list responses include a per-user `canCreatePage` flag using the team or project write check. Document list results include `canWrite` for subpage controls. Responses are private and uncached at the HTTP layer. The create endpoint still calls `ResolveDestination` to verify ownership and parent permissions at write time. Pin and expand changes do not broadcast WebSocket events. Successful page creation uses the existing `document-tree-updated` refresh.

## Component Architecture

- **`ProjectPortal.tsx`**: A standalone component rendered by `ProjectPortalWrapper` in `App.tsx` when the URL matches the `/teams/:teamId/p/:projectId` route.
- **`ProjectPortalWrapper`**: A route injection wrapper in `App.tsx` that extracts `teamId` and `projectId` from `useParams()`, resolves the global Team and Project contexts, and passes them as typed props into `<ProjectPortal>`. It also provides a robust `navigateTo` handler for resolving complex URL state routing.

## Data Fetching Strategy

The shell, document view and project portal use the same `useDocuments(project.id, team.id)` query. The portal filters out the root document and deleted pages. It maintains a separate error state with Retry. See [routing and refresh](30_page_integrity.md).

## Project Pages layout

`ProjectPortal` reads `compactPages` and calls `setCompactPages` in `useAppStore`. Settings uses the same action. The authenticated preference is account-wide and independent of the document query. See [account preference synchronization](13_theming_and_design_system.md).

The project setup card retains the separate browser flag `kollab:onboarding-dismissed:{projectId}`. If browser storage is blocked, dismissing the card still works for this visit.

## Theme Engine Compatibility

The Project Portal rigorously conforms to the Kollab dynamic Theme Engine:
1. **Glassmorphism**: Project document cards utilize `var(--glass-bg)` and `backdrop-filter: blur(10px)`.
2. **CSS Properties**: Hardcoded numbers are replaced with `var(--border-radius-card)` and `var(--border-color)` to allow the ThemeEngine to dynamically resize/recolor elements based on the active `ThemePreset`.
3. **Hover States**: Color mixing `color-mix(in srgb, var(--primary-color) 4%, var(--glass-bg))` is used to generate theme-aware hover effects without requiring hardcoded hex values.

## Routing Isolation

Previously, `/teams/:teamId/p/:projectId` routed to the `TeamPortalWrapper`, creating a confusing user experience where clicking a Project rendered the parent Team's workspace instead of the Project's workspace. By introducing `ProjectPortalWrapper`, we effectively decouple the Team UI from the Project UI, establishing a distinct routing boundary.

## Empty-project handoff

When the scoped document query resolves to an empty list, `ProjectPortal` uses the shared `createPageOpen` UI flag to request `MainLayout`'s existing `CreatePageWizardModal`. The layout retains ownership of document creation and derives the correct project/team context from the current route. This keeps the portal empty state actionable without creating a second document-creation implementation.
