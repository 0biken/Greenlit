import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, ApiError, auth, setCurrentOrg } from '../../api/client'
import { keys, useMe, type Me } from '../../api/queries'
import { Button } from '../../design/Button'
import { AuthLayout, FormError } from '../auth/AuthLayout'
import { forgetInvite } from './pendingInvite'
import { SETUP_PROJECT, startSetup } from './setupSteps'

type Joined = { id: string; slug: string; name: string; needs_setup?: boolean }

/**
 * An owner joining an organisation with no projects yet (one we made for a beta applicant) has
 * the same setup ahead of them as someone who made their own. Everyone else goes to work.
 */
async function afterJoining({ slug, needs_setup }: Joined) {
  if (!needs_setup) return '/inbox'
  startSetup(slug)
  const me = await api<Me>('/api/me/', { noOrg: true })
  const joined = me.memberships.find((m) => m.organisation.slug === slug)
  return joined?.needs_mfa ? `/two-step/setup?next=${encodeURIComponent(SETUP_PROJECT)}` : SETUP_PROJECT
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
    api<Joined>('/api/invites/accept/', { method: 'POST', noOrg: true, body: { token } })
      .then(async (org) => {
        setCurrentOrg(org.slug)
        forgetInvite()
        await client.invalidateQueries({ queryKey: keys.me })
        const next = await afterJoining(org).catch(() => '/inbox')
        navigate(next, { replace: true })
      })
      .catch((error) => {
        const refused = error instanceof ApiError && error.status === 400
        if (refused) forgetInvite()
        setState(refused ? 'refused' : 'unreachable')
      })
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
