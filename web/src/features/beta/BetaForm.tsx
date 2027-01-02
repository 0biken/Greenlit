import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../api/client'
import type { components } from '../../api/schema'
import { Button } from '../../design/Button'
import { Field, FormError } from '../auth/AuthLayout'

type Application = components['schemas']['BetaApplication']
type FieldName = 'name' | 'email' | 'company' | 'team_type' | 'note'
type Errors = Partial<Record<FieldName, string>>

const TEAMS: { value: Application['team_type']; label: string }[] = [
  { value: 'agency', label: 'Agency or studio' },
  { value: 'in_house', label: 'In-house team' },
  { value: 'other', label: 'Something else' },
]

const NOTE_MAX = 1000

// In page order, so the first problem is the one that gets focus.
const MESSAGES: Record<FieldName, string> = {
  name: 'Enter your name.',
  company: 'Enter your company.',
  email: 'Enter an email address, like name@company.com.',
  team_type: 'Choose the kind of team you work in.',
  note: `Keep this under ${NOTE_MAX.toLocaleString('en')} characters.`,
}
const ORDER = Object.keys(MESSAGES) as FieldName[]

function check(a: Application): Errors {
  const errors: Errors = {}
  if (!a.name) errors.name = MESSAGES.name
  if (!a.company) errors.company = MESSAGES.company
  if (!/^\S+@\S+\.\S+$/.test(a.email)) errors.email = MESSAGES.email
  if (!a.team_type) errors.team_type = MESSAGES.team_type
  return errors
}

export function BetaForm() {
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string>()
  const [sentTo, setSentTo] = useState<string>()
  const form = useRef<HTMLFormElement>(null)
  const done = useRef<HTMLHeadingElement>(null)

  // The form is gone once it is sent; move focus to what replaced it.
  useEffect(() => {
    if (sentTo) done.current?.focus()
  }, [sentTo])

  function show(found: Errors) {
    setErrors(found)
    const first = ORDER.find((name) => found[name])
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const data = new FormData(e.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    const application: Application = {
      name: text('name'),
      email: text('email'),
      company: text('company'),
      team_type: text('team_type') as Application['team_type'],
      note: text('note'),
      website: text('website'),
    }
    setFormError(undefined)
    const found = check(application)
    show(found)
    if (Object.keys(found).length) return

    setBusy(true)
    try {
      await api('/api/beta/applications/', { method: 'POST', body: application, noOrg: true })
      setSentTo(application.email)
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const body = (error.body ?? {}) as Record<string, unknown>
        const refused = Object.fromEntries(ORDER.filter((n) => n in body).map((n) => [n, MESSAGES[n]]))
        if (Object.keys(refused).length) show(refused)
        else setFormError("We couldn't read that application. Check your answers and send it again.")
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError('Too many applications came from your network. Wait an hour, then send it again.')
      } else if (error instanceof ApiError) {
        setFormError('Something went wrong on our side, and your application was not saved. Send it again in a few minutes.')
      } else {
        setFormError("Couldn't reach Greenlit. Check your connection and send it again.")
      }
    } finally {
      setBusy(false)
    }
  }

  if (sentTo) {
    return (
      <div className="beta-card beta-done">
        <h3 ref={done} tabIndex={-1} className="beta-done-title">
          We have your application.
        </h3>
        <p className="landing-body">
          We read every application. If the beta fits your team, we'll send an invitation to <strong>{sentTo}</strong>.
        </p>
      </div>
    )
  }

  return (
    <form ref={form} className="beta-card beta-form" onSubmit={submit} noValidate>
      <FormError message={formError} />
      <div className="beta-form-row">
        <Field label="Your name" name="name" autoComplete="name" maxLength={120} required error={errors.name} />
        <Field label="Company" name="company" autoComplete="organization" maxLength={160} required error={errors.company} />
      </div>
      <Field label="Work email" name="email" type="email" autoComplete="email" maxLength={254} required error={errors.email} />
      <fieldset className="segmented" aria-describedby={errors.team_type ? 'team_type-error' : undefined}>
        <legend className="field-label">Your team</legend>
        {TEAMS.map(({ value, label }) => (
          <label key={value} className="segment">
            <input type="radio" name="team_type" value={value} required />
            <span>{label}</span>
          </label>
        ))}
        {errors.team_type ? (
          <span className="field-error beta-team-error" id="team_type-error">
            {errors.team_type}
          </span>
        ) : null}
      </fieldset>
      <div className="field">
        <label className="field-label" htmlFor="note">
          How do you test a release today? (optional)
        </label>
        <textarea
          className="textarea"
          id="note"
          name="note"
          rows={4}
          maxLength={NOTE_MAX}
          aria-invalid={errors.note ? true : undefined}
          aria-describedby={errors.note ? 'note-error' : 'note-hint'}
        />
        {errors.note ? (
          <span className="field-error" id="note-error">
            {errors.note}
          </span>
        ) : (
          <span className="field-hint" id="note-hint">
            For example: the tools you use, and who signs off.
          </span>
        )}
      </div>
      {/* A trap for scripts: people never see it, and the server drops anything that fills it in. */}
      <div className="beta-trap" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <Button type="submit" variant="primary" className="landing-btn beta-submit" disabled={busy} aria-busy={busy}>
        {busy ? 'Sending…' : 'Send application'}
      </Button>
    </form>
  )
}
