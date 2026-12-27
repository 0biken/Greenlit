import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import type { Blocker, BlockerType, ReleaseDetail } from '../../api/records'
import { ApiError } from '../../api/client'
import {
  serverMessage,
  useDraftReport,
  useEditRelease,
  useEditReport,
  useRelease,
  useSignOff,
} from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { IdTag } from '../../design/IdTag'
import { Mark, type MarkKind } from '../../design/Mark'
import { ReportSections } from '../../design/report/ReportSections'
import { Dialog, DialogClose } from '../../design/overlays'
import { ErrorState, SkeletonRows } from '../../design/states'
import { StatusChip } from '../../design/StatusChip'
import { RetestDialog } from '../defects/RetestDialog'
import { NotFound } from '../NotFound'
import { Recommendations } from '../reports/Recommendations'
import { CoverageBlock } from '../projects/ProjectHome'
import { ProjectNav } from '../projects/ProjectNav'
import { ReadinessChip } from './ReadinessChip'
import { SignedActions } from './SignedActions'
import './release.css'

// Release readiness and sign-off (UX Flow 3, wireframe §8, M8-09). Blockers on the left
// where the lead's eye lands first; the report and the one green button on the right.

const BLOCKER: Record<BlockerType, { label: string; mark: MarkKind }> = {
  closed_failed_retest: { label: 'Closed with a failed retest', mark: 'fail' },
  open_critical: { label: 'Open critical defects', mark: 'fail' },
  needs_retest: { label: 'Fixed but not retested', mark: 'hold' },
  unfiled_failure: { label: 'Failures without a defect', mark: 'fail' },
  uncovered_critical: { label: 'Critical requirements without tests', mark: 'open' },
}
const BLOCKER_ORDER: BlockerType[] = ['closed_failed_retest', 'open_critical', 'needs_retest', 'unfiled_failure', 'uncovered_critical']


