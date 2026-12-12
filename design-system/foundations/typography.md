# Typography

Two variable families, both self-hosted from `assets/fonts/` (SIL OFL 1.1):

| Token | Family | Role |
| --- | --- | --- |
| `--font-sans` | **Google Sans Flex** (weight 1–1000) | Everything you read: headings, body, labels, buttons |
| `--font-mono` | **Google Sans Code** (weight 300–800) | IDs, numbers, timestamps, captions, eyebrows, code |

Stitch uses the same pair. The v2 serif (Newsreader) is retired; `--serif` now points at the sans
so older styles keep working.

## Scale
| Style | Token | Size | Weight | Line height | Tracking |
| --- | --- | --- | --- | --- | --- |
| Display (h1) | `--text-h1` | `clamp(40px, 5vw, 56px)` | 300 | 1.0 | −0.02em |
| Page title (h2) | `--text-h2` | 32 px (26 px at 720 px and under) | 300 | 1.12 | −0.02em |
| Section (h3) | `--text-h3` | 24 px | 500 | 1.2 | −0.01em |
| Card title (h4) | `--text-h4` | 20 px | 600 | 1.25 | −0.01em |
| Lead | `--text-lead` | 18 px | 400 | 1.5 | −0.01em |
| Body | `--text-body` | 15 px | 400 | 1.6 | 0 |
| Body 2 | `--text-body-2` | 14 px | 400 | 1.5 | 0 |
| Label | `--text-label` | 13 px | 500 | 1.4 | 0 |
| Caption | `--text-caption` | 12 px **mono** | 400 | 1.5 | 0 |
| Eyebrow | `--text-eyebrow` | 11 px **mono**, uppercase | 500 | 1.5 | +0.1em |

Why smaller than Stitch's: Stitch's home h1 runs up to 72 px for a sparse marketing-like screen.
Greenlit pages are dense ledgers, so the page title is 32 px. The light weight and tight tracking
are what carry the Stitch feel, not the size.

## Phones and the landing page
- Text fields are 16 px under 640 px (`forms.css`), so iOS does not zoom into them. Everything else
  keeps its size.
- The landing page (`web/src/features/landing/landing.css`) has its own display sizes, still light
  (300): h1 `clamp(48px, 7vw, 80px)` at line height 1 and −0.03em; h2 `clamp(32px, 4vw, 48px)`; its
  section titles (h3) are 20 px / 500. The app never uses them.

## Rules
- **Light for size, medium for meaning.** 300 only at 32 px and above; below 20 px never go under 400.
- **Numbers line up.** `tnum` is on globally; use mono for anything someone compares across rows.
- **Eyebrows are mono.** Uppercase sans at 11 px reads as shouting; mono at +0.1em reads as a label.
- **One title per page.** The page title is the only 32 px text on screen.
- `text-wrap: balance` on headings; `pretty` on paragraphs.

## CSS
```css
.page-title { font: 300 var(--text-h2)/1.12 var(--font-sans); letter-spacing: var(--tracking-tight); }
.eyebrow    { font: 500 var(--text-eyebrow)/1.5 var(--font-mono); letter-spacing: var(--tracking-eyebrow); text-transform: uppercase; color: var(--fg-3); }
.caption    { font: 400 var(--text-caption)/1.5 var(--font-mono); color: var(--fg-3); }
```
