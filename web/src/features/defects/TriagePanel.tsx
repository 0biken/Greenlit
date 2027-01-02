import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { serverMessage, useProjectMembers, useTriageDefect } from '../../api/queries'
import type { DefectDetail, Severity } from '../../api/records'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { IdTag } from '../../design/IdTag'
import { SEVERITY_WORD } from './DefectsList'
import { Select } from '../../design/Select'

// Triage of a bug reported from evidence (FR-DEF-08). The person confirms the title and area,
// sets the severity and, as a lead or project manager, the developer. The AI's severity and
// Greenlit's suggested developer are only preselected: nothing is set until they confirm.

const STATE_WORD = {
  waiting: 'Waiting for the files to pass their checks.',
  drafting: 'The AI is writing up the report…',
  drafted: 'The AI wrote the report from the evidence. Check it before you confirm.',
  failed: 'The AI could not write up this bug. Triage it from the note.',
} as const

function at(seconds: number) {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function TriagePanel({ projectKey, defect }: { projectKey: string; defect: DefectDetail }) {
  const t = defect.triage
  const { membership } = useOrg()
  const members = useProjectMembers(projectKey)
  const act = useTriageDefect(projectKey, defect.display_id)
  const mayAssign = can(membership.role, 'assign')
  const [severity, setSeverity] = useState<Severity | ''>((t?.severity_suggestion as Severity) || '')
  const [assignee, setAssignee] = useState(t?.suggested_assignee?.id ?? '')
  const [title, setTitle] = useState(defect.title)
  const [area, setArea] = useState(defect.area)
  const [dismissing, setDismissing] = useState(false)
  const [reason, setReason] = useState('')
  const [mergeTarget, setMergeTarget] = useState('')
  if (!t) return null
  const base = `/${projectKey.toLowerCase()}`
  const busy = t.state === 'waiting' || t.state === 'drafting'
  const developers = members.data?.filter((m) => can(m.role, 'set_fixed')) ?? []

  function confirm(e: FormEvent) {
    e.preventDefault()
    if (!severity) return
    act.mutate({
      do: 'confirm',
      body: {
        severity,
        title: title.trim(),
        area: area.trim(),
        assignee_id: mayAssign ? assignee || null : undefined,
      },
    })
  }

  return (
    <section className="triage" aria-labelledby="triage-h">
      <h2 id="triage-h" className="overline dash-h">
        Triage
      </h2>
      <p className={busy ? 'report-alert' : 'faint small'} role="status">
        {t.job?.running ? t.job.progress || STATE_WORD[t.state] : STATE_WORD[t.state]}
      </p>
      {t.state === 'failed' && defect.actions.triage ? (
        <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ do: 'write_up' })}>
          Ask the AI again
        </Button>
      ) : null}

      <div className="triage-note">
        <span className="overline">Reporter's note</span>
        <p className="pre">{t.note}</p>
      </div>

      {t.pointers.length ? (
        <div>
          <span className="overline">Where the evidence shows it</span>
          <ul className="plain-list small">
            {t.pointers.map((p, i) => (
              <li key={i}>
                <span className="mono">{p.label}</span>
                {p.at_seconds != null ? ` at ${at(p.at_seconds)}` : p.region ? ' (marked area)' : ''}: {p.note}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {t.duplicates.length ? (
        <div>
          <span className="overline">May be the same as</span>
          <ul className="plain-list small">
            {t.duplicates.map((d) => (
              <li key={d.display_id}>
                <IdTag id={d.display_id} to={`${base}/bugs/${d.display_id.split('-')[1]}`} /> {d.title}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {defect.actions.triage ? (
        <form className="triage-form" onSubmit={confirm}>
          <div className="field">
            <label className="field-label" htmlFor="triage-title">
              Title
            </label>
            <input
              id="triage-title"
              className="input"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <fieldset className="segmented">
            <legend className="field-label">Severity</legend>
            {(Object.keys(SEVERITY_WORD) as Severity[]).map((s) => (
              <label key={s} className="segment">
                <input type="radio" name="triage-severity" checked={severity === s} onChange={() => setSeverity(s)} />
                <span>{SEVERITY_WORD[s]}</span>
              </label>
            ))}
          </fieldset>
          {t.severity_suggestion ? (
            <p className="field-hint">
              Suggested: {SEVERITY_WORD[t.severity_suggestion as Severity]}. {t.severity_reason}
            </p>
          ) : (
            <p className="field-hint">No severity suggested: the evidence does not show one.</p>
          )}
          <div className="field">
            <label className="field-label" htmlFor="triage-area">
              Area
            </label>
            <input
              id="triage-area"
              className="input"
              maxLength={80}
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </div>
          {mayAssign ? (
            <div className="field">
              <label className="field-label" htmlFor="triage-assignee">
                Developer
              </label>
              <Select
                id="triage-assignee"
                className="input"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
              >
                <option value="">Not assigned yet</option>
                {developers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.name || m.email}
                    {m.user_id === t.suggested_assignee?.id ? ' (fixed bugs here before)' : ''}
                  </option>
                ))}
              </Select>
              <span className="field-hint">They are told once you confirm.</span>
            </div>
          ) : (
            <p className="field-hint">A QA lead or project manager chooses the developer.</p>
          )}
          {act.isError ? (
            <p className="field-error" role="alert">
              {serverMessage(act.error) ?? "Couldn't save the triage. Try again."}
            </p>
          ) : null}
          <div className="defect-actions-row">
            <Button type="submit" variant="primary" disabled={!severity || !title.trim() || act.isPending}>
              Confirm bug
            </Button>
            <Button variant="quiet" onClick={() => setDismissing((v) => !v)}>
              Not a bug
            </Button>
          </div>
          {!severity ? <p className="field-hint">Choose a severity to confirm it.</p> : null}
        </form>
      ) : (
        <p className="faint small">
          Waiting for a QA engineer, QA lead or project manager to confirm it. <Link to={`${base}/bugs`}>Back to defects</Link>
        </p>
      )}

      {dismissing ? (
        <form
          className="triage-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) act.mutate({ do: 'dismiss', reason: reason.trim() })
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="dismiss-reason">
              Why it is not a bug
            </label>
            <input
              id="dismiss-reason"
              className="input"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Same as BUG-12"
              required
            />
          </div>
          <Button type="submit" size="sm" disabled={!reason.trim() || act.isPending}>
            Dismiss report
          </Button>
        </form>
      ) : null}

      {defect.actions.triage && t.source_document_id ? (
        <form
          className="triage-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (mergeTarget.trim()) act.mutate({ do: 'merge', target: mergeTarget.trim() })
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="merge-target">
              Merge into an existing open defect
            </label>
            <input
              id="merge-target"
              className="input mono"
              maxLength={30}
              value={mergeTarget}
              onChange={(e) => setMergeTarget(e.target.value)}
              placeholder="BUG-12"
              required
            />
            <span className="field-hint">
              Existing details stay. This report only fills empty steps, expected or actual fields.
            </span>
          </div>
          <Button type="submit" size="sm" disabled={!mergeTarget.trim() || act.isPending}>
            Merge report draft
          </Button>
        </form>
      ) : null}
    </section>
  )
}
