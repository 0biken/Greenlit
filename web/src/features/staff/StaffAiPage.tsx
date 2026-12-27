import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useStaffAiControls, useStaffOrgs, useUpdateStaffAiControls, type StaffAiControls } from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField } from './StaffControls'
import { useStaff } from './staffContext'
import { formatUsd } from './staffFormat'
import { Checkbox } from '../../design/Checkbox'

export function StaffAiPage() {
  const { canMutate } = useStaff()
  const [params] = useSearchParams()
  const orgs = useStaffOrgs()
  const [selectedId, setSelectedId] = useState<string | null>(params.get('org'))

  const sortedOrgs = [...(orgs.data ?? [])].sort(
    (a, b) => Number.parseFloat(b.mtd_cost_usd || '0') - Number.parseFloat(a.mtd_cost_usd || '0'),
  )
  const effectiveId = selectedId ?? sortedOrgs[0]?.id ?? null

  return (
    <div>
      <PageHeader
        title="AI spend & kill switch"
        subtitle="Protect unit economics ($1.50–$2.00/org starter target) and manage allowances."
      />

      {orgs.isPending ? (
        <SkeletonRows rows={4} />
      ) : orgs.isError ? (
        <ErrorState message="Couldn't load AI spend leaderboard." onRetry={() => orgs.refetch()} />
      ) : sortedOrgs.length === 0 ? (
        <EmptyState title="No organisations found." art="waiting" />
      ) : (
        <div className="staff-split">
          <div className="staff-table-wrap">
            <table className="staff-table">
              <caption className="sr-only">Organisations sorted by month-to-date AI spend</caption>
              <thead>
                <tr>
                  <th>Organisation</th>
                  <th>MTD USD</th>
                  <th>Calls (Failed)</th>
                  <th>AI Status</th>
                </tr>
              </thead>
              <tbody>
                {sortedOrgs.map((o) => {
                  const active = o.id === effectiveId
                  return (
                    <tr
                      key={o.id}
                      style={{
                        background: active ? 'var(--selected)' : undefined,
                        cursor: 'pointer',
                      }}
                      onClick={() => setSelectedId(o.id)}
                    >
                      <td>
                        <strong>{o.name}</strong>
                        <div className="mono caption">/{o.slug}</div>
                      </td>
                      <td className="mono">{formatUsd(o.mtd_cost_usd)}</td>
                      <td className="mono">
                        {o.mtd_calls} ({o.mtd_failed_calls})
                      </td>
                      <td>
                        <span className={o.ai_enabled ? 'chip chip-pass' : 'chip chip-fail'}>
                          {o.ai_enabled ? 'Enabled' : 'Killed'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {effectiveId ? <AiControlsLoader key={effectiveId} orgId={effectiveId} canEdit={canMutate('ai')} /> : null}
        </div>
      )}
    </div>
  )
}

function AiControlsLoader({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const controls = useStaffAiControls(orgId)
  if (controls.isPending) return <SkeletonRows rows={3} />
  if (controls.isError || !controls.data) {
    return <ErrorState message="Couldn't load org AI controls." onRetry={() => controls.refetch()} />
  }
  return (
    <AiControlsPanel
      key={`${controls.data.org_id}-${controls.data.ai_enabled}-${controls.data.ai_allowance}`}
      data={controls.data}
      canEdit={canEdit}
    />
  )
}

function AiControlsPanel({ data, canEdit }: { data: StaffAiControls; canEdit: boolean }) {
  const update = useUpdateStaffAiControls(data.org_id)
  const [aiEnabled, setAiEnabled] = useState(data.ai_enabled)
  const [allowance, setAllowance] = useState(String(data.ai_allowance))
  const [reason, setReason] = useState('')
  const [confirmKillOpen, setConfirmKillOpen] = useState(false)

  function applyUpdate(closeDialog = false) {
    const parsedAllowance = Number.parseInt(allowance, 10)
    update.mutate(
      {
        ai_enabled: aiEnabled,
        ai_allowance: Number.isNaN(parsedAllowance) ? 0 : parsedAllowance,
        reason,
      },
      {
        onSuccess: () => {
          setReason('')
          if (closeDialog) setConfirmKillOpen(false)
        },
      },
    )
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (data.ai_enabled && !aiEnabled) {
      setConfirmKillOpen(true)
      return
    }
    applyUpdate(false)
  }

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div className="overline">Selected organisation</div>
        <h3 style={{ margin: '4px 0 0' }}>
          {data.name} <span className="mono faint">/{data.slug}</span>
        </h3>
        <p className="caption mono" style={{ margin: '4px 0 0' }}>
          {data.used_credits} credits used · {formatUsd(data.mtd_cost_usd)} MTD
        </p>
      </div>

      {data.by_feature.length > 0 ? (
        <div className="staff-table-wrap">
          <table className="staff-table">
            <caption className="sr-only">Per-feature AI call and spend breakdown</caption>
            <thead>
              <tr>
                <th>Feature</th>
                <th>Calls</th>
                <th>Fail</th>
                <th>USD</th>
              </tr>
            </thead>
            <tbody>
              {data.by_feature.map((f) => (
                <tr key={f.feature}>
                  <td className="mono">{f.feature}</td>
                  <td className="mono">{f.calls}</td>
                  <td className="mono">{f.failed}</td>
                  <td className="mono">{formatUsd(f.cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="caption">No billable AI calls recorded this month.</p>
      )}

      {canEdit ? (
        <form className="staff-form" onSubmit={submit}>
          <MutationError error={update.error} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Checkbox
              checked={aiEnabled}
              onChange={(e) => setAiEnabled(e.target.checked)}
            />
            <span>AI drafting enabled (uncheck for immediate kill switch)</span>
          </label>
          <div className="staff-field">
            <label htmlFor="ai-allowance-input">Monthly credit allowance (0 = default)</label>
            <input
              id="ai-allowance-input"
              type="number"
              min={0}
              className="staff-input mono"
              value={allowance}
              onChange={(e) => setAllowance(e.target.value)}
            />
          </div>
          <ReasonField id="ai-controls-reason" value={reason} onChange={setReason} />
          <div className="staff-actions-row">
            <Button type="submit" variant={aiEnabled ? 'primary' : 'danger'} disabled={update.isPending}>
              {update.isPending ? 'Applying...' : aiEnabled ? 'Save AI controls' : 'Enforce AI kill switch'}
            </Button>
          </div>
        </form>
      ) : null}

      <Dialog
        open={confirmKillOpen}
        onOpenChange={setConfirmKillOpen}
        title={`Confirm AI kill switch for /${data.slug}`}
        size="sm"
      >
        <div className="staff-form">
          <MutationError error={update.error} />
          <p>
            Disabling AI will immediately block all new and cached AI drafting jobs for{' '}
            <strong>{data.name}</strong>. Existing manual QA workflows continue normally.
          </p>
          <p className="caption mono">Reason: {reason.trim()}</p>
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setConfirmKillOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={update.isPending}
              onClick={() => applyUpdate(true)}
            >
              {update.isPending ? 'Disabling...' : 'Confirm kill switch'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
