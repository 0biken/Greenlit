---
name: Greenlit
version: 3.0.0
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

# Greenlit design system v3 ("Loop")

Greenlit tells a team whether a release is ready. The interface should feel calm, quick and
exact: a neutral grey workspace where the only strong colours are the things that matter: the
**blurple** accent for "you can act here" and the **status colours** for "this is the state".

This document is the whole system in one file, for people and for AI tools generating screens.
The folders beside it hold the same thing in usable formats.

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
6. **Quiet motion.** 150 ms colour changes, gentle pops for menus, nothing on keyboard actions,
   nothing at all under reduced motion.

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

**Gradients** (`--gradient-cool-1/2/3`, `--gradient-warm-1`) are for the landing page only.
Never inside the app, and never on status, progress or data.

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
| Eyebrow | **Mono** | 11 px uppercase | 400–500 | 1.5 | +0.1em | Section kickers, menu labels |
| Caption | **Mono** | 12 px | 400 | 1.5 | 0 | Timestamps, counts, metadata |
| ID | **Mono** | 12.5 px | 500 | 1.5 | 0 | `REQ-12`, `BUG-4` |

Tabular figures are on everywhere (`font-feature-settings: 'tnum'`).

## 4. Shape, elevation and space
- Radius scale: 4 (kbd) · 6 (ID tag, menu item) · 8 (sidebar item) · 10 (input, small panel) ·
  14 (inner panel) · 18 (card) · 22 (dialog) · full (button, chip, search, segmented control).
- Elevation is **opaque surfaces stepping up** (`--bg` → `--surface` → `--popover`), each with a 1 px
  border. Shadows are faint: `--shadow-xs` on cards and buttons, `--shadow-pop` on menus,
  `--shadow-dialog` on dialogs.
- 4 px spacing grid. Cards pad 20–28 px. Rows are at least 52 px; under a coarse pointer every row
  and control is at least 44 px (`--tap-min`).

## 5. Layout
- **Left sidebar** 248 px on desktop (≥ 900 px): logo, organisation switcher, a "Jump to… ⌘K"
  search pill, primary nav (Inbox, Projects, Settings), and the account menu at the foot.
- Under 900 px there is no sidebar: a slim 56 px top bar (logo; inside a project, the section
  strip under it) and a bottom tab bar (Inbox, Projects, Jump, Account). Account opens a sheet
  with the organisation, appearance, shortcuts and sign-out. Under 640 px dialogs are bottom
  sheets (vaul): grab handle, drag down to dismiss.
- Content column max 1200 px, 32 px side padding (20 px on phones): `--page-pad`, `--page-pad-phone`.
- Page header: optional crumbs and eyebrow, a light 32 px title, a 15 px sub-line, actions on the right.

## 6. Components
Detail and do/don't for each in `components/`.
- **Buttons** are pills, 40 px (32 px small). Primary is blurple; secondary is a white pill with
  a border; quiet is text-only with a hover fill; danger is red text on a red-tinted hover;
  **Go** (sign-off) is the only green button and only for "Sign off release".
- **Status chips** are pills: tint, line, mark and word. The **Verified** chip is inverted (ink).
- **ID tags** are mono on `--surface-2`, 6 px corners, linked ones underline on hover.
- **Cards and lists.** Lists are cards: rows divided by soft hairlines, with a 88 px margin column
  that holds the mark and number (Greenlit's ledger), hover fill on linked rows.
- **Forms.** 40 px inputs with 10 px corners; search inputs are pills; focus is a blurple border
  plus a 3 px soft ring; segmented controls are pill groups, the chosen one filled with ink.
- **Overlays.** Menus and popovers use `--popover`, 14 px corners and `--shadow-pop`; dialogs use 22 px
  corners and a dim backdrop; tooltips are inverted (ink) pills.
- **Icons beside text** are plain 16 px Lucide icons. No tinted icon badges in the app.

## 7. Iconography
- **UI icons:** Lucide, 16 px default (14 px in dense rows; empty states use Mark-drawn art instead, see components/cards-and-lists.md), stroke 2,
  `currentColor`. Never coloured green.
- **Status Marks:** Greenlit's own 7 marks (`assets/marks/`): 16 px grid, 1.7 px round stroke:
  pass ✓, fail ✕, hold –, open □, stale dashed □, draft /, verified ◯✓.

## 8. Motion
| Token | Value | Use |
| --- | --- | --- |
| `--dur-fast` + `--ease-standard` | 150 ms, (.4, 0, .2, 1) | Colour, border and background changes |
| `--dur-press` + `--ease-out` | 140 ms | Press scale 0.97 on buttons |
| `--dur-pop` / `--dur-pop-exit` | 160 / 120 ms | Menus and tooltips grow from the trigger |
| `--dur-dialog` | 220 ms | Dialog fade and scale from 0.97 |
| `--dur-sheet` + `--ease-emphasized` | 400 ms | Reserved for sheets; vaul currently drives sheet motion |
| `--dur-sheet-exit` + `--ease-exit` | 200 ms | Reserved for sheets leaving |

Rules: nothing animates in response to a keyboard shortcut; under `prefers-reduced-motion`
movement becomes a plain fade and loops (shimmer, skeleton) stop.

## 9. Voice in the UI
Plain words, sentence case, no exclamation marks. Buttons are verbs ("Sign off release",
"Report a bug"). Status words are fixed: Pass, Fail, Blocked, Open, Stale, Draft, Verified, Ready.

## 10. Files
| Path | What |
| --- | --- |
| `tokens/tokens.css` | Source of truth: custom properties for both themes (plus the app's v2 aliases) |
| `tokens/tokens.json` | Same tokens in W3C DTCG format; dark values in `$extensions.greenlit.dark` |
| `tokens/tokens.ts` | Resolved values as a typed object, for canvas, charts and emails |
| `foundations/` | Colour, typography, shape and elevation, motion, iconography, layout |
| `components/` | Buttons, chips and marks, cards and lists, forms, sidebar shell, overlays |
| `assets/` | Logo SVGs, status Mark SVGs, self-hosted fonts with their licences |
| `overview.html` | The visual guide: open it in a browser |
| `scripts/` | `build-tokens.mjs` (CSS → JSON/TS), `check-contrast.mjs` (WCAG check) |
| `source/stitch-extraction.md` | Where every Stitch value came from |
