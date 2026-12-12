# Layout and spacing

## Spacing (4 px grid)
`--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 ·
`--space-8` 32 · `--space-10` 40 · `--space-12` 48

- Inside a control: 8–12 px. Between related controls: 8 px. Between fields: 20 px.
- Card padding: 20 px (`.card`); dialogs and the landing page's large cards use 28 px. Between cards: 24 px.
- Between page sections: 40–48 px.

## App frame
```
┌──────────────┬───────────────────────────────────────────────┐
│ Logo         │                                               │
│ Org ▾        │   crumbs                                      │
│ [Jump to ⌘K] │   Page title (32 / 300)            [Actions]  │
│              │   sub-line                                    │
│ ▣ Inbox      │   ┌─────────────────────────────────────────┐ │
│ ▢ Projects   │   │ card                                    │ │
│ ▢ Settings   │   └─────────────────────────────────────────┘ │
│              │                                               │
│ (?) Shortcuts│                                               │
│ (AB) Account │              max 1200 px, 32 px padding       │
└──────────────┴───────────────────────────────────────────────┘
   248 px, --sidebar
```

Under 900 px the sidebar is replaced by the phone frame:
```
┌─────────────────────────────┐
│ Logo                        │  top bar, 56 px
│ Home Sources Screens …  →   │  section strip, 52 px (inside a project only)
├─────────────────────────────┤
│   page, 32 px / 20 px pad   │
│                             │
├─────────────────────────────┤
│ Inbox Projects Jump Account │  tab bar, 56 px + safe-area inset
└─────────────────────────────┘
```

| Token | Value |
| --- | --- |
| `--sidebar-w` | 248 px |
| `--topbar-h` | 56 px (phone and tablet top bar) |
| `--tabbar-h` | 56 px (bottom tab bar, before the home-indicator inset) |
| `--strip-h` | 52 px (project section strip: 44 px tabs + 8 px) |
| `--page-max` | 1200 px |
| `--page-pad` / `--page-pad-phone` | 32 px / 20 px: page side padding (20 px at 720 px and under); a sheet's side padding on phones is `--page-pad-phone` |
| `--gutter` | 24 px (defined, not used by the app today) |
| `--margin-col` | 88 px: the ledger margin for marks and numbers |
| `--control-h` / `--control-h-sm` | 40 / 32 px |
| `--tap-min` | 44 px: smallest touch target under `(pointer: coarse)` |
| `--dialog-sm` / `--dialog-md` / `--dialog-lg` | 520 / 600 / 720 px: dialog max widths (a sheet from 640 px up uses `--dialog-sm`) |

Sticky panels offset themselves by `--shell-top` (set in `shell.css`: 0 on desktop, the top bar plus
the section strip and the top inset on phones). Phone chrome pads for `env(safe-area-inset-*)`.

## Breakpoints
| Width | Behaviour |
| --- | --- |
| ≥ 900 px | Sticky sidebar; content beside it |
| < 900 px | 56 px top bar (logo; the project section strip under it) and a bottom tab bar (Inbox, Projects, Jump, Account); no sidebar. Main is padded to clear the tab bar |
| ≤ 720 px | Page side padding 20 px (`--page-pad-phone`) and top padding 24 px; page title 26 px; the shortcut overlay stacks to one column; the screens page stacks its blocks |
| < 640 px | Dialogs are bottom sheets; text fields are 16 px |
| `pointer: coarse` | Every control at least 44 px tall (`--tap-min`) |
| `hover: hover` and `pointer: fine` | The only place hover styles apply |

Feature stylesheets add a few breakpoints of their own (mostly 640 and 720 px; the sign-in panel
folds at 840 px); the landing page uses 640 and 1024 px.

## Page header
Crumbs (13 px, `--fg-3`) → optional eyebrow → title (32 px / 300) → sub-line (15 px, `--fg-2`),
with actions right-aligned on the title's baseline. 24 px below the header before the first card.
