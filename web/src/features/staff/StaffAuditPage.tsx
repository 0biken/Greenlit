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
import { formatDate, staffRoles } from './staffFormat'
import { Select } from '../../design/Select'

/** One line for each value that changed: "plan_tier: starter → team". */
function changes(before: unknown, after: unknown) {
  const was = (before ?? {}) as Record<string, unknown>
  const now = (after ?? {}) as Record<string, unknown>
  const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value))
  return (
    [...new Set([...Object.keys(was), ...Object.keys(now)])]
      .map((key) => {
        if (!(key in was)) return `${key}: ${show(now[key])}`
        return `${key}: ${show(was[key])} → ${key in now ? show(now[key]) : 'removed'}`
      })
      .join('\n') || '—'
  )
}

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
        title="Audit log"
        subtitle="What staff changed, who has access, and what is waiting to be deleted."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" onClick={() => void handleExportAudit()}>
              Download audit log (CSV)
            </Button>
            <Button variant="primary" onClick={() => void handleExportAccessReview()}>
              Download access review (CSV)
            </Button>
          </div>
        }
      />

      <MutationError error={csvError} />

      <div className="staff-tabs" role="tablist" aria-label="Audit log views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={tab === 'audit' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('audit')}
        >
          Staff actions
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'access-review'}
          className={tab === 'access-review' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('access-review')}
        >
          Access review
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compliance'}
          className={tab === 'compliance' ? 'staff-tab is-active' : 'staff-tab'}
          onClick={() => setTab('compliance')}
        >
          Deletions and exports
        </button>
      </div>

      {tab === 'audit' ? (
        <>
          <div className="staff-toolbar">
            <input
              className="staff-input"
              type="search"
              aria-label="Search staff actions"
              placeholder="Search by person, record or reason"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <input
              className="staff-input"
              type="search"
              aria-label="Filter by action"
              placeholder="Filter by action, such as staff.ai"
              value={action}
              onChange={(e) => setAction(e.target.value)}
            />
            <Select
              className="staff-select"
              aria-label="Filter by organisation"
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
            <ErrorState message="Couldn't load the audit log." onRetry={() => events.refetch()} />
          ) : events.data.length === 0 ? (
            <EmptyState title="No staff actions match those filters." art="waiting" />
          ) : (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Staff actions</caption>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Who</th>
                    <th>Action</th>
                    <th>Reason</th>
                    <th>What changed</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((ev) => (
                    <tr key={ev.id}>
                      <td data-label="When" className="mono caption">{formatDate(ev.at)}</td>
                      <td data-label="Who" className="mono">{ev.actor_email ?? 'Greenlit'}</td>
                      <td data-label="Action">
                        <div className="mono">
                          <strong>{ev.action}</strong>
                        </div>
                        <div className="mono caption">
                          {ev.target_type}:{ev.target_id}
                        </div>
                      </td>
                      <td data-label="Reason">{ev.reason || '—'}</td>
                      <td data-label="What changed">
                        <pre className="staff-diff">
                          {changes(ev.before, ev.after)}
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
            message="Couldn't load the access review."
            onRetry={() => accessReview.refetch()}
          />
        ) : accessReview.data.length === 0 ? (
          <EmptyState title="No staff accounts found." art="clear" />
        ) : (
          <div className="staff-table-wrap">
            <table className="staff-table">
              <caption className="sr-only">Staff accounts and what they can do</caption>
              <thead>
                <tr>
                  <th>Staff account</th>
                  <th>Roles</th>
                  <th>Status</th>
                  <th>Two-step</th>
                  <th>Actions, last 90 days</th>
                  <th>Last sign-in</th>
                </tr>
              </thead>
              <tbody>
                {accessReview.data.map((row) => (
                  <tr key={row.id}>
                    <td data-label="Staff account">
                      <div>
                        <strong>{row.name || row.email}</strong>
                      </div>
                      <div className="mono caption">{row.email}</div>
                    </td>
                    <td data-label="Roles">
                      {staffRoles(row.staff_roles) || 'None'}
                    </td>
                    <td data-label="Status">
                      <span className={row.is_active ? 'chip chip-pass' : 'chip chip-fail'}>
                        {row.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td data-label="Two-step">
                      <span className={row.mfa_enabled ? 'chip chip-pass' : 'chip chip-fail'}>
                        {row.mfa_enabled ? 'On' : 'Off'}
                      </span>
                    </td>
                    <td data-label="Actions, last 90 days" className="mono">{row.actions_90d}</td>
                    <td data-label="Last sign-in" className="mono caption">{row.last_login ? formatDate(row.last_login) : 'Never'}</td>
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
          message="Couldn't load deletions and exports."
          onRetry={() => compliance.refetch()}
        />
      ) : (
        <div className="staff-form">
          <div className="staff-kpi-grid" style={{ marginBottom: 8 }}>
            <div className="staff-kpi">
              <div className="overline">Deleted organisations</div>
              <div className="staff-kpi-val">{compliance.data.soft_deleted_orgs.length}</div>
              <div className="caption">Can be restored for 30 days</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Deleted accounts</div>
              <div className="staff-kpi-val">{compliance.data.deleted_accounts}</div>
              <div className="caption">Deleted by their owner; personal details removed</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Exports, last 30 days</div>
              <div className="staff-kpi-val">{compliance.data.org_exports_30d}</div>
              <div className="caption">Only owners can download them</div>
            </div>
            <div className="staff-kpi">
              <div className="overline">Disabled accounts</div>
              <div className="staff-kpi-val">{compliance.data.inactive_users}</div>
              <div className="caption">Turned off by staff</div>
            </div>
          </div>

          {compliance.data.recent_org_exports.length > 0 ? (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Recent exports by owners</caption>
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th>Exported</th>
                  </tr>
                </thead>
                <tbody>
                  {compliance.data.recent_org_exports.map((ex) => (
                    <tr key={`${ex.org_id}-${ex.exported_at}`}>
                      <td data-label="Organisation">
                        <strong>{ex.org_name}</strong> <span className="mono caption">/{ex.org_slug}</span>
                      </td>
                      <td data-label="Exported" className="mono caption">{formatDate(ex.exported_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {compliance.data.soft_deleted_orgs.length === 0 ? (
            <EmptyState title="No organisations are waiting to be erased." art="clear" />
          ) : (
            <div className="staff-table-wrap">
              <table className="staff-table">
                <caption className="sr-only">Deleted organisations and when they will be erased</caption>
                <thead>
                  <tr>
                    <th>Organisation</th>
                    <th>Deleted</th>
                    <th>Erased in</th>
                  </tr>
                </thead>
                <tbody>
                  {compliance.data.soft_deleted_orgs.map((o) => (
                    <tr key={o.id}>
                      <td data-label="Organisation">
                        <strong>{o.name}</strong> <span className="mono caption">/{o.slug}</span>
                      </td>
                      <td data-label="Deleted" className="mono caption">{formatDate(o.deleted_at)}</td>
                      <td data-label="Erased in">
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
