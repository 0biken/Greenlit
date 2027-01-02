import { Eye, EyeOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { KarmaCredit } from '../../design/KarmaCredit'
import { Logo } from '../../design/Logo'
import { Mark } from '../../design/Mark'
import { STATUS, type Status } from '../../design/StatusChip'
import './auth.css'

// A record's life, top to bottom, ending at the proof the motto promises.
const LEDGER: Status[] = ['draft', 'open', 'stale', 'blocked', 'failed', 'passed', 'verified']

// One narrow form column. Beside it, a quiet ledger page in solid ink: the Marks down the margin,
// each with its word, and the motto beside them (stacked under them at mid widths).
// On phones the panel folds to a slim strip: the Marks in a row and the motto.
export function AuthLayout({ title, lead, children, footer }: { title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side" aria-hidden="true">
        <ol className="auth-ledger">
          {LEDGER.map((s) => (
            <li key={s}>
              <span className="auth-ledger-mark">
                <Mark kind={STATUS[s].mark} coloured={false} />
              </span>
              <span className="auth-ledger-word">{STATUS[s].word}</span>
            </li>
          ))}
        </ol>
        <div className="auth-words">
          <p className="auth-motto">
            Ship with <em>proof.</em>
          </p>
          <p className="auth-promise">
            If it was found, it is filed. If it was fixed, it was retested. If it shipped, there is proof.
          </p>
        </div>
      </aside>
      <main className="auth-main">
        <Link to="/" className="auth-logo" aria-label="Greenlit home">
          <Logo width={132} />
        </Link>
        <PageTitle className="auth-title">{title}</PageTitle>
        {lead ? <p className="auth-lead">{lead}</p> : null}
        {children}
        {footer ? <div className="auth-footer">{footer}</div> : null}
        <KarmaCredit className="page-credit" />
      </main>
    </div>
  )
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p className="form-error" role="alert">
      {message}
    </p>
  )
}

export function Field({
  label,
  error,
  hint,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = input.id ?? input.name
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const [shown, setShown] = useState(false)
  const secret = input.type === 'password'
  const control = (
    <input
      className="input"
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      {...input}
      type={secret && shown ? 'text' : input.type}
    />
  )
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {secret ? (
        <div className="password-field">
          {control}
          <button
            type="button"
            className="password-toggle"
            aria-label={shown ? 'Hide password' : 'Show password'}
            aria-controls={id}
            onClick={() => setShown(!shown)}
          >
            {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      ) : (
        control
      )}
      {error ? (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      ) : hint ? (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}
