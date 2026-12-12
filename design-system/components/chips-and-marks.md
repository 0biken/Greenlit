# Status chips, marks and ID tags

## Status chip
A pill: 24 px tall, padding 0 10 px 0 8 px, 12.5 px / 500 label, 6 px gap, 1 px line in the
status's line colour, the status's tint behind, and its Mark (14 px) before the word.

| Class | Tint | Line | Text | Word |
| --- | --- | --- | --- | --- |
| `.chip-pass` | `--status-pass-bg` | `--status-pass-line` | `--status-pass-text` | Pass, Ready |
| `.chip-fail` | `--status-fail-bg` | `--status-fail-line` | `--status-fail-text` | Fail, Blocked |
| `.chip-hold` | `--status-hold-bg` | `--status-hold-line` | `--status-hold-text` | Hold, At risk |
| `.chip-open` | `--status-open-bg` | `--status-open-line` | `--status-open-text` | Open, Stale, Not run |
| `.chip-draft` | `--status-draft-bg` | `--status-draft-line` | `--status-draft-text` | Draft |
| `.chip-ver` | `--fg` (inverted) | `--fg` | `--bg` | Verified (tick in `--status-verified-on-ink`) |

```html
<span class="chip chip-pass"><svg><!-- pass mark --></svg>Pass</span>
```
In React: `<StatusChip kind="pass">Pass</StatusChip>` (`web/src/design/StatusChip.tsx`).

## Filter chip
The same pill shape without a mark: `--surface` with a `--border` line; selected is
`--fg` fill with `--bg` text. Used above lists (`.chip-filters .filter`).

## ID tag
Mono 12.5 px / 500 on `--surface-2`, 6 px corners, 0 6 px padding: `REQ-12`, `BUG-4`, `v2.3.0`.
Linked IDs (`.id-link`) darken to `--border` and underline on hover.

## Mark
See `foundations/iconography.md`. A mark always travels with its word.

## Rules
- Chips report state; they aren't buttons. A clickable filter is a filter chip.
- Never colour a chip by anything but its state.
- Use the exact status words: Pass, Fail, Blocked, Hold, Open, Stale, Draft, Verified, Ready.
