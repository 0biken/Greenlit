import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, setCurrentOrg } from '../../api/client'
import { keys, type Me } from '../../api/queries'
import { AuthLayout } from '../auth/AuthLayout'
import { forgetInvite } from './pendingInvite'
import { SETUP_PROJECT, startSetup } from './setupSteps'

type Joined = { id: string; slug: string; name: string }

/**
 * An owner joining an organisation with no projects yet (one we made for a beta applicant) has
 * the same setup ahead of them as someone who made their own. Everyone else goes to work.
 */
async function afterJoining(slug: string) {
  const me = await api<Me>('/api/me/', { noOrg: true })
  const joined = me.memberships.find((m) => m.organisation.slug === slug)
  if (joined?.role !== 'owner') return '/inbox'
  if (!joined.needs_mfa && (await api<unknown[]>('/api/projects/')).length) return '/inbox'
  startSetup(slug)
  return joined.needs_mfa ? `/two-step/setup?next=${encodeURIComponent(SETUP_PROJECT)}` : SETUP_PROJECT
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
    api<Joined>('/api/invites/accept/', { method: 'POST', noOrg: true, body: { token } })
      .then(async (org) => {
        setCurrentOrg(org.slug)
        forgetInvite()
        await client.invalidateQueries({ queryKey: keys.me })
        const next = await afterJoining(org.slug).catch(() => '/inbox')
        navigate(next, { replace: true })
      })
      .catch(() => {
        forgetInvite()
        setState('failed')
      })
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
