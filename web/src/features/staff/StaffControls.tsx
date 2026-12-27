import { serverMessage } from '../../api/queries'

export function ReasonField({
  id,
  value,
  onChange,
  placeholder = 'Operational reason or ticket reference (min 10 characters)',
  hint,
}: {
  id: string
  value: string
  onChange: (next: string) => void
  placeholder?: string
  hint?: string
}) {
  const trimmedLen = value.trim().length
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
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint ? (
        <span id={`${id}-hint`} className="caption">
          {hint}
        </span>
      ) : null}
      {trimmedLen > 0 && trimmedLen < 10 ? (
        <span className="caption">
          {10 - trimmedLen} more non-space character{10 - trimmedLen === 1 ? '' : 's'} required.
        </span>
      ) : null}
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
