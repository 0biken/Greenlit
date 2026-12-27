import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { ApiError } from '../../api/client'
import { can } from '../../app/roles'
import {
  serverMessage,
  useAssignDefect,
  useDecideDefect,
  useDefect,
  useDeleteDefect,
  useEditDefect,
  useProjectMembers,
  useSetDefectStatus,
} from '../../api/queries'
import type { DefectDetail, Severity, TrackerStatus } from '../../api/records'
import { Button } from '../../design/Button'
import { IdTag } from '../../design/IdTag'
import { Mark } from '../../design/Mark'
import { PageHeader } from '../../design/PageHeader'
import { Dialog, DialogClose } from '../../design/overlays'
import { ErrorState, SkeletonRows } from '../../design/states'
import { StatusChip } from '../../design/StatusChip'
import { NotFound } from '../NotFound'
import { ProjectNav } from '../projects/ProjectNav'
import { SEVERITY_WORD } from './DefectsList'
import { EvidenceList } from './EvidenceList'
import { RetestDialog } from './RetestDialog'
import { TriagePanel } from './TriagePanel'
import { Select } from '../../design/Select'
import './defects.css'

// Defect detail (M5-09, UX Flow 2). The record on the left; on the right what can be done
// now, then the retests and the history. Only actions this person may take are offered.

