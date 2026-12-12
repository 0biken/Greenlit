# Where the Stitch Loop values came from

Extracted on 11 December 2026 from the Stitch Loop home screen (`stitch.google.com/loop`).

## How
The Stitch Loop page is a thin host. The whole app runs in a cross-origin iframe served from
`jules-web.uc.r.appspot.com`, so browser screenshots of the page come back blank. Earlier
attempts that sampled "the background colour" from such a screenshot got a meaningless `#111827`.

The app's public, unauthenticated assets were read instead:

| Asset | What it gave us |
| --- | --- |
| `assets/index-*.css` (Tailwind v4 build, ~357 KB) | `:root` and `.dark` semantic tokens, the colour scales, the `type-*` scale, radius, easing, keyframes, the shimmer and the loop-health ring |
| `assets/ThemingPage-*.js` | Stitch's own internal reference: what each semantic token is for |
| `assets/ColorsPage-*.js` | The 11-step brand scales (blurple and others) and the 4 brand gradients |
| `assets/TypographyPage-*.js` | Font roles: Google Sans Flex for everything, Google Sans Code for code, captions, eyebrows and numbers |
| `assets/SurfacesPage-*.js` | The elevation model: opaque surfaces mapped to background tokens |
| `assets/LoopsPage-*.js` (the home screen) | The real class lists: pill buttons, 2xl cards, round icon badges, pill search |
| Index `<head>` | Fonts loaded: Google Sans Flex (opsz, slnt, wght 1–1000), Google Sans Code, Noto Emoji |

The raw files are Google's code and are **not** copied into this repo. Every value used is
written out in `tokens/tokens.css` and in the tables below.

## Raw values (Stitch → Greenlit)

### Semantic tokens, light (`:root`)
| Stitch token | Stitch value | Greenlit token | Greenlit value |
| --- | --- | --- | --- |
| `--background` | gray-50 `oklch(98.5% .002 248)` | `--bg` | `#f9fafb` |
| `--card` / `--popover` | `oklch(100% 0 0)` | `--surface` / `--popover` | `#ffffff` |
| `--foreground` | `oklch(14.5% 0 0)` | `--fg` | `#0a0a0a` |
| `--secondary` | `oklch(93% 0 0)` | `--surface-2` | `#f4f4f5` |
| `--muted` / `--accent` | black at 6% | `--selected` / `--hover` | black at 6% / 4% |
| `--muted-foreground` | `oklch(55.6% 0 0)` | `--fg-3` | `#6b6b6b` (darkened for 4.5:1 on `--surface-2`) |
| `--border` | `oklch(90.4% 0 0)` | `--border` | `#e5e5e5` |
| `--input` | `oklch(92.2% 0 0)` | `--input-border` | `#e5e5e5` |
| `--primary` | blurple-500 | `--primary` | `#6256f9` |
| `--primary-hover` | blurple-600 | `--primary-hover` | `#583dee` |
| `--primary-text` | blurple-600 | `--primary-text` | `#583dee` |
| `--sidebar` | `oklch(98.5% 0 0)` | `--sidebar` | `#fafafa` |
| `--radius` | `.625rem` | `--radius-lg` | `10px` |

### Semantic tokens, dark (`.dark`)
| Stitch token | Stitch value | Greenlit value |
| --- | --- | --- |
| `--background` | `oklch(14.5% 0 0)` | `#0a0a0a` |
| `--card`, `--popover`, `--sidebar` | `oklch(20.5% 0 0)` | `#171717` / `#1c1c1c` / `#121212` |
| `--secondary` | `oklch(26.9% 0 0)` | `#232323` |
| `--muted-foreground` | `oklch(70.8% 0 0)` | `#a1a1a1` |
| `--border` | white at 6% | white at 9% (6% vanished on `#171717` cards) |
| `--input` | white at 15% | white at 15% |
| `--primary-text` | blurple-300 | `#a0a7ff` |

### Blurple scale (ColorsPage)
`50 #edf0ff · 100 #dee2ff · 200 #c4caff · 300 #a0a7ff · 400 #7a7aff · 500 #6256f9 · 600 #583dee · 700 #4c30d2 · 800 #3d29aa · 900 #352986 · 950 #20184e`

