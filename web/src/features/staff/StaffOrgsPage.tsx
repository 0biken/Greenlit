import { useState, type FormEvent } from 'react'
import {
  useGrantAiCredits,
  useNotifyOrgExport,
  useOnboardBetaOrg,
  useRestoreStaffOrg,
  useSendOwnerInvite,
  useSoftDeleteStaffOrg,
  useStaffOrgs,
  useUpdateStaffOrg,
  type StaffOrgSummary,
} from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { OnboardOrgFields } from './OnboardOrgFields'
import { MutationError, ReasonField, StatusBanner } from './StaffControls'
import { newOrgValues, onboardBody } from './onboardOrg'
import { useStaff } from './staffContext'
import { formatBytes, formatDate, formatUsd, planName, PLANS } from './staffFormat'
import { Checkbox } from '../../design/Checkbox'
import { Select } from '../../design/Select'

export function StaffOrgsPage() {
  const { canMutate } = useStaff()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [tier, setTier] = useState('')
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<StaffOrgSummary | null>(null)
  const orgs = useStaffOrgs(search, status, tier)

  const canCreate = canMutate('orgs')

  return (
    <div>
      <PageHeader
        title="Organisations"
        subtitle="Every customer organisation, its limits and its status."
        actions={
          canCreate ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New beta organisation
            </Button>
          ) : null
        }
      />

      <div className="staff-toolbar">
        <input
          className="staff-input"
          type="search"
          aria-label="Search organisations"
          placeholder="Search by name or address"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          className="staff-select"
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deleted">Deleted</option>
        </Select>
        <Select
          className="staff-select"
          aria-label="Filter by plan"
          value={tier}
          onChange={(e) => setTier(e.target.value)}
        >
          <option value="">All plans</option>
          {Object.entries(PLANS).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </Select>
      </div>

      {orgs.isPending ? (
        <SkeletonRows rows={5} />
      ) : orgs.isError ? (
        <ErrorState message="Couldn't load organisations." onRetry={() => orgs.refetch()} />
      ) : orgs.data.length === 0 ? (
        <EmptyState title="No organisations match those filters." art="search" />
      ) : (
        <div className="staff-table-wrap">
          <table className="staff-table">
            <caption className="sr-only">Organisations with their limits and status</caption>
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Plan</th>
                <th>Status</th>
                <th>People and projects</th>
                <th>Storage</th>
                <th>AI this month</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orgs.data.map((org) => (
                <tr key={org.id}>
                  <td data-label="Organisation">
                    <div>
                      <strong>{org.name}</strong>
                    </div>
                    <div className="mono caption">/{org.slug}</div>
                  </td>
                  <td data-label="Plan">
                    {planName(org.plan_tier)}
                    {org.is_comped ? <div className="caption">Free account</div> : null}
                  </td>
                  <td data-label="Status">
                    {org.deleted_at ? (
                      <>
                        <span className="chip chip-fail">Deleted</span>
                        {org.days_until_purge !== null ? (
                          <div className="caption">Erased in {org.days_until_purge} days</div>
                        ) : null}
                      </>
                    ) : org.suspended_at ? (
                      <span className="chip chip-hold">Suspended</span>
                    ) : (
                      <span className="chip chip-pass">Active</span>
                    )}
                  </td>
                  <td data-label="People and projects">
                    {org.member_count} {org.member_count === 1 ? 'person' : 'people'}
                    <br />
                    {org.project_count} {org.project_count === 1 ? 'project' : 'projects'}
                  </td>
                  <td data-label="Storage" className="mono">
                    {formatBytes(org.storage_bytes)} of {formatBytes(org.effective_storage_limit_bytes)}
                  </td>
                  <td data-label="AI this month">
                    <div className="mono">{formatUsd(org.mtd_cost_usd)}</div>
                    <div className="caption">{org.ai_enabled ? 'AI on' : 'AI off'}</div>
                  </td>
                  <td data-label="Actions">
                    <Button variant="quiet" size="sm" onClick={() => setSelected(org)}>
                      Manage
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <OnboardOrgDialog open={creating} onOpenChange={setCreating} />
      {selected ? (
        <ManageOrgDialog
          org={selected}
          open={Boolean(selected)}
          onOpenChange={(o) => {
            if (!o) setSelected(null)
          }}
        />
      ) : null}
    </div>
  )
}

function OnboardOrgDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const onboard = useOnboardBetaOrg()
  const [values, setValues] = useState(() => newOrgValues())
  const [ownerEmail, setOwnerEmail] = useState('')
  const [reason, setReason] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    onboard.mutate(
      { ...onboardBody(values), owner_email: ownerEmail, reason },
      {
        onSuccess: () => {
          // The plan, credits and modules stay as chosen, for the next one.
          setValues((last) => ({ ...last, name: '', slug: '' }))
          setOwnerEmail('')
          setReason('')
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New beta organisation" size="md">
      <form className="staff-form" onSubmit={submit}>
        <MutationError error={onboard.error} />
        <OnboardOrgFields values={values} onChange={setValues}>
          <div className="staff-field">
            <label htmlFor="new-org-email">Owner's email</label>
            <input
              id="new-org-email"
              type="email"
              className="staff-input"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
            />
          </div>
        </OnboardOrgFields>
        <ReasonField id="new-org-reason" value={reason} onChange={setReason} />
        <div className="staff-actions-row">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={onboard.isPending}>
            {onboard.isPending ? 'Creating…' : 'Create and invite owner'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function ManageOrgDialog({
  org,
  open,
  onOpenChange,
}: {
  org: StaffOrgSummary
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { canMutate } = useStaff()
  const update = useUpdateStaffOrg(org.id)
  const inviteOwner = useSendOwnerInvite(org.id)
  const grantCredits = useGrantAiCredits(org.id)
  const notifyExport = useNotifyOrgExport(org.id)
  const softDelete = useSoftDeleteStaffOrg(org.id)
  const restore = useRestoreStaffOrg(org.id)

  const canOrg = canMutate('orgs')
  const canBilling = canMutate('billing')
  const canAi = canMutate('billing')

  const [planTier, setPlanTier] = useState(org.plan_tier)
  const [aiAllowance, setAiAllowance] = useState(String(org.ai_allowance))
  const [storageGb, setStorageGb] = useState(
    org.storage_limit_bytes ? String(Number((org.storage_limit_bytes / 1024 ** 3).toFixed(2))) : '',
  )
  const [isComped, setIsComped] = useState(org.is_comped)
  const [suspended, setSuspended] = useState(Boolean(org.suspended_at))
  const [suspendSlug, setSuspendSlug] = useState('')
  const suspensionChanging = suspended !== Boolean(org.suspended_at)
  const [reason, setReason] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteReason, setInviteReason] = useState('')
  const [creditAmount, setCreditAmount] = useState('1000')
  const [creditReason, setCreditReason] = useState('')
  const [exportReason, setExportReason] = useState('')
  const [confirmSlug, setConfirmSlug] = useState('')
  const [lifecycleReason, setLifecycleReason] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  function submitUpdate(e: FormEvent) {
    e.preventDefault()
    const parsedGb = Number.parseFloat(storageGb)
    const storageBytes =
      storageGb.trim() && Number.isFinite(parsedGb) ? Math.round(parsedGb * 1024 ** 3) : null
    const parsedAllowance = Number.parseInt(aiAllowance, 10)
    update.mutate(
      {
        ...(canBilling
          ? {
              plan_tier: planTier,
              ...(Number.isNaN(parsedAllowance) ? {} : { ai_allowance: parsedAllowance }),
              storage_limit_bytes: storageBytes,
              is_comped: isComped,
            }
          : {}),
        ...(canOrg ? { suspended, ...(suspensionChanging ? { confirm_slug: suspendSlug } : {}) } : {}),
        reason,
      },
      {
        onSuccess: () => {
          setReason('')
          setSuspendSlug('')
          onOpenChange(false)
        },
      },
    )
  }

  function submitInvite(e: FormEvent) {
    e.preventDefault()
    inviteOwner.mutate(
      { email: inviteEmail, reason: inviteReason },
      {
        onSuccess: () => {
          setInviteEmail('')
          setInviteReason('')
          setNotice("The owner invitation is on its way. If it doesn't arrive, send it again.")
        },
      },
    )
  }

  function submitCreditGrant(e: FormEvent) {
    e.preventDefault()
    grantCredits.mutate(
      { grant_credits: Number.parseInt(creditAmount, 10) || 1000, reason: creditReason },
      {
        onSuccess: (updated) => {
          setCreditReason('')
          setAiAllowance(String(updated.ai_allowance))
          setNotice(`AI allowance is now ${updated.ai_allowance} credits.`)
        },
      },
    )
  }

  function submitExportNotice(e: FormEvent) {
    e.preventDefault()
    notifyExport.mutate(exportReason, {
      onSuccess: (res) => {
        setExportReason('')
        setNotice(`Export reminder sent to ${res.notified_owners} ${res.notified_owners === 1 ? 'owner' : 'owners'}.`)
      },
    })
  }

  function submitLifecycle(e: FormEvent) {
    e.preventDefault()
    const mutation = org.deleted_at ? restore : softDelete
    mutation.mutate(
      { confirm_slug: confirmSlug, reason: lifecycleReason },
      {
        onSuccess: () => {
          setConfirmSlug('')
          setLifecycleReason('')
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={`${org.name} (/${org.slug})`} size="lg">
      <div className="staff-form">
        <p className="caption mono">
          ID {org.id} · Created {formatDate(org.created_at)}
        </p>
        <StatusBanner message={notice} />

        {canBilling || canOrg ? (
          <form className="staff-form" onSubmit={submitUpdate}>
            <MutationError error={update.error} />
            {canBilling ? (
              <>
                <div className="staff-toolbar" style={{ marginBottom: 0 }}>
                  <div className="staff-field" style={{ flex: 1 }}>
                    <label htmlFor="edit-org-tier">Plan</label>
                    <Select
                      id="edit-org-tier"
                      className="staff-select"
                      value={planTier}
                      onChange={(e) => setPlanTier(e.target.value)}
                    >
                      {[...new Set([org.plan_tier, ...Object.keys(PLANS)])].map((code) => (
                        <option key={code} value={code}>
                          {planName(code)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="staff-field" style={{ flex: 1 }}>
                    <label htmlFor="edit-org-ai">Monthly AI credits</label>
                    <input
                      id="edit-org-ai"
                      type="number"
                      min={0}
                      className="staff-input mono"
                      value={aiAllowance}
                      onChange={(e) => setAiAllowance(e.target.value)}
                    />
                  </div>
                  <div className="staff-field" style={{ flex: 1 }}>
                    <label htmlFor="edit-org-storage">Storage limit in GB (blank for the default)</label>
                    <input
                      id="edit-org-storage"
                      type="number"
                      step="0.1"
                      min={0.1}
                      className="staff-input mono"
                      value={storageGb}
                      onChange={(e) => setStorageGb(e.target.value)}
                    />
                  </div>
                </div>
                <label className="staff-check">
                  <Checkbox
                    checked={isComped}
                    onChange={(e) => setIsComped(e.target.checked)}
                  />
                  <span>Free account for a design partner</span>
                </label>
              </>
            ) : null}

            {canOrg ? (
              <label className="staff-check">
                <Checkbox
                  checked={suspended}
                  onChange={(e) => setSuspended(e.target.checked)}
                />
                <span>Suspend this organisation. Nobody in it can use Greenlit until this is lifted.</span>
              </label>
            ) : null}
            {canOrg && suspensionChanging ? (
              <div className="staff-field">
                <label htmlFor="edit-org-suspend-slug">
                  Type <span className="mono">{org.slug}</span> to {suspended ? 'suspend' : 'lift the suspension'}
                </label>
                <input
                  id="edit-org-suspend-slug"
                  className="staff-input mono"
                  autoComplete="off"
                  value={suspendSlug}
                  onChange={(e) => setSuspendSlug(e.target.value)}
                />
              </div>
            ) : null}

            <ReasonField id="edit-org-reason" value={reason} onChange={setReason} />
            <div className="staff-actions-row">
              <Button
                type="submit"
                variant="primary"
                disabled={update.isPending || (suspensionChanging && suspendSlug.trim().toLowerCase() !== org.slug)}
              >
                {update.isPending ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        ) : null}

        {canAi ? (
          <form
            className="staff-form"
            style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
            onSubmit={submitCreditGrant}
          >
            <div className="overline">Give extra AI credits</div>
            <MutationError error={grantCredits.error} />
            <div className="staff-field">
              <label htmlFor="grant-credits-amt">Credits to add</label>
              <input
                id="grant-credits-amt"
                type="number"
                min={1}
                className="staff-input mono"
                value={creditAmount}
                onChange={(e) => setCreditAmount(e.target.value)}
              />
            </div>
            <ReasonField id="grant-credits-reason" value={creditReason} onChange={setCreditReason} />
            <div className="staff-actions-row">
              <Button type="submit" variant="secondary" disabled={grantCredits.isPending}>
                {grantCredits.isPending ? 'Adding…' : 'Add credits'}
              </Button>
            </div>
          </form>
        ) : null}

        {canOrg ? (
          <>
            <form
              className="staff-form"
              style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
              onSubmit={submitInvite}
            >
              <div className="overline">Invite an owner</div>
              <MutationError error={inviteOwner.error} />
              <div className="staff-field">
                <label htmlFor="owner-inv-email">Owner email</label>
                <input
                  id="owner-inv-email"
                  type="email"
                  required
                  className="staff-input"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
              <ReasonField id="owner-inv-reason" value={inviteReason} onChange={setInviteReason} />
              <div className="staff-actions-row">
                <Button type="submit" variant="secondary" disabled={inviteOwner.isPending}>
                  {inviteOwner.isPending ? 'Sending…' : 'Send owner invitation'}
                </Button>
              </div>
            </form>

            <form
              className="staff-form"
              style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
              onSubmit={submitExportNotice}
            >
              <div className="overline">Remind owners to export</div>
              <p className="caption">
                Emails the owners a link to download their organisation's data. Staff never see what is in it.
              </p>
              <MutationError error={notifyExport.error} />
              <ReasonField id="export-notice-reason" value={exportReason} onChange={setExportReason} />
              <div className="staff-actions-row">
                <Button type="submit" variant="secondary" disabled={notifyExport.isPending}>
                  {notifyExport.isPending ? 'Sending…' : 'Send reminder'}
                </Button>
              </div>
            </form>

            <form
              className="staff-form"
              style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
              onSubmit={submitLifecycle}
            >
              <div className="overline">
                {org.deleted_at ? 'Restore this organisation' : 'Delete this organisation'}
              </div>
              {org.deleted_at ? null : (
                <p className="caption">You can restore it for 30 days. After that, everything in it is erased.</p>
              )}
              <MutationError error={org.deleted_at ? restore.error : softDelete.error} />
              <div className="staff-field">
                <label htmlFor="confirm-org-slug">
                  Type <span className="mono">{org.slug}</span> to confirm
                </label>
                <input
                  id="confirm-org-slug"
                  className="staff-input mono"
                  required
                  value={confirmSlug}
                  onChange={(e) => setConfirmSlug(e.target.value)}
                />
              </div>
              <ReasonField id="lifecycle-reason" value={lifecycleReason} onChange={setLifecycleReason} />
              <div className="staff-actions-row">
                <Button
                  type="submit"
                  variant={org.deleted_at ? 'primary' : 'danger'}
                  disabled={softDelete.isPending || restore.isPending}
                >
                  {org.deleted_at ? 'Restore organisation' : 'Delete organisation'}
                </Button>
              </div>
            </form>
          </>
        ) : null}
      </div>
    </Dialog>
  )
}
