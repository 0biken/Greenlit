/// <reference types="node" />
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

// Each page loads its own stylesheet. A class styled only in another page's file looks right after
// visiting that page and broken when the address is opened directly. Shared styles belong in
// src/design/, which every page loads.

const ROOT = path.resolve('src')
const read = (file: string) => readFileSync(file, 'utf8')

function resolveImport(from: string, spec: string) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(from), spec)
  return ['', '.tsx', '.ts', '/index.ts'].map((end) => base + end).find((f) => existsSync(f) && statSync(f).isFile()) ?? null
}

/** Every file a file loads up front, itself included. Pages behind `lazy(() => import())` are not. */
function loadedBy(entry: string) {
  const seen = new Set<string>()
  const queue = [entry]
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue
    seen.add(file)
    const imports = file.endsWith('.css') ? /@import '([^']+)'/g : /(?:from|import)\s+'([^']+)'/g
    for (const [, spec] of read(file).matchAll(imports)) {
      const next = resolveImport(file, spec)
      if (next) queue.push(next)
    }
  }
  return seen
}

function filesUnder(dir: string, end: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name)
    return e.isDirectory() ? filesUnder(full, end) : full.endsWith(end) ? [full] : []
  })
}

const styledIn = new Map<string, string[]>()
for (const file of filesUnder(ROOT, '.css')) {
  const selectors = read(file)
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/\{[^{}]*\}/g, '{}')
  for (const name of new Set([...selectors.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]))) {
    styledIn.set(name, [...(styledIn.get(name) ?? []), file])
  }
}

function classesIn(file: string) {
  return [...read(file).matchAll(/className=(?:"([^"]+)"|\{([^}]+)\})/g)].flatMap(([, plain, code]) =>
    (plain ?? [...code.matchAll(/['"`]([^'"`]+)/g)].map((m) => m[1]).join(' ')).split(/[\s$]+/),
  )
}

const app = loadedBy(path.join(ROOT, 'main.tsx'))
const lazyPages = path.join(ROOT, 'app/lazyPages.ts')
const pages = new Set(
  [...read(lazyPages).matchAll(/import\('([^']+)'\)/g)].map((m) => resolveImport(lazyPages, m[1])).filter((f) => f !== null),
)
pages.add(path.join(ROOT, 'features/landing/Landing.tsx'))

it('finds the pages', () => expect(pages.size).toBeGreaterThan(20))

it.each([...pages].map((file) => [path.relative(ROOT, file), file]))('%s loads the styles it uses', (_name, page) => {
  const own = loadedBy(page)
  const missing = [...own]
    .filter((f) => f.endsWith('.tsx') && !app.has(f))
    .flatMap(classesIn)
    .filter((name) => styledIn.has(name) && !styledIn.get(name)!.some((css) => own.has(css) || app.has(css)))
  expect([...new Set(missing)]).toEqual([])
})
