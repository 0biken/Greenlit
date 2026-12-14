export const MODULE_CODES = ['plan', 'shot', 'imp', 'tc', 'run', 'def', 'inb', 'rpt', 'chg'] as const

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
  return `$${Number.isFinite(n) ? n.toFixed(4) : '0.0000'}`
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString()
}
