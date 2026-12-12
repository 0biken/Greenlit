# Status chips, marks and ID tags

## Status chip
A pill: 24 px tall, padding 0 10 px 0 8 px, 12.5 px / 500 label, 6 px gap, 1 px line in the
status's line colour, the status's tint behind, and its Mark (13 px) before the word.

| Class | Tint | Line | Text | Words (from `STATUS` in `StatusChip.tsx`) |
| --- | --- | --- | --- | --- |
| `.chip-pass` | `--status-pass-bg` | `--status-pass-line` | `--status-pass-text` | Passed, and readiness **Ready** |
| `.chip-fail` | `--status-fail-bg` | `--status-fail-line` | `--status-fail-text` | Failed, Retest failed |
| `.chip-hold` | `--status-hold-bg` | `--status-hold-line` | `--status-hold-text` | Needs retest, Blocked, Missing evidence, Needs triage; readiness **Not ready yet**, Couldn't check |
| `.chip-open` | `--status-open-bg` | `--status-open-line` | `--status-open-text` | Open, Stale, Not run, No test cases, In progress, Deferred, Won't fix; Checking… |
| `.chip-draft` | `--status-draft-bg` | `--status-draft-line` | `--status-draft-text` | Draft, Not a bug |
| `.chip-ver` | `--fg` (inverted) | `--fg` | `--bg` | Verified (tick in `--status-verified-on-ink`) |

```html
<span class="chip chip-pass"><svg><!-- pass mark --></svg>Pass</span>
```
In React: `<StatusChip status="passed" />` (`web/src/design/StatusChip.tsx`) picks the mark, word and
tone together, and reads as "Status: Passed" to a screen reader. A release's readiness uses
`<ReadinessChip readiness="ready" />` (`web/src/features/releases/ReadinessChip.tsx`): a green Ready
chip, or an amber (hold) "Not ready yet" chip; the tick draws itself in once when it turns Ready.

## Filter chip
The same pill shape without a mark: `--surface` with a `--border` line; selected is
`--fg` fill with `--bg` text. Used above lists (`.chip-filters .filter`).

## ID tag
Mono 12.5 px / 500 on `--surface-2`, 6 px corners, 0 6 px padding: `REQ-12`, `BUG-4`, `v2.3.0`.
Linked IDs (`.id-link`) darken to `--border` and underline on hover (real pointers only).

## Mark
See `foundations/iconography.md`. A mark always travels with its word. The sign-in panel is the
model: Marks down a ledger margin, each with its word (Draft, Open, Stale, Blocked, Failed, Passed,
Verified).

## Rules
- Chips report state; they aren't buttons. A clickable filter is a filter chip.
- Never colour a chip by anything but its state.
- Use the exact words in `STATUS`; never invent a synonym (`Hold` and `At risk` are not words in the
  product: hold is the name of the amber tone). Readiness is only Ready or Not ready yet.
