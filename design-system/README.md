# Greenlit design system

Version 3.1 ("Loop"): Greenlit's look, rebuilt on the visual language of Stitch Loop's home screen,
now with the phone layer (tab bar and bottom sheets), a motion pass, empty-state art and the public
landing page.

**Start here:** open [`overview.html`](overview.html) in a browser for the visual guide, or read
[`DESIGN.md`](DESIGN.md) for the whole system in one page.

## Pick what you need
| I want to… | Use |
| --- | --- |
| Style a web page or app | `tokens/tokens.css` + `assets/fonts/fonts.css` |
| Import into Figma (Tokens Studio) or Style Dictionary | `tokens/tokens.json` |
| Use colours in code that can't read CSS (canvas, charts, emails) | `tokens/tokens.ts` |
| Brief an AI tool or a designer | `DESIGN.md` |
| Build a specific component | `components/*.md` (`components/components.css` is a copy of the app's stylesheet, used by `overview.html`) |
| Get the logo or a status mark | `assets/logo/`, `assets/marks/` |

## Changing a token
1. Edit `tokens/tokens.css`. It is the only source.
2. `node design-system/scripts/build-tokens.mjs` regenerates `tokens.json` and `tokens.ts`.
3. `node design-system/scripts/check-contrast.mjs` must pass.
4. Copy `tokens/tokens.css` to `web/src/design/tokens.css` (the app's copy; only the header comment differs).
5. If a component's CSS changed in the app, refresh `components/components.css` (see its header comment).

## Rules that don't bend
- Green means verified, pass, ready or signed off. Nothing else.
- Status is always a mark plus a word.
- Gradients belong to the landing page only.
- Fonts are self-hosted (the app's CSP allows fonts only from its own origin).