const STATUS_ACTION: Record<TrackerStatus, string> = {
  open: 'Reopen',
  in_progress: 'Start work',
  fixed: 'Mark fixed',
  closed: 'Close',
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function DefectDetailPage() {
  const { projectKey = '', no = '' } = useParams()
  const key = projectKey.toUpperCase()
  const defect = useDefect(key, no)
  const [retesting, setRetesting] = useState(false)
  const [deciding, setDeciding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const base = `/${projectKey.toLowerCase()}`

  if (defect.error instanceof ApiError && defect.error.isNotFound) return <NotFound />
  if (defect.isPending) {
    return (
      <div>
        <header className="page-head">
          <PageTitle>BUG-{no}</PageTitle>
        </header>
        <SkeletonRows rows={5} />
      </div>
    )
  }
  if (defect.isError) return <ErrorState as="h1" message="Couldn't load the defect." onRetry={() => defect.refetch()} />

  const d = defect.data
  return (
    <div className="defect">
      <PageHeader
        crumbs={
          <>
            <Link to={base} className="mono">
              {key}
            </Link>
            <span aria-hidden="true">/</span>
            <Link to={`${base}/bugs`}>Defects</Link>
          </>
        }
        title={
          <>
            <IdTag id={d.display_id} /> {d.title}
          </>
        }
        titleClassName="defect-heading"
        subtitle={
          <>
            <StatusChip status={d.chip} word={d.shown_as} />
            <span>{d.severity ? `${SEVERITY_WORD[d.severity]} severity` : 'Severity not stated'}</span>
            <span>{d.owner_name ? `Owner: ${d.owner_name}` : 'No owner'}</span>
            <span>{d.assignee_name ? `Developer: ${d.assignee_name}` : 'No developer yet'}</span>
            {d.area ? <span>Area: {d.area}</span> : null}
            {d.release ? (
              <span>
                Release{' '}
                <Link to={`${base}/releases/${d.release}`} className="mono">
                  {d.release}
                </Link>
              </span>
            ) : null}
          </>
        }
        subtitleClassName="defect-facts"
        actions={
          <>
            {d.actions.delete ? (
              <Button variant="quiet" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            {d.actions.edit ? (
              <Button variant="quiet" onClick={() => setEditing(true)}>
                Edit
              </Button>
            ) : null}
          </>
        }
      />
      <ProjectNav projectKey={projectKey} />

      <div className="defect-layout">
        <section className="defect-record" aria-label="The defect">
          {d.triage?.source_document_id ? (
            <p className="faint small">
              Imported from{' '}
              <Link to={`${base}/sources/${d.triage.source_document_id}`}>
                {d.triage.source_document_title || 'the QA report'}
              </Link>
            </p>
          ) : null}
          {d.merged_into ? (
            <p className="faint small">
              Merged into{' '}
              <Link to={`${base}/bugs/${d.merged_into.display_id.split('-')[1]}`}>
                {d.merged_into.display_id}: {d.merged_into.title}
              </Link>
            </p>
          ) : null}
          <Field label="Steps to reproduce" text={d.steps} />
          <Field label="Expected" text={d.expected} />
          <Field label="Actual" text={d.actual} />

          <h2 className="overline dash-h">Evidence</h2>
          <EvidenceList files={d.evidence} />

          {d.found_in ? (
            <>
              <h2 className="overline dash-h">Where it was found</h2>
              <p className="found-in">
                <IdTag id={d.found_in.run} to={`${base}/runs/${d.found_in.run_no}`} /> <IdTag id={d.found_in.case} to={`${base}/cases/${Number(d.found_in.case.split('-')[1])}`} />{' '}
                {d.found_in.case_title}
              </p>
              {d.requirements.length ? (
                <ul className="plain-list">
                  {d.requirements.map((r) => (
                    <li key={r.display_id}>
                      <IdTag id={r.display_id} to={`${base}/requirements/${Number(r.display_id.split('-')[1])}`} /> {r.title}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}

          {d.decision ? (
            <>
              <h2 className="overline dash-h">Decision</h2>
              <p className="sign-reason">
                <span className="overline">
                  <Mark kind="hold" size={14} />
                  {d.decision.decision === 'wont_fix' ? "Won't fix" : 'Deferred'}
                  {d.decision.by ? `, approved by ${d.decision.by}` : ''}
                </span>
                {d.decision.reason}
              </p>
            </>
          ) : null}
        </section>

        <aside className="defect-side">
          {d.review_state === 'draft' && d.triage ? (
            // Remounted when the write-up lands, so the form starts from the AI's fields.
            <TriagePanel key={d.triage.state} projectKey={key} defect={d} />
          ) : null}
          <Actions
            projectKey={key}
            defect={d}
            onRetest={() => setRetesting(true)}
            onDecide={() => setDeciding(true)}
          />
          {d.actions.assign ? <AssignControl projectKey={key} defect={d} /> : null}

          <h2 className="overline dash-h">Retests</h2>
          {d.retests.length ? (
            <ol className="retest-list">
              {d.retests.map((r) => (
                <li key={r.id}>
                  <div className="retest-head">
                    <Mark kind={r.outcome === 'passed' ? 'pass' : 'fail'} />
                    <strong>{r.outcome === 'passed' ? 'Passed' : 'Failed'}</strong>
                    <span className="faint">
                      {r.by ?? 'Someone'}, {when(r.at)}
                    </span>
                  </div>
                  <EvidenceList files={r.evidence} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="faint small">
              {d.tracker_status === 'fixed' || d.tracker_status === 'closed'
                ? 'Not retested yet.'
                : 'Nothing to retest until it is marked fixed.'}
            </p>
          )}

          <h2 className="overline dash-h">History</h2>
          <ol className="history-list">
            {d.history.map((h, i) => (
              <li key={i}>
                <time className="mono faint" dateTime={h.at}>
                  {when(h.at)}
                </time>
                <span>
                  <strong>{h.actor}</strong> {h.text}
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <RetestDialog
        defect={retesting ? { projectKey: key, displayId: d.display_id, title: d.title } : null}
        onClose={() => setRetesting(false)}
      />
      <DecisionDialog projectKey={key} defect={d} open={deciding} onOpenChange={setDeciding} />
      <EditDefectDialog projectKey={key} defect={d} open={editing} onOpenChange={setEditing} />
      <DeleteDefectDialog projectKey={key} defect={d} open={deleting} onOpenChange={setDeleting} />
    </div>
  )
}

function Field({ label, text }: { label: string; text: string }) {
  return (
    <div className="defect-field">
      <h2 className="overline">{label}</h2>
      {text ? <p className="pre">{text}</p> : <p className="faint">Not given.</p>}
    </div>
  )
}

function AssignControl({ projectKey, defect }: { projectKey: string; defect: DefectDetail }) {
  const members = useProjectMembers(projectKey)
  const assign = useAssignDefect(projectKey, defect.display_id)
  const developers = members.data?.filter((m) => can(m.role, 'set_fixed')) ?? []
  return (
    <div className="field assign-control">
      <label className="field-label" htmlFor="assignee">
        Developer
      </label>
      <Select
        className="input"
        id="assignee"
        value={defect.assignee_id ?? ''}
        disabled={assign.isPending}
        onChange={(e) => assign.mutate(e.target.value || null)}
      >
        <option value="">Not assigned</option>
        {developers.map((m) => (
          <option key={m.user_id} value={m.user_id}>
            {m.name || m.email}
          </option>
        ))}
      </Select>
      {assign.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(assign.error) ?? "Couldn't assign it. Try again."}
        </p>
      ) : null}
    </div>
  )
}

function Actions({
  projectKey,
  defect,
  onRetest,
  onDecide,
}: {
  projectKey: string
  defect: DefectDetail
  onRetest: () => void
  onDecide: () => void
}) {
  const setStatus = useSetDefectStatus(projectKey, defect.display_id)
  const a = defect.actions
  // One primary action (UX rule 5): retest when there is a fix to check, otherwise mark fixed.
  const next: TrackerStatus | null = !a.retest && a.set_status.includes('fixed') ? 'fixed' : null
  const others = a.set_status.filter((s) => s !== next)
  if (!a.retest && !a.decide && !a.set_status.length) return null
  return (
    <div className="defect-actions">
      <div className="defect-actions-row">
        {a.retest ? (
          <Button variant="primary" onClick={onRetest}>
            Retest
          </Button>
        ) : null}
        {next ? (
          <Button variant="primary" disabled={setStatus.isPending} onClick={() => setStatus.mutate(next)}>
            {STATUS_ACTION[next]}
          </Button>
        ) : null}
        {others.map((s) => (
          <Button key={s} disabled={setStatus.isPending} onClick={() => setStatus.mutate(s)}>
            {STATUS_ACTION[s]}
          </Button>
        ))}
        {a.decide ? (
          <Button variant="quiet" onClick={onDecide}>
            Won't fix or defer
          </Button>
        ) : null}
      </div>
      {setStatus.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(setStatus.error) ?? "Couldn't change the status. Try again."}
        </p>
      ) : null}
    </div>
  )
}

function DeleteDefectDialog({
  projectKey,
  defect,
  open,
  onOpenChange,
}: {
  projectKey: string
  defect: DefectDetail
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const remove = useDeleteDefect(projectKey, defect.display_id)
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) remove.reset()
        onOpenChange(o)
      }}
      title={`Delete ${defect.display_id}?`}
      description="It leaves every list and count. An owner or admin can restore it from Settings, Trash, for 30 days. After that it is erased."
    >
      {remove.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(remove.error) ?? "Couldn't delete the defect. Try again."}
        </p>
      ) : null}
      <div className="dialog-actions">
        <DialogClose asChild>
          <Button variant="quiet">Cancel</Button>
        </DialogClose>
        <Button
          variant="danger"
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(undefined, { onSuccess: () => navigate(`/${projectKey.toLowerCase()}/bugs`, { replace: true }) })
          }
        >
          {remove.isPending ? 'Deleting…' : 'Delete defect'}
        </Button>
      </div>
    </Dialog>
  )
}

function DecisionDialog({
  projectKey,
  defect,
  open,
  onOpenChange,
}: {
  projectKey: string
  defect: DefectDetail
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const decide = useDecideDefect(projectKey, defect.display_id)
  const [decision, setDecision] = useState<'wont_fix' | 'deferred'>('deferred')
  const [reason, setReason] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!reason.trim()) return
    try {
      await decide.mutateAsync({ decision, reason: reason.trim() })
    } catch {
      return
    }
    setReason('')
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) decide.reset()
        onOpenChange(o)
      }}
      title={`Decide ${defect.display_id}`}
      description="The reason and your name stay on the record. It stops counting as open work."
    >
      <form onSubmit={submit} className="dialog-form">
        <fieldset className="segmented">
          <legend className="field-label">Decision</legend>
          {(
            [
              ['deferred', 'Deferred'],
              ['wont_fix', "Won't fix"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="segment">
              <input type="radio" name="decision" checked={decision === value} onChange={() => setDecision(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label className="field-label" htmlFor="decision-reason">
            Reason
          </label>
          <textarea
            id="decision-reason"
            className="textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="The client moved this to release 2.5."
            required
          />
        </div>
        {decide.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(decide.error) ?? "Couldn't save the decision. Try again."}
          </p>
        ) : null}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet">Cancel</Button>
          </DialogClose>
          <Button type="submit" variant="primary" disabled={!reason.trim() || decide.isPending}>
            {decide.isPending ? 'Saving…' : decision === 'deferred' ? 'Mark deferred' : "Mark won't fix"}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low']

function EditDefectDialog({
  projectKey,
  defect,
  open,
  onOpenChange,
}: {
  projectKey: string
  defect: DefectDetail
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const edit = useEditDefect(projectKey, defect.display_id)
  const [title, setTitle] = useState(defect.title)
  const [severity, setSeverity] = useState<Severity>(defect.severity || 'medium')
  const [area, setArea] = useState(defect.area)
  const [steps, setSteps] = useState(defect.steps)
  const [expected, setExpected] = useState(defect.expected)
  const [actual, setActual] = useState(defect.actual)

  function handleOpenChange(next: boolean) {
    if (next) {
      setTitle(defect.title)
      setSeverity(defect.severity || 'medium')
      setArea(defect.area)
      setSteps(defect.steps)
      setExpected(defect.expected)
      setActual(defect.actual)
      edit.reset()
    }
    onOpenChange(next)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    edit.mutate(
      {
        title: title.trim(),
        severity,
        area: area.trim(),
        steps: steps.trim(),
        expected: expected.trim(),
        actual: actual.trim(),
      },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} title={`Edit ${defect.display_id}`}>
      <form className="dialog-form" onSubmit={submit}>
        <div className="field">
          <label className="field-label" htmlFor="edit-defect-title">
            Title
          </label>
          <input
            id="edit-defect-title"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            required
          />
        </div>
        <div className="defect-edit-row">
          <div className="field">
            <label className="field-label" htmlFor="edit-defect-severity">
              Severity
            </label>
            <Select
              id="edit-defect-severity"
              className="input"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity)}
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {SEVERITY_WORD[s]}
                </option>
              ))}
            </Select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="edit-defect-area">
              Area
            </label>
            <input
              id="edit-defect-area"
              className="input"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              maxLength={80}
              placeholder="Checkout, Sign-in…"
            />
          </div>
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-defect-steps">
            Steps to reproduce
          </label>
          <textarea
            id="edit-defect-steps"
            className="textarea"
            rows={3}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-defect-expected">
            Expected
          </label>
          <textarea
            id="edit-defect-expected"
            className="textarea"
            rows={2}
            value={expected}
            onChange={(e) => setExpected(e.target.value)}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="edit-defect-actual">
            Actual
          </label>
          <textarea
            id="edit-defect-actual"
            className="textarea"
            rows={2}
            value={actual}
            onChange={(e) => setActual(e.target.value)}
          />
        </div>
        {edit.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(edit.error) ?? "Couldn't save the defect. Try again."}
          </p>
        ) : null}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet">Cancel</Button>
          </DialogClose>
          <Button type="submit" variant="primary" disabled={!title.trim() || edit.isPending}>
            {edit.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
