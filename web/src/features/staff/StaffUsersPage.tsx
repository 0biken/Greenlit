import { useState, type FormEvent } from 'react'
import {
  useClearUserBounce,
  useEndStaffUserSessions,
  useStaffUsers,
  useUpdateStaffUser,
  type StaffUser,
} from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField } from './StaffControls'
import { roleWord } from '../../app/roles'
import { useStaff } from './staffContext'
import { formatDate } from './staffFormat'
import { Checkbox } from '../../design/Checkbox'

export function StaffUsersPage() {
  const { canMutate } = useStaff()
  const [search, setSearch] = useState('')
  const [blockedOnly, setBlockedOnly] = useState(false)
  const [selected, setSelected] = useState<StaffUser | null>(null)
  const users = useStaffUsers(search, blockedOnly)
  const canManage = canMutate('users')

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Find an account, sign it out everywhere, or unblock its email."
      />

      <div className="staff-toolbar">
        <input
          className="staff-input"
          type="search"
          aria-label="Search users"
          placeholder="Search by email or name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="staff-check">
          <Checkbox
            checked={blockedOnly}
            onChange={(e) => setBlockedOnly(e.target.checked)}
          />
          <span>Only accounts with blocked email</span>
        </label>
      </div>

      {users.isPending ? (
        <SkeletonRows rows={5} />
      ) : users.isError ? (
        <ErrorState message="Couldn't load users." onRetry={() => users.refetch()} />
      ) : users.data.length === 0 ? (
        <EmptyState title="No users match those filters." art="search" />
      ) : (
        <div className="staff-table-wrap">
          <table className="staff-table">
            <caption className="sr-only">Users with their two-step verification and email status</caption>
            <thead>
              <tr>
                <th>User</th>
                <th>Status</th>
                <th>Two-step</th>
                <th>Organisations</th>
                <th>Email</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => (
                <tr key={u.id}>
                  <td data-label="User">
                    <div>
                      <strong>{u.name || u.email}</strong>
                    </div>
                    <div className="mono caption">{u.email}</div>
                  </td>
                  <td data-label="Status">
                    <span className={u.is_active ? 'chip chip-pass' : 'chip chip-fail'}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                    {u.is_staff ? <span className="chip chip-draft" style={{ marginLeft: 4 }}>Staff</span> : null}
                  </td>
                  <td data-label="Two-step">{u.mfa_enabled ? 'On' : 'Off'}</td>
                  <td data-label="Organisations">
                    {u.memberships.length === 0 ? (
                      <span className="caption">None</span>
                    ) : (
                      u.memberships.map((m) => (
                        <div key={m.org_id} className="caption">
                          <span className="mono">/{m.org_slug}</span> ({roleWord(m.role)})
                        </div>
                      ))
                    )}
                  </td>
                  <td data-label="Email">
                    {u.email_delivery_blocked_address ? (
                      <>
                        <span className="chip chip-hold">Blocked{u.email_delivery_issue ? `: ${u.email_delivery_issue}` : ''}</span>
                        {u.email_delivery_issue_at ? (
                          <div className="caption mono">{formatDate(u.email_delivery_issue_at)}</div>
                        ) : null}
                      </>
                    ) : (
                      <span className="caption">Working</span>
                    )}
                  </td>
                  <td data-label="Actions">
                    {canManage ? (
                      <Button variant="quiet" size="sm" onClick={() => setSelected(u)}>
                        Manage
                      </Button>
                    ) : (
                      <span className="caption">Read only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected ? (
        <ManageUserDialog
          user={selected}
          open={Boolean(selected)}
          onOpenChange={(o) => {
            if (!o) setSelected(null)
          }}
        />
      ) : null}
    </div>
  )
}

function ManageUserDialog({
  user,
  open,
  onOpenChange,
}: {
  user: StaffUser
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const toggleActive = useUpdateStaffUser(user.id)
  const endSessions = useEndStaffUserSessions(user.id)
  const clearBounce = useClearUserBounce(user.id)
  const [reason, setReason] = useState('')

  const activeError = toggleActive.error ?? endSessions.error ?? clearBounce.error

  function submitActive(e: FormEvent) {
    e.preventDefault()
    toggleActive.mutate(
      { is_active: !user.is_active, reason },
      {
        onSuccess: () => {
          setReason('')
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={user.email} size="sm">
      <form className="staff-form" onSubmit={submitActive}>
        <MutationError error={activeError} />
        <p className="caption mono">
          ID {user.id} · Signs in with {user.auth_provider} · Created {formatDate(user.created_at)}
        </p>
        <ReasonField id="user-action-reason" value={reason} onChange={setReason} />
        <div className="staff-actions-row">
          {user.email_delivery_blocked_address ? (
            <Button
              variant="secondary"
              disabled={clearBounce.isPending || reason.trim().length < 10}
              onClick={() =>
                clearBounce.mutate(reason, {
                  onSuccess: () => {
                    setReason('')
                    onOpenChange(false)
                  },
                })
              }
            >
              Unblock email
            </Button>
          ) : null}
          <Button
            variant="secondary"
            disabled={endSessions.isPending || reason.trim().length < 10}
            onClick={() =>
              endSessions.mutate(reason, {
                onSuccess: () => {
                  setReason('')
                  onOpenChange(false)
                },
              })
            }
          >
            Sign out everywhere
          </Button>
          <Button
            type="submit"
            variant={user.is_active ? 'danger' : 'primary'}
            disabled={toggleActive.isPending}
          >
            {user.is_active ? 'Disable account' : 'Enable account'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