function daysWord(days: number) {
  if (days === 0) return 'due today'
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`
  return `${days} ${days === 1 ? 'day' : 'days'} left`
}

// The deadline a project manager or lead sets (FR-RPT-05), with days left beside it.
function Deadline({ projectKey, release }: { projectKey: string; release: ReleaseDetail }) {
  const [editing, setEditing] = useState(false)
  const edit = useEditRelease(projectKey, release.version)
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const due = String(new FormData(e.currentTarget).get('due') ?? '')
    try {
      await edit.mutateAsync({ due: due || null })
      setEditing(false)
    } catch {
      // shown below
    }
  }
  if (editing) {
    return (
      <form className="deadline-form" onSubmit={save}>
        <label className="field-label" htmlFor="due">
          Deadline
        </label>
        <input className="input" type="date" id="due" name="due" defaultValue={release.due ?? ''} />
        <Button size="sm" variant="primary" type="submit" disabled={edit.isPending}>
          Save deadline
        </Button>
        <Button size="sm" variant="quiet" type="button" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        {edit.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(edit.error) ?? "Couldn't change the deadline. Try again."}
          </p>
        ) : null}
      </form>
    )
  }
  return (
    <p className="page-sub">
      {release.due ? (
        <>
          Due {new Date(release.due).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
          {release.days_left !== null && release.days_left !== undefined && !release.sign_off ? (
            <span className="faint"> · {daysWord(release.days_left)}</span>
          ) : null}
        </>
      ) : (
        'No deadline set'
      )}
      {release.can_edit ? (
        <>
          {' '}
          <Button size="sm" variant="quiet" onClick={() => setEditing(true)}>
            {release.due ? 'Change deadline' : 'Set a deadline'}
          </Button>
        </>
      ) : null}
    </p>
  )
}

export function ReleasePage() {
  const { projectKey = '', version = '' } = useParams()
  const key = projectKey.toUpperCase()
  const release = useRelease(key, version)
  const [retesting, setRetesting] = useState<Blocker | null>(null)

  if (release.error instanceof ApiError && release.error.isNotFound) return <NotFound />

  return (
    <div className="release">
      <header className="page-head">
        <div>
          <p className="crumbs">
            <Link to={`/${projectKey.toLowerCase()}`} className="mono">
              {key}
            </Link>
            <span aria-hidden="true">/</span>
            <span>Releases</span>
          </p>
          <PageTitle>
            Release <span className="mono-title">{version}</span>
          </PageTitle>
          {release.data ? <Deadline projectKey={key} release={release.data} /> : null}
        </div>
      </header>
      <ProjectNav projectKey={projectKey} />

      <div className="release-layout">
        <section className="readiness" aria-labelledby="readiness-h" aria-live="polite">
          <h2 id="readiness-h" className="sr-only">
            Readiness
          </h2>
          {release.isPending ? (
            <>
              <ReadinessChip readiness="checking" />
              <SkeletonRows rows={5} />
            </>
          ) : release.isError ? (
            <>
              <ReadinessChip readiness="unknown" />
              <ErrorState message="Couldn't check readiness. Sign-off is blocked until it can." onRetry={() => release.refetch()} />
            </>
          ) : (
            <ReadinessPanel release={release.data} onRetest={setRetesting} />
          )}
          {release.data && !release.data.sign_off ? <Recommendations projectKey={key} version={version} /> : null}
        </section>

        <section className="report" aria-labelledby="report-h">
          {release.data ? (
            <ReportPane release={release.data} />
          ) : (
            <div className="report-sheet">
              <h2 id="report-h" className="overline">
                Release report
              </h2>
              <SkeletonRows rows={4} />
            </div>
          )}
          <SignOffBox release={release.data} checking={release.isPending} failed={release.isError} />
        </section>
      </div>

      <RetestDialog
        defect={retesting ? { projectKey: key, displayId: retesting.display_id, title: retesting.title } : null}
        onClose={() => setRetesting(null)}
      />
    </div>
  )
}

function ReadinessPanel({ release, onRetest }: { release: ReleaseDetail; onRetest: (b: Blocker) => void }) {
  const { membership } = useOrg()
  const canRetest = can(membership.role, 'write_testing')
  // The tick draws itself only when the release turns Ready while you watch.
  const wasReady = useRef(release.readiness === 'ready')
  const [justTurnedReady, setJustTurnedReady] = useState(false)
  useEffect(() => {
    if (release.readiness === 'ready' && !wasReady.current) setJustTurnedReady(true)
    wasReady.current = release.readiness === 'ready'
  }, [release.readiness])

  const ready = release.readiness === 'ready'
  const n = release.blockers.length
  return (
    <>
      <div className="readiness-head">
        <ReadinessChip readiness={release.readiness} draw={justTurnedReady} />
        <p className="readiness-statement">
          {ready ? (
            'Every blocker is resolved.'
          ) : (
            <>
              <span className="blocker-count">{n}</span> {n === 1 ? 'blocker needs' : 'blockers need'} work before this release
              can be signed off.
            </>
          )}
        </p>
      </div>

      <CoverageBlock coverage={release.coverage} />

      {BLOCKER_ORDER.map((type) => {
        const list = release.blockers.filter((b) => b.type === type)
        if (!list.length) return null
        const def = BLOCKER[type]
        return (
          <div key={type} className="blocker-group" role="group" aria-label={`${def.label}, ${list.length}`}>
            <div className="ledger-group">
              <h3 className="overline">
                {def.label} · {list.length}
              </h3>
            </div>
            <ul className="blocker-list">
              {list.map((b) => (
                <li key={b.display_id} className="ledger-row">
                  <span className="ledger-margin">
                    <span>{b.age_days === 0 ? 'new' : `${b.age_days}d`}</span>
                    <Mark kind={def.mark} />
                  </span>
                  <span className="ledger-body blocker-body">
                    <span className="blocker-main">
                      <IdTag id={b.display_id} to={blockerPath(release.project_key, b.display_id)} />
                      <span className="blocker-title">{b.title}</span>
                    </span>
                    {b.owner_name ? <span className="faint small">{b.owner_name}</span> : null}
                    {type === 'needs_retest' && canRetest ? (
                      <Button size="sm" onClick={() => onRetest(b)}>
                        Retest
                      </Button>
                    ) : type === 'closed_failed_retest' ? (
                      <StatusChip status="retest_failed" />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      {release.risks.some((risk) => risk.kind === 'change_task') ? (
        <section className="blocker-group" aria-labelledby="change-risks-h">
          <div className="ledger-group">
            <h3 id="change-risks-h" className="overline">
              Open change tasks · {release.risks.filter((risk) => risk.kind === 'change_task').length}
            </h3>
          </div>
          <ul className="blocker-list">
            {release.risks
              .filter((risk) => risk.kind === 'change_task')
              .map((risk, index) => (
                <li key={`${risk.display_id}-${index}`} className="ledger-row">
                  <span className="ledger-margin"><Mark kind="hold" /></span>
                  <span className="ledger-body blocker-body">
                    <span className="blocker-main">
                      <IdTag id={risk.display_id} to={`/${release.project_key.toLowerCase()}/changes`} />
                      <span className="blocker-title">{risk.title}</span>
                    </span>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

function blockerPath(projectKey: string, displayId: string) {
  const [prefix, no] = displayId.split('-')
  return `/${projectKey.toLowerCase()}/${prefix === 'REQ' ? 'requirements' : 'bugs'}/${no}`
}

const ORIGIN_WORD: Record<string, string> = {
  greenlit: 'Written by Greenlit from the records.',
  ai: 'Drafted by AI from the records. Lines that did not match the records were left out.',
  human: 'Edited by a person.',
}

function ReportPane({ release }: { release: ReleaseDetail }) {
  const { membership } = useOrg()
  const r = release.report
  const [editing, setEditing] = useState(false)
  const draft = useDraftReport(release.project_key, release.version)
  const edit = useEditReport(release.project_key, release.version)
  const canWrite = can(membership.role, 'sign_off') && r.state === 'draft' && !release.sign_off
  const running = r.job?.running ?? false
  const problem = serverMessage(draft.error) ?? serverMessage(edit.error)

  return (
    <div className="report-sheet" data-frozen={r.state === 'signed' || undefined} aria-busy={running || undefined}>
      <div className="report-head">
        <h2 id="report-h" className="overline">
          {r.title} {r.display_id ? <IdTag id={r.display_id} /> : null}
        </h2>
        {r.state === 'draft' ? (
          <StatusChip status="draft" />
        ) : (
          // "Verified" is reserved for retested fixes, so a signed report says just that.
          <span className="chip chip-ver" role="img" aria-label="Report: signed and frozen">
            <span aria-hidden="true">Signed</span>
          </span>
        )}
      </div>

      {r.stale && r.state === 'draft' ? (
        <p className="report-alert" role="status">
          <Mark kind="hold" /> Records changed since this draft was written. Redraft it or discard it before signing off.
        </p>
      ) : null}
      {r.notice ? <p className="report-alert">{r.notice}</p> : null}
      {running ? (
        <p className="report-alert" role="status">
          {r.job?.progress || 'Drafting the report…'}
        </p>
      ) : r.job?.error ? (
        <p className="report-alert field-error">{r.job.error}</p>
      ) : null}

      {editing ? (
        <ReportEditor release={release} onDone={() => setEditing(false)} />
      ) : (
        <>
          <p className="report-summary">{r.summary}</p>
          <ReportSections sections={r.sections} projectKey={release.project_key} />
        </>
      )}

      {r.state === 'draft' && !editing ? (
        <p className="report-note faint">
          {ORIGIN_WORD[r.origin]}
          {r.edited_by ? ` Last edited by ${r.edited_by}.` : ''} Every claim links to the run or defect it came from.
        </p>
      ) : null}

      {canWrite && !editing ? (
        <div className="report-actions">
          <Button size="sm" disabled={running || draft.isPending} onClick={() => draft.mutate()}>
            {running || draft.isPending ? 'Drafting…' : r.origin === 'greenlit' ? 'Draft with AI' : 'Redraft with AI'}
          </Button>
          <Button size="sm" variant="quiet" disabled={running} onClick={() => setEditing(true)}>
            Edit report
          </Button>
          {r.display_id ? (
            <Button size="sm" variant="quiet" disabled={running || edit.isPending} onClick={() => edit.mutate(null)}>
              Discard draft
            </Button>
          ) : null}
          {problem ? <span className="field-error">{problem}</span> : null}
        </div>
      ) : null}
    </div>
  )
}

// The report editor (M8-05): the words are the person's, the record IDs each line cites stay.
// A line can be reworded or removed; a claim without records cannot be added here.
function ReportEditor({ release, onDone }: { release: ReleaseDetail; onDone: () => void }) {
  const r = release.report
  const [summary, setSummary] = useState(r.summary)
  const [sections, setSections] = useState(() => r.sections.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l })) })))
  const edit = useEditReport(release.project_key, release.version)

  function setLine(si: number, li: number, text: string | null) {
    setSections((all) =>
      all.map((s, i) =>
        i !== si
          ? s
          : { ...s, lines: text === null ? s.lines.filter((_, j) => j !== li) : s.lines.map((l, j) => (j === li ? { ...l, text } : l)) },
      ),
    )
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    await edit.mutateAsync({ summary, sections })
    onDone()
  }

  return (
    <form className="report-editor" onSubmit={save}>
      <label className="field">
        <span className="field-label">Summary</span>
        <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} required maxLength={2000} />
      </label>
      {sections.map((section, si) =>
        section.lines.length ? (
          <fieldset key={section.key || section.heading} className="report-section">
            <legend>{section.heading}</legend>
            {section.lines.map((line, li) => (
              <div key={li} className="report-edit-line">
                <textarea
                  aria-label={`${section.heading}, line ${li + 1}`}
                  value={line.text}
                  rows={2}
                  onChange={(e) => setLine(si, li, e.target.value)}
                />
                <span className="report-refs">
                  {line.refs.map((ref) => (
                    <IdTag key={ref} id={ref} />
                  ))}
                </span>
                <Button size="sm" variant="quiet" onClick={() => setLine(si, li, null)}>
                  Remove line
                </Button>
              </div>
            ))}
          </fieldset>
        ) : null,
      )}
      <div className="report-actions">
        <Button type="submit" variant="primary" size="sm" disabled={edit.isPending}>
          {edit.isPending ? 'Saving…' : 'Save report'}
        </Button>
        <Button size="sm" variant="quiet" onClick={onDone}>
          Cancel
        </Button>
        {edit.error ? <span className="field-error">{serverMessage(edit.error) ?? "Couldn't save the report. Try again."}</span> : null}
      </div>
    </form>
  )
}

function SignOffBox({ release, checking, failed }: { release?: ReleaseDetail; checking: boolean; failed: boolean }) {
  const { membership } = useOrg()
  const [open, setOpen] = useState(false)
  const canSign = can(membership.role, 'sign_off')

  if (release?.sign_off) {
    const s = release.sign_off
    return (
      <div className="sign-box signed">
        <div className="sign-line">
          <div>
            <span className="sign-name">{s.by}</span>
            <span className="overline">Signed off by</span>
          </div>
          <div>
            <span className="sign-name mono">
              {new Date(s.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="overline">Date</span>
          </div>
        </div>
        <p className="sign-readiness">
          Readiness at sign-off: <ReadinessChip readiness={s.readiness} />
        </p>
        {s.reason ? (
          <p className="sign-reason">
            <span className="overline">
              <Mark kind="hold" size={14} />
              Reason for signing off while not ready
            </span>
            {s.reason}
          </p>
        ) : null}
        <SignedActions projectKey={release.project_key} version={release.version} canShare={canSign} />
      </div>
    )
  }

  const label = checking ? 'Checking…' : failed ? "Couldn't check" : `Sign off release ${release?.version ?? ''}`
  return (
    <div className="sign-box">
      <div className="sign-line" aria-hidden="true">
        <div>
          <span className="sign-name">&nbsp;</span>
          <span className="overline">Signed off by</span>
        </div>
        <div>
          <span className="sign-name">&nbsp;</span>
          <span className="overline">Date</span>
        </div>
      </div>
      <div className="sign-actions">
        {/* The only green control in the product. */}
        <Button variant="go" disabled={!release || checking || failed || !canSign} onClick={() => setOpen(true)}>
          {label}
        </Button>
        {!canSign ? <span className="faint small">Owners, admins, project managers and QA leads can sign off.</span> : null}
      </div>
      {release ? <SignOffDialog release={release} open={open} onOpenChange={setOpen} /> : null}
    </div>
  )
}

function SignOffDialog({ release, open, onOpenChange }: { release: ReleaseDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const signOff = useSignOff(release.project_key, release.version)
  const [reason, setReason] = useState('')
  const ready = release.readiness === 'ready'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready && !reason.trim()) return
    await signOff.mutateAsync(ready ? null : reason.trim())
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) signOff.reset()
        onOpenChange(o)
      }}
      title={ready ? `Sign off release ${release.version}` : `Release ${release.version} is not ready yet`}
      description={
        ready
          ? 'This freezes the report and records your name, the date and the readiness now.'
          : `${release.blockers.length} ${release.blockers.length === 1 ? 'blocker is' : 'blockers are'} still open. You can sign off anyway, with a written reason that stays on the record.`
      }
      size="md"
    >
      <form onSubmit={submit} className="dialog-form">
        {!ready ? (
          <>
            <ul className="dialog-blockers">
              {release.blockers.map((b) => (
                <li key={b.display_id}>
                  <Mark kind={BLOCKER[b.type].mark} size={14} />
                  <IdTag id={b.display_id} />
                  <span>{b.title}</span>
                </li>
              ))}
            </ul>
            <div className="field">
              <label className="field-label" htmlFor="signoff-reason">
                Reason for signing off anyway
              </label>
              <textarea
                id="signoff-reason"
                className="textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="The client accepted the open risk on refunds in writing on 8 October."
                required
              />
            </div>
          </>
        ) : null}
        {signOff.isError ? <p className="field-error">Couldn't record the sign-off. Try again.</p> : null}
        <div className="dialog-actions">
          <DialogClose asChild>
            <Button variant="quiet">Cancel</Button>
          </DialogClose>
          <Button type="submit" variant="go" disabled={(!ready && !reason.trim()) || signOff.isPending}>
            {signOff.isPending ? 'Signing off…' : ready ? `Sign off release ${release.version}` : 'Sign off anyway'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
