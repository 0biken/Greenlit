# Shape and elevation

## Radius
| Token | Value | Use |
| --- | --- | --- |
| `--radius-xs` | 4 px | `kbd` keys |
| `--radius-sm` | 6 px | ID tags, menu items, palette rows |
| `--radius-md` | 8 px | Sidebar nav items, small inner controls |
| `--radius-lg` | 10 px | Text inputs, textareas, drop zones, alerts (Stitch's base `--radius`) |
| `--radius-xl` | 14 px | Inner panels, menus, popovers, choice cards |
| `--radius-2xl` | 18 px | Cards and list cards |
| `--radius-3xl` | 22 px | Dialogs; a bottom sheet rounds its top corners only |
| `--radius-full` | pill | Buttons, chips, search fields, segmented controls, avatars, the tab bar's current-tab pill |

Nested corners: an inner element's radius = outer radius − padding (a 14 px panel inside an
18 px card with 4 px inset).

## Elevation
Surfaces are **opaque** and **step up by token**, each with a 1 px border. Shadow is a hint, not
the structure.

| Level | Surface | Border | Shadow | Examples |
| --- | --- | --- | --- | --- |
| 0 Canvas | `--bg` | none | none | Page background |
| 0 Sidebar | `--sidebar` | `--border` on the inner edge | none | App navigation |
| 0 Phone chrome | `--bg` (top bar), `--surface` (tab bar) | `--border` on the inner edge | none | Top bar, tab bar. Opaque: no blur, no glass |
| 1 Raised | `--surface` | `--border` | `--shadow-xs` | Cards, list cards, inputs, secondary buttons |
| 2 Floating | `--popover` | `--border` | `--shadow-pop` | Menus, popovers, the command palette |
| 3 Modal | `--popover` | `--border` | `--shadow-dialog` | Dialogs, bottom sheets |

| Token | Light | Dark |
| --- | --- | --- |
| `--shadow-xs` | `0 1px 2px rgb(0 0 0 / .05)` | `0 1px 2px rgb(0 0 0 / .4)` |
| `--shadow-sm` | `0 1px 3px / .06, 0 1px 2px -1px / .06` | `0 1px 3px rgb(0 0 0 / .5)` |
| `--shadow-pop` | `0 4px 16px -4px / .12` + 1 px ring at .04 | `0 8px 24px -6px / .6` + white ring at .06 |
| `--shadow-dialog` | `0 24px 48px -12px / .22` | `0 24px 64px -12px / .7` + white ring |

In dark mode shadows barely show, so the white hairline ring does the separating.

## Rules
- **Don't** stack shadows on nested cards; only the outermost raised surface gets one.
- **Don't** use shadow to show selection: use `--selected` fill or a `--primary` border.
- A list is one card with hairline rows, not a stack of small cards.

## Glass
Only the floating bar of the public pages (`web/src/features/landing/Glass.tsx`) is glass, because it is
the one thing the page moves behind. The app's own bars stay opaque, and body text never sits on glass.
- The frost is `backdrop-filter`. Chromium also bends the rim, through a displacement map made once per size.
- An 84% tint of `--surface` sits under the words, so they stay readable over photographs.
- It turns solid when the visitor asks for less transparency or more contrast.
