import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { api, ApiError, setCurrentOrg } from '../../api/client'
import { keys, serverMessage, useMe, type Me } from '../../api/queries'
import { Button } from '../../design/Button'
import { ErrorState } from '../../design/states'
import { AuthLayout, Field, FormError } from '../auth/AuthLayout'
import { useSignOut } from '../auth/session'
import { pendingInvite } from './pendingInvite'
import { SetupLayout } from './SetupLayout'
import { SetupPreview } from './SetupPreview'
import { isSettingUp, SETUP_PROJECT, startSetup } from './setupSteps'

type Created = { id: string; slug: string; name: string }
type Errors = { person?: string; name?: string; form?: string }

const activeIn = (me?: Me) => me?.memberships.find((m) => m.status === 'active')

async function createOrganisation(name: string) {
  const post = (body: object) => api<Created>('/api/orgs/', { method: 'POST', noOrg: true, body })
  try {
    return await post({ name })
  } catch (error) {
    // The server makes the web address from the name. A short name, or one in another alphabet,
    // leaves nothing to make it from, so make one up.
    if (!serverMessage(error)?.startsWith('Choose an address')) throw error
    const letters = name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'team'
    return post({ name, slug: `${letters.slice(0, 30)}-${crypto.randomUUID().slice(0, 4)}` })
  }
}

/** In the private beta, organisations are made for people: say how to get in. */
function InviteOnly({ account }: { account: Me }) {
  const signOut = useSignOut()
  const staffDestination = account.needs_staff_mfa
    ? '/two-step/setup?next=%2Fstaff'
    : '/staff'
  const staffLabel = account.needs_staff_mfa
    ? 'Set up two-step verification for Admin Portal'
    : 'Open Admin Portal'

  return (
    <AuthLayout
      title={account.is_staff ? 'Welcome to Greenlit' : 'Greenlit is in private beta'}
      lead={
        account.is_staff
          ? account.needs_staff_mfa
            ? 'Your account has staff access. Set up two-step verification with an authenticator app to open the Admin Portal.'
            : 'Your account has staff access. Open the Admin Portal to manage organisations and beta requests.'
          : "If we invited you, open the link in your invitation email. If that link has expired, ask whoever invited you for a new one: applying again won't send one. If you haven't applied yet, apply and we'll email you if the beta fits your team."
      }
      footer={
        <button type="button" className="link-button" onClick={signOut}>
          Sign out
        </button>
      }
    >
      <div className="auth-form">
        {account.is_staff ? (
          <Link className="btn btn-primary" to={staffDestination}>
            {staffLabel}
          </Link>
        ) : (
          <Link className="btn btn-primary" to="/beta">
            Apply for the beta
          </Link>
        )}
      </div>
    </AuthLayout>
  )
}

/** Step 1, for someone with no organisation: their name and its name. They become its owner. */
export function Welcome() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const me = useMe()
  const [typedName, setTypedName] = useState<string>()
  const [orgName, setOrgName] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Errors>({})

  // While saving, this page decides where to go next.
  const joinedAlready = activeIn(me.data)
  if (!busy && joinedAlready) {
    return <Navigate to={isSettingUp(joinedAlready.organisation.slug) ? SETUP_PROJECT : '/inbox'} replace />
  }
  if (me.isPending) return <div className="splash" aria-busy="true" aria-label="Loading Greenlit" />
  if (me.isError) return <ErrorState as="h1" message="Couldn't load your account." onRetry={() => me.refetch()} />
  const account = me.data
  // Signed up from an invitation, then came back without the link: finish joining.
  const invite = pendingInvite()
  if (!busy && invite) return <Navigate to={invite} replace />
  if (account.can_create_org === false) return <InviteOnly account={account} />
  const personName = typedName ?? account.name

  const freshMe = () =>
    client.fetchQuery({ queryKey: keys.me, queryFn: () => api<Me>('/api/me/', { noOrg: true }), staleTime: 0 })

  /** On to step 2, or step 3 when two-step verification is already on. */
  function carryOn(joined: Me['memberships'][number]) {
    setCurrentOrg(joined.organisation.slug)
    startSetup(joined.organisation.slug)
    navigate(joined.needs_mfa ? `/two-step/setup?next=${encodeURIComponent(SETUP_PROJECT)}` : SETUP_PROJECT, { replace: true })
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const person = personName.trim()
    const name = orgName.trim()
    const found: Errors = {
      person: person ? undefined : 'Enter your name.',
      name: name ? undefined : 'Enter a name for the organisation.',
    }
    setErrors(found)
    if (found.person || found.name) {
      form.querySelector<HTMLElement>(`[name="${found.person ? 'person' : 'name'}"]`)?.focus()
      return
    }
    setBusy(true)
    let asked = false
    try {
      // Another tab may have made one since this page loaded.
      if (activeIn(await freshMe())) return navigate('/inbox', { replace: true })
      if (person !== account.name) await api('/api/me/', { method: 'PATCH', noOrg: true, body: { name: person } })
      asked = true
      await createOrganisation(name)
      const joined = activeIn(await freshMe())
      if (joined) return carryOn(joined)
      setErrors({ form: "Couldn't open the organisation. Reload the page to try again." })
    } catch (error) {
      if (asked && !(error instanceof ApiError && error.status < 500)) {
        // The answer was lost, not necessarily the organisation: look before anyone tries again.
        const joined = activeIn(await freshMe().catch(() => undefined))
        if (joined) return carryOn(joined)
      }
      const said = error instanceof ApiError && error.status === 400 ? serverMessage(error) : null
      setErrors(said ? { name: said } : { form: "Couldn't create the organisation. Try again." })
    }
    setBusy(false)
  }

  return (
    <SetupLayout
      step={1}
      title="Set up your organisation"
      lead="Your team's projects, people and records live here. If you were invited, open the link in your invitation email instead."
      preview={<SetupPreview personName={personName} orgName={orgName} />}
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        <FormError message={errors.form} />
        <Field
          label="Your name"
          name="person"
          autoComplete="name"
          maxLength={200}
          required
          autoFocus={!account.name}
          value={personName}
          onChange={(e) => setTypedName(e.target.value)}
          error={errors.person}
        />
        <Field
          label="Organisation name"
          name="name"
          autoComplete="organization"
          maxLength={200}
          required
          autoFocus={Boolean(account.name)}
          placeholder="Acme Studio"
          value={orgName}
          onChange={(e) => setOrgName(e.target.value)}
          error={errors.name}
        />
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create organisation'}
        </Button>
      </form>
    </SetupLayout>
  )
}
