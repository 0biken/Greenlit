# Colour

Neutral, untinted greys carry the interface. Two families add meaning: the **blurple accent**
(you can act here) and the **status colours** (this is the state). Everything else is grey.

## Surfaces (light / dark)
| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#f9fafb` | `#0a0a0a` | Page canvas behind everything |
| `--surface` | `#ffffff` | `#171717` | Cards, list cards, inputs, panels |
| `--surface-2` | `#f4f4f5` | `#232323` | ID tags, table heads, quiet blocks, secondary buttons' hover |
| `--popover` | `#ffffff` | `#1c1c1c` | Menus, popovers, dialogs |
| `--sidebar` | `#fafafa` | `#121212` | The app sidebar |
| `--overlay` | `#0a0a0a` at 40% | black at 60% | Dialog backdrop |

## Text
| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--fg` | `#0a0a0a` | `#fafafa` | Headings, body, values |
| `--fg-2` | `#525252` | `#c7c7c7` | Secondary text, sub-lines, inactive nav |
| `--fg-3` | `#6b6b6b` | `#a1a1a1` | Captions, metadata, placeholders, eyebrows |
| `--fg-on-primary` | `#ffffff` | `#ffffff` | Text on blurple fills |

## Lines
| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--border` | `#e5e5e5` | white 9% | Card edges, input borders, dividers |
| `--border-soft` | `#ededed` | white 6% | Row separators inside cards |
| `--border-strong` | `#d4d4d4` | white 16% | Emphasis rules (sign-off box, table heads), dashed placeholders |
| `--input-border` | `#e5e5e5` | white 15% | Form controls (brighter in dark so fields stay findable) |

## Accent: blurple
| Step | Hex | | Step | Hex |
| --- | --- | --- | --- | --- |
| 50 | `#edf0ff` | | 600 | `#583dee` |
| 100 | `#dee2ff` | | 700 | `#4c30d2` |
| 200 | `#c4caff` | | 800 | `#3d29aa` |
| 300 | `#a0a7ff` | | 900 | `#352986` |
| 400 | `#7a7aff` | | 950 | `#20184e` |
| **500** | **`#6256f9`** | | | |

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--primary` | 500 | 500 | Primary buttons, active indicators, focus border |
| `--primary-hover` | 600 | 600 | Primary button hover |
| `--primary-text` | 600 | 300 | Links, accent text, "draft" text |
| `--primary-tint` | 500 at 10% | 500 at 20% | Avatars, drop targets, selected rows |
| `--ring` | 500 at 45% | 300 at 50% | 3 px focus halo on inputs |

The accent took over the v2 "pencil" blue's jobs: links, focus, the active page and drafts.

## Interaction fills
`--hover` (black 4% / white 5%), `--pressed` (7% / 8%), `--selected` (6% / 7%). Transparent
fills work on any surface, so the same quiet button sits on a card, the sidebar or the canvas.

## Status
| State | Mark | Text | Tint | Line | Word |
| --- | --- | --- | --- | --- | --- |
| pass / ready | `--status-pass` `#22a049` / `#3cc163` | `#15692c` / `#7ae597` | `#ecf7ef` / `#10241a` | `#c6e6cf` / `#1f4a2c` | Pass, Ready |
| fail / blocker | `#d23f26` / `#ef6b55` | `#a82b16` / `#f8a395` | `#fdeeeb` / `#2b1411` | `#f6cdc4` / `#5a2a21` | Fail, Blocked |
| hold / warning | `#d9a21b` / `#e6b332` | `#8a5f00` / `#f2cf6c` | `#fdf6e3` / `#2a2111` | `#f0dca6` / `#574519` | Hold, At risk |
| open / stale | `#8a8a8a` | `#525252` / `#c7c7c7` | `#f4f4f5` / `#1f1f1f` | `#e2e2e4` / `#333333` | Open, Stale |
| draft | blurple 500 / 400 | blurple 600 / 300 | blurple 50 / `#1d1a3d` | blurple 200 / `#3b3680` | Draft |
| verified | ink chip, tick `#52d274` (light) / `#15803d` (dark) | | | | Verified |

Mark colours are for strokes and fills only. Any status *text* uses the `-text` token.

## Gradients
| Token | Stops |
| --- | --- |
| `--gradient-cool-1` | `#F2B9FF → #FE76BE → #3B5EFF → #0EDAF7` |
| `--gradient-cool-2` | `#F2B9FF → #FE76BE → #3B5EFF` |
| `--gradient-cool-3` | `#FE76BE → #A638FF → #3B5EFF → #0EDAF7` |
| `--gradient-warm-1` | `#FF3F4F → #FFA052 → #F0E756` |

The landing page only (and this system's own overview page). Never inside the app, never on data.

## Rules
- **Do** use green only for pass, ready, verified and the sign-off button.
- **Do** pair every status colour with its mark and word.
- **Don't** use blurple for status (except "draft", which is an editing state, not a verdict).
- **Don't** introduce tinted greys; the neutrals have zero chroma on purpose.
- **Don't** put text on `--status-pass` except the Go button's ink label.

## Contrast
`node design-system/scripts/check-contrast.mjs` checks 23 pairs per theme (46 total). All pass
AA. The tightest: `--fg-3` on `--surface-2` (light) at 4.9:1, white on `--primary` at 4.98:1.
