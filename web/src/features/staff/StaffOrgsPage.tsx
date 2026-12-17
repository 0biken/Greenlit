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
import { MutationError, ReasonField, StatusBanner } from './StaffControls'
import { useStaff } from './staffContext'
import { MODULE_CODES, formatBytes, formatDate, formatUsd } from './staffFormat'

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
        subtitle="Tenant directory, quotas, suspension, 30-day recovery lifecycle, and beta onboarding."
        actions={
          canCreate ? (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New beta org
            </Button>
          ) : null
        }
      />

      <div className="staff-toolbar">
        <input
          className="staff-input"
          type="search"
          aria-label="Search organisations"
          placeholder="Search name or slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="staff-select"
          aria-label="Filter by status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deleted">Soft-deleted</option>
        </select>
        <select
          className="staff-select"
          aria-label="Filter by plan tier"
          value={tier}
          onChange={(e) => setTier(e.target.value)}
        >
          <option value="">All plan tiers</option>
          <option value="design_partner">design_partner</option>
          <option value="starter">starter</option>
          <option value="team">team</option>
          <option value="enterprise">enterprise</option>
        </select>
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
            <caption className="sr-only">Organisations directory with quotas and lifecycle state</caption>
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Tier</th>
                <th>Status</th>
                <th>Members / Projects</th>
                <th>Storage</th>
                <th>MTD AI</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orgs.data.map((org) => (
                <tr key={org.id}>
                  <td>
                    <div>
                      <strong>{org.name}</strong>
                    </div>
                    <div className="mono caption">/{org.slug}</div>
                  </td>
                  <td>
                    <span className="mono">{org.plan_tier}</span>
                    {org.is_comped ? <div className="caption">Comped</div> : null}
                  </td>
                  <td>
                    {org.deleted_at ? (
                      <>
                        <span className="chip chip-fail">Deleted</span>
                        {org.days_until_purge !== null ? (
                          <div className="caption mono">{org.days_until_purge}d to purge</div>
                        ) : null}
                      </>
                    ) : org.suspended_at ? (
                      <span className="chip chip-hold">Suspended</span>
                    ) : (
                      <span className="chip chip-pass">Active</span>
                    )}
                  </td>
                  <td className="mono">
                    {org.member_count} / {org.project_count}
                  </td>
                  <td className="mono">
                    {formatBytes(org.storage_bytes)} / {formatBytes(org.effective_storage_limit_bytes)}
                  </td>
                  <td>
                    <div className="mono">{formatUsd(org.mtd_cost_usd)}</div>
                    <div className="caption">{org.ai_enabled ? 'AI on' : 'AI paused'}</div>
                  </td>
                  <td>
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
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [planTier, setPlanTier] = useState('design_partner')
  const [aiAllowance, setAiAllowance] = useState('2000')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [flags, setFlags] = useState<string[]>([...MODULE_CODES])
  const [reason, setReason] = useState('')

  function toggleFlag(code: string) {
    setFlags((prev) => (prev.includes(code) ? prev.filter((f) => f !== code) : [...prev, code]))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const parsedAllowance = Number.parseInt(aiAllowance, 10)
    onboard.mutate(
      {
        name,
        slug: slug.trim() || undefined,
        plan_tier: planTier,
        ai_allowance: Number.isNaN(parsedAllowance) ? 2000 : parsedAllowance,
        owner_email: ownerEmail,
        enabled_flags: flags,
        reason,
      },
      {
        onSuccess: () => {
          setName('')
          setSlug('')
          setOwnerEmail('')
          setReason('')
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Onboard beta organisation" size="md">
      <form className="staff-form" onSubmit={submit}>
        <MutationError error={onboard.error} />
        <div className="staff-field">
          <label htmlFor="new-org-name">Organisation name</label>
          <input
            id="new-org-name"
            className="staff-input"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="staff-field">
          <label htmlFor="new-org-slug">Slug (optional)</label>
          <input
            id="new-org-slug"
            className="staff-input mono"
            placeholder="auto-generated if blank"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
        </div>
        <div className="staff-field">
          <label htmlFor="new-org-email">Initial owner email</label>
          <input
            id="new-org-email"
            type="email"
            className="staff-input"
            required
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
          />
        </div>
        <div className="staff-toolbar" style={{ marginBottom: 0 }}>
          <div className="staff-field" style={{ flex: 1 }}>
            <label htmlFor="new-org-tier">Plan tier</label>
            <select
              id="new-org-tier"
              className="staff-select"
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value)}
            >
              <option value="design_partner">design_partner</option>
              <option value="starter">starter</option>
              <option value="team">team</option>
              <option value="enterprise">enterprise</option>
            </select>
          </div>
          <div className="staff-field" style={{ flex: 1 }}>
            <label htmlFor="new-org-credits">Monthly AI credits</label>
            <input
              id="new-org-credits"
              type="number"
              min={0}
              className="staff-input mono"
              value={aiAllowance}
              onChange={(e) => setAiAllowance(e.target.value)}
            />
          </div>
        </div>
        <div className="staff-field">
          <label>Enabled module flags</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {MODULE_CODES.map((code) => (
              <label key={code} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 400 }}>
                <input
                  type="checkbox"
                  checked={flags.includes(code)}
                  onChange={() => toggleFlag(code)}
                />
                <span className="mono">{code}</span>
              </label>
            ))}
          </div>
        </div>
        <ReasonField id="new-org-reason" value={reason} onChange={setReason} />
        <div className="staff-actions-row">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={onboard.isPending}>
            {onboard.isPending ? 'Creating...' : 'Create & invite owner'}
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
          setNotice('Owner invitation queued.')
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
          setNotice(`Updated AI allowance to ${updated.ai_allowance} credits.`)
        },
      },
    )
  }

  function submitExportNotice(e: FormEvent) {
    e.preventDefault()
    notifyExport.mutate(exportReason, {
      onSuccess: (res) => {
        setExportReason('')
        setNotice(`Sent self-serve export reminder to ${res.notified_owners} owner(s).`)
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
          ID: {org.id} · Created: {formatDate(org.created_at)}
        </p>
        <StatusBanner message={notice} />

        {canBilling || canOrg ? (
          <form className="staff-form" onSubmit={submitUpdate}>
            <MutationError error={update.error} />
            {canBilling ? (
              <>
                <div className="staff-toolbar" style={{ marginBottom: 0 }}>
                  <div className="staff-field" style={{ flex: 1 }}>
                    <label htmlFor="edit-org-tier">Plan tier</label>
                    <input
                      id="edit-org-tier"
                      className="staff-input"
                      value={planTier}
                      onChange={(e) => setPlanTier(e.target.value)}
                    />
                  </div>
                  <div className="staff-field" style={{ flex: 1 }}>
                    <label htmlFor="edit-org-ai">AI allowance (credits)</label>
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
                    <label htmlFor="edit-org-storage">Storage limit (GB, blank=default)</label>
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
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={isComped}
                    onChange={(e) => setIsComped(e.target.checked)}
                  />
                  <span>Comped design-partner account</span>
                </label>
              </>
            ) : null}

            {canOrg ? (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={suspended}
                  onChange={(e) => setSuspended(e.target.checked)}
                />
                <span>Suspend organisation access (blocks X-Org API requests)</span>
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
                {update.isPending ? 'Saving...' : 'Save org controls'}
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
            <div className="overline">Grant bonus AI credits</div>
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
                {grantCredits.isPending ? 'Granting...' : 'Grant AI credits'}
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
              <div className="overline">Send owner invite</div>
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
                  {inviteOwner.isPending ? 'Sending...' : 'Send owner invite'}
                </Button>
              </div>
            </form>

            <form
              className="staff-form"
              style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
              onSubmit={submitExportNotice}
            >
              <div className="overline">Compliance export notice (M9-08)</div>
              <p className="caption">
                Emails active owners a link to download their JSON + audit export. Greenlit staff never receive customer contents.
              </p>
              <MutationError error={notifyExport.error} />
              <ReasonField id="export-notice-reason" value={exportReason} onChange={setExportReason} />
              <div className="staff-actions-row">
                <Button type="submit" variant="secondary" disabled={notifyExport.isPending}>
                  {notifyExport.isPending ? 'Sending...' : 'Notify owners to export'}
                </Button>
              </div>
            </form>

            <form
              className="staff-form"
              style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}
              onSubmit={submitLifecycle}
            >
              <div className="overline">
                {org.deleted_at ? 'Restore soft-deleted organisation (M9-07)' : 'Soft-delete organisation (30-day recovery)'}
              </div>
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
                  {org.deleted_at ? 'Restore organisation' : 'Soft-delete organisation'}
                </Button>
              </div>
            </form>
          </>
        ) : null}
      </div>
    </Dialog>
  )
}
