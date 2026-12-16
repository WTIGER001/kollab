# Project Portal Design Specification

This document details the architectural implementation of the Project Portal view.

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
