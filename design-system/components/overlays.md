# Overlays

## Menu and popover (`.menu`)
`--popover`, 1 px `--border`, `--radius-xl` (14 px), `--shadow-pop`, 6 px padding, min 220 px.
Grows from its trigger: 160 ms in, 120 ms out (fade + scale 0.96).

- Item (`.menu-item`): 34 px, 0 10 px, `--radius-sm`, 14 px. Highlighted: `--hover` fill.
- Label (`.menu-label`): mono eyebrow, `--fg-3`, 8 px 10 px 4 px.
- Separator: 1 px `--border-soft`, 6 px vertical margin.
- Checked item: a 14 px check in `--fg` in the leading slot.

## Tooltip (`.tooltip`)
Inverted pill: `--fg` fill, `--bg` text, 12.5 px, 5 px 10 px, `--radius-full`. 125 ms pop after
the delay; neighbouring tooltips open instantly.

## Dialog (`.dialog`)
Centred, `min(560px, 100vw − 32px)` (wide variant 720 px), `--popover`, 1 px `--border`,
`--radius-3xl` (22 px), `--shadow-dialog`, 28 px padding. Title 20 px / 600 (h4); description
14 px `--fg-2`. Backdrop `--overlay`. 220 ms fade + scale from 0.97; 150 ms out.

## Command palette
A dialog at the top third of the screen: a pill search field, then results in a list where the
active row is `--selected` with `--fg` text (not inverted), hint text right-aligned in mono caption.
Opens instantly (it is keyboard-summoned).

## Shortcut overlay
A wide dialog with two columns of `kbd` rows; group titles are eyebrows over a `--border-soft`
rule. Instant (no motion).

## `kbd`
22 px, min 22 px wide, 0 6 px, mono 12 px, `--surface` fill, 1 px `--border` with a 2 px bottom
edge, `--radius-xs`, `--fg-2`.
