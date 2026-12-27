import { useState } from 'react'
import {
  downloadStaffCsv,
  useStaffAccessReview,
  useStaffAudit,
  useStaffCompliance,
  useStaffOrgs,
} from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError } from './StaffControls'
import { formatDate } from './staffFormat'
import { Select } from '../../design/Select'

type AuditTab = 'audit' | 'access-review' | 'compliance'

export function StaffAuditPage() {
  const [tab, setTab] = useState<AuditTab>('audit')
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [orgId, setOrgId] = useState('')
  const [csvError, setCsvError] = useState<unknown>(null)

  const orgs = useStaffOrgs()
  const events = useStaffAudit(query, action, orgId)
  const accessReview = useStaffAccessReview()
  const compliance = useStaffCompliance()

  async function handleExportAudit() {
    setCsvError(null)
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    if (action.trim()) params.set('action', action.trim())
    if (orgId) params.set('target_org_id', orgId)
    const qs = params.toString()
    try {
      await downloadStaffCsv(
        `/api/staff/audit/export/${qs ? `?${qs}` : ''}`,
        'greenlit-staff-audit.csv',
      )
    } catch (err) {
      setCsvError(err)
    }
  }

  async function handleExportAccessReview() {
    setCsvError(null)
    try {
      await downloadStaffCsv('/api/staff/access-review/export/', 'greenlit-access-review.csv')
    } catch (err) {
      setCsvError(err)
    }
  }

  return (
    <div>
      <PageHeader
        title="Audit & compliance"
        subtitle="Immutable operator ledger, quarterly staff access review (F2), and 30-day recovery status."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" onClick={() => void handleExportAudit()}>
              Export audit CSV
            </Button>
            <Button variant="primary" onClick={() => void handleExportAccessReview()}>
              Download access review CSV
            </Button>
          </div>
        }
      />

      <MutationError error={csvError} />

      <div className="staff-tabs" role="tablist" aria-label="Audit and compliance views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={tab === 'audit' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('audit')}
        >
          Staff audit log
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'access-review'}
          className={tab === 'access-review' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('access-review')}
        >
          Quarterly access review
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compliance'}
          className={tab === 'compliance' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('compliance')}
        >
          Compliance &amp; purge queue
        </button>
      </div>

      {tab === 'audit' ? (
        <>
          <div className="staff-toolbar">
            <input
              className="staff-input"
              type="search"
              aria-label="Search audit events"
              placeholder="Search actor, target, or reason..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <input
              className="staff-input"
              type="search"
              aria-label="Filter by action"
              placeholder="Action filter (e.g. staff.ai)..."
              value={action}
              onChange={(e) => setAction(e.target.value)}
            />
            <Select
              className="staff-select"
              aria-label="Filter audit by organisation"
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
            >
              <option value="">All organisations</option>
              {(orgs.data ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} (/{o.slug})
                </option>
              ))}
            </Select>
          </div>

          {events.isPending ? (
            <SkeletonRows rows={6} />
          ) : events.isError ? (
            <ErrorState message="Couldn't load audit log." onRetry={() => events.refetch()} />
          ) : events.data.length === 0 ? (
            <EmptyState title="No staff audit events match those filters." art="waiting" />
          ) : (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Immutable staff audit events</caption>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Action &amp; Target</th>
                    <th>Reason</th>
                    <th>Diff</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((ev) => (
                    <tr key={ev.id}>
                      <td className="mono caption">{formatDate(ev.at)}</td>
                      <td className="mono">{ev.actor_email ?? 'system'}</td>
                      <td>
                        <div className="mono">
                          <strong>{ev.action}</strong>
                        </div>
                        <div className="mono caption">
                          {ev.target_type}:{ev.target_id}
                        </div>
                      </td>
                      <td>{ev.reason || '—'}</td>
                      <td>
                        <pre className="staff-diff">
                          {JSON.stringify({ before: ev.before, after: ev.after })}
                        </pre>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : tab === 'access-review' ? (
        accessReview.isPending ? (
          <SkeletonRows rows={4} />
        ) : accessReview.isError ? (
          <ErrorState
            message="Couldn't load staff access review."
            onRetry={() => accessReview.refetch()}
          />
        ) : accessReview.data.length === 0 ? (
          <EmptyState title="No staff accounts found." art="clear" />
        ) : (
          <div className="staff-table-wrap">
            <table className="staff-table">
              <caption className="sr-only">Quarterly staff access review</caption>
              <thead>
                <tr>
                  <th>Staff account</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>TOTP</th>
                  <th>90d actions</th>
                  <th>Last login</th>
                </tr>
              </thead>
              <tbody>
                {accessReview.data.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div>
                        <strong>{row.name || row.email}</strong>
                      </div>
                      <div className="mono caption">{row.email}</div>
                    </td>
                    <td className="mono">
                      {row.staff_roles.length ? row.staff_roles.join(', ') : 'none'}
                    </td>
                    <td>
                      <span className={row.is_active ? 'chip chip-pass' : 'chip chip-fail'}>
                        {row.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td>
                      <span className={row.mfa_enabled ? 'chip chip-pass' : 'chip chip-fail'}>
                        {row.mfa_enabled ? 'Enrolled' : 'Missing'}
                      </span>
                    </td>
                    <td className="mono">{row.actions_90d}</td>
                    <td className="mono caption">{formatDate(row.last_login)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : compliance.isPending ? (
        <SkeletonRows rows={4} />
      ) : compliance.isError ? (
        <ErrorState
          message="Couldn't load compliance summary."
          onRetry={() => compliance.refetch()}
        />
      ) : (
        <div className="staff-form">
          <div className="staff-kpi-grid" style={{ marginBottom: 8 }}>
            <div className="staff-kpi">
              <div className="overline">Soft-deleted orgs</div>
              <div className="staff-kpi-val">{compliance.data.soft_deleted_orgs.length}</div>
              <div className="caption">Recoverable within 30 days</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Deleted accounts</div>
              <div className="staff-kpi-val">{compliance.data.deleted_accounts}</div>
              <div className="caption">Anonymized via self-serve deletion (M9-08)</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Owner exports (30d)</div>
              <div className="staff-kpi-val">{compliance.data.org_exports_30d}</div>
              <div className="caption">Delivered to owners only (zero staff download)</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Inactive user accounts</div>
              <div className="staff-kpi-val">{compliance.data.inactive_users}</div>
              <div className="caption">Deactivated global accounts</div>
            </div>
          </div>

          {compliance.data.recent_org_exports.length > 0 ? (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Recent owner self-serve organisation exports</caption>
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th>Exported at</th>
                  </tr>
                </thead>
                <tbody>
                  {compliance.data.recent_org_exports.map((ex) => (
                    <tr key={`${ex.org_id}-${ex.exported_at}`}>
                      <td>
                        <strong>{ex.org_name}</strong> <span className="mono caption">/{ex.org_slug}</span>
                      </td>
                      <td className="mono caption">{formatDate(ex.exported_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {compliance.data.soft_deleted_orgs.length === 0 ? (
            <EmptyState title="No organisations queued for 30-day purge." art="clear" />
          ) : (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Soft-deleted organisations awaiting 30-day purge</caption>
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th>Deleted at</th>
                    <th>Days left to purge</th>
                  </tr>
                </thead>
                <tbody>
                  {compliance.data.soft_deleted_orgs.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.name}</strong> <span className="mono caption">/{o.slug}</span>
                      </td>
                      <td className="mono caption">{formatDate(o.deleted_at)}</td>
                      <td>
                        <span className="chip chip-hold">{o.days_until_purge ?? '—'} days</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
