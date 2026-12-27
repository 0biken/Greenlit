import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError, api, setCurrentOrg } from '../../api/client'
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

/** First visit with no organisation: create one, or in the private beta, say how to get in. */
export function Welcome() {
  const me = useMe()
  if (me.isPending) return <div className="splash" aria-busy="true" aria-label="Loading Greenlit" />
  // If this could not load, the form shows and the server still decides.
  return me.data?.can_create_org === false ? <InviteOnly /> : <CreateOrganisation />
}

function SignOutLink() {
  const signOut = useSignOut()
  return (
    <button type="button" className="link-button" onClick={signOut}>
      Sign out
    </button>
  )
}

function InviteOnly() {
  return (
    <AuthLayout
      title="Greenlit is in private beta"
      lead="If we invited you, open the link in your invitation email. If that link has expired, ask whoever invited you for a new one: applying again won't send one. If you haven't applied yet, apply and we'll email you if the beta fits your team."
      footer={<SignOutLink />}
    >
      <div className="auth-form">
        <Link className="btn btn-primary" to="/beta">
          Apply for the beta
        </Link>
      </div>
    </AuthLayout>
  )
}

/** The creator becomes the organisation's owner. */
function CreateOrganisation() {
  const client = useQueryClient()
  const navigate = useNavigate()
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
      footer={<SignOutLink />}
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

/** /invite/:token from the invitation email. Every failure gives the same answer (M1-08). */
export function AcceptInvite() {
  const { token = '' } = useParams()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [state, setState] = useState<'joining' | 'failed'>('joining')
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
      .catch(() => setState('failed'))
  }, [token, client, navigate])

  if (state === 'joining') return <AuthLayout title="Joining the organisation…">{null}</AuthLayout>
  return (
    <AuthLayout
      title="This invitation can't be used"
      lead="It may have expired, been used already, or been sent to a different email address than the one you signed in with. Ask whoever invited you for a new link."
    >
      <div className="auth-form">
        <Link className="btn btn-secondary" to="/inbox">
          Go to Greenlit
        </Link>
      </div>
    </AuthLayout>
  )
}
