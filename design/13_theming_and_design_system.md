# Theme engine and appearance preferences

## 1. Presets

[The preset registry](../frontend/src/theme/presets.ts) defines ten pairs of light and dark palettes. Each pair shares a type treatment, corner radii, sidebar tint and elevation. The same factory builds the CSS variables and Material UI overrides.

### 1.1 The `ThemePreset` Interface
Instead of defining raw hex codes individually, Kollab uses a structured `ThemePreset` object:

```typescript
export interface ThemeColors {
  primary: string;
  secondary: string;
  background: string;
  paper: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  accent: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  colors: {
    light: ThemeColors;
    dark: ThemeColors;
  };
  cssVariables: Record<string, string>;
  muiOverrides: (mode: "light" | "dark") => ThemeOptions;
}
```

### 1.2 Hierarchical Resolution
The stable IDs in the registry are `default` (Slate), `fjord`, `editorial`, `grove`, `neobrutal` (Graphite), `iris`, `workbench`, `bordeaux`, `cobalt` and `dune`. The store validates browser preferences against the registry. An unknown key falls back to Slate.

[ThemeEngine](../frontend/src/theme/ThemeEngine.tsx) merges the workspace palette from the cached authentication configuration into Slate only. The active theme and both galleries consume this same resolved list through `ThemePresetsContext`. The administrator’s unsaved color fields remain separate. The theme picker changes a personal preference and cannot save workspace colors.

### 1.3 Account preference synchronization

The profile menu and Personal Space link to `/personal/_settings`. The General tab, navbar mode toggle, server appearance preview and [project portal](project_portal.md) use the same Zustand actions. `ThemeEngine` consumes `themeMode` and `activeThemeId`. `ProjectPortal` consumes `compactPages`.

`GET /api/users/preferences` returns the signed-in user's settings. `PUT /api/users/preferences` accepts one or more changed fields and returns the complete saved row. Both responses use `Cache-Control: private, no-store`. The handler takes identity exclusively from the authentication middleware and rejects unknown request fields. A layout-only update looks like this.

```json
{"compactPages":true}
```

| JSON field | PostgreSQL column | Allowed values | Default |
| --- | --- | --- | --- |
| `themeMode` | `theme_mode` | `light`, `dark` | `dark` |
| `themePreset` | `theme_preset` | Registry IDs listed above | `default` |
| `compactPages` | `compact_pages` | boolean | `false` |

Migration `0020_user_appearance.sql` extends `user_preferences` without changing existing modes. Reads of missing rows return defaults with a zero timestamp. The repository merges pointer fields atomically using `INSERT ... ON CONFLICT (user_id) DO UPDATE ... RETURNING` or an in-memory mutex. Omitted fields retain their values, so older mode-only clients preserve the preset and layout. Explicit `false` restores Grid. The last committed update to an individual field wins.

`App` binds `usePreferenceSync` to the authenticated user. React Query keys reads by user ID and refreshes on mount and tab visibility. There is no WebSocket broadcast. The hook applies fetched values directly without generating writes, serializes optimistic updates and coalesces queued changes. It cancels stale reads before publishing a successful response. After a failed write it alerts the user and refetches the last saved state. Session cleanup discards pending edits and ignores late responses. Signed-out and mock sessions use browser storage. Legacy browser choices have no account identity and are never uploaded automatically.

---

## 2. CSS Custom Property Injection

> [!NOTE]
> **Status:** 🟢 Implemented

A layout effect writes the selected tokens to the root element before paint, including `color-scheme` and the `data-theme-preset` ID. The theme gallery scopes each candidate’s tokens to its miniature. The outer button retains the current theme’s focus ring, caption and pressed state. Container queries show one to five columns based on the space available beside the resizable sidebar.

`--accent-blue` is the semantic informational color for compact labels, file/type icons, editor menu items, and callouts. It starts at `#7dd3fc` in dark mode and `#2563eb` in light mode. `readableOn` in `frontend/src/theme/contrast.ts` mixes that blue toward the active text color only when the page or panel would otherwise fall below WCAG AA. Informational backgrounds and borders derive from the resolved color with `color-mix()`.

Editor chrome tints, including focus rings and selected rows, use `color-mix(in srgb, var(--primary-color) N%, transparent)` so they follow the active preset. `--primary-color` remains the fill color for primary buttons, borders, and selected-state surfaces. `--primary-contrast` is whichever of white or `#111111` has the higher contrast on that fill. `--primary-text-color` starts as a 55% (dark) or 88% (light) sRGB mix of the primary color toward the text color, then moves further toward the text color until both the page and panel meet WCAG AA. Sidebar actions, navigation selections, editor links, and compact primary icons use that resolved color.

