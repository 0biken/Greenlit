---
name: Greenlit
version: 3.1.0
codename: Loop
inspiration: Stitch Loop home screen (stitch.google.com/loop), see source/stitch-extraction.md
tokens: tokens/tokens.css
themes: [light, dark]
theme_default: system
fonts:
  sans: Google Sans Flex (variable, self-hosted)
  mono: Google Sans Code (variable, self-hosted)
icons: Lucide (UI), Greenlit Marks (status)
accent: "#6256f9"
reserved:
  green: verified, pass, ready, sign-off. Nothing else.
---

# Greenlit design system v3.1 ("Loop")

Greenlit tells a team whether a release is ready. The interface should feel calm, quick and
exact: a neutral grey workspace where the only strong colours are the things that matter: the
**blurple** accent for "you can act here" and the **status colours** for "this is the state".

This document is the whole system in one file, for people and for AI tools generating screens.
The folders beside it hold the same thing in usable formats. Version 3.1 keeps the "Loop" look and
adds the phone layer (tab bar, sheets), a motion pass, empty-state art and the public landing page.

## 1. Principles
1. **Neutral canvas, meaningful colour.** Surfaces are untinted greys. Colour appears only as
   the accent (actions, links, focus, selection, drafts) or as status.
2. **Green is earned.** Green means verified, pass, ready or signed off. Never decoration, never a
   brand wash, never a hover colour.
3. **A mark and a word.** Status is always a Mark plus a label. Colour is never the only signal.
4. **Soft containers, crisp content.** Rounded cards (18 px) and pill controls hold dense,
   precise content: mono IDs, tabular numbers, hairline-separated rows.
5. **Light type, firm hierarchy.** Big headings are light (300) and tight; labels and data are
   medium (500). Size and weight carry hierarchy, not colour.
6. **Motion that explains.** Controls give back when pressed, menus grow from the control that
   opened them, a list arrives once when its page opens. Hover styles are for a real pointer only.
   Nothing animates because of a keyboard shortcut, and under reduced motion nothing moves.
7. **Built for thumbs.** Phones are a first-class layout, not a squeezed desktop: a bottom tab bar,
   dialogs that become bottom sheets, 44 px targets and 16 px fields.

## 2. Colour
Full tables in `foundations/colour.md`. Values below are light / dark.

| Role | Token | Light | Dark |
| --- | --- | --- | --- |
| Canvas | `--bg` | `#f9fafb` | `#0a0a0a` |
| Card, panel, input | `--surface` | `#ffffff` | `#171717` |
| Secondary fill | `--surface-2` | `#f4f4f5` | `#232323` |
| Menu, dialog | `--popover` | `#ffffff` | `#1c1c1c` |
| Sidebar | `--sidebar` | `#fafafa` | `#121212` |
| Text | `--fg` / `--fg-2` / `--fg-3` | `#0a0a0a` / `#525252` / `#6b6b6b` | `#fafafa` / `#c7c7c7` / `#a1a1a1` |
| Lines | `--border` / `--border-soft` / `--border-strong` | `#e5e5e5` / `#ededed` / `#d4d4d4` | white 9% / 6% / 16% |
| Accent | `--primary` / `--primary-hover` | `#6256f9` / `#583dee` | same |
| Accent text | `--primary-text` | `#583dee` | `#a0a7ff` |
| Hover / selected | `--hover` / `--selected` | black 4% / 6% | white 5% / 7% |
| Focus ring | `--ring` | blurple 45% | blurple-300 50% |

**Status.** Each has a mark colour, a text colour, a tint and a line:
pass (green), fail (red), hold (amber), open and stale (grey), draft (blurple), verified (ink chip with a green tick).

