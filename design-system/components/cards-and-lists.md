# Cards and lists

## Card
`--surface`, 1 px `--border`, `--radius-2xl` (18 px), `--shadow-xs`, padding 20 px (28 px for a
summary card, 16 px on phones). A card title is 20 px / 600 or an eyebrow plus a 24 px / 500 heading.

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

## The ledger (Greenlit's list)
A list is **one card**; its rows are separated by `--border-soft` hairlines.

| Part | Class | Spec |
| --- | --- | --- |
| List | `.ledger` | Card: `--surface`, `--border`, `--radius-2xl`, `--shadow-xs`, `overflow: hidden` |
| Group header | `.ledger-group` | 10 px 20 px, `--surface-2` at 60%, eyebrow-style label, count on the right |
| Row | `.ledger-row` | grid `var(--margin-col) 1fr`, min 52 px, bottom `--border-soft` (none on the last row) |
| Margin | `.ledger-margin` | Right-aligned mark and mono number in `--fg-3`, 16 px right padding, `--border-soft` divider |
| Body | `.ledger-body` | 10 px 20 px 10 px 16 px, title 14–15 px / 500, meta in mono caption |
| Linked row hover | | `--hover` fill, 150 ms |

## Coverage bar
6 px tall, pill, `--surface-2` track, `--status-pass` fill (it measures *verified* coverage, so
it is green by rule). Grows over 600 ms.

## Empty state
`EmptyState` in `web/src/design/states.tsx` (`.state`), left-aligned in the page column: a small
piece of art, a 20 px / 600 title, a `--fg-2` body of one or two sentences, then at most two
buttons. No icon circle or tinted badge.

The art is a 72 x 64 px ledger page (60 x 54 px on phones) drawn with the Mark stroke, in
`--border-strong` and `--fg-3`. It is decorative (`aria-hidden`) and static. Pick the variant
with the `art` prop:

| `art` | Drawing | Use |
| --- | --- | --- |
| `waiting` (default) | An open box in the first margin | First use of a list: nothing recorded yet |
| `draft` | A blurple draft stroke in the first margin | Greenlit drafts from what you add next (project first visit, sources, screens, changes) |
| `clear` | A clean page, empty margins | Nothing needs you (Inbox, Snoozed) |
| `search` | Dashed boxes and dashed lines | Filters or a search matched nothing; offer "Clear the filters" |
| `missing` | A dashed, empty page | Not found |

The art is never green: an empty screen has nothing verified on it.

Copy says what the thing is, why it is empty and what to do next. A button appears only where
the action exists and the person's role allows it. `ErrorState` names what failed; its button
reads "Try again" (or names the recovery, such as "Reload the page").

## Skeleton
`--surface-2` bars with a shimmer sweep, 6 px corners, the same row layout as the content it stands for.