`--toolbar-text-color` starts as a 60% mix of secondary text toward primary text and uses the same AA adjustment. Editor header controls use it for their inactive state, preventing small labels and icons from being muted twice by an opacity or dark surface. The formatting toolbar applies the same token to every enabled button, menu trigger, and macro icon; active state is conveyed by its background rather than a different foreground color, and disabled controls retain the muted treatment.

[Migration 0021](../api/internal/postgres/migrations/0021_professional_themes.sql) widens `user_preferences_theme_preset_check` to match the Go service. It leaves preference rows untouched. A single JSONB equality check on both original palettes restricts the Slate update to the unmodified default seed after migration 0018. A customization in either mode preserves both palettes. The in-memory repository seeds the same Slate values.

When creating the MUI theme, preset overrides are spread first and their `palette` fields are merged with the resolved palette. This is important because each preset supplies a mode; spreading that override afterward would replace the injected `primary`, `background`, text, and divider values with MUI defaults. Contained primary actions therefore always use the selected workspace/preset primary color and its calculated contrast foreground.

---

## 3. Component and macro styling

`--font-sans` controls navigation and form labels. The title and editor headings use `--font-headings`. ProseMirror uses `--font-document` for paragraphs. This keeps controls readable when a document uses serif text or monospaced headings. `--sidebar-color` combines the primary and canvas colors. Legacy `--glass-bg` and `--glass-border` resolve to the opaque paper and border tokens.

Buttons and avatars pair `--primary-color` or `--secondary-color` with the corresponding `--primary-contrast` or `--secondary-contrast`. Hover backgrounds mix a small amount of the primary color into the surface. Cards inherit border, radius and shadow tokens. Theme selection does not persist styles to document JSON or trigger a collaborative edit. The Cards Grid example in Macro Showcase demonstrates this distinction.

## 4. Profile avatars

[ProfileAvatar](../frontend/src/components/ProfileAvatar.tsx) lives on the General tab of `/personal/_settings`. It stages a change locally until the user saves. An undefined draft follows the cached thumbnail, a string previews a new PNG and `null` previews initials. The editor resets when the account ID changes. The [image preparation helper](../frontend/src/utils/avatar.ts) accepts JPEG, PNG and WebP files up to 5 MiB. It decodes the file with the browser’s orientation handling, draws the largest centered square onto a 192 × 192 canvas and releases the bitmap. The original file stays on the device.

The [avatar handler](../api/internal/http/handler/avatar.go) runs behind the same local or OIDC bearer authentication as `/api/me`. All successful responses have the JSON shape `{"png": "<base64 PNG>"}` or `{"png": null}` and use `Cache-Control: private, no-store`.

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/users/avatar?userId={id}` | Any signed-in user can read a thumbnail. Missing rows return null. |
| PUT | `/api/me/avatar` | Accepts a JSON object with a base64 `png` field. Replaces only the authenticated principal’s thumbnail and returns the normalized image. |
| DELETE | `/api/me/avatar` | Removes the authenticated principal’s thumbnail idempotently and returns null. |

The server bounds the request to 256 KiB (413), checks PNG dimensions before decoding pixels and rejects malformed images or dimensions other than 192 × 192 (400). It converts decoded pixels to 8-bit NRGBA and re-encodes the PNG to discard ancillary data before writing. Both mutations take the owner ID exclusively from middleware.

[Migration 0024](../api/internal/postgres/migrations/0024_user_avatars.sql) adds `user_avatars(user_id VARCHAR(255) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, png BYTEA NOT NULL)` with a 192 KiB storage limit and the standard replication trigger. The separate row keeps image bytes out of identity lookups, OIDC upserts and preference patches. PostgreSQL uses an atomic upsert. The in-memory repository clones byte slices under its user mutex and removes the entry on account deletion.

[UserAvatar](../frontend/src/components/UserAvatar.tsx) resolves images by stable user ID for signed-in viewers. The [React Query cache](../frontend/src/hooks/useAvatar.ts) shares one entry per ID across the navbar, member lists, comments, audit views and editor presence. Missing images fall back to initials. On save the client cancels any stale read and writes the server response to the cache. A failed save leaves the cached image and local draft intact. Other sessions pick up changes on a fresh read or a stale query refetch. Presence messages carry only the existing user ID, name and cursor color, with no image data or new WebSocket event.

## 5. Verification

The frontend suite checks both modes of every preset for text and action contrast on canvas and paper, keyboard selection, and workspace palette previews. The API handler suite exercises all ten preference values against both repositories. PostgreSQL upgrade tests cover seed replacement and retention of a customized pair.

[Profile tests](../frontend/src/components/ProfileAvatar.test.tsx) cover preview, validation, cancellation, retry, removal and cache isolation for identical display names. [Handler tests](../api/internal/http/handler/handler_test.go) exercise both repositories. The [upgrade test](../api/internal/postgres/migration_upgrade_test.go) checks existing accounts, identity refresh and cascading deletion.
