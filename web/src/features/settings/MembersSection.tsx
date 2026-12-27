import { useRef, useState, type FormEvent } from 'react'
import {
  serverMessage,
  useChangeMemberRole,
  useInviteMember,
  useInvites,
  useMembers,
  useRemoveMember,
  useRevokeInvite,
  type Member,
} from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { can, ROLE_WORD, type Role } from '../../app/roles'
import { Avatar } from '../../design/Avatar'
import { Button } from '../../design/Button'
import { Dialog, DialogClose } from '../../design/overlays'
import { ErrorState, SkeletonRows } from '../../design/states'
import { useRowExit } from '../../design/useRowExit'
import { Select } from '../../design/Select'
import { LogoPicker } from './pictures'

const ALL_ROLES: Role[] = ['owner', 'admin', 'pm', 'qa_lead', 'qa_engineer', 'developer', 'viewer']

/** Who is in the organisation, and who has been invited. */
export function MembersSection({ inviting, setInviting }: { inviting: boolean; setInviting: (open: boolean) => void }) {
  const { me, membership } = useOrg()
  const canManageMembers = can(membership.role, 'manage_members')
  const members = useMembers()
  const invites = useInvites(canManageMembers)
  const changeRole = useChangeMemberRole()
  const removeMember = useRemoveMember()
  const revokeInvite = useRevokeInvite()
  const [removing, setRemoving] = useState<Member | null>(null)
  const memberBox = useRef<HTMLElement>(null)
  const memberLeaving = useRowExit(memberBox)
  const removingRow = useRef<HTMLElement | null>(null)
  const inviteBox = useRef<HTMLElement>(null)
  const inviteLeaving = useRowExit(inviteBox)
  const memberError = serverMessage(changeRole.error) ?? serverMessage(removeMember.error)

  return (
    <>
      {canManageMembers ? <LogoPicker /> : null}
      <section ref={memberBox} className="row-exit" aria-labelledby="members-h">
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
                    <Avatar name={m.name || m.email} src={m.photo_url} />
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
                        <Select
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
                        </Select>
                        <Button
                          size="sm"
                          variant="quiet"
                          onClick={(e) => {
                            removingRow.current = e.currentTarget.closest('li')
                            setRemoving(m)
                          }}
                        >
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
        <section ref={inviteBox} className="row-exit" aria-labelledby="invites-h">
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
                      onClick={(e) => {
                        inviteLeaving(e.currentTarget.closest('li'))
                        revokeInvite.mutate(inv.id, { onError: () => inviteLeaving(null) })
                      }}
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
              memberLeaving(removingRow.current)
              removeMember.mutate(removing.user_id, {
                onSuccess: () => setRemoving(null),
                onError: () => memberLeaving(null),
              })
            }}
          >
            {removeMember.isPending ? 'Removing…' : 'Remove member'}
          </Button>
        </div>
      </Dialog>
    </>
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
          <Select id="inv-role" name="role" className="input" defaultValue="qa_engineer">
            {ALL_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_WORD[r]}
              </option>
            ))}
          </Select>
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
