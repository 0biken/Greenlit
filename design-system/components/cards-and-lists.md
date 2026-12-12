# Cards and lists

## Card
`--surface`, 1 px `--border`, `--radius-2xl` (18 px), `--shadow-xs`, padding 20 px (28 px for a
summary card, `.card-lg`). A card title is 20 px / 600 or an eyebrow plus a 24 px / 500 heading.

```html
<section class="card">
  <p class="overline">Readiness</p>
  <h3 class="card-title">Release 2.3</h3>
  …
</section>
```

### Inner panel
Inside a card: `--surface-2` at 50% (`color-mix`), 1 px `--border-soft`, `--radius-xl`, padding 12–14 px.
For grouped facts, a checklist or an AI summary block.

### Icons beside titles
A plain 16 px Lucide icon in `currentColor`. The app has no tinted icon badges: a circle behind an
icon adds weight without meaning. Empty-state art is specified separately.

### No side bars
A card, row or alert is never marked with a one-sided coloured bar (a thick left border or an
inset stripe). Say it with a hairline, a tint (`--status-*-bg` with its line) or a Mark and a word.

## The ledger (Greenlit's list)
A list is **one card**; its rows are separated by `--border-soft` hairlines.

| Part | Class | Spec |
| --- | --- | --- |
| List | `.ledger` | Card: `--surface`, `--border`, `--radius-2xl`, `--shadow-xs`, `overflow: hidden` |
| Group header | `.ledger-group` | 10 px 20 px, `--surface-2` at 60%, eyebrow-style label, count on the right |
| Row | `.ledger-row` | grid `var(--margin-col) 1fr`, min 52 px, bottom `--border-soft` (none on the last row) |
| Margin | `.ledger-margin` | Right-aligned mark and mono number in `--fg-3`, 16 px right padding, `--border-soft` divider |
| Body | `.ledger-body` | 10 px 20 px 10 px 16 px, title 14–15 px / 500, meta in mono caption |
| Linked row hover | | `--hover` fill, 150 ms, only under `(hover: hover) and (pointer: fine)` |
| Linked row pressed | | `--selected` fill. A full-width row never scales on press |

### List arrival
The main lists (Inbox, Projects, Requirements, Plans, Runs, Defects, Releases) arrive with a short
stagger when their page first opens: each row rises 4 px and fades in over 200 ms (`--dur-enter`),
30 ms (`--dur-stagger`) after the one above, for the first 8 rows. `useListEnter()`
(`web/src/design/useListEnter.ts`) adds `.list-enter` (`patterns.css`) to the list container when its
rows first arrive and removes it 600 ms later. It never replays after a refetch, filter, search or
j/k move, never runs for skeleton rows, and is skipped when the page was opened from the keyboard
(`g i`, `g p`, the palette, Enter on a link). Off under `prefers-reduced-motion`.

## Coverage bar
6 px tall, pill, `--surface-2` track, `--status-pass` fill (it measures *verified* coverage, so
it is green by rule). Grows over 600 ms (`.prog-fill`, an SVG rect scaled from the left); static
under reduced motion.

## Empty state
`EmptyState` in `web/src/design/states.tsx` (`.state`), left-aligned in the page column (max 520 px,
48 px above and below, 32 px at 640 px and under): a small piece of art, a 20 px / 600 title, a
`--fg-2` body of one or two sentences, then at most two buttons. No icon circle or tinted badge.

The art (`.state-art`) is a 72 x 64 px ledger page (60 x 54 px at 640 px and under) drawn with the
Mark stroke: a rounded frame in `--border-strong`, margin and row rules in `--border`, lines in
`--border-strong`, and the marks in `--fg-3`. It is decorative (`aria-hidden`) and static: no entrance,
nothing to switch off under reduced motion. Pick the variant with the `art` prop:

| `art` | Drawing | Use |
| --- | --- | --- |
| `waiting` (default) | An open box in the first margin | First use of a list: nothing recorded yet |
| `draft` | A draft stroke and first line in blurple (`--status-draft`, `--status-draft-line`) | Greenlit drafts from what you add next (project first visit, sources, screens, changes) |
| `clear` | A clean page, empty margins | Nothing needs you (Inbox, Snoozed) |
| `search` | Dashed boxes and dashed lines | Filters or a search matched nothing; offer "Clear the filters" |
| `missing` | A dashed frame with a single dash | Not found |

The art is never green: an empty screen has nothing verified on it. Blurple appears only in `draft`.

Copy says what the thing is, why it is empty and what to do next. A button appears only where
the action exists and the person's role allows it. `ErrorState` (`role="alert"`) names what failed;
its button reads "Try again" by default, or the `retryLabel` you pass when the recovery has another
name (the root error page uses "Reload the page").

## Skeleton
`--surface-2` bars with a shimmer sweep, 6 px corners, the same row layout as the content it stands for.
