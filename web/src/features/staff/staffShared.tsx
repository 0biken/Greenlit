import { serverMessage } from '../../api/queries'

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

export function ReasonField({
  id,
  value,
  onChange,
  placeholder = 'Operational reason or ticket reference (min 10 characters)',
}: {
  id: string
  value: string
  onChange: (next: string) => void
  placeholder?: string
}) {
  return (
    <div className="staff-field">
      <label htmlFor={id}>Reason (logged in immutable StaffAuditEvent)</label>
      <textarea
        id={id}
        className="staff-textarea"
        required
        minLength={10}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  )
}

export function MutationError({ error }: { error: unknown }) {
  const msg = serverMessage(error)
  if (!msg) return null
  return (
    <p className="staff-error" role="alert">
      {msg}
    </p>
  )
}
