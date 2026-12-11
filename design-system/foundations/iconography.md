# Iconography

Two kinds of icon, never mixed up.

## UI icons: Lucide
Stitch uses [Lucide](https://lucide.dev) (ISC licence); so does Greenlit (`lucide-react`).

| Context | Size | Stroke |
| --- | --- | --- |
| Buttons, nav, menus | 16 px | 2 |
| Dense rows, chips, metadata | 14 px | 2 |
| Icon badge (32 px circle) | 16 px | 2 |
| Empty states (48 px circle) | 20–24 px | 1.75 |

- Colour is `currentColor`: `--fg-2` at rest, `--fg` on hover or active, `--primary-text` in
  icon badges. **Never green.**
- An icon-only button needs an `aria-label`; decorative icons get `aria-hidden`.
- Common set: `Inbox`, `FolderKanban` (Projects), `Settings`, `Search`, `Command`, `Plus`,
  `ChevronDown`, `ChevronRight`, `PanelLeft` (mobile menu), `Sun`/`Moon`/`Monitor` (theme),
  `LogOut`, `Keyboard`, `Bug`, `FileText`, `ListChecks`, `PlayCircle`, `Rocket`, `Upload`, `X`.

## Status Marks: Greenlit's own
Seven marks on a 16 px grid, 1.7 px round stroke (`assets/marks/`, `web/src/design/Mark.tsx`).

| Mark | Shape | Colour token | Word |
| --- | --- | --- | --- |
| pass | ✓ tick | `--status-pass-text` | Pass |
| fail | ✕ | `--status-fail` | Fail / Blocked |
| hold | – dash | `--status-hold-text` | Hold |
| open | □ square | `--status-open-text` | Open |
| stale | dashed □ | `--status-open-text` | Stale |
| draft | / slash | `--primary-text` | Draft |
| verified | ◯ with ✓ | ink ring, green tick | Verified |

- A Mark is never alone: it always sits beside its word (in a chip, a ledger margin or a heading).
- Marks are never replaced by Lucide look-alikes (`Check`, `X`) in status positions.
- The exported SVGs use light-theme colours; in the app the colour comes from tokens.
