# Layout and spacing

## Spacing (4 px grid)
`--space-1` 4 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 ·
`--space-8` 32 · `--space-10` 40 · `--space-12` 48

- Inside a control: 8–12 px. Between related controls: 8 px. Between fields: 20 px.
- Card padding: 20 px (phones 16 px), 28 px for summary cards. Between cards: 24 px.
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

| Token | Value |
| --- | --- |
| `--sidebar-w` | 248 px |
| `--topbar-h` | 56 px (mobile bar) |
| `--page-max` | 1200 px |
| `--gutter` | 24 px |
| `--margin-col` | 88 px: the ledger margin for marks and numbers |
| `--control-h` / `--control-h-sm` | 40 / 32 px |

## Breakpoints
| Width | Behaviour |
| --- | --- |
| ≥ 900 px | Sticky sidebar; content beside it |
| < 900 px | 56 px top bar (logo; the project section strip under it) and a bottom tab bar (Inbox, Projects, Jump, Account); no sidebar |
| < 720 px | Page padding 16 px; page title 26 px; two-column record layouts stack |
| < 480 px | Ledger margin narrows to 56 px |
| `pointer: coarse` | Every control at least 44 px tall |

## Page header
Crumbs (13 px, `--fg-3`) → optional eyebrow → title (32 px / 300) → sub-line (15 px, `--fg-2`),
with actions right-aligned on the title's baseline. 24 px below the header before the first card.
