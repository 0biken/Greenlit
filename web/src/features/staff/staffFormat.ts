export const MODULE_CODES = ['plan', 'shot', 'imp', 'tc', 'run', 'def', 'inb', 'rpt', 'chg'] as const

/** What each feature code turns on. Show the code beside the name: logs and settings use it. */
export const FLAG_NAMES: Record<(typeof MODULE_CODES)[number], string> = {
  plan: 'Sources, requirements and plans',
  shot: 'Screens',
  imp: 'Import (not in use)',
  tc: 'Test cases',
  run: 'Runs',
  def: 'Defects',
  inb: 'Inbox',
  rpt: 'Reports and releases',
  chg: 'Change requests',
}

export const PLANS: Record<string, string> = {
  design_partner: 'Design partner',
  starter: 'Starter',
  team: 'Team',
  enterprise: 'Enterprise',
}
export const planName = (code: string) => PLANS[code] ?? code

const STAFF_ROLES: Record<string, string> = {
  superadmin: 'Superadmin',
  ops: 'Operations',
  billing: 'Billing',
  readonly: 'Read only',
}
export const staffRoles = (roles: readonly string[] | undefined) => roles?.map((r) => STAFF_ROLES[r] ?? r).join(', ')

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i += 1
  }
  return `${v.toFixed(1)} ${units[i]}`
}

export function formatUsd(raw: string | number): string {
  const n = typeof raw === 'number' ? raw : Number.parseFloat(raw || '0')
  const usd = Number.isFinite(n) ? n : 0
  const digits = usd > 0 && usd < 0.01 ? 4 : 2
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
