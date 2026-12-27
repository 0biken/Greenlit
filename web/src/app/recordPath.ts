// Where a record's own page lives. Evidence and reports have no page of their own, so their IDs
// are shown as plain tags.
const PAGES = new Map([
  ['BUG', 'bugs'],
  ['TC', 'cases'],
  ['REQ', 'requirements'],
  ['RUN', 'runs'],
  ['TP', 'plans'],
])

/** `BUG-1042` in HUBE opens `/hube/bugs/1042`; null when the record has no page. */
export function recordPath(projectKey: string, displayId: string): string | null {
  const [prefix, no] = displayId.split('-')
  const base = `/${projectKey.toLowerCase()}`
  // Change requests are all on one page.
  if (prefix === 'CR') return `${base}/changes`
  const page = PAGES.get(prefix)
  return page && /^\d+$/.test(no ?? '') ? `${base}/${page}/${Number(no)}` : null
}
