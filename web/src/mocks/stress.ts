// TEMPORARY (task 5 break-ui pass). Do not commit.
// localStorage['greenlit.stress'] = 'empty' | 'worst'
const LONG_NAME = 'Oluwadamilare Adebayo-Ogunleye Featherstonehaugh-Wolfeschlegelsteinhausenberger'
const LONG_EMAIL = 'oluwadamilare.adebayo-ogunleye.featherstonehaugh@karmagroups-international-holdings.example'
const LONG_TITLE =
  'Payment times out on card checkout when the shopper switches between saved cards during the 3-D Secure challenge — 결제 시간 초과 — Платёж не проходит — https://staging.hube-retail.example/checkout/payment/3ds/challenge?session=8f2c1a9e7b6d4c3a2f1e0d9c8b7a6f5e'
const LONG_KEY = 'HUBECHECKOUTPAYMENTSPLATFORM2026'
const LONG_VERSION = '2026.11.0-rc.14+build.98231.hotfix-payments-3ds'
const NAME_KEYS = new Set(['name', 'owner_name', 'assignee_name', 'started_by', 'actor', 'by', 'created_by', 'fixed_by', 'recorded_by', 'invited_by', 'project_name', 'client_name', 'plan', 'organisation', 'project'])
const COUNT_KEYS = new Set(['count', 'runs', 'cases', 'total', 'passed', 'failed', 'blocked', 'not_run', 'requirements', 'open_defects', 'snoozed', 'verified', 'on_hold', 'total_requirements', 'screens', 'blockers', 'age_days', 'oldest_days', 'days_left'])

function worst(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => worst(x, key))
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, worst(x, k)]))
  }
  if (typeof v === 'string') {
    if (key === 'email') return LONG_EMAIL
    if (key === 'title' || key === 'text' || key === 'heading') return LONG_TITLE
    if (key === 'key' || key === 'project_key') return LONG_KEY
    if (key === 'version' || key === 'release' || key === 'build') return LONG_VERSION
    if (key === 'environment') return 'Staging-eu-west-1-payments-canary-blue'
    if (NAME_KEYS.has(key)) return LONG_NAME
  }
  if (typeof v === 'number' && COUNT_KEYS.has(key)) return 12480
  return v
}

function empty(path: string, v: unknown, all: boolean): unknown {
  if (!all && (path === '/api/projects/' || path.includes('/members/'))) return v
  if (Array.isArray(v)) return []
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (path.startsWith('/api/inbox')) return { ...o, items: [] }
    if (path.endsWith('/summary/')) return { ...o, is_new: true, release: null, coverage: null, open_work: [], activity: [] }
    if ('cases' in o && Array.isArray(o.cases)) return { ...o, cases: [] }
  }
  return v
}

export function stress(path: string, body: unknown): unknown {
  const mode = localStorage.getItem('greenlit.stress')
  if (mode === 'worst') return worst(body)
  if (mode === 'empty' || mode === 'empty-all') return empty(path, body, mode === 'empty-all')
  return body
}
