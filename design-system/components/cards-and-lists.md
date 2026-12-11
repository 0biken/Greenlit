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
Centred in a card at 40% surface (`.state`): a 48 px icon circle, a 20 px / 600 title, a 14 px
`--fg-2` body of one or two sentences, then at most two buttons.

## Skeleton
`--surface-2` bars with a shimmer sweep, 6 px corners, the same row layout as the content it stands for.
