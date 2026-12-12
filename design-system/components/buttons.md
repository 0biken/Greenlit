# Buttons

All buttons are **pills** (`--radius-full`), 40 px tall (32 px small, 44 px minimum on touch),
14 px / 500 label, 16 px icon with 8 px gap, padding 0 20 px (0 14 px small).
Press: scale 0.97 over 140 ms (`--dur-press`); a disabled button never presses and sits at 50% opacity
with a `not-allowed` cursor. Hover fills apply only under `(hover: hover) and (pointer: fine)`, so a
tap leaves nothing behind. Under reduced motion the press scale is off. The landing page's buttons are
48 px (`.landing-btn`).

| Variant | Class | Rest | Hover | Use |
| --- | --- | --- | --- | --- |
| Primary | `.btn .btn-primary` | `--primary` fill, white text, `--shadow-xs` | `--primary-hover` | The one main action on a screen |
| Secondary | `.btn .btn-secondary` | `--surface` fill, `--border` line, `--fg` text, `--shadow-xs` | `--surface-2` | Other actions |
| Quiet | `.btn .btn-quiet` | transparent, `--fg-2` text | `--hover` fill, `--fg` text | Toolbars, cancel, tertiary |
| Danger | `.btn .btn-danger` | `--surface`, `--status-fail-line` line, `--status-fail-text` text | `--status-fail-bg` | Delete, revoke, fail a run |
| **Go** | `.btn .btn-go` | `--status-pass` fill, `#0a0a0a` text | pass darkened 10% | **Only** "Sign off release" |
| Go, waiting | `.btn .btn-go:disabled` | transparent, dashed `--border-strong`, `--fg-3` text | none | "Sign off anyway" until a reason is written |

```html
<button class="btn btn-primary">Create plan</button>
<button class="btn btn-secondary btn-sm">Export</button>
<button class="btn btn-go">Sign off release</button>
```

## Rules
- Pills scale on press; full-width rows (list rows, menu items) take a pressed fill instead.
- One primary per view. If two actions compete, one becomes secondary.
- The Go button is the only green control in the product. Don't add more.
- Labels are verbs in sentence case. No icons-only primaries.
- Links that look like buttons use the same classes on `<a>`; real links in text use
  `--primary-text` with a 3 px underline offset.
