# Forms

## Field
Label (13 px / 500, `--fg`) → control → hint (13 px, `--fg-3`) or error (13 px, `--status-fail-text`).
6 px gaps inside a field, 20 px between fields.

## Text input and textarea
| Property | Value |
| --- | --- |
| Height | 40 px (textarea min 96 px) |
| Padding | 9 px 12 px |
| Fill / line | `--surface` / 1 px `--input-border` |
| Radius | `--radius-lg` (10 px) |
| Placeholder | `--fg-3` |
| Hover | line `--border-strong` |
| Focus | line `--primary` + `0 0 0 3px var(--ring)` halo; no outline |
| Invalid | line `--status-fail`, halo in fail at 25% |
| Disabled | `--surface-2` fill, `--fg-3` text |

## Search field
A **pill** (`--radius-full`), 36 px, 16 px `Search` icon inset 14 px from the left, text indented
40 px. Same focus treatment. Used above lists (`.search-input`) and as the sidebar "Jump to" trigger.

## Segmented control (`.segmented`)
A row of pills, 34 px tall, 0 14 px padding, `--border` line. The chosen one is filled `--fg`
with `--bg` text. Focus shows the standard ring around the chosen pill.

## Choice cards (`.outcomes`)
Radio cards for test outcomes: `--radius-xl`, 1 px `--border`, 12 px 14 px padding, Mark + word +
hint. Checked: `--fg` line and `--surface-2` fill. Keyboard focus: the ring.

## Drop zone (`.dropzone`)
`--radius-xl`, 1.5 px dashed `--border-strong`, `--surface-2` at 50%, centred 14 px `--fg-2` text with
an `Upload` icon. Hover or drag-over: `--primary` dashed line and `--primary-tint` fill.

## Dialog form
Fields in a 20 px grid; actions right-aligned below a `--border-soft` rule; primary rightmost.

## Rules
- Labels sit above controls; never use placeholders as labels.
- Errors say what to do ("Write a reason to sign off anyway"), shown under the field and linked by `aria-describedby`.
- Code inputs (two-step verification) use mono 20 px with 0.3em tracking, centred.
