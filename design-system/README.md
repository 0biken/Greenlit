# Greenlit design system

Version 3 ("Loop"): Greenlit's look, rebuilt on the visual language of Stitch Loop's home screen.

**Start here:** open [`overview.html`](overview.html) in a browser for the visual guide, or read
[`DESIGN.md`](DESIGN.md) for the whole system in one page.

## Pick what you need
| I want to… | Use |
| --- | --- |
| Style a web page or app | `tokens/tokens.css` + `assets/fonts/fonts.css` |
| Import into Figma (Tokens Studio) or Style Dictionary | `tokens/tokens.json` |
| Use colours in code that can't read CSS (canvas, charts, emails) | `tokens/tokens.ts` |
| Brief an AI tool or a designer | `DESIGN.md` |
| Build a specific component | `components/*.md` |
| Get the logo or a status mark | `assets/logo/`, `assets/marks/` |

## Changing a token
1. Edit `tokens/tokens.css`. It is the only source.
2. `node design-system/scripts/build-tokens.mjs` regenerates `tokens.json` and `tokens.ts`.
3. `node design-system/scripts/check-contrast.mjs` must pass.
4. Copy `tokens/tokens.css` to `web/src/design/tokens.css` (the app's copy).

## Rules that don't bend
- Green means verified, pass, ready or signed off. Nothing else.
- Status is always a mark plus a word.
- Fonts are self-hosted (the app's CSP allows fonts only from its own origin).
