import { useRef, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { useOrg } from '../../app/Gate'
import { ROLE_WORD, type Role } from '../../app/roles'
import { ApiError } from '../../api/client'
import { serverMessage, useInviteMember, useOrgIdentity, useProjects } from '../../api/queries'
import { Button } from '../../design/Button'
import { LogoPicker, PhotoPicker } from '../settings/pictures'
import { SetupLayout } from './SetupLayout'
import { SetupPreview } from './SetupPreview'
import { clearSetup, isSettingUp } from './setupSteps'
import { Select } from '../../design/Select'

const MOST = 5
const ROLES: Role[] = ['admin', 'pm', 'qa_lead', 'qa_engineer', 'developer', 'viewer']

type Row = { email: string; role: string; sent?: boolean; error?: string }
const blank = (): Row => ({ email: '', role: 'qa_engineer' })

/** Step 4: invite the team. It can wait too. Then on to the new project. */
export function SetupTeam() {
  const { me, membership } = useOrg()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const projects = useProjects()
  const invite = useInviteMember()
  const identity = useOrgIdentity()
  const form = useRef<HTMLFormElement>(null)
  const [settingUp] = useState(() => isSettingUp(membership.organisation.slug))
  const [rows, setRows] = useState<Row[]>(() => [blank(), blank()])
  const [busy, setBusy] = useState(false)

  if (!settingUp) return <Navigate to="/inbox" replace />

  const key = params.get('project')?.toUpperCase()
  const project = projects.data?.find((p) => p.key === key)
  const anySent = rows.some((r) => r.sent)

  function finish() {
    clearSetup()
    if (project) navigate(`/${project.key.toLowerCase()}`, { replace: true, state: { ready: true } })
    else navigate('/inbox', { replace: true })
  }

  const change = (at: number, next: Partial<Row>) =>
    setRows((all) => all.map((r, i) => (i === at ? { ...r, error: undefined, ...next } : r)))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    const next = rows.map((r) => ({ ...r, error: undefined as string | undefined }))
    const seen = new Set(next.filter((r) => r.sent).map((r) => r.email.trim().toLowerCase()))
    // One at a time, so each address gets its own answer.
    for (const row of next) {
      const email = row.email.trim()
      if (row.sent || !email) continue
      if (seen.has(email.toLowerCase())) {
        row.error = 'You have already added this address.'
        continue
      }
      seen.add(email.toLowerCase())
      try {
        await invite.mutateAsync({ email, role: row.role })
        row.sent = true
      } catch (error) {
        const said = error instanceof ApiError && error.status < 500 ? serverMessage(error) : null
        row.error = said ?? `Couldn't invite ${email}. Try again.`
      }
    }
    setBusy(false)
    const refused = next.findIndex((r) => r.error)
    if (refused < 0) return finish()
    setRows(next)
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`#email-${refused}`)?.focus())
  }

  return (
    <SetupLayout
      step={4}
      title="Invite your team"
      lead="Each person gets an email with a link that works for 7 days. You can change roles later in Settings."
      preview={
        <SetupPreview
          personName={me.name}
          orgName={membership.organisation.name}
          projectName={project?.name}
          projectKey={project?.key}
          teammates={rows.filter((r) => r.email.trim())}
          logo={identity.data?.logo_url}
          photo={identity.data?.photo_url}
        />
      }
    >
      <form ref={form} className="auth-form" onSubmit={submit} noValidate>
        <ul className="setup-invites">
          {rows.map((row, i) =>
            row.sent ? (
              <li key={i} className="setup-invite is-sent">
                Invited {row.email.trim()} as {ROLE_WORD[row.role]}
              </li>
            ) : (
              <li key={i} className="setup-invite">
                <input
                  id={`email-${i}`}
                  className="input"
                  type="email"
                  autoComplete="off"
                  aria-label={`Email address ${i + 1}`}
                  aria-invalid={row.error ? true : undefined}
                  aria-describedby={row.error ? `email-${i}-error` : undefined}
                  placeholder="name@company.com"
                  autoFocus={i === 0}
                  value={row.email}
                  onChange={(e) => change(i, { email: e.target.value })}
                />
                <Select
                  className="input"
                  aria-label={`Role ${i + 1}`}
                  value={row.role}
                  onChange={(e) => change(i, { role: e.target.value })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_WORD[r]}
                    </option>
                  ))}
                </Select>
                {row.error ? (
                  <span className="field-error" id={`email-${i}-error`} role="alert">
                    {row.error}
                  </span>
                ) : null}
              </li>
            ),
          )}
        </ul>
        {rows.length < MOST ? (
          <div>
            <Button size="sm" disabled={busy} onClick={() => setRows([...rows, blank()])}>
              Add another
            </Button>
          </div>
        ) : null}
        <div className="setup-pictures">
          <p className="faint small">Optional. You can change both later in Settings.</p>
          <LogoPicker />
          <PhotoPicker />
        </div>
        <div className="setup-actions">
          <Button type="submit" variant="primary" disabled={busy || !rows.some((r) => !r.sent && r.email.trim())}>
            {busy ? 'Sending…' : 'Send invitations'}
          </Button>
          <Button variant="quiet" disabled={busy} onClick={finish}>
            {anySent ? 'Continue without the rest' : 'Do this later'}
          </Button>
        </div>
      </form>
    </SetupLayout>
  )
}
