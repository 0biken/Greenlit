import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { serverMessage, useReportBug } from '../../api/queries'
import { Button } from '../../design/Button'
import { IdTag } from '../../design/IdTag'
import { ProjectNav } from '../projects/ProjectNav'
import type { DefectPrefill } from './NewDefectPage'
import './defects.css'

// Report a bug from evidence (FR-DEF-07, AI F6): screenshots or one screen recording and a
// note. The bug is filed at once as Needs triage; the AI writes it up and a person confirms
// it before it counts anywhere or a developer hears of it (FR-DEF-08).

const MAX_FILES = 10
const MAX_RECORDING = 20 * 1024 * 1024

function problemWith(files: File[]): string | null {
  const recordings = files.filter((f) => f.type.startsWith('video/'))
  if (files.some((f) => !f.type.startsWith('image/') && !f.type.startsWith('video/')))
    return 'Use screenshots (PNG, JPEG, WebP, GIF) or a screen recording (MP4, WebM, MOV).'
  if (recordings.length > 1) return 'Add one screen recording at most.'
  if (recordings.some((f) => f.size > MAX_RECORDING))
    return 'The recording is over 20 MB. Trim it to the part that shows the bug.'
  if (files.length > MAX_FILES) return `Add up to ${MAX_FILES} files.`
  return null
}

export function ReportBugPage() {
  const { projectKey = '' } = useParams()
  const key = projectKey.toUpperCase()
  const navigate = useNavigate()
  const prefill = (useLocation().state as { prefill?: DefectPrefill } | null)?.prefill
  const report = useReportBug(key)
  const [files, setFiles] = useState<File[]>([])
  const [note, setNote] = useState(prefill?.actual ?? '')
  const base = `/${projectKey.toLowerCase()}`
  const fileProblem = problemWith(files)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!files.length || fileProblem || !note.trim()) return
    try {
      const made = await report.mutateAsync({
        note: note.trim(),
        files,
        release: prefill?.release || null,
        found_in_result: prefill?.resultId ?? null,
      })
      navigate(`${base}/bugs/${made.display_id.split('-')[1]}`, { replace: true })
    } catch {
      // shown below from report.error
    }
  }

  return (
    <div>
      <header className="page-head">
        <div>
          <p className="crumbs">
            <Link to={base} className="mono">
              {key}
            </Link>
            <span aria-hidden="true">/</span>
            <Link to={`${base}/bugs`}>Defects</Link>
          </p>
          <PageTitle>Report a bug from a screenshot</PageTitle>
          <p className="page-sub">
            {prefill ? (
              <>
                Found in <IdTag id={prefill.run} /> on <IdTag id={prefill.caseId} />.{' '}
              </>
            ) : null}
            Greenlit files it now as Needs triage and drafts the report. It counts once someone confirms it.
          </p>
        </div>
      </header>
      <ProjectNav projectKey={projectKey} />

      <form className="defect-form" onSubmit={submit}>
        <div className="field">
          <span className="field-label">Screenshots or a recording</span>
          <label className="dropzone">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
            {files.length ? (
              <span>
                {files.length === 1 ? files[0].name : `${files.length} files`} chosen. <u>Change</u>
              </span>
            ) : (
              <span>
                <u>Choose screenshots or one screen recording</u> (up to 20 MB).
              </span>
            )}
          </label>
          {fileProblem ? (
            <p className="field-error" role="alert">
              {fileProblem}
            </p>
          ) : null}
        </div>
        <div className="field">
          <label className="field-label" htmlFor="note">
            What went wrong
          </label>
          <textarea
            className="textarea"
            id="note"
            rows={4}
            maxLength={2000}
            required
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Paying with a saved card shows a blank page instead of the confirmation."
          />
          <span className="field-hint">
            In your own words. Your note stays with the bug next to what the AI writes.
          </span>
        </div>
        <p className="faint small source-notice">
          Screenshots, recordings and the note are sent to the AI provider. Use test data, with no real customer names,
          card numbers or personal details.
        </p>
        {report.isError ? (
          <p className="field-error" role="alert">
            {serverMessage(report.error) ?? "Couldn't report the bug. Try again."}
          </p>
        ) : null}
        <div className="form-actions">
          <Link className="btn btn-quiet" to={`${base}/bugs`}>
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            disabled={report.isPending || !files.length || !!fileProblem || !note.trim()}
          >
            {report.isPending ? 'Uploading…' : 'Report bug'}
          </Button>
        </div>
      </form>
    </div>
  )
}
