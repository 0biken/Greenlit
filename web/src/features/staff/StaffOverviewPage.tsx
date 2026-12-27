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
        setNotice('Backup restore drill recorded in StaffAuditEvent.')
      },
    })
  }

  return (
    <div>
      <PageHeader
        title="Platform overview"
        subtitle="Cross-tenant operational metrics (zero customer content exposed)."
        actions={
          canOps ? (
            <Button variant="secondary" onClick={() => setDrillOpen(true)}>
              Log backup drill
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
              <div className="overline">Active orgs</div>
              <div className="staff-kpi-val">{overview.data.active_orgs}</div>
              <div className="caption">
                {overview.data.suspended_orgs} suspended · {overview.data.deleted_orgs} deleted
              </div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Beta requests waiting</div>
              <div className="staff-kpi-val">{overview.data.waiting_beta_applications}</div>
              <div className="caption">
                {canOps ? <Link to="/staff/beta">Review requests</Link> : 'Decided by ops'}
              </div>
            </div>
            <div className="staff-kpi">
              <div className="overline">MTD AI spend</div>
              <div className="staff-kpi-val">{formatUsd(overview.data.mtd_ai_cost_usd)}</div>
              <div className="caption">{overview.data.mtd_ai_calls} billable calls</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Dead / failed jobs</div>
              <div className="staff-kpi-val">{overview.data.dead_jobs}</div>
              <div className="caption">{overview.data.failed_jobs} retrying</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Global users</div>
              <div className="staff-kpi-val">{overview.data.total_users}</div>
              <div className="caption">{overview.data.blocked_email_users} email bounce blocks</div>
            </div>
          </div>

          <section aria-labelledby="health-h" style={{ marginBottom: 24 }}>
            <h2 id="health-h" className="overline" style={{ marginBottom: 10 }}>
              Scheduler &amp; operational health
            </h2>
            <div className="staff-health-grid">
              <div className="staff-kpi">
                <div className="overline">Hourly usage rollup</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.rollup_stale ? 'chip chip-hold' : 'chip chip-pass'}>
                    {overview.data.rollup_stale ? 'Stale (> 2h)' : 'Healthy'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_rollup_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Nightly 30-day purge</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.last_purge_at ? 'chip chip-pass' : 'chip chip-open'}>
                    {overview.data.last_purge_at ? 'Recorded' : 'No purge runs yet'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_purge_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Backup restore drill</div>
                <div style={{ margin: '6px 0' }}>
                  <span className={overview.data.last_backup_restore_at ? 'chip chip-pass' : 'chip chip-hold'}>
                    {overview.data.last_backup_restore_at ? 'Verified' : 'Due'}
                  </span>
                </div>
                <div className="caption mono">{formatDate(overview.data.last_backup_restore_at)}</div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Security signals (24h)</div>
                <div className="staff-kpi-val">
                  {overview.data.cross_org_404_probes_24h + overview.data.login_lockouts_24h}
                </div>
                <div className="caption">
                  {overview.data.cross_org_404_probes_24h} 404 probes · {overview.data.login_lockouts_24h} lockouts ·{' '}
                  {overview.data.rls_errors_24h} RLS errors
                </div>
              </div>
              <div className="staff-kpi">
                <div className="overline">Staff actions (24h)</div>
                <div className="staff-kpi-val">{overview.data.staff_actions_24h}</div>
                <div className="caption">
                  <Link to="/staff/audit">Inspect StaffAuditEvent</Link>
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="ops-alerts-h" style={{ marginBottom: 24 }}>
            <h2 id="ops-alerts-h" className="overline" style={{ marginBottom: 10 }}>
              Operational &amp; security alerts
            </h2>
            {overview.data.operational_alerts.length === 0 ? (
              <EmptyState title="All operational checks clear." art="clear">
                No RLS errors, probe spikes, stale schedulers, or overdue backup checks.
              </EmptyState>
            ) : (
              <div className="staff-table-wrap">
                <table className="staff-table">
                  <caption className="sr-only">Live platform operational and security alerts</caption>
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>Signal</th>
                      <th>Count</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data.operational_alerts.map((al) => (
                      <tr key={al.code}>
                        <td>
                          <span
                            className={
                              al.severity === 'critical'
                                ? 'chip chip-fail'
                                : al.severity === 'warn'
                                  ? 'chip chip-hold'
                                  : 'chip chip-open'
                            }
                          >
                            {al.severity}
                          </span>
                        </td>
                        <td>
                          <strong>{al.title}</strong>
                        </td>
                        <td className="mono">{al.count}</td>
                        <td className="caption">{al.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="ai-alerts-h">
            <h2 id="ai-alerts-h" className="overline" style={{ marginBottom: 10 }}>
              AI allowance alerts (&ge; 80% used)
            </h2>
            {overview.data.ai_cap_alerts.length === 0 ? (
              <EmptyState title="No organisations near their AI cap." art="clear">
                Hourly rollups will flag any organisation above 80% of its monthly AI credits here.
              </EmptyState>
            ) : (
              <div className="staff-table-wrap">
                <table className="staff-table">
                  <caption className="sr-only">Organisations approaching or exceeding AI credit allowance</caption>
                  <thead>
                    <tr>
                      <th>Organisation</th>
                      <th>Used</th>
                      <th>Allowance</th>
                      <th>%</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.data.ai_cap_alerts.map((a) => (
                      <tr key={a.org_id}>
                        <td>
                          <strong>{a.name}</strong> <span className="mono faint">/{a.slug}</span>
                        </td>
                        <td className="mono">{a.used_credits}</td>
                        <td className="mono">{a.allowance}</td>
                        <td>
                          <span className={a.pct_used >= 100 ? 'chip chip-fail' : 'chip chip-hold'}>
                            {a.pct_used}%
                          </span>
                        </td>
                        <td>
                          <Link className="btn btn-quiet btn-sm" to={`/staff/ai?org=${a.org_id}`}>
                            Inspect AI controls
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
      <Dialog open={drillOpen} onOpenChange={setDrillOpen} title="Log PostgreSQL backup restore drill" size="sm">
        <form className="staff-form" onSubmit={submitDrill}>
          <MutationError error={recordDrill.error} />
          <p className="caption">
            Record the snapshot timestamp, target verification environment, and row-count parity outcome.
          </p>
          <ReasonField id="backup-drill-reason" value={drillReason} onChange={setDrillReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setDrillOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={recordDrill.isPending}>
              {recordDrill.isPending ? 'Recording...' : 'Record verified drill'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
