import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, api, auth, setCurrentOrg } from '../../api/client'
import { keys, useMe } from '../../api/queries'
import { Button } from '../../design/Button'
import { AuthLayout, Field, FormError } from '../auth/AuthLayout'
import { useSignOut } from '../auth/session'

type Created = { id: string; slug: string; name: string }

function fieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.body || typeof error.body !== 'object') return {}
  return Object.fromEntries(
    Object.entries(error.body as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)]),
  )
}

/** First visit with no organisation: create one (the creator becomes its owner). */
export function Welcome() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setErrors({})
    try {
      const org = await api<Created>('/api/orgs/', {
        method: 'POST',
        noOrg: true,
        body: { name: new FormData(e.currentTarget).get('name') },
      })
      setCurrentOrg(org.slug)
      await client.invalidateQueries({ queryKey: keys.me })
      navigate('/inbox', { replace: true })
    } catch (error) {
      const fields = fieldErrors(error)
      setErrors(Object.keys(fields).length ? fields : { form: "Couldn't create the organisation. Try again." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Set up your organisation"
      lead="Your team's projects, people and records live here. If you were invited, open the link in your invitation email instead."
      footer={
        <button type="button" className="link-button" onClick={signOut}>
          Sign out
        </button>
      }
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        <FormError message={errors.form ?? errors.detail} />
        <Field label="Organisation name" name="name" required autoFocus placeholder="Karma Groups" error={errors.name} />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create organisation'}
        </Button>
      </form>
    </AuthLayout>
  )
}

/**
 * /invite/:token from the invitation email. The server gives every refusal the same answer
 * (M1-08), so the page can't say which reason it was. It shows who is signed in, because using
 * another account than the invited one is the reason people can fix themselves. Anything other
 * than a refusal (no connection, a server error) is not the invitation's fault: offer to retry.
 */
export function AcceptInvite() {
  const { token = '' } = useParams()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [state, setState] = useState<'joining' | 'refused' | 'unreachable'>('joining')
  const me = useMe()
  const sent = useRef(false)

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    api<Created>('/api/invites/accept/', { method: 'POST', noOrg: true, body: { token } })
      .then(async (org) => {
        setCurrentOrg(org.slug)
        await client.invalidateQueries({ queryKey: keys.me })
        navigate('/inbox', { replace: true })
      })
      .catch((error) => setState(error instanceof ApiError && error.status === 400 ? 'refused' : 'unreachable'))
  }, [token, client, navigate])

  if (state === 'joining') return <AuthLayout title="Joining the organisation…">{null}</AuthLayout>
  if (state === 'unreachable') {
    return (
      <AuthLayout
        title="Couldn't open your invitation"
        lead="Something went wrong on our side or with your connection. The invitation itself isn't the problem, so try again in a moment."
      >
        <div className="auth-form">
          {/* A full load also checks the session again, in case it ended. */}
          <Button variant="primary" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      </AuthLayout>
    )
  }
  return <Refused email={me.data?.email} />
}

function Refused({ email }: { email?: string }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  /** Sign out and open this link afresh: signed out, it leads to sign-in and then back here. */
  async function switchAccount() {
    setBusy(true)
    setFailed(false)
    try {
      await auth('/auth/session', { method: 'DELETE' })
      setCurrentOrg(null)
      window.location.reload()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="This invitation can't be used"
      lead={
        <>
          {email ? (
            <>
              You're signed in as <strong>{email}</strong>. An invitation only works for the exact address it was sent to.{' '}
            </>
          ) : null}
          If that's the right address, the link may have expired or been replaced by a newer one. Open the newest invitation
          email, or ask whoever invited you to send another.
        </>
      }
    >
      <div className="auth-form">
        <FormError message={failed ? "Couldn't sign you out. Check your connection and try again." : undefined} />
        <Button variant="primary" onClick={switchAccount} disabled={busy}>
          {busy ? 'Signing out…' : 'Use a different account'}
        </Button>
        <Link className="btn btn-secondary" to="/inbox">
          Go to Greenlit
        </Link>
      </div>
    </AuthLayout>
  )
}
