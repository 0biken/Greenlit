# Motion

Short, eased, and only where it explains something: where a menu came from, that a press
registered, that a release just turned ready.

| Token | Value |
| --- | --- |
| `--ease-standard` | `cubic-bezier(.4, 0, .2, 1)`: Stitch's default |
| `--ease-out` | `cubic-bezier(.23, 1, .32, 1)`: pops and presses |
| `--ease-in-out` | `cubic-bezier(.77, 0, .175, 1)`: collapses |
| `--ease-emphasized` | `cubic-bezier(.05, .7, .1, 1)`: sheets entering (Stitch) |
| `--ease-exit` | `cubic-bezier(.3, 0, .8, .15)`: sheets leaving (Stitch) |
| `--dur-fast` | 150 ms: colour, background, border |
| `--dur-press` | 140 ms: press scale to 0.97 |
| `--dur-pop` / `--dur-pop-exit` | 160 / 120 ms: menus and tooltips |
| `--dur-dialog` | 220 ms: dialog in (fade + scale from 0.97) |
| `--dur-collapse` | 200 ms: disclosure height |
| `--dur-sheet` / `--dur-sheet-exit` | 400 / 200 ms: reserved for sheets (vaul drives sheet motion today) |

## Signature moments
- **The tick draws itself** (520 ms) once, when a release turns Ready. The only celebratory motion.
- **Skeleton shimmer** while loading: a 1.4 s sweep across `--surface-2`.
- **Coverage bar** grows to its value over 600 ms with `--ease-out`.

## Rules
- **Nothing animates in response to a keyboard shortcut.** At 640 px and wider the shortcut
  overlay and command palette appear instantly (`.instant`). Below 640 px every dialog, these two
  included, is a bottom sheet and slides up with vaul's own motion (they are reached by tapping
  Jump or Account there, not by a shortcut); under `prefers-reduced-motion` sheets appear and
  leave without sliding or fading.
- Menus and popovers grow from their trigger (`transform-origin` from Radix); dialogs are centred
  and don't track origin.
- Under `prefers-reduced-motion: reduce`, movement becomes a 120 ms fade, press scaling is off,
  and loops (shimmer, the drawn tick) render in their end state.
- Never animate layout (width, height, top) except the disclosure collapse.
