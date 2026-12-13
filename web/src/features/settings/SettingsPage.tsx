import { useState, type FormEvent } from 'react'
import { Link, NavLink, useParams } from 'react-router'
import {
  serverMessage,
  useChangeMemberRole,
  useInviteMember,
  useInvites,
  useMembers,
  useProjectDetail,
  useProjects,
  useRemoveMember,
  useRevokeInvite,
  useUpdateProject,
  type Member,
  type ProjectDetail,
} from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { can, ROLE_WORD, type Role } from '../../app/roles'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog, DialogClose } from '../../design/overlays'
import { ErrorState, SkeletonRows } from '../../design/states'
import './settings.css'

const ALL_ROLES: Role[] = ['owner', 'admin', 'pm', 'qa_lead', 'qa_engineer', 'developer', 'viewer']
type SettingsSection = 'members' | 'projects' | 'ai-usage' | 'profile'

export function SettingsPage() {
  const { section } = useParams<{ section?: string }>()
  const { me, membership } = useOrg()
  const canManageMembers = can(membership.role, 'manage_members')
  const canEditProjects = can(membership.role, 'create_project')
  const active: SettingsSection =
    section === 'projects' || section === 'ai-usage' || section === 'profile' ? section : 'members'

  const members = useMembers()
  const invites = useInvites(canManageMembers)
  const changeRole = useChangeMemberRole()
  const removeMember = useRemoveMember()
  const revokeInvite = useRevokeInvite()

  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Member | null>(null)
  const memberError = serverMessage(changeRole.error) ?? serverMessage(removeMember.error)

  const tabs: { key: SettingsSection; label: string; to: string; visible: boolean }[] = [
    { key: 'members', label: 'Members', to: '/settings/members', visible: true },
    { key: 'projects', label: 'Projects', to: '/settings/projects', visible: canEditProjects },
    { key: 'ai-usage', label: 'AI usage', to: '/settings/ai-usage', visible: true },
    { key: 'profile', label: 'Profile', to: '/settings/profile', visible: true },
  ]

  return (
    <div className="settings-page">
      <PageHeader
        title="Settings"
        subtitle={
          <>
            {membership.organisation.name} <span className="mono faint">/{membership.organisation.slug}</span>
          </>
        }
        actions={
          canManageMembers && active === 'members' ? (
            <Button variant="primary" onClick={() => setInviting(true)}>
              Invite member
            </Button>
          ) : null
        }
      />

      <nav className="settings-tabs" aria-label="Settings sections">
        {tabs
          .filter((t) => t.visible)
          .map((t) => (
            <NavLink
              key={t.key}
              to={t.to}
              className={() => (active === t.key ? 'settings-tab is-active' : 'settings-tab')}
            >
              {t.label}
            </NavLink>
          ))}
      </nav>

      <div className="settings-stack">
        {active === 'members' ? (
          <>
            {/* 1. Members */}
        <section aria-labelledby="members-h">
          <h2 id="members-h" className="overline dash-h">
            Members
          </h2>
          {memberError ? (
            <p className="field-error settings-banner" role="alert">
              {memberError}
            </p>
          ) : null}
          {members.isPending ? (
            <SkeletonRows rows={4} />
          ) : members.isError ? (
            <ErrorState message="Couldn't load the members." onRetry={() => members.refetch()} />
          ) : (
            <ul className="ledger settings-list">
              {members.data.map((m) => {
                const isSelf = m.user_id === me.id
                return (
                  <li key={m.user_id} className="ledger-row">
                    <span className="ledger-margin">{ROLE_WORD[m.role] ?? m.role}</span>
                    <span className="ledger-body settings-member-row">
                      <span className="settings-member-info">
                        <span className="settings-member-name">
                          {m.name || m.email}
                          {isSelf ? <span className="faint small"> (you)</span> : null}
                        </span>
                        <span className="faint small">{m.email}</span>
                        {m.email_delivery_blocked ? (
                          <span className="field-error small" role="status">
                            Notification email is undeliverable.
                          </span>
                        ) : null}
                        {m.status !== 'active' ? <span className="faint small">{m.status}</span> : null}
                      </span>
                      {canManageMembers && !isSelf ? (
                        <span className="settings-member-actions">
                          <select
                            aria-label={`Role for ${m.name || m.email}`}
                            className="input settings-role-select"
                            value={m.role}
                            disabled={changeRole.isPending}
                            onChange={(e) => changeRole.mutate({ userId: m.user_id, role: e.target.value })}
                          >
                            {ALL_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_WORD[r]}
                              </option>
                            ))}
                          </select>
                          <Button size="sm" variant="quiet" onClick={() => setRemoving(m)}>
                            Remove
                          </Button>
                        </span>
                      ) : null}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* 2. Pending invitations */}
        {canManageMembers ? (
          <section aria-labelledby="invites-h">
            <h2 id="invites-h" className="overline dash-h">
              Pending invitations
            </h2>
            {invites.isPending ? (
              <SkeletonRows rows={2} />
            ) : invites.isError ? (
              <ErrorState message="Couldn't load the invitations." onRetry={() => invites.refetch()} />
            ) : !invites.data?.length ? (
              <p className="faint">No pending invitations.</p>
            ) : (
              <ul className="ledger settings-list">
                {invites.data.map((inv) => (
                  <li key={inv.id} className="ledger-row">
                    <span className="ledger-margin">{ROLE_WORD[inv.role] ?? inv.role}</span>
                    <span className="ledger-body settings-member-row">
                      <span className="settings-member-info">
                        <span className="settings-member-name">{inv.email}</span>
                        <span className="faint small">
                          Invited by {inv.invited_by} · expires{' '}
                          {new Date(inv.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={revokeInvite.isPending}
                        onClick={() => revokeInvite.mutate(inv.id)}
                      >
                        Revoke
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {/* 3. Project settings */}
          </>
        ) : null}
        {active === 'projects' && canEditProjects ? <ProjectSettingsSection /> : null}
        {active === 'ai-usage' ? <AiUsageSection orgName={membership.organisation.name} /> : null}
        {active === 'profile' ? <ProfileSection /> : null}
      </div>

      <InviteDialog open={inviting} onOpenChange={setInviting} />
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name || removing?.email || 'member'}?`}
        description="They will lose access to this organisation and all its projects immediately."
      >
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet">Cancel</Button>
          </DialogClose>
          <Button
            variant="danger"
            disabled={removeMember.isPending}
            onClick={() => {
              if (!removing) return
              removeMember.mutate(removing.user_id, { onSuccess: () => setRemoving(null) })
            }}
          >
            {removeMember.isPending ? 'Removing…' : 'Remove member'}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const invite = useInviteMember()

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    invite.mutate(
      {
        email: String(form.get('email') ?? '').trim(),
        role: String(form.get('role') ?? 'qa_engineer'),
      },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) invite.reset()
        onOpenChange(o)
      }}
      title="Invite a member"
      description="They will receive an email link valid for 7 days to join this organisation."
    >
      <form className="dialog-form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="inv-email">
            Email address
          </label>
          <input id="inv-email" name="email" type="email" className="input" required autoFocus />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="inv-role">
            Role
          </label>
          <select id="inv-role" name="role" className="input" defaultValue="qa_engineer">
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_WORD[r]}
              </option>
            ))}
          </select>
        </div>
        {invite.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(invite.error) ?? "Couldn't send the invitation. Try again."}
          </p>
        ) : null}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet">Cancel</Button>
          </DialogClose>
          <Button type="submit" variant="primary" disabled={invite.isPending}>
            {invite.isPending ? 'Sending…' : 'Send invitation'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function ProjectSettingsSection() {
  const projects = useProjects()
  const [selectedKey, setSelectedKey] = useState('')
  const activeKey = selectedKey || projects.data?.[0]?.key || ''
  const detail = useProjectDetail(activeKey, Boolean(activeKey))

  return (
    <section aria-labelledby="proj-settings-h">
      <h2 id="proj-settings-h" className="overline dash-h">
        Project settings
      </h2>
      {projects.isPending ? (
        <SkeletonRows rows={3} />
      ) : !projects.data?.length ? (
        <p className="faint">No projects in this organisation yet.</p>
      ) : (
        <>
          <div className="settings-project-picker">
            <label className="field">
              <span className="field-label">Project</span>
              <select className="input" value={activeKey} onChange={(e) => setSelectedKey(e.target.value)}>
                {projects.data.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.key} — {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {detail.isPending ? (
            <SkeletonRows rows={4} />
          ) : detail.isError || !detail.data ? (
            <ErrorState message="Couldn't load the project settings." onRetry={() => detail.refetch()} />
          ) : (
            <ProjectSettingsForm key={detail.data.key} project={detail.data} />
          )}
        </>
      )}
    </section>
  )
}

function ProjectSettingsForm({ project }: { project: ProjectDetail }) {
  const update = useUpdateProject(project.key)
  const [saved, setSaved] = useState(false)
  const s = project.settings

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaved(false)
    const form = new FormData(e.currentTarget)
    try {
      await update.mutateAsync({
        name: String(form.get('name') ?? '').trim(),
        client_name: String(form.get('client_name') ?? '').trim(),
        settings: {
          stage: form.get('stage') === 'live' ? 'live' : 'pre_launch',
          stale_after_days: Number(form.get('stale_after_days')),
          retest_escalation_hours: [
            Number(form.get('esc_owner')),
            Number(form.get('esc_lead')),
          ],
          aging_days: {
            critical: Number(form.get('age_critical')),
            high: Number(form.get('age_high')),
            medium: Number(form.get('age_medium')),
            low: Number(form.get('age_low')),
          },
          fixer_cannot_verify: form.get('fixer_cannot_verify') === 'on',
        },
      })
      setSaved(true)
    } catch {
      // shown from update.error
    }
  }

  return (
    <form className="settings-form" onSubmit={submit}>
      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-name">
            Project name
          </label>
          <input id="ps-name" name="name" className="input" defaultValue={project.name} required maxLength={200} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-client">
            Client name <span className="faint">(optional)</span>
          </label>
          <input id="ps-client" name="client_name" className="input" defaultValue={project.client_name} maxLength={200} />
        </div>
      </div>

      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-stage">
            Project stage
          </label>
          <select id="ps-stage" name="stage" className="input" defaultValue={s.stage}>
            <option value="pre_launch">Pre-launch</option>
            <option value="live">Live (regression cases rerun every release)</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-stale">
            Days before a test is stale
          </label>
          <input
            id="ps-stale"
            name="stale_after_days"
            type="number"
            min={1}
            max={365}
            className="input"
            defaultValue={s.stale_after_days}
            required
          />
        </div>
      </div>

      <div className="settings-grid-2">
        <div className="field">
          <label className="field-label" htmlFor="ps-esc-owner">
            Retest escalation to owner (hours)
          </label>
          <input
            id="ps-esc-owner"
            name="esc_owner"
            type="number"
            min={1}
            max={720}
            className="input"
            defaultValue={s.retest_escalation_hours[0]}
            required
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="ps-esc-lead">
            Retest escalation to QA lead (hours)
          </label>
          <input
            id="ps-esc-lead"
            name="esc_lead"
            type="number"
            min={2}
            max={720}
            className="input"
            defaultValue={s.retest_escalation_hours[1]}
            required
          />
        </div>
      </div>

      <fieldset className="settings-aging">
        <legend className="field-label">Defect aging thresholds (days)</legend>
        <div className="settings-grid-4">
          {(['critical', 'high', 'medium', 'low'] as const).map((sev) => (
            <div key={sev} className="field">
              <label className="field-hint" htmlFor={`ps-age-${sev}`}>
                {sev[0].toUpperCase() + sev.slice(1)}
              </label>
              <input
                id={`ps-age-${sev}`}
                name={`age_${sev}`}
                type="number"
                min={1}
                max={365}
                className="input"
                defaultValue={s.aging_days[sev]}
                required
              />
            </div>
          ))}
        </div>
      </fieldset>

      <label className="settings-check">
        <input type="checkbox" name="fixer_cannot_verify" defaultChecked={s.fixer_cannot_verify} />
        <span>Enforce segregation of duties (the developer who marks a bug fixed cannot verify the retest)</span>
      </label>

      {update.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(update.error) ?? "Couldn't save project settings."}
        </p>
      ) : null}

      <div className="settings-actions">
        <Button type="submit" variant="primary" disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save project settings'}
        </Button>
        {saved ? (
          <span className="faint small" role="status">
            Saved.
          </span>
        ) : null}
      </div>
    </form>
  )
}

function AiUsageSection({ orgName }: { orgName: string }) {
  return (
    <section aria-labelledby="ai-usage-h">
      <h2 id="ai-usage-h" className="overline dash-h">
        AI usage &amp; allowance
      </h2>
      <div className="settings-form">
        <p>
          <strong>{orgName}</strong> tracks every AI drafting call (requirements, test cases, screenshot ideas, bug
          write-ups, release reports, and change plans) against its monthly credit allowance.
        </p>
        <dl className="settings-kv">
          <div>
            <dt className="overline">Default monthly allowance</dt>
            <dd className="mono">2,000 credits</dd>
          </div>
          <div>
            <dt className="overline">Rate limit</dt>
            <dd className="mono">60 AI jobs / hour per organisation</dd>
          </div>
        </dl>
        <p className="faint small">
          Detailed per-feature usage charts and cost rollups arrive with the hourly usage rollup (M9-09).
        </p>
      </div>
    </section>
  )
}

function ProfileSection() {
  const { me, membership } = useOrg()
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  return (
    <section aria-labelledby="profile-h">
      <h2 id="profile-h" className="overline dash-h">
        Your profile
      </h2>
      <div className="settings-form">
        <dl className="settings-kv">
          <div>
            <dt className="overline">Name</dt>
            <dd>{me.name || 'Not set'}</dd>
          </div>
          <div>
            <dt className="overline">Email</dt>
            <dd className="mono">{me.email}</dd>
          </div>
          <div>
            <dt className="overline">Role in {membership.organisation.name}</dt>
            <dd>{ROLE_WORD[membership.role] ?? membership.role}</dd>
          </div>
          <div>
            <dt className="overline">Browser time zone</dt>
            <dd className="mono">{detectedTz}</dd>
          </div>
          <div>
            <dt className="overline">Two-step verification (TOTP)</dt>
            <dd>
              {me.mfa_enabled ? (
                <span>Enabled</span>
              ) : (
                <Link to="/two-step/setup">Set up authenticator app</Link>
              )}
            </dd>
          </div>
        </dl>
        <p className="faint small">
          Daily digests are sent at 07:00 in your account time zone.
        </p>
      </div>
    </section>
  )
}
