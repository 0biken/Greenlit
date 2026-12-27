import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, setCurrentOrg } from '../../api/client'
import { keys } from '../../api/queries'
import { AuthLayout } from '../auth/AuthLayout'

type Joined = { id: string; slug: string; name: string }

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
