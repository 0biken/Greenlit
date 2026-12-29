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
| `--dur-dialog` / `--dur-dialog-exit` | 220 / 150 ms: dialog in (fade + scale from 0.97) and out |
| `--dur-collapse` | 200 ms: disclosure height |
| `--dur-sheet` / `--dur-sheet-exit` | 400 / 200 ms: reserved for sheets (vaul drives sheet motion today) |
| `--dur-enter` / `--dur-stagger` | 200 / 30 ms: a list's rows arriving on first load, and the step between them |

## Press
- Pills press: buttons, filter chips (and the Inbox filters), icon buttons (`.row-menu`,
  `.icon-button`), segmented controls (`.segment`, `.seg`, the project tabs), the run outcome keys,
  Jump, and the bottom tab bar's tabs take `scale(0.97)` on `:active`, with
  `transition: transform var(--dur-press) var(--ease-out)`. Disabled controls never press.
- Full-width rows never scale: a linked ledger row, sidebar rows, menu items, palette items,
  account-sheet rows, plan editor and run case rows, draft card heads and outcome choices take a
  pressed fill (`--selected`, or `--pressed` where `--selected` already marks the current item).
- Hover is only for a real pointer: every hover style sits under
  `@media (hover: hover) and (pointer: fine)`, so a tap never leaves a sticky hover behind.

## Menus, tooltips, dialogs
- Menus and tooltips scale 0.96 to 1 and fade in over `--dur-pop`, and back out over
  `--dur-pop-exit`, from their own Radix origin variable
  (`--radix-dropdown-menu-content-transform-origin`, `--radix-tooltip-content-transform-origin`;
  a Popover would use `--radix-popover-content-transform-origin`). A menu opened under the row's
  `...` button grows from its top-right corner, just under the button.
- Tooltips wait 500 ms the first time; while one is showing, the next opens at once (Radix
  `instant-open`) with no animation.
- Centred dialogs (640 px and up) fade and scale from 0.97 over `--dur-dialog`, and leave over
  `--dur-dialog-exit`: out is faster than in.

## Lists
- The main lists (Inbox, Projects, Requirements, Plans, Runs, Defects, Releases) arrive with a
  short stagger each time the list page opens by pointer, by tap or on a fresh load, once its
  rows are in: each row fades in and rises 4 px over
  `--dur-enter` with `--ease-out`, 30 ms (`--dur-stagger`) after the one above it, for the first
  8 rows; later rows share the 8th row's delay, so the cascade stays in order and is over in about
  410 ms. In the Inbox the urgency cards arrive this way, not the rows inside them.
- `useListEnter()` (web/src/design/useListEnter.ts) adds `.list-enter` (patterns.css) to the list
  in the render where its rows first appear and removes it 600 ms later. A refetch, re-sort,
  filter or search never replays it; rows the keyboard moves through (j/k) never move; skeleton
  rows never animate.
- A list page reached by keyboard (`g i`, `g p`, the palette's Enter, Enter on a focused link)
  opens with no stagger. The hook watches the last input (capture-phase `keydown` and
  `pointerdown`): the last one before the page opened decides.
- Switching project while the same list stays mounted (Back or Forward between two projects'
  Defects, say) does not replay the entrance; the page component is not remounted.

- **A row leaving** (`useRowExit()`, web/src/design/useRowExit.ts): a row someone snoozes,
  restores, revokes or removes fades out over `--dur-fast` while the rows below slide up into its place
  over `--dur-collapse`, both `--ease-out`, `transform` and `opacity` only. It waits for the
  refreshed list, so a refused request moves nothing. Focus goes to the next row, then the one
  before, then the heading. A row that goes for any other reason simply goes.

## Tabs
- The selected tab's pill slides from the last tab over `--dur-enter` with `--ease-out`
  (`useTabIndicator()`, web/src/design/useTabIndicator.ts; project sections and Settings). Only a
  click or tap moves it. Enter on a tab, Back and shortcuts change it at once.

## Copy button
- `CopyButton` (web/src/design/CopyButton.tsx) swaps its icon for a tick for 2 s and announces
  "Copied". The swap is instant and the tick takes the text colour: green is for verified work. If
  the browser refuses, it says what to do instead.

## Landing page
The public landing page (`web/src/features/landing/landing.css`) and the beta page are the only places
with larger, slower motion. It still uses the tokens above.
- The hero's words and stage arrive once on load: 700 ms, `--ease-out`, rising 14 px, the stage
  120 ms later (`[data-enter]`).
- The three.js hero object fades in over 600 ms once its first frame is drawn, as the SVG poster
  fades out over 240 ms. Under reduced motion, or without WebGL, the scene is never loaded and the
  poster stays.
- The chain's Marks tick in one after another when the list scrolls into view (the usual
  `.mark-draw`, delayed 120 ms apart).
- The readiness card stays pinned while three steps scroll past; the step crossing the middle of
  the screen goes from `--fg-3` to full strength (`--fg` heading, `--fg-2` text) over
  `--dur-collapse`. The dimmed text keeps 4.5:1 or better.
- The header pill tightens on scroll: its surface and hairline sit on a `::before` layer that fades
  in and settles from `scaleX(1.06)` to 1 over `--dur-enter`. The pill's own width and padding do
  not change, so nothing reflows.
- Under reduced motion the hero appears at once, the readiness steps sit side by side with no pinning,
  and the chain's Marks are not animated.

## Beta page
`/beta` (`web/src/features/beta`) tells one story and has one scene that follows the scroll.
- **The release taken apart** (`TodaySection`): at 1024 px and wider the stack of six sheets stays put
  (`position: sticky`; the page always scrolls natively) while its six lines pass. Each sheet leaves as
  its line arrives, and the retest fades to an empty dashed outline. GSAP's ScrollTrigger only reads the
  position; three.js draws a frame only when something changed. Both load when the section is close.
- Lines still to come take `--fg-3`, never opacity.
- **The stack closes** (`StackStill`): once, over 900 ms with `--ease-in-out`, then the tick draws.
- One 3D scene at a time: the hero's is put away when the pinned one is close.
- Under 1024 px and under reduced motion nothing is pinned and neither library loads: each line sits
  beside a still drawing of its sheet.

## Changing the theme on the public pages
A click on `ThemeToggle` spreads the dark theme from the button in black strands, over 1.2 s
(`symbiote.js`, adapted from Vishal Kaithoju's MIT-licensed Symbiote). It is long because it is rare.
A second click turns it back midway; scrolling ends it. It is instant from the keyboard, under reduced
motion, and when several frames in a row take longer than 250 ms. The app's own theme setting never animates.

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
- Nothing animates on a high-frequency surface: typing, search filtering, the palette's results.
- Under `prefers-reduced-motion: reduce`, nothing moves or fades: press scale, the list stagger,
  menu and tooltip pops, dialog scale and fade, sheet slides, the coverage bar and the loops
  (shimmer, the drawn tick) are all off and render in their end state. Colour changes on hover
  stay. Each stylesheet keeps its reduced-motion rules in one block at its end.
- Animate `transform` and `opacity` only. Never animate layout (width, height, top) except the
  disclosure collapse. No standing `will-change`.
- The screenshot harness (`web/e2e/shots.spec.ts`) runs with reduced motion on, so no shot
  catches a row half-faded.
