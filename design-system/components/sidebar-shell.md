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
- A sticky 56 px top bar on `--bg` at 85% with a 12 px backdrop blur, `--border` bottom line:
  menu button (`PanelLeft`), logo, and the avatar on the right.
- The menu button opens the sidebar as a **drawer** from the left (`min(86vw, 300px)`), over a
  `--overlay` backdrop; enters over 400 ms `--ease-emphasized`, leaves over 200 ms `--ease-exit`.
  Escape, the backdrop and choosing a page all close it. Focus moves into the drawer and back.

## Project navigation
Inside a project, `ProjectNav` stays at the top of the page as a segmented track: a
`--surface-2` pill holding 34 px pill tabs (`--radius-full`). The active tab is a `--surface`
pill with `--shadow-sm` and `--fg` text; the others are `--fg-2`. It scrolls horizontally on
phones. The sidebar keeps **Projects** active on every project page.

## Rules
- The active indicator is a neutral fill, never green (green means verified).
- Keyboard shortcuts (`g i`, `g p`, `g s`, `?`, `⌘K`) are unchanged and need no visible motion.
