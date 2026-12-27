import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { queryClient } from '../../api/queries'
import {
  keys,
  serverMessage,
  useAssignChangeTask,
  useChangeAction,
  useChanges,
  useCompleteChangeTask,
  useCreateChange,
  useJobProgress,
  useProjectMembers,
  useReleases,
  useReviewChangeTask,
} from '../../api/queries'
import type { ChangeRequest, ChangeTask } from '../../api/records'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { ProjectNav } from '../projects/ProjectNav'
import { Select } from '../../design/Select'
import './changes.css'

const STATES: Record<ChangeRequest['state'], string> = {
  draft: 'Planning',
  analysed: 'Ready for review',
  approved: 'Approved',
  in_progress: 'In progress',
  done: 'Done',
  rejected: 'Rejected',
}

const TASK_KINDS = {
  add_requirement: 'Add requirement',
  change_requirement: 'Change requirement',
  write_case: 'Write test case',
  update_case: 'Update test case',
  rerun_case: 'Rerun test case',
  dev_task: 'Developer task',
} as const

export function ChangesPage() {
  const { projectKey = '' } = useParams()
  const key = projectKey.toUpperCase()
  const { membership } = useOrg()
  const changes = useChanges(key)
  const [adding, setAdding] = useState(false)
  const canRaise = can(membership.role, 'raise_change')

  return (
    <div className="project">
      <header className="page-head">
        <div>
          <p className="crumbs">
            <Link to="/projects">Projects</Link>
            <span aria-hidden="true">/</span>
            <span className="mono">{key}</span>
          </p>
          <PageTitle>Change requests</PageTitle>
        </div>
        {canRaise ? <Button variant="primary" onClick={() => setAdding(true)}>Raise a change</Button> : null}
      </header>
      <ProjectNav projectKey={projectKey} />

      {changes.isPending ? (
        <SkeletonRows rows={4} />
      ) : changes.isError && !changes.data ? (
        <ErrorState message="Couldn't load the change requests." onRetry={() => changes.refetch()} />
      ) : !changes.data?.length ? (
        <EmptyState
          title="No change requests yet."
          art="draft"
          actions={canRaise ? <Button onClick={() => setAdding(true)}>Raise a change</Button> : undefined}
        >
          A change request records a change someone asked for. Greenlit drafts the QA and developer tasks for a
          person to review.
        </EmptyState>
      ) : (
        <div className="change-list">
          {changes.data.map((change) => (
            <ChangeCard key={change.id} change={change} projectKey={projectKey} />
          ))}
        </div>
      )}
      <NewChangeDialog projectKey={projectKey} open={adding} onOpenChange={setAdding} />
    </div>
  )
}

