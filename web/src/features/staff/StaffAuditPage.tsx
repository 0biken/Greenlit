import { useState } from 'react'
import { useStaffAudit } from '../../api/staffQueries'
import { PageHeader } from '../../design/PageHeader'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { formatDate } from './staffShared'

export function StaffAuditPage() {
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const events = useStaffAudit(query, action)

  return (
    <div>
      <PageHeader
        title="Staff audit log"
        subtitle="Immutable, append-only ledger of every internal operator action."
      />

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
    </div>
  )
}
