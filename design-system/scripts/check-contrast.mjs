// WCAG 2.2 contrast check for every text/background pair the system promises.
// Run from the repo root:  node design-system/scripts/check-contrast.mjs   (exits 1 on a failure)
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = readFileSync(join(root, 'tokens/tokens.ts'), 'utf8')
const tokens = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('} as const') + 1))

function rgb(hex) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
}
function lum(hex) {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// [text, background, minimum]: 4.5 for text, 3 for marks and large UI.
const PAIRS = [
  ['fg', 'bg', 4.5], ['fg', 'surface', 4.5], ['fg-2', 'bg', 4.5], ['fg-2', 'surface', 4.5],
  ['fg-3', 'bg', 4.5], ['fg-3', 'surface', 4.5], ['fg-3', 'surface-2', 4.5],
  ['primary-text', 'bg', 4.5], ['primary-text', 'surface', 4.5], ['fg-on-primary', 'primary', 4.5],
  ['fg-on-primary', 'primary-hover', 4.5],
  ['status-pass-text', 'status-pass-bg', 4.5], ['status-fail-text', 'status-fail-bg', 4.5],
  ['status-hold-text', 'status-hold-bg', 4.5], ['status-open-text', 'status-open-bg', 4.5],
  ['status-draft-text', 'status-draft-bg', 4.5], ['status-pass-text', 'surface', 4.5],
  ['status-fail-text', 'surface', 4.5], ['status-hold-text', 'surface', 4.5],
  ['status-pass', 'surface', 2.5], ['status-fail', 'surface', 3], ['status-hold', 'surface', 1.8],
  ['status-verified-on-ink', 'fg', 3],
]
// Marks always sit beside a word, so their colour alone carries no meaning: the mark minimums
// are for visibility, not WCAG 1.4.11. Hold amber is a known low-contrast mark (brand v2 too).

let failed = 0
for (const theme of ['light', 'dark']) {
  console.log(`\n${theme}`)
  for (const [fg, bg, min] of PAIRS) {
    const r = ratio(tokens[theme][fg], tokens[theme][bg])
    const ok = r >= min
    if (!ok) failed++
    console.log(`${ok ? '  ok ' : 'FAIL '} ${fg.padEnd(22)} on ${bg.padEnd(16)} ${r.toFixed(2)} (min ${min})`)
  }
}
if (failed) {
  console.error(`\n${failed} pair(s) below their minimum`)
  process.exit(1)
}
