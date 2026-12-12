# Forms

## Field
Label (13 px / 500, `--fg`) → control → hint (13 px, `--fg-3`) or error (13 px, `--status-fail-text`).
6 px gaps inside a field, 20 px between fields.

## Text input and textarea
| Property | Value |
| --- | --- |
| Height | min 40 px (`--control-h`; textarea min 96 px) |
| Padding | 8 px 12 px |
| Text size | 15 px; **16 px under 640 px** (any text field, so iOS does not zoom in) |
| Fill / line | `--surface` / 1 px `--input-border` |
| Radius | `--radius-lg` (10 px) |
| Placeholder | `--fg-3` |
| Hover | line `--border-strong` |
| Focus | line `--primary` + `0 0 0 3px var(--ring)` halo; no outline |
| Invalid | line `--status-fail`, halo in fail at 25% |
| Disabled | `--surface-2` fill, `--fg-3` text |

## Search field
A **pill** (`--radius-full`) input, min 36 px (44 px under a coarse pointer), 260 px wide, 6 px 16 px padding,
`type="search"`. Same focus treatment. Used above lists (`.search-input`). The sidebar "Jump to" trigger
is a 36 px pill button with a 15 px `Search` icon and a `⌘K` key; on phones it is the Jump tab.

## Segmented control (`.segmented`)
A row of pills, 34 px tall (44 px under a coarse pointer), 0 14 px padding, `--border` line. The
chosen one is filled `--fg` with `--bg` text. Focus shows the standard ring around the pill. Pills
press to 0.97. (The account sheet's Appearance control is a different, track-style segmented
control: see `sidebar-shell.md`.)

## Choice cards (`.outcomes`)
Radio cards for test outcomes: `--radius-xl`, 1 px `--border`, 12 px 14 px padding, Mark + word +
hint. Checked: `--fg` line and `--surface-2` fill. Pressed: `--selected` fill (a full-width choice does not
scale). Keyboard focus: the ring.

## Drop zone (`.dropzone`)
`--radius-xl`, 1.5 px dashed `--border-strong`, `--surface-2` at 50%, centred 14 px `--fg-2` text with
an `Upload` icon. Hover or drag-over: `--primary` dashed line and `--primary-tint` fill.

## Dialog form
Fields in a 20 px grid; actions right-aligned below a `--border-soft` rule; primary rightmost. In a
sheet (under 640 px) the same form runs the full sheet width.

## Rules
- Labels sit above controls; never use placeholders as labels.
- Errors say what to do ("Write a reason to sign off anyway"), shown under the field and linked by `aria-describedby`.
- Code inputs (two-step verification) use mono 20 px with 0.3em tracking, centred.
