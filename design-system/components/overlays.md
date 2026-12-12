# Overlays

Thin wrappers over Radix live in `web/src/design/overlays.tsx` (`Dialog`, `Sheet`, `Menu`,
`Tooltip`), so every overlay shares one look and one motion.

## Menu and popover (`.menu`)
`--popover`, 1 px `--border`, `--radius-xl` (14 px), `--shadow-pop`, 6 px padding, min 220 px.
Grows from its trigger: fade + scale 0.96 to 1 over 160 ms (`--dur-pop`), out over 120 ms
(`--dur-pop-exit`). The `transform-origin` comes from Radix, which publishes the point the surface
opened from: `--radix-dropdown-menu-content-transform-origin` for menus,
`--radix-tooltip-content-transform-origin` for tooltips, and `--radix-popover-content-transform-origin`
for a Popover (the app has none yet). A menu under a row's `...` button therefore grows from its
top-right corner.

- Item (`.menu-item`): 34 px (44 px under a coarse pointer), 0 10 px, `--radius-sm`, 14 px.
  Highlighted: `--hover` fill; pressed: `--selected`.
- Label (`.menu-label`): mono eyebrow, `--fg-3`, 8 px 10 px 4 px.
- Separator: 1 px `--border-soft`, 6 px vertical margin.
- Checked item: a 14 px check in `--fg` in the leading slot.

## Tooltip (`.tooltip`)
Inverted pill: `--fg` fill, `--bg` text, 12.5 px, 5 px 10 px, `--radius-full`. The first tooltip waits
500 ms, then grows in over `--dur-pop` (160 ms); while one is showing, the next opens at once
(`skipDelayDuration` 400 ms, Radix `instant-open`) with no animation. Out over 120 ms.

## Dialog (`.dialog`)
Centred, `calc(100vw − 32px)` wide up to a size cap (`size` prop, default `sm`), at most
`100dvh − 48px` tall and scrolling inside, `--popover`, 1 px `--border`, `--radius-3xl` (22 px),
`--shadow-dialog`, 28 px padding. Title 20 px / 600 (h4); description 14 px `--fg-2`. Backdrop `--overlay`.

| `size` | Class | Max width |
| --- | --- | --- |
| `sm` (default) | `.dialog` | `--dialog-sm`, 520 px |
| `md` | `.dialog-md` | `--dialog-md`, 600 px |
| `lg` | `.dialog-lg` | `--dialog-lg`, 720 px (the shortcut overlay) |

Enters with a 220 ms fade and scale from 0.97 (`--dur-dialog`), leaves over 150 ms
(`--dur-dialog-exit`): out is faster than in. Dialogs are centred and do not track an origin.
Keyboard-summoned ones (`.instant`: the command palette, the shortcut overlay) skip both.

## Sheet (a dialog on phones)
Under 640 px (`SHEET_QUERY` in `web/src/design/useMediaQuery.ts`, `(max-width: 639.98px)`) every
`Dialog` is a bottom sheet built on vaul (`Sheet` in `overlays.tsx`). Radix Dialog sits underneath,
so titles, the focus trap, Escape and `DialogClose` all behave as they do in a centred dialog.

- **Surface.** `--popover` with `--shadow-dialog`, top corners `--radius-3xl`, pinned to the bottom
  edge, at most 90dvh tall. A 36 x 5 px grab handle (`--border-strong`) sits at the top. The body
  scrolls inside the sheet (`overscroll-behavior: contain`) and is padded by `--page-pad-phone` at
  the sides and by the bottom safe-area inset.
- **Dismiss.** Drag down, tap the backdrop (`.sheet-overlay`, `--overlay`) or press Escape.
  vaul drives the slide; under `prefers-reduced-motion` the sheet and its backdrop appear and
  leave with no slide or fade.
- **Width from 640 px up.** A sheet that stays a sheet on a wider screen (the account sheet, shown
  below 900 px) is capped at `--dialog-sm` and centred.
- **`hideHeading`.** A sheet that draws its own heading (the account sheet) keeps its title and
  description for screen readers only.
- **The mode is latched while open.** A dialog decides between sheet and centred dialog while it is
  closed and holds that choice until it closes, so rotating a phone across 640 px cannot remount an
  open dialog and lose what was typed in it. The next opening uses the new width.
- **Palette as a sheet.** The command palette keeps one height (`min(568px, 70dvh)`) so it does not
  jump as results narrow.

### Focus
- On open, focus moves to the sheet itself, so a screen reader announces its title and Tab starts
  inside it, without raising the keyboard for the first field. A field that asks for focus
  (`autoFocus`, as in the command palette) still gets it.
- On close, focus returns to the control that had it when the sheet opened (these sheets have no
  Radix Trigger to return to).
- A sheet opened from inside another sheet falls back to the outer sheet's opener when its own
  opener has gone. Example: Shortcuts opened from the account sheet. The row unmounts with the
  account sheet, so focus goes back to the Account tab.
- If another dialog has opened in the meantime, the closing sheet leaves focus alone, so it does
  not fight that dialog's focus trap.

## Command palette
A dialog at the top of the screen (14vh from the top, 16 px padding): a pill search field, then
results in a list where the active row is `--selected` with `--fg` text (not inverted), hint text
right-aligned in mono caption. Opens instantly (it is keyboard-summoned). Under 640 px it is a
sheet, reached by the Jump tab.

## Shortcut overlay
A wide dialog (`lg`) with two columns of `kbd` rows (one column under 720 px); group titles are
eyebrows over a `--border-soft` rule. Instant (no motion).

## `kbd`
22 px, min 22 px wide, 0 6 px, mono 12 px, `--surface` fill, 1 px `--border` with a 2 px bottom
edge, `--radius-xs`, `--fg-2`.