### Gradients (ColorsPage)
- cool-1 `linear-gradient(270deg, #F2B9FF 0%, #FE76BE 13.08%, #3B5EFF 64.52%, #0EDAF7 100%)`
- cool-2 `linear-gradient(270deg, #F2B9FF 0%, #FE76BE 25%, #3B5EFF 100%)`
- cool-3 `linear-gradient(270deg, #FE76BE 0%, #A638FF 2%, #3B5EFF 21%, #3B5EFF 70%, #0EDAF7 100%)`
- warm-1 `linear-gradient(270deg, #FF3F4F 0%, #FFA052 30%, #F0E756 100%)`

### Type scale (`.type-*` in index.css)
| Class | Family | Size | Weight | Line height | Tracking |
| --- | --- | --- | --- | --- | --- |
| h1 | sans | `clamp(3rem, 7vw, 4.5rem)` | 300 | .9 | −.02em |
| h2 | sans | `clamp(2rem, 4vw, 3rem)` | 300 | 1.1 | −.02em |
| h3 | sans | `clamp(1.5rem, 2.5vw, 1.75rem)` | 500 | 1.2 | −.01em |
| h4 | sans | `clamp(1.25rem, 2vw, 1.5rem)` | 600 | 1.2 | −.01em |
| h5 | sans | `clamp(1.125rem, 1.5vw, 1.375rem)` | 500 | 1.3 | −.01em |
| h6 | sans | `clamp(1rem, 1.25vw, 1.25rem)` | 500 | 1.4 | −.01em |
| lead | sans | `clamp(1.125rem, 1.5vw, 1.25rem)` | 400 | 1.5 | −.01em |
| body-1 | sans | `clamp(.9375rem, 1vw, 1rem)` | 400 | 1.6 | |
| body-2 | sans | `clamp(.8125rem, .8vw, .875rem)` | 400 | 1.5 | |
| eyebrow | **mono**, uppercase | `.6875rem` | 400 | 1.5 | .1em |
| caption | **mono** | `.75rem` | 400 | 1.5 | |
| code | mono | `.875rem` | 400 | 1.6 | |

Greenlit is a dense working tool, not a marketing page, so its h1/h2 are smaller than Stitch's
(see `foundations/typography.md`); the weights, tracking and the mono eyebrow are kept.

### Motion
- Default transition `150ms cubic-bezier(.4, 0, .2, 1)`.
- Sheet enter `400ms cubic-bezier(.05, .7, .1, 1)`; exit `200ms cubic-bezier(.3, 0, .8, .15)`.
- "Thinking" label: 2.4 s fade/rise loop. Shimmer text with a 20° gradient.
- `prefers-reduced-motion`: shimmer and movement switched off.

### Home screen (LoopsPage) patterns
- Page title uses `type-h1`, dropping to `text-3xl` in narrow containers (container queries).
- Cards: `rounded-2xl border border-border/80 bg-card p-4 sm:p-7 shadow-xs`.
- Inner panels: `rounded-xl border border-border/60 bg-muted/25 p-3`.
- Primary button: `bg-blurple-500 hover:bg-blurple-600 h-10 rounded-full px-5 text-sm font-medium text-white shadow-xs`.
- Quiet button: `text-muted-foreground hover:bg-muted h-10 rounded-full px-4`.
- Search: `h-8.5 rounded-full border border-border/80 pl-10 focus:ring-2 focus:ring-ring/30`.
- Icon badge: `size-8 rounded-full bg-primary/10 text-primary`.
- Metadata: `font-mono text-[11px] tabular-nums text-muted-foreground/50`.
- Empty state: `rounded-2xl border border-border/60 bg-card/40 p-10` with a round `size-12 bg-muted` icon.
- Sidebar menu items: 13 px, `rounded-md`, active = `bg-sidebar-accent` (6% fill).
- Icons: Lucide, 16 px (`size-4`), 14 px in dense rows (`size-3.5`), stroke 2.
