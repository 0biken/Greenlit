# Iconography

Two kinds of icon, never mixed up.

## UI icons: Lucide
Stitch uses [Lucide](https://lucide.dev) (ISC licence); so does Greenlit (`lucide-react`).

| Context | Size | Stroke |
| --- | --- | --- |
| Buttons, sidebar nav, headings | 16 px | 2 |
| Menus, the Jump trigger | 15 px | 2 |
| Dense rows, chips, metadata | 14 px | 2 |
| Phone tab bar | 22 px | 1.75 (2.25 for the current tab) |
| Account sheet rows | 18 px | 2 |

- Colour is `currentColor`: `--fg-2` at rest, `--fg` on hover or active, `--primary-text` inside
  links. **Never green.**
- An icon-only button needs an `aria-label`; decorative icons get `aria-hidden`.
- No icon sits in a tinted circle or badge. Empty states use Mark-drawn art instead (see
  `components/cards-and-lists.md`), not an icon.
- Common set: `Inbox`, `FolderKanban` (Projects), `Settings`, `Search` (also the Jump tab), `Command`, `Plus`,
  `ChevronDown`, `ChevronRight`, `UserRound` (Account tab), `Sun`/`Moon`/`Monitor` (theme),
  `LogOut`, `Keyboard`, `Bug`, `FileText`, `ListChecks`, `PlayCircle`, `Rocket`, `Upload`, `X`.

## Status Marks: Greenlit's own
Seven marks on a 16 px grid, 1.7 px round stroke (`assets/marks/`, `web/src/design/Mark.tsx`).

| Mark | Shape | Colour token | Word |
| --- | --- | --- | --- |
| pass | ✓ tick | `--status-pass-text` | Passed |
| fail | ✕ | `--status-fail` | Failed |
| hold | – dash | `--status-hold-text` | Needs retest, Blocked |
| open | □ square | `--status-open-text` | Open, Not run |
| stale | dashed □ | `--status-open-text` | Stale |
| draft | / slash | `--primary-text` | Draft |
| verified | ◯ with ✓ | ink ring, green tick | Verified |

- A Mark is never alone: it always sits beside its word (in a chip, a ledger margin or a heading).
- Marks are never replaced by Lucide look-alikes (`Check`, `X`) in status positions.
- The exported SVGs use light-theme colours; in the app the colour comes from tokens.