function NewChangeDialog({
  projectKey,
  open,
  onOpenChange,
}: {
  projectKey: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const key = projectKey.toUpperCase()
  const releases = useReleases(key)
  const create = useCreateChange(key)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const release = String(form.get('release') ?? '')
    create.mutate(
      {
        title: String(form.get('title') ?? '').trim(),
        description: String(form.get('description') ?? '').trim(),
        ...(release ? { release } : {}),
      },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Raise a change request"
      description="Describe the requested change. Greenlit will draft QA and developer tasks for review."
    >
      <form className="dialog-form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="change-title">Title</label>
          <input className="input" id="change-title" name="title" required maxLength={200} autoFocus />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="change-description">What should change?</label>
          <textarea className="textarea" id="change-description" name="description" rows={5} required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="change-release">Related release <span className="faint">(optional)</span></label>
          <Select className="input" id="change-release" name="release" defaultValue="">
            <option value="">No release selected</option>
            {(releases.data ?? []).filter((release) => release.state === 'open').map((release) => (
              <option key={release.version} value={release.version}>{release.version}</option>
            ))}
          </Select>
        </div>
        {create.isError ? <p className="field-error" role="alert">{serverMessage(create.error) ?? "Couldn't raise this change. Try again."}</p> : null}
        <div className="dialog-actions">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {create.isPending ? 'Saving…' : 'Raise change'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function ChangeCard({ change, projectKey }: { change: ChangeRequest; projectKey: string }) {
  const key = projectKey.toUpperCase()
  const { membership } = useOrg()
  const canRaise = can(membership.role, 'raise_change')
  const canAssign = can(membership.role, 'assign')
  const job = useJobProgress(change.job_id)
  const replan = useChangeAction(key, change.id, 'replan')
  const decision = useChangeAction(key, change.id, 'decision')
  const addTask = useChangeAction(key, change.id, 'tasks')
  const [rejecting, setRejecting] = useState(false)
  const [taskForm, setTaskForm] = useState(false)

  useEffect(() => {
    if (job.data && job.data.state !== 'queued' && job.data.state !== 'running') {
      void queryClient.invalidateQueries({ queryKey: keys.changes(key) })
    }
  }, [job.data?.state, key, job.data])

  function addManualTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    addTask.mutate(
      {
        kind: String(form.get('kind')),
        title: String(form.get('title') ?? '').trim(),
        detail: String(form.get('detail') ?? '').trim(),
      },
      { onSuccess: () => setTaskForm(false) },
    )
  }

  const impact = change.impact as { requirements?: string[]; cases?: string[]; reruns?: string[]; risk?: string }
  const mutable = change.state === 'draft' || change.state === 'analysed'
  const planning = job.data?.state === 'queued' || job.data?.state === 'running'

  return (
    <article className="change-card">
      <header className="change-head">
        <div>
          <p className="change-kicker"><span className="mono">{change.display_id}</span><span>{STATES[change.state]}</span></p>
          <h2>{change.title}</h2>
          <p className="change-meta">
            {change.raised_by ? `Raised by ${change.raised_by}` : 'Change request'}
            {change.release_name ? ` · Release ${change.release_name}` : ''}
          </p>
        </div>
        {canRaise && mutable ? (
          <Button size="sm" disabled={replan.isPending || planning} onClick={() => replan.mutate({})}>
            {planning ? 'Planning…' : change.state === 'draft' ? 'Try planning again' : 'Replan'}
          </Button>
        ) : null}
      </header>
      <p className="change-description">{change.description}</p>

      {change.job_id ? <JobStatus id={change.job_id} progress={job.data} /> : null}
      {job.isError ? <p className="field-error" role="alert">Couldn't load the planning status.</p> : null}
      {replan.isError ? <ActionError error={replan.error} /> : null}

      {(impact.risk || impact.requirements?.length || impact.cases?.length || impact.reruns?.length) ? (
        <section className="change-impact" aria-label="Change impact">
          <h3>Impact</h3>
          {impact.risk ? <p>{impact.risk}</p> : null}
          <ImpactRefs title="Requirements affected" refs={impact.requirements} projectKey={projectKey} />
          <ImpactRefs title="Cases affected" refs={impact.cases} projectKey={projectKey} />
          <ImpactRefs title="Cases to rerun" refs={impact.reruns} projectKey={projectKey} />
        </section>
      ) : null}

      <section className="change-tasks" aria-label="Change tasks">
        <div className="change-section-head">
          <h3>Tasks <span className="faint">{change.tasks.length}</span></h3>
          {canRaise && mutable ? <Button size="sm" onClick={() => setTaskForm((value) => !value)}>{taskForm ? 'Cancel' : 'Add task'}</Button> : null}
        </div>
        {!change.tasks.length ? <p className="faint">No tasks have been drafted yet. You can add one by hand.</p> : (
          <ul className="change-task-list">
            {change.tasks.map((task) => <TaskRow key={task.id} task={task} change={change} projectKey={projectKey} canRaise={canRaise} canAssign={canAssign} />)}
          </ul>
        )}
        {taskForm ? (
          <form className="change-task-form" onSubmit={addManualTask}>
            <label className="field"><span className="field-label">Task type</span>
              <Select className="input" name="kind" defaultValue="dev_task">
                {Object.entries(TASK_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </label>
            <label className="field"><span className="field-label">Task</span><input className="input" name="title" required maxLength={200} /></label>
            <label className="field"><span className="field-label">Details <span className="faint">(optional)</span></span><textarea className="textarea" name="detail" rows={2} /></label>
            {addTask.isError ? <ActionError error={addTask.error} /> : null}
            <Button type="submit" variant="primary" size="sm" disabled={addTask.isPending}>{addTask.isPending ? 'Adding…' : 'Add task'}</Button>
          </form>
        ) : null}
      </section>

      {canRaise && change.state === 'analysed' ? (
        <div className="change-decisions">
          <Button variant="danger" onClick={() => setRejecting(true)}>Reject request</Button>
          <Button variant="primary" disabled={decision.isPending || !change.tasks.some((task) => task.review_state !== 'rejected')} onClick={() => decision.mutate({ approve: true })}>
            {decision.isPending ? 'Saving…' : 'Approve tasks'}
          </Button>
        </div>
      ) : null}
      {decision.isError ? <ActionError error={decision.error} /> : null}
      <RejectDialog open={rejecting} onOpenChange={setRejecting} busy={decision.isPending} onReject={(reason) => decision.mutate({ approve: false, reason }, { onSuccess: () => setRejecting(false) })} />
    </article>
  )
}

function TaskRow({
  task,
  change,
  projectKey,
  canRaise,
  canAssign,
}: {
  task: ChangeTask
  change: ChangeRequest
  projectKey: string
  canRaise: boolean
  canAssign: boolean
}) {
  const key = projectKey.toUpperCase()
  const members = useProjectMembers(key)
  const review = useReviewChangeTask(key, change.id, task.id)
  const assign = useAssignChangeTask(key, change.id, task.id)
  const complete = useCompleteChangeTask(key, change.id, task.id)
  const developers = (members.data ?? []).filter((member) => member.role === 'developer')
  const openForReview = canRaise && (change.state === 'draft' || change.state === 'analysed') && task.review_state === 'draft'
  const canComplete = canRaise && (change.state === 'approved' || change.state === 'in_progress') && task.review_state === 'accepted'

  return (
    <li className="change-task">
      <div className="change-task-title">
        <strong>{task.title}</strong>
        <span className="task-state">{TASK_KINDS[task.kind]} · {task.review_state === 'draft' ? 'Needs review' : task.review_state === 'accepted' ? (task.state === 'done' ? 'Done' : 'Accepted') : 'Rejected'}</span>
      </div>
      {task.detail ? <p>{task.detail}</p> : null}
      {task.refs.length ? <div className="change-ref-list"><span className="faint">Related:</span> {task.refs.map((ref) => <Reference key={ref} refId={ref} projectKey={projectKey} />)}</div> : null}
      {canAssign && task.kind === 'dev_task' && change.state !== 'rejected' && change.state !== 'done' ? (
        <label className="change-assign">
          <span className="faint">Developer</span>
          <Select className="input" aria-label={`Assign ${task.title}`} value={task.assignee_id ?? ''} disabled={assign.isPending} onChange={(event) => assign.mutate(event.target.value || null)}>
            <option value="">Unassigned</option>
            {developers.map((developer) => <option key={developer.user_id} value={developer.user_id}>{developer.name || developer.email}</option>)}
          </Select>
        </label>
      ) : task.assignee ? <span className="task-assignee">Assigned to {task.assignee}</span> : null}
      <div className="change-task-actions">
        {openForReview ? <>
          <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ decision: 'accepted' })}>Keep task</Button>
          <Button size="sm" variant="quiet" disabled={review.isPending} onClick={() => review.mutate({ decision: 'rejected' })}>Reject task</Button>
        </> : null}
        {canComplete ? <Button size="sm" disabled={complete.isPending} onClick={() => complete.mutate(task.state !== 'done')}>{task.state === 'done' ? 'Reopen task' : 'Mark done'}</Button> : null}
      </div>
      {review.isError ? <ActionError error={review.error} /> : null}
      {assign.isError ? <ActionError error={assign.error} /> : null}
      {complete.isError ? <ActionError error={complete.error} /> : null}
    </li>
  )
}

function JobStatus({ id, progress }: { id: string; progress?: ReturnType<typeof useJobProgress>['data'] }) {
  if (!progress) return <p className="job-progress" role="status">Checking the planning job…</p>
  if (progress.state === 'queued' || progress.state === 'running') return <p className="job-progress" role="status">Drafting tasks…</p>
  if (progress.state === 'dead') return <p className="field-error" role="status">{progress.error || 'Planning failed.'} You can add tasks by hand or try planning again.</p>
  if (progress.state === 'succeeded') return <p className="job-progress" role="status">Planning complete.</p>
  return <p className="job-progress" role="status">Planning job {id.slice(0, 8)}: {progress.state}</p>
}

function ImpactRefs({ title, refs, projectKey }: { title: string; refs?: string[]; projectKey: string }) {
  if (!refs?.length) return null
  return <p className="impact-refs"><span>{title}:</span> {refs.map((ref) => <Reference key={ref} refId={ref} projectKey={projectKey} />)}</p>
}

function Reference({ refId, projectKey }: { refId: string; projectKey: string }) {
  const match = /^(?:[A-Z]{2,6}-)?(REQ|TC)-(\d+)$/i.exec(refId)
  if (!match) return <span className="mono change-reference">{refId}</span>
  const route = match[1]!.toUpperCase() === 'REQ' ? 'requirements' : 'cases'
  return <Link className="mono change-reference" to={`/${projectKey.toLowerCase()}/${route}/${Number(match[2])}`}>{refId}</Link>
}

function RejectDialog({
  open,
  onOpenChange,
  busy,
  onReject,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  onReject: (reason: string) => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    onReject(String(form.get('reason') ?? '').trim())
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Reject this change" description="Give a reason so the decision is clear to the team.">
      <form className="dialog-form" onSubmit={submit}>
        <label className="field"><span className="field-label">Reason</span><textarea className="textarea" name="reason" rows={3} required maxLength={1000} /></label>
        <div className="dialog-actions">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={busy}>{busy ? 'Saving…' : 'Reject request'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

function ActionError({ error }: { error: unknown }) {
  return <p className="field-error" role="alert">{serverMessage(error) ?? 'That change could not be saved.'}</p>
}
