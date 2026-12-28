import { serverMessage } from '../../api/queries'

export function ReasonField({
  id,
  value,
  onChange,
  placeholder = 'Why you are doing this, or a ticket number (at least 10 characters)',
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
      <label htmlFor={id}>Reason (kept in the audit log)</label>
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
          {10 - trimmedLen} more character{10 - trimmedLen === 1 ? '' : 's'} needed.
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
