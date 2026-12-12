// Builds tokens/tokens.json (W3C DTCG) and tokens/tokens.ts from tokens/tokens.css.
// Run from the repo root:  node design-system/scripts/build-tokens.mjs
// tokens.css is the source of truth; never edit the generated files by hand.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'tokens/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function block(selector) {
  const start = css.indexOf(selector + ' {')
  if (start < 0) throw new Error(`missing ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start))
  const out = {}
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim().replace(/\s+/g, ' ')
  return out
}

const light = block(':root')
const dark = { ...light, ...block(":root[data-theme='dark']") }

// Legacy v2 aliases are for the app only; keep them out of the portable files.
const ALIASES = new Set([
  'ink', 'ink-2', 'ink-3', 'paper', 'paper-2', 'sheet', 'rule', 'rule-soft', 'hairline', 'tick', 'tick-deep',
  'tick-lift', 'stop', 'stop-deep', 'hold', 'hold-deep', 'pencil', 'graphite', 'graphite-deep', 'pass-bg',
  'pass-line', 'fail-bg', 'fail-line', 'hold-bg', 'hold-line', 'open-bg', 'open-line', 'draft-bg', 'draft-line',
  'serif', 'sans', 'mono', 'text-overline', 'text-sub', 'text-heading', 'text-display', 'radius',
])

function resolve(map, value, depth = 0) {
  if (depth > 10) throw new Error(`var() loop at ${value}`)
  return value.replace(/var\(--([\w-]+)\)/g, (_, name) => {
    if (!(name in map)) throw new Error(`unknown token --${name}`)
    return resolve(map, map[name], depth + 1)
  })
}

function typeOf(name, value) {
  if (name.startsWith('gradient-')) return 'gradient'
  if (name.startsWith('font-')) return 'fontFamily'
  if (name.startsWith('weight-')) return 'fontWeight'
  if (name.startsWith('shadow-')) return 'shadow'
  if (name.startsWith('ease-')) return 'cubicBezier'
  if (name.startsWith('dur-')) return 'duration'
  if (name === 'focus-ring') return 'border'
  if (/^(#|rgb|oklch)/.test(value)) return 'color'
  return 'dimension'
}

function groupOf(name) {
  const groups = [
    ['neutral-', 'palette.neutral'], ['blurple-', 'palette.blurple'], ['gradient-', 'gradient'],
    ['status-', 'color.status'], ['font-', 'font.family'], ['text-', 'font.size'], ['weight-', 'font.weight'],
    ['tracking-', 'font.tracking'], ['radius-', 'radius'], ['shadow-', 'shadow'], ['space-', 'space'],
    ['ease-', 'motion.easing'], ['dur-', 'motion.duration'],
  ]
  for (const [prefix, group] of groups) if (name.startsWith(prefix)) return [group, name.slice(prefix.length)]
  if ([
      'sidebar-w', 'topbar-h', 'tabbar-h', 'strip-h', 'page-max', 'gutter', 'margin-col', 'control-h', 'control-h-sm',
      'tap-min', 'page-pad', 'page-pad-phone', 'dialog-sm', 'dialog-md', 'dialog-lg',
    ].includes(name))
    return ['layout', name]
  if (name === 'focus-ring') return ['focus', 'ring']
  return ['color', name]
}

function set(obj, path, key, token) {
  let node = obj
  for (const part of path.split('.')) node = node[part] ??= {}
  node[key] = token
}

// Theme-independent tokens once; colour/shadow tokens that differ get a light and a dark value.
const json = {
  $description:
    'Greenlit design tokens v3 ("Loop"). Generated from tokens.css by scripts/build-tokens.mjs. ' +
    'Tokens that change with the theme carry $extensions.greenlit.dark.',
}
const ts = { light: {}, dark: {} }
for (const name of Object.keys(light)) {
  if (ALIASES.has(name) || name === 'color-scheme') continue
  const lv = resolve(light, light[name])
  const dv = resolve(dark, dark[name])
  const token = { $type: typeOf(name, lv), $value: lv }
  if (dv !== lv) token.$extensions = { greenlit: { dark: dv } }
  const [group, key] = groupOf(name)
  set(json, group, key, token)
  ts.light[name] = lv
  ts.dark[name] = dv
}

writeFileSync(join(root, 'tokens/tokens.json'), JSON.stringify(json, null, 2) + '\n')

const tsOut = `// Generated from tokens.css by scripts/build-tokens.mjs. Do not edit by hand.
// Values are resolved (no var()). Use the CSS custom properties in components; use this map
// where CSS cannot reach (canvas, charts, emails, native code).

export const tokens = ${JSON.stringify(ts, null, 2)} as const

export type Theme = keyof typeof tokens
export type TokenName = keyof typeof tokens.light

/** The CSS custom property for a token, e.g. cssVar('primary') === 'var(--primary)'. */
export const cssVar = (name: TokenName): string => \`var(--\${name})\`
`
writeFileSync(join(root, 'tokens/tokens.ts'), tsOut)
console.log(`tokens: ${Object.keys(ts.light).length} written to tokens.json and tokens.ts`)
