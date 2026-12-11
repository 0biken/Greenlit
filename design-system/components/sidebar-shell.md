# App shell: sidebar

Stitch Loop's shell is a left sidebar on a quiet surface; Greenlit's v2 top bar is replaced by it.

## Desktop (≥ 900 px)
Sticky, full-height, `--sidebar-w` (248 px), `--sidebar` fill, 1 px `--border` on the right edge,
12 px padding. Top to bottom:

1. **Logo** (96 px wide), links to Inbox. 8 px 10 px padding.
2. **Organisation switcher**: a full-width 40 px button, `--radius-md`; org name (500) over role
   (caption, `--fg-3`), `ChevronsUpDown` icon on the right. Opens the org menu.
3. **Jump to…**: a pill search trigger, `--surface` with `--border`, `Search` icon, `⌘K` key on
   the right. Opens the command palette.
4. **Primary nav**: Inbox, Projects, Settings. Items are 36 px, `--radius-md`, 13.5 px / 500,
   16 px Lucide icon, 10 px gap. Rest: `--fg-2`. Hover: `--hover` fill, `--fg`. **Active:**
   `--selected` fill, `--fg` text, icon in `--primary-text`.
5. *(spacer)*
6. **Footer**: Keyboard shortcuts (`Keyboard` icon, `?` key) and the **account button**: avatar
   circle (32 px, `--primary-tint`, initials in `--primary-text`), name and email, opens the account
   menu with Settings, Appearance (Light, Dark, System) and Sign out.

## Mobile (< 900 px)
No sidebar and no drawer. The phone layer is a native-feeling frame:

- **Top bar**: sticky, 56 px (`--topbar-h`) plus the top safe-area inset, opaque `--bg`, 1 px
  `--border` bottom line, no blur. Only the logo, on the left, linking to Inbox. No page title.
- **Section strip** (inside a project): `ProjectNav`, shown by the shell directly under the top
  bar (the copy inside the page is hidden). One row of 44 px tabs that scrolls sideways: no
  scrollbar, scroll-snap, the current tab centred on arrival, and a 32 px fade only on an edge
  that hides more tabs. Current tab: `--selected` fill, `--fg`, semibold. 52 px (`--strip-h`).
- **Tab bar**: fixed to the bottom, opaque `--surface`, 1 px `--border` top line, no blur, padded by
  `env(safe-area-inset-bottom)`. Four equal cells, 56 px tall (`--tabbar-h`): **Inbox** and
  **Projects** (links; Projects stays current inside any project), **Jump** (opens the command
  palette) and **Account** (opens the account sheet). Icon 22 px over a 12 px label, `--fg-3`.
  Current: `--primary-text`, semibold label, heavier icon stroke and a `--primary-tint` pill
  behind the icon. `aria-current="page"` on the current link.
- **Account sheet** (vaul bottom sheet): avatar, name and email; the organisation and role (a
  plain list to switch when you belong to several); Appearance as a segmented control (Light,
  Dark, System); Settings; Shortcuts; Sign out.
- `main` is padded by the tab bar height, the bottom inset and 40 px, so nothing hides behind it.

## Project navigation
Inside a project, `ProjectNav` stays at the top of the page as a segmented track: a
`--surface-2` pill holding 34 px pill tabs (`--radius-full`). The active tab is a `--surface`
pill with `--shadow-sm` and `--fg` text; the others are `--fg-2`. It scrolls horizontally on
phones. The sidebar keeps **Projects** active on every project page.

## Rules
- The active indicator is a neutral fill, never green (green means verified).
- Keyboard shortcuts (`g i`, `g p`, `g s`, `?`, `⌘K`) are unchanged and need no visible motion.
- Under 640 px every shared `Dialog` is a bottom sheet; under `prefers-reduced-motion` sheets
  appear and leave without sliding or fading.