**Gradients** (`--gradient-cool-1/2/3`, `--gradient-warm-1`) are for the landing page only, behind
its hero object (section 10). Never inside the app, on sign-in, in empty states, or on status,
progress or data. (This system's own `overview.html` also shows them as swatches.)

All text pairs meet WCAG AA in both themes. `scripts/check-contrast.mjs` proves it.

## 3. Typography
| Style | Font | Size | Weight | Line height | Tracking | Use |
| --- | --- | --- | --- | --- | --- | --- |
| Display / h1 | Sans | 40–56 px (fluid) | 300 | 1.0 | −0.02em | Release verdict, auth hero |
| h2 / page title | Sans | 32 px | 300 | 1.12 | −0.02em | Every page header |
| h3 | Sans | 24 px | 500 | 1.2 | −0.01em | Section titles in cards |
| h4 | Sans | 20 px | 600 | 1.25 | −0.01em | Dialog titles, empty states |
| Lead | Sans | 18 px | 400 | 1.5 | −0.01em | Summaries, AI report lead |
| Body | Sans | 15 px | 400 | 1.6 | 0 | Default |
| Body 2 | Sans | 14 px | 400 | 1.5 | 0 | Rows, buttons, menus |
| Label | Sans | 13 px | 500 | 1.4 | 0 | Field labels, nav items |
| Eyebrow | **Mono** | 11 px uppercase | 500 | 1.5 | +0.1em | Section kickers, menu labels |
| Caption | **Mono** | 12 px | 400 | 1.5 | 0 | Timestamps, counts, metadata |
| ID | **Mono** | 12.5 px | 500 | 1.5 | 0 | `REQ-12`, `BUG-4` |

Page titles drop to 26 px at 720 px and under. The landing page has its own larger display sizes
(section 10). Tabular figures are on everywhere (`font-feature-settings: 'tnum'`).

## 4. Shape, elevation and space
- Radius scale: 4 (kbd) · 6 (ID tag, menu item) · 8 (sidebar item) · 10 (input, small panel) ·
  14 (inner panel) · 18 (card) · 22 (dialog; a sheet rounds its top corners) · full (button, chip,
  search, segmented control).
- Elevation is **opaque surfaces stepping up** (`--bg` → `--surface` → `--popover`), each with a 1 px
  border. Shadows are faint: `--shadow-xs` on cards and buttons, `--shadow-pop` on menus,
  `--shadow-dialog` on dialogs and sheets.
- 4 px spacing grid. Cards pad 20–28 px. Rows are at least 52 px; under a coarse pointer every row
  and control is at least 44 px (`--tap-min`).

## 5. Layout
- **Left sidebar** 248 px on desktop (≥ 900 px): logo, organisation switcher, a "Jump to… ⌘K"
  search pill, primary nav (Inbox, Projects, Settings), and the account menu at the foot.
- Content column max 1200 px (`--page-max`), 32 px side padding (`--page-pad`), 20 px at 720 px and
  under (`--page-pad-phone`).
- Page header: optional crumbs and eyebrow, a light 32 px title, a 15 px sub-line, actions on the right.
- Breakpoints: 900 px (sidebar to tab bar), 720 px (page padding, 26 px page title), 640 px
  (dialogs to sheets, 16 px fields). Full table in `foundations/layout.md`.

## 6. Phones
Under 900 px there is no sidebar and no drawer. Detail in `components/sidebar-shell.md`.
- A slim 56 px top bar (`--topbar-h`) holds the logo. Inside a project, the section strip
  (`ProjectNav`, `--strip-h` 52 px) sits under it and scrolls sideways.
- A bottom tab bar (`--tabbar-h` 56 px, plus the home-indicator inset) holds Inbox, Projects, Jump
  (the command palette) and Account (a sheet with the organisation, appearance, shortcuts and
  sign-out). The current place is `--primary-text` with a `--primary-tint` pill behind the icon.
- Under 640 px every `Dialog` is a bottom sheet (vaul): grab handle, drag down to dismiss, at most
  90% of the screen tall. The mode is held while a dialog is open. From 640 px up a dialog is centred.
- Touch: under a coarse pointer buttons, inputs, menu items, list rows and tab-bar items are at
  least 44 px (`--tap-min`). Inline text links are not: `.link-button`, breadcrumb links, ID-tag
  links and the landing page's section links keep their text size. Text fields are 16 px
  under 640 px so iOS does not zoom; hover styles only apply under
  `(hover: hover) and (pointer: fine)`. Chrome is opaque with hairline edges (no blur) and clears
  the safe-area insets.

## 7. Components
Detail and do/don't for each in `components/`.
- **Buttons** are pills, 40 px (32 px small; 44 px under a coarse pointer). Primary is blurple;
  secondary is a white pill with a border; quiet is text-only with a hover fill; danger is red text
  on a red-tinted hover; **Go** (sign-off) is the only green button and only for "Sign off release".
  Pressing scales a pill to 0.97.
- **Status chips** are pills: tint, line, mark and word. The **Verified** chip is inverted (ink).
- **ID tags** are mono on `--surface-2`, 6 px corners, linked ones underline on hover.
- **Cards and lists.** Lists are cards: rows divided by soft hairlines, with a 88 px margin column
  that holds the mark and number (Greenlit's ledger), a hover fill on linked rows (real pointers
  only) and a deeper fill while pressed. The main lists arrive with a short stagger when their page
  first opens, never after a keyboard shortcut.
- **Emphasis without side bars.** A card or row is never marked with a one-sided coloured bar. Use a
  hairline, a tint or a Mark.
- **Empty states** are left-aligned: a 72 x 64 px ledger-page drawing (five variants: waiting,
  draft, clear, search, missing) in neutral greys, a 20 px title, one or two sentences, at most two
  buttons. The art is decorative and never green.
- **Forms.** 40 px inputs with 10 px corners and 16 px text under 640 px; search inputs are pills;
  focus is a blurple border plus a 3 px soft ring; segmented controls are pill groups, the chosen
  one filled with ink.
- **Overlays.** Menus and popovers use `--popover`, 14 px corners and `--shadow-pop`, and grow from
  their trigger; dialogs use 22 px corners, a dim backdrop and three widths (`--dialog-sm` 520 px,
  `--dialog-md` 600 px, `--dialog-lg` 720 px); under 640 px a dialog is a bottom sheet; tooltips are
  inverted (ink) pills.
- **Navigation.** The sidebar's current page is a neutral `--selected` fill with an accent icon; the
  phone tab bar's current tab is accent text with a tinted pill behind the icon. Never green.
- **Icons beside text** are plain 16 px Lucide icons. No tinted icon badges in the app.

## 8. Iconography
- **UI icons:** Lucide, 16 px default (14 px in dense rows, 22 px in the phone tab bar; empty states use Mark-drawn art instead, see components/cards-and-lists.md), stroke 2,
  `currentColor`. Never coloured green.
- **Status Marks:** Greenlit's own 7 marks (`assets/marks/`): 16 px grid, 1.7 px round stroke:
  pass ✓, fail ✕, hold –, open □, stale dashed □, draft /, verified ◯✓.

## 9. Motion
| Token | Value | Use |
| --- | --- | --- |
| `--dur-fast` + `--ease-standard` | 150 ms, (.4, 0, .2, 1) | Colour, border and background changes |
| `--dur-press` + `--ease-out` | 140 ms | Press scale 0.97 on pill controls; full-width rows take a pressed fill instead |
| `--dur-pop` / `--dur-pop-exit` | 160 / 120 ms | Menus and tooltips grow from the trigger (Radix origin variable) |
| `--dur-dialog` / `--dur-dialog-exit` | 220 / 150 ms | Centred dialog fade and scale from 0.97; out is faster than in |
| `--dur-enter` / `--dur-stagger` | 200 / 30 ms | A list's rows rise 4 px and fade in, 30 ms apart for the first 8 rows |
| `--dur-sheet` + `--ease-emphasized` | 400 ms | Reserved for sheets; vaul currently drives sheet motion |
| `--dur-sheet-exit` + `--ease-exit` | 200 ms | Reserved for sheets leaving |

Rules:
- Nothing animates in response to a keyboard shortcut: the command palette and shortcut overlay
  open instantly, and a list page reached by keyboard opens without its stagger.
- Hover styles sit under `(hover: hover) and (pointer: fine)`, so a tap never leaves one behind.
- Lists stagger on first mount only: a refetch, filter, search or j/k move never replays it.
- Animate `transform` and `opacity` only (the disclosure collapse is the one height change).
- Under `prefers-reduced-motion: reduce` movement is off: press scale, the list stagger, pops,
  dialog scale, sheet slides, the coverage bar and the loops (shimmer, the drawn tick). Colour
  changes on hover stay.

Full detail in `foundations/motion.md`.

## 10. Landing page
The public page at `/` for signed-out visitors (`web/src/features/landing/`, its own lazy-loaded
chunk). Signed in, `/` goes to the inbox; any other signed-out route goes to sign-in. It is the one
place the system gets louder, and it still uses the app's parts: the real `.btn`, `StatusChip`,
`ReadinessChip`, `Mark` and the report sections (`ReportSections`).
- **Canvas.** Bright and editorial: `--surface` in light, `--bg` in dark, with `--bg` / `--surface`
  bands between sections (`--landing-canvas`, `--landing-band`, defined in `landing.css`).
- **Type.** Larger display sizes than the app: h1 `clamp(48px, 7vw, 80px)`, h2
  `clamp(32px, 4vw, 48px)`, both light (300). Buttons are 48 px.
- **Hero.** "Ship with proof." beside a procedural three.js object (no model files). An SVG poster
  of the same object loads first and stays under reduced motion, without WebGL, or if the scene
  fails. three.js is its own chunk, fetched only when motion is allowed.
- **Gradients** appear once: behind the hero object (`--gradient-cool-1` as a CSS glow behind the
  poster, then the scene's own backdrop once it is live). Nowhere else on the page.
- **Motion.** The hero arrives once on load; the chain's Marks tick in as they scroll into view; a
  readiness card stays pinned while its three steps scroll past. Under reduced motion the hero appears
  at once, the chain's Marks are not animated and the three readiness states sit side by side.
- **Header.** A sticky pill that tightens and takes a solid surface and hairline once the page moves.
- Breakpoints are 640 px and 1024 px. Side padding is `--page-pad`, or `--page-pad-phone` under 640 px.

**Beta page** (`/beta`, `web/src/features/beta/`). Same canvas, type, buttons and footer, led by photographs
instead of the hero object: no gradients and no 3D. Photographs are self-hosted (the security policy allows
no other source), 18 px corners, no captions; sources and rules are in `photos/CREDITS.md`. The hero photo is
uncovered once on load; nothing else moves. It states no price, length or number of places until those are decided.

## 11. Voice in the UI
Plain words, sentence case, no exclamation marks. Buttons are verbs ("Sign off release",
"Report a bug"). Status words are fixed in `web/src/design/StatusChip.tsx`: Passed, Failed, Blocked,
Needs retest, Not run, Open, Stale, Draft, Verified. A release's readiness is **Ready** or
**Not ready yet** (`ReadinessChip`).

## 12. Files
| Path | What |
| --- | --- |
| `tokens/tokens.css` | Source of truth: custom properties for both themes (plus the app's v2 aliases) |
| `tokens/tokens.json` | Same tokens in W3C DTCG format; dark values in `$extensions.greenlit.dark` |
| `tokens/tokens.ts` | Resolved values as a typed object, for canvas, charts and emails |
| `foundations/` | Colour, typography, shape and elevation, motion, iconography, layout |
| `components/` | Buttons, chips and marks, cards and lists, forms, app shell (sidebar and phone frame), overlays; `components.css` is a copy of the app's stylesheet for `overview.html` |
| `assets/` | Logo SVGs, status Mark SVGs, self-hosted fonts with their licences |
| `overview.html` | The visual guide: open it in a browser |
| `scripts/` | `build-tokens.mjs` (CSS → JSON/TS), `check-contrast.mjs` (WCAG check) |
| `source/stitch-extraction.md` | Where every Stitch value came from |
