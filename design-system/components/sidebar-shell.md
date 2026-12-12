# App shell: sidebar

Stitch Loop's shell is a left sidebar on a quiet surface; Greenlit's v2 top bar is replaced by it.
Below 900 px the sidebar is replaced by a phone frame (below).

## Desktop (≥ 900 px)
Sticky, full-height, `--sidebar-w` (248 px), `--sidebar` fill, 1 px `--border` on the right edge,
12 px side padding. Top to bottom:

1. **Logo** (96 px wide), links to Inbox. 8 px 10 px padding.
2. **Organisation switcher**: a full-width button at least 44 px tall (`--tap-min`), `--radius-md`; org name (500) over role
   (caption, `--fg-3`), `ChevronsUpDown` icon on the right. Opens the org menu.
3. **Jump to…**: a 36 px pill search trigger (44 px under a coarse pointer), `--surface` with `--border`, `Search` icon, `⌘K` key on
   the right. Opens the command palette.
4. **Primary nav**: Inbox, Projects, Settings. Items are 36 px (44 px under a coarse pointer), `--radius-md`, 13.5 px / 500,
   16 px Lucide icon, 10 px gap. Rest: `--fg-2`. Hover: `--hover` fill, `--fg`. **Active:**
   `--selected` fill, `--fg` text, icon in `--primary-text`.
5. *(spacer)*
6. **Footer**: Keyboard shortcuts (`Keyboard` icon, `?` key) and the **account button**: avatar
   circle (32 px, `--primary-tint`, initials in `--primary-text`), name and email, opens the account
   menu with Settings, Appearance (Light, Dark, System) and Sign out.

## Phones and tablets (< 900 px)
No sidebar and no drawer. The frame is a slim top bar, a bottom tab bar and, inside a project, a
section strip. Source: `web/src/app/AppShell.tsx`, `shell.css`.

- **Top bar**: sticky, 56 px (`--topbar-h`) plus the top safe-area inset, opaque `--bg`, 1 px
  `--border` bottom line, no blur. Only the logo (84 px wide), on the left, linking to Inbox. No
  page title.
- **Section strip** (inside a project): `ProjectNav` (`web/src/features/projects/ProjectNav.tsx`),
  shown by the shell directly under the top bar; the copy inside the page is hidden. One row of
  44 px tabs that scrolls sideways: no scrollbar, scroll-snap (centred), the current tab centred
  on arrival, and a 32 px fade only on an edge that hides more tabs. Current tab: `--selected`
  fill, `--fg`, semibold, no shadow. 52 px tall (`--strip-h`).
- **Tab bar**: fixed to the bottom, opaque `--surface`, 1 px `--border` top line, no blur, padded by
  `env(safe-area-inset-bottom)`. Four equal cells, at least 56 px tall (`--tabbar-h`): **Inbox** and
  **Projects** (links; Projects stays current inside any project), **Jump** (a button that opens
  the command palette) and **Account** (a button that opens the account sheet). Icon 22 px (stroke
  1.75, 2.25 when current) over a 12 px label, `--fg-3`. Current: `--primary-text`, semibold label
  and a `--primary-tint` pill (56 x 30 px) behind the icon. Links carry `aria-current="page"`;
  Account is shown as current while you are on Settings, and its button carries `aria-expanded`.
  A cell presses to 0.97 and shows its focus ring around the icon pill.
- **Account sheet** (a `Sheet`, see `overlays.md`; its heading is for screen readers only): avatar
  (44 px), name and email; the organisation and role (a plain list to switch when you belong to
  several, otherwise a static row); Appearance as a segmented control (Light, Dark, System; a
  `--surface-2` track with 44 px options, the chosen one a `--surface` pill); then Settings,
  Shortcuts and Sign out as 52 px rows. Settings and Sign out close the sheet; Shortcuts closes it
  and opens the shortcut overlay.
- `main` is padded by the tab bar height, the bottom inset and 40 px, so nothing hides behind it.
  Side padding is `--page-pad` down to 720 px, then `--page-pad-phone`.

## Project navigation
Inside a project, `ProjectNav` stays at the top of the page as a segmented track: a
`--surface-2` pill holding 32 px pill tabs (`--radius-full`; 44 px under a coarse pointer), 13.5 px /
500. The active tab is a `--surface` pill with `--shadow-sm` and `--fg` text; the others are `--fg-2`.
Tabs press to 0.97. Under 900 px the track becomes the section strip above. The sidebar keeps
**Projects** active on every project page.

## Rules
- The active indicator is a neutral fill (or, on the tab bar, accent text and a tint), never green
  (green means verified).
- Keyboard shortcuts (`g i`, `g p`, `g s`, `?`, `⌘K`) are unchanged and need no visible motion.
- Under 640 px every shared `Dialog` is a bottom sheet; the account sheet is a sheet at any width
  under 900 px (capped at `--dialog-sm` from 640 px). Under `prefers-reduced-motion` sheets appear
  and leave without sliding or fading.
- Sidebar rows are full width, so they take a pressed fill (`--selected`) rather than a scale.
