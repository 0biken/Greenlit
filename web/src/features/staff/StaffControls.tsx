import { serverMessage } from '../../api/queries'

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

export function StatusBanner({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p className="staff-banner" role="status" aria-live="polite">
      {message}
    </p>
  )
}
