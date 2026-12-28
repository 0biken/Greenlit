import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useRecordBackupDrill, useStaffOverview } from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField, StatusBanner } from './StaffControls'
import { useStaff } from './staffContext'
import { formatDate, formatUsd } from './staffFormat'

const SEVERITY: Record<string, string> = { critical: 'Urgent', warn: 'Warning', info: 'Note' }

export function StaffOverviewPage() {
  const { canMutate } = useStaff()
  const overview = useStaffOverview()
  const recordDrill = useRecordBackupDrill()
  const [drillOpen, setDrillOpen] = useState(false)
  const [drillReason, setDrillReason] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const canOps = canMutate('orgs')

  function submitDrill(e: FormEvent) {
    e.preventDefault()
    recordDrill.mutate(drillReason, {
      onSuccess: () => {
        setDrillReason('')
        setDrillOpen(false)
        setNotice('Backup test recorded in the audit log.')
      },
    })
  }

  return (
    <div>
      <PageHeader
        title="Overview"
        subtitle="How Greenlit is running today. Customer content is never shown here."
        actions={
          canOps ? (
            <Button variant="secondary" onClick={() => setDrillOpen(true)}>
              Record a backup test
            </Button>
          ) : null
        }
      />

      <StatusBanner message={notice} />

      {overview.isPending ? (
        <SkeletonRows rows={4} />
      ) : overview.isError ? (
        <ErrorState message="Couldn't load platform metrics." onRetry={() => overview.refetch()} />
      ) : (
        <>
          <div className="staff-kpi-grid">
            <div className="staff-kpi">
              <div className="overline">Active organisations</div>
              <div className="staff-kpi-val">{overview.data.active_orgs}</div>
              <div className="caption">
                {overview.data.suspended_orgs} suspended · {overview.data.deleted_orgs} deleted
              </div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Beta requests waiting</div>
              <div className="staff-kpi-val">{overview.data.waiting_beta_applications}</div>
              <div className="caption">
                {canOps ? <Link to="/staff/beta">Review requests</Link> : 'Decided by operations staff'}
              </div>
            </div>
            <div className="staff-kpi">
              <div className="overline">AI spend this month</div>
              <div className="staff-kpi-val">{formatUsd(overview.data.mtd_ai_cost_usd)}</div>
              <div className="caption">{overview.data.mtd_ai_calls} paid calls</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Failed jobs</div>
              <div className="staff-kpi-val">{overview.data.dead_jobs}</div>
              <div className="caption">{overview.data.failed_jobs} being retried</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Users</div>
              <div className="staff-kpi-val">{overview.data.total_users}</div>
              <div className="caption">{overview.data.blocked_email_users} with email blocked</div>
            </div>
          </div>

          <section aria-labelledby="health-h" style={{ marginBottom: 24 }}>
            <h2 id="health-h" className="overline" style={{ marginBottom: 10 }}>
              Regular checks
            </h2>
            <div className="staff-health-grid">
              <div className="staff-kpi">
                <div className="overline">Usage totals (hourly)</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.rollup_stale ? 'chip chip-hold' : 'chip chip-pass'}>
                    {overview.data.rollup_stale ? 'More than 2 hours late' : 'On time'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_rollup_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Permanent deletion (nightly)</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.last_purge_at ? 'chip chip-pass' : 'chip chip-open'}>
                    {overview.data.last_purge_at ? 'Has run' : 'Not run yet'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_purge_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Backup test</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.last_backup_restore_at ? 'chip chip-pass' : 'chip chip-hold'}>
                    {overview.data.last_backup_restore_at ? 'Restored and checked' : 'Due'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_backup_restore_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Blocked access, last 24 hours</div>
                <div className="staff-kpi-val">
                  {overview.data.cross_org_404_probes_24h + overview.data.login_lockouts_24h}
                </div>
                <div className="caption">
                  Requests for hidden records: {overview.data.cross_org_404_probes_24h}
                  <br />
                  Sign-in lockouts: {overview.data.login_lockouts_24h}
                  <br />
                  Blocked data access: {overview.data.rls_errors_24h}
                </div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Staff actions, last 24 hours</div>
                <div className="staff-kpi-val">{overview.data.staff_actions_24h}</div>
                <div className="caption">
                  <Link to="/staff/audit">Open the audit log</Link>
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="ops-alerts-h" style={{ marginBottom: 24 }}>
            <h2 id="ops-alerts-h" className="overline" style={{ marginBottom: 10 }}>
              Needs attention
            </h2>
            {overview.data.operational_alerts.length === 0 ? (
              <EmptyState title="Nothing needs attention." art="clear">
                No blocked data access, unusual requests, late checks or overdue backup tests.
              </EmptyState>
            ) : (
              <div className="staff-table-wrap">
                <table className="staff-table">
                  <caption className="sr-only">What needs attention now</caption>
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>What happened</th>
                      <th>Count</th>
                      <th>What to do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data.operational_alerts.map((al) => (
                      <tr key={al.code}>
                        <td data-label="Severity">
                          <span
                            className={
                              al.severity === 'critical'
                                ? 'chip chip-fail'
                                : al.severity === 'warn'
                                  ? 'chip chip-hold'
                                  : 'chip chip-open'
                            }
                          >
                            {SEVERITY[al.severity] ?? al.severity}
                          </span>
                        </td>
                        <td data-label="What happened">
                          <strong>{al.title}</strong>
                        </td>
                        <td data-label="Count" className="mono">{al.count}</td>
                        <td data-label="What to do" className="caption">{al.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="ai-alerts-h">
            <h2 id="ai-alerts-h" className="overline" style={{ marginBottom: 10 }}>
              Close to their AI limit (80% used or more)
            </h2>
            {overview.data.ai_cap_alerts.length === 0 ? (
              <EmptyState title="No organisation is close to its AI limit." art="clear">
                Any organisation that uses 80% of its monthly AI credits appears here within the hour.
              </EmptyState>
            ) : (
              <div className="staff-table-wrap">
                <table className="staff-table">
                  <caption className="sr-only">Organisations close to or over their AI credits</caption>
                  <thead>
                    <tr>
                      <th>Organisation</th>
                      <th>Used</th>
                      <th>Allowance</th>
                      <th>Share</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data.ai_cap_alerts.map((a) => (
                      <tr key={a.org_id}>
                        <td data-label="Organisation">
                          <strong>{a.name}</strong> <span className="mono faint">/{a.slug}</span>
                        </td>
                        <td data-label="Used" className="mono">{a.used_credits}</td>
                        <td data-label="Allowance" className="mono">{a.allowance}</td>
                        <td data-label="Share">
                          <span className={a.pct_used >= 100 ? 'chip chip-fail' : 'chip chip-hold'}>
                            {a.pct_used}%
                          </span>
                        </td>
                        <td data-label="Action">
                          <Link className="btn btn-quiet btn-sm" to={`/staff/ai?org=${a.org_id}`}>
                            Open AI settings
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      <Dialog open={drillOpen} onOpenChange={setDrillOpen} title="Record a backup test" size="sm">
        <form className="staff-form" onSubmit={submitDrill}>
          <MutationError error={recordDrill.error} />
          <p className="caption">
            Say which backup you restored, where, and whether the row counts matched.
          </p>
          <ReasonField id="backup-drill-reason" value={drillReason} onChange={setDrillReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setDrillOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={recordDrill.isPending}>
              {recordDrill.isPending ? 'Recording…' : 'Record backup test'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
