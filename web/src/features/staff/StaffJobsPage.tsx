import { useState, type FormEvent } from 'react'
import { useRerunStaffJob, useStaffJobs, type StaffJob } from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField } from './StaffControls'
import { useStaff } from './staffContext'
import { formatDate } from './staffFormat'

export function StaffJobsPage() {
  const { canMutate } = useStaff()
  const [state, setState] = useState('dead')
  const [kind, setKind] = useState('')
  const [retrying, setRetrying] = useState<StaffJob | null>(null)
  const [reason, setReason] = useState('')

  const jobs = useStaffJobs(state, kind)
  const rerun = useRerunStaffJob()
  const canRetry = canMutate('jobs')

  function submitRetry(e: FormEvent) {
    e.preventDefault()
    if (!retrying) return
    rerun.mutate(
      { jobId: retrying.id, orgId: retrying.org_id, reason },
      {
        onSuccess: () => {
          setReason('')
          setRetrying(null)
        },
      },
    )
  }

  return (
    <div>
      <PageHeader
        title="Background jobs"
        subtitle="Cross-tenant queue monitor (error classes only, zero document text)."
      />

      <div className="staff-toolbar">
        <select
          className="staff-select"
          aria-label="Filter by job state"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">All states</option>
          <option value="dead">Dead</option>
          <option value="failed">Failed</option>
          <option value="running">Running</option>
          <option value="queued">Queued</option>
          <option value="succeeded">Succeeded</option>
        </select>
        <input
          className="staff-input"
          type="search"
          aria-label="Filter by job kind"
          placeholder="Filter by kind (e.g. scan_file)..."
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        />
      </div>

      {jobs.isPending ? (
        <SkeletonRows rows={5} />
      ) : jobs.isError ? (
        <ErrorState message="Couldn't load jobs." onRetry={() => jobs.refetch()} />
      ) : jobs.data.length === 0 ? (
        <EmptyState title="No jobs match those filters." art="clear" />
      ) : (
        <div className="staff-table-wrap">
          <table className="staff-table">
            <caption className="sr-only">Cross-organisation background jobs</caption>
            <thead>
              <tr>
                <th>Kind</th>
                <th>Organisation</th>
                <th>State</th>
                <th>Attempts</th>
                <th>Error class</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {jobs.data.map((job) => {
                const retryable = job.state === 'dead' || job.state === 'failed'
                return (
                  <tr key={job.id}>
                    <td className="mono">
                      <strong>{job.kind}</strong>
                    </td>
                    <td>
                      {job.org_name} <span className="mono caption">/{job.org_slug}</span>
                    </td>
                    <td>
                      <span
                        className={
                          job.state === 'dead'
                            ? 'chip chip-fail'
                            : job.state === 'failed'
                              ? 'chip chip-hold'
                              : job.state === 'succeeded'
                                ? 'chip chip-pass'
                                : 'chip chip-open'
                        }
                      >
                        {job.state}
                      </span>
                    </td>
                    <td className="mono">{job.attempts}</td>
                    <td className="mono">{job.error || '—'}</td>
                    <td className="mono caption">{formatDate(job.created_at)}</td>
                    <td>
                      {canRetry && retryable ? (
                        <Button variant="secondary" size="sm" onClick={() => setRetrying(job)}>
                          Retry
                        </Button>
                      ) : (
                        <span className="caption">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={Boolean(retrying)}
        onOpenChange={(o) => {
          if (!o) setRetrying(null)
        }}
        title={retrying ? `Retry ${retrying.kind} (/${retrying.org_slug})` : 'Retry job'}
      >
        <form className="staff-form" onSubmit={submitRetry}>
          <MutationError error={rerun.error} />
          <p className="caption mono">
            Job ID: {retrying?.id} · Error: {retrying?.error || 'none'}
          </p>
          <ReasonField id="job-retry-reason" value={reason} onChange={setReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setRetrying(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={rerun.isPending}>
              {rerun.isPending ? 'Queueing...' : 'Re-queue job'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
