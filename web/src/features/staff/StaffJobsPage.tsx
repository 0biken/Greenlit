import { useState, type FormEvent } from 'react'
import {
  useBulkRerunStaffJobs,
  useRerunStaffJob,
  useStaffJobs,
  useStaffOrgs,
  type StaffJob,
} from '../../api/staffQueries'
import { Button } from '../../design/Button'
import { PageHeader } from '../../design/PageHeader'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { MutationError, ReasonField, StatusBanner } from './StaffControls'
import { useStaff } from './staffContext'
import { formatDate } from './staffFormat'
import { Select } from '../../design/Select'
import { Checkbox } from '../../design/Checkbox'

export function StaffJobsPage() {
  const { canMutate } = useStaff()
  const [state, setState] = useState('dead')
  const [kind, setKind] = useState('')
  const [orgId, setOrgId] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [retrying, setRetrying] = useState<StaffJob | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [bulkReason, setBulkReason] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const orgs = useStaffOrgs()
  const jobs = useStaffJobs(state, kind, orgId)
  const rerun = useRerunStaffJob()
  const bulkRerun = useBulkRerunStaffJobs()
  const canRetry = canMutate('jobs')

  const retryableJobs = (jobs.data ?? []).filter((j) => j.state === 'dead' || j.state === 'failed')
  const selectedJobs = retryableJobs.filter((j) => selectedIds.includes(j.id))
  const allSelected = retryableJobs.length > 0 && selectedJobs.length === retryableJobs.length

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  function toggleAll() {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(retryableJobs.map((j) => j.id))
    }
  }

  function submitRetry(e: FormEvent) {
    e.preventDefault()
    if (!retrying) return
    rerun.mutate(
      { jobId: retrying.id, orgId: retrying.org_id, reason },
      {
        onSuccess: () => {
          setNotice(`Re-queued ${retrying.kind} for /${retrying.org_slug}.`)
          setReason('')
          setRetrying(null)
        },
      },
    )
  }

  function submitBulkRetry(e: FormEvent) {
    e.preventDefault()
    if (selectedJobs.length === 0) return
    bulkRerun.mutate(
      {
        jobs: selectedJobs.map((j) => ({ jobId: j.id, orgId: j.org_id })),
        reason: bulkReason,
      },
      {
        onSuccess: ({ succeeded, failed }) => {
          setBulkReason('')
          setSelectedIds([])
          setBulkOpen(false)
          setNotice(
            failed > 0
              ? `Re-queued ${succeeded} job(s); ${failed} could not be re-queued.`
              : `Re-queued ${succeeded} job(s). Polling for status updates.`,
          )
        },
      },
    )
  }

  return (
    <div>
      <PageHeader
        title="Background jobs"
        subtitle="Cross-tenant queue monitor (error classes only, zero document text)."
        actions={
          canRetry && selectedJobs.length > 0 ? (
            <Button variant="primary" onClick={() => setBulkOpen(true)}>
              Retry selected ({selectedJobs.length})
            </Button>
          ) : null
        }
      />

      <StatusBanner message={notice} />

      <div className="staff-toolbar">
        <Select
          className="staff-select"
          aria-label="Filter by job state"
          value={state}
          onChange={(e) => {
            setState(e.target.value)
            setSelectedIds([])
          }}
        >
          <option value="">All states</option>
          <option value="dead">Dead</option>
          <option value="failed">Failed</option>
          <option value="running">Running</option>
          <option value="queued">Queued</option>
          <option value="succeeded">Succeeded</option>
        </Select>
        <Select
          className="staff-select"
          aria-label="Filter by organisation"
          value={orgId}
          onChange={(e) => {
            setOrgId(e.target.value)
            setSelectedIds([])
          }}
        >
          <option value="">All organisations</option>
          {(orgs.data ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} (/{o.slug})
            </option>
          ))}
        </Select>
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
                {canRetry ? (
                  <th style={{ width: 44 }}>
                    <Checkbox
                      aria-label="Select all retryable jobs"
                      checked={allSelected}
                      disabled={retryableJobs.length === 0}
                      onChange={toggleAll}
                    />
                  </th>
                ) : null}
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
                const checked = selectedIds.includes(job.id)
                return (
                  <tr key={job.id}>
                    {canRetry ? (
                      <td>
                        {retryable ? (
                          <Checkbox
                            aria-label={`Select job ${job.kind} for ${job.org_slug}`}
                            checked={checked}
                            onChange={() => toggleOne(job.id)}
                          />
                        ) : null}
                      </td>
                    ) : null}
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

      <Dialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title={`Retry ${selectedJobs.length} selected job${selectedJobs.length === 1 ? '' : 's'}`}
      >
        <form className="staff-form" onSubmit={submitBulkRetry}>
          <MutationError error={bulkRerun.error} />
          <p className="caption">
            Each selected job will be re-queued inside its organisation&apos;s RLS scope and logged in{' '}
            <code>StaffAuditEvent</code>.
          </p>
          <ReasonField id="bulk-job-retry-reason" value={bulkReason} onChange={setBulkReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={bulkRerun.isPending}>
              {bulkRerun.isPending ? 'Queueing...' : `Re-queue ${selectedJobs.length} job(s)`}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
