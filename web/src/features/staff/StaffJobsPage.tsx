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

const JOB_STATES: Record<string, string> = {
  dead: 'Failed',
  failed: 'Being retried',
  running: 'Running',
  queued: 'Waiting',
  succeeded: 'Done',
}
const jobCount = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`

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
          setNotice(`${retrying.kind} for ${retrying.org_name} will run again.`)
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
              ? `${jobCount(succeeded)} will run again. ${jobCount(failed)} could not be retried.`
              : `${jobCount(succeeded)} will run again. This page updates as they finish.`,
          )
        },
      },
    )
  }

  return (
    <div>
      <PageHeader
        title="Background jobs"
        subtitle="Background work that failed or is waiting."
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
          aria-label="Filter by status"
          value={state}
          onChange={(e) => {
            setState(e.target.value)
            setSelectedIds([])
          }}
        >
          <option value="">All statuses</option>
          <option value="dead">Failed</option>
          <option value="failed">Being retried</option>
          <option value="running">Running</option>
          <option value="queued">Waiting</option>
          <option value="succeeded">Done</option>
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
          aria-label="Filter by job"
          placeholder="Filter by job, such as scan_file"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        />
        {canRetry && retryableJobs.length > 0 ? (
          <label className="staff-check">
            <Checkbox checked={allSelected} onChange={toggleAll} />
            <span>Select all that can be retried</span>
          </label>
        ) : null}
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
            <caption className="sr-only">Background jobs</caption>
            <thead>
              <tr>
                {canRetry ? (
                  <th>
                    <span className="sr-only">Select</span>
                  </th>
                ) : null}
                <th>Job</th>
                <th>Organisation</th>
                <th>Status</th>
                <th>Tries</th>
                <th>Error</th>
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
                      <td data-label="Select">
                        {retryable ? (
                          <label className="staff-check">
                            <Checkbox
                              aria-label={`Select ${job.kind} for ${job.org_name}`}
                              checked={checked}
                              onChange={() => toggleOne(job.id)}
                            />
                          </label>
                        ) : null}
                      </td>
                    ) : null}
                    <td data-label="Job" className="mono">
                      <strong>{job.kind}</strong>
                    </td>
                    <td data-label="Organisation">
                      {job.org_name} <span className="mono caption">/{job.org_slug}</span>
                    </td>
                    <td data-label="Status">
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
                        {JOB_STATES[job.state] ?? job.state}
                      </span>
                    </td>
                    <td data-label="Tries" className="mono">{job.attempts}</td>
                    <td data-label="Error" className="mono">{job.error || '—'}</td>
                    <td data-label="Created" className="mono caption">{formatDate(job.created_at)}</td>
                    <td data-label="Action">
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
        title={retrying ? `Retry ${retrying.kind} for ${retrying.org_name}` : 'Retry job'}
      >
        <form className="staff-form" onSubmit={submitRetry}>
          <MutationError error={rerun.error} />
          <p className="caption mono">
            ID {retrying?.id} · Error: {retrying?.error || 'none'}
          </p>
          <ReasonField id="job-retry-reason" value={reason} onChange={setReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setRetrying(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={rerun.isPending}>
              {rerun.isPending ? 'Retrying…' : 'Retry job'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title={`Retry ${jobCount(selectedJobs.length)}`}
      >
        <form className="staff-form" onSubmit={submitBulkRetry}>
          <MutationError error={bulkRerun.error} />
          <p className="caption">
            Each job runs again for its own organisation, and is recorded in the audit log.
          </p>
          <ReasonField id="bulk-job-retry-reason" value={bulkReason} onChange={setBulkReason} />
          <div className="staff-actions-row">
            <Button variant="quiet" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={bulkRerun.isPending}>
              {bulkRerun.isPending ? 'Retrying…' : `Retry ${jobCount(selectedJobs.length)}`}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  )
}
