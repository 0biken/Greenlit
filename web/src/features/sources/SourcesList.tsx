import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { serverMessage, useAddScreenshotSet, useAddSource, useSources } from '../../api/queries'
import type { SourceRow } from '../../api/records'
import { useOrg } from '../../app/Gate'
import { Button } from '../../design/Button'
import { Mark } from '../../design/Mark'
import { Dialog } from '../../design/overlays'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { ShowMore } from '../../design/ShowMore'
import { StatusChip } from '../../design/StatusChip'
import { ProjectNav } from '../projects/ProjectNav'
import { can } from '../../app/roles'
import { Checkbox } from '../../design/Checkbox'
import '../review/review.css'

// Sources (UX screen 5, M2-01): the documents requirements are drafted from. Upload a PRD or
// paste its text; Greenlit reads it and drafts requirements for a person to review.

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** What is happening to a source right now, in the product's words. */
export function sourceStatus(s: SourceRow): string {
  if (s.state === 'failed') return s.failure || 'This document could not be read.'
  if (s.state === 'waiting') return s.kind === 'screenshot_set' ? 'Checking screenshots' : 'Checking the file'
  if (s.kind === 'screenshot_set') return `${s.screenshot_count} ${s.screenshot_count === 1 ? 'screen' : 'screens'}`
  if (s.state === 'parsing') return 'Reading the document'
  if (s.job?.running) return s.job.progress || 'Drafting requirements'
  if (s.job?.error) return s.job.error
  return `${s.pages} ${s.pages === 1 ? 'page' : 'pages'}`
}

export function SourcesList() {
  const { projectKey = '' } = useParams()
  const key = projectKey.toUpperCase()
  const base = `/${projectKey.toLowerCase()}/sources`
  const navigate = useNavigate()
  const { membership } = useOrg()
  const canWrite = can(membership.role, 'write_testing')
  const sources = useSources(key)
  const add = useAddSource(key)
  const addScreens = useAddScreenshotSet(key)
  const [pasting, setPasting] = useState(false)
  const [screenshotUpload, setScreenshotUpload] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  function chooseFile(kind: 'prd' | 'qa_report') {
    if (!picker.current) return
    picker.current.dataset.kind = kind
    picker.current.accept = kind === 'qa_report' ? '.pdf,.docx' : '.pdf,.docx,.md,.markdown,.txt'
    picker.current.click()
  }

  function upload(file: File | undefined, kind: 'prd' | 'qa_report') {
    if (file) add.mutate({ file, kind }, { onSuccess: (made) => navigate(`${base}/${made.id}`) })
  }

  return (
    <div>
      <header className="page-head">
        <div>
          <p className="crumbs">
            <Link to="/projects">Projects</Link>
            <span aria-hidden="true">/</span>
            <span className="mono">{key}</span>
          </p>
          <PageTitle>Sources</PageTitle>
        </div>
        {canWrite ? (
          <div className="source-add">
            <Button onClick={() => setPasting(true)}>Paste text</Button>
            <Button onClick={() => setScreenshotUpload(true)}>Upload screenshots</Button>
            <Button variant="primary" disabled={add.isPending} onClick={() => chooseFile('prd')}>
              {add.isPending ? 'Uploading…' : 'Upload a PRD'}
            </Button>
            <Button disabled={add.isPending} onClick={() => chooseFile('qa_report')}>
              Upload a past QA report
            </Button>
            <input
              ref={picker}
              type="file"
              hidden
              onChange={(e) => {
                upload(e.target.files?.[0], e.currentTarget.dataset.kind === 'qa_report' ? 'qa_report' : 'prd')
                e.target.value = ''
              }}
            />
          </div>
        ) : null}
      </header>
      <ProjectNav projectKey={projectKey} />

      {canWrite ? (
        <p className="faint small source-notice">
          PDF, DOCX, Markdown or plain text, up to 20 MB and 200 pages. Use documents you are allowed to share: no real
          customer details.
        </p>
      ) : null}
      {add.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(add.error) ?? "Couldn't add that document. Try again."}
        </p>
      ) : null}

      {sources.isPending ? (
        <SkeletonRows rows={4} />
      ) : sources.isError && !sources.data ? (
        <ErrorState message="Couldn't load the sources." onRetry={() => sources.refetch()} />
      ) : !sources.data.rows.length ? (
        <EmptyState
          title="No source documents yet."
          art="draft"
          actions={
            canWrite ? (
              <>
                <Button onClick={() => picker.current?.click()}>Upload a PRD</Button>
                <Button variant="quiet" onClick={() => setPasting(true)}>
                  Paste text
                </Button>
              </>
            ) : undefined
          }
        >
          Add a PRD and Greenlit drafts requirements from it. You review every draft before it counts.
        </EmptyState>
      ) : (
        <ul className="ledger defect-list">
          {sources.data.rows.map((s) => (
            <li key={s.id} className="ledger-row">
              <span className="ledger-margin">
                <span>{s.accepted || ''}</span>
                <Mark kind={s.state === 'failed' ? 'fail' : s.drafts ? 'draft' : s.accepted ? 'pass' : 'open'} />
              </span>
              <Link to={`${base}/${s.id}`} className="ledger-body defect-row">
                <span className="defect-main">
                  <span className="defect-title">{s.title}</span>
                </span>
                <span className="defect-meta">
                  <span>{sourceStatus(s)}</span>
                  <span>
                    {s.pasted ? 'Pasted' : 'Uploaded'} {when(s.added_at)}
                    {s.added_by ? ` by ${s.added_by}` : ''}
                  </span>
                  {s.accepted ? <span>{s.accepted} accepted</span> : null}
                  {s.imported_defects ? <span>{s.imported_defects} defects to triage</span> : null}
                </span>
                <span className="defect-status">
                  {s.drafts ? (
                    <StatusChip status="draft" word={s.drafts === 1 ? '1 draft to review' : `${s.drafts} drafts to review`} />
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ShowMore list={sources} noun="sources" />
      <PasteDialog
        open={pasting}
        onOpenChange={setPasting}
        busy={add.isPending}
        error={add.isError ? (serverMessage(add.error) ?? "Couldn't add that text. Try again.") : null}
        onSubmit={(title, text) =>
          add.mutate({ title, text }, { onSuccess: (made) => navigate(`${base}/${made.id}`) })
        }
      />
      <ScreenshotSetDialog
        open={screenshotUpload}
        onOpenChange={setScreenshotUpload}
        busy={addScreens.isPending}
        error={addScreens.isError ? (serverMessage(addScreens.error) ?? "Couldn't upload those screenshots.") : null}
        onSubmit={(title, screens) =>
          addScreens.mutate({ title, screens }, { onSuccess: (made) => navigate(`${base}/${made.id}`) })
        }
      />
    </div>
  )
}

function ScreenshotSetDialog({
  open,
  onOpenChange,
  busy,
  error,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  error: string | null
  onSubmit: (title: string, screens: { file: File; title: string }[]) => void
}) {
  const [title, setTitle] = useState('')
  const [screens, setScreens] = useState<{ file: File; title: string }[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [selectionError, setSelectionError] = useState('')
  const previews = useMemo(() => screens.map(({ file }) => URL.createObjectURL(file)), [screens])
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews])

  function close(next: boolean) {
    if (!next && !busy) {
      setTitle('')
      setScreens([])
      setConfirmed(false)
      setSelectionError('')
    }
    onOpenChange(next)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!screens.length) {
      setSelectionError('Choose at least one screenshot.')
      return
    }
    if (!confirmed) {
      setSelectionError('Confirm that these screenshots use test data.')
      return
    }
    onSubmit(title.trim(), screens)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="Upload screenshots"
      description="Choose up to 30 screens in the order you want them reviewed. Give each screen a useful name."
      size="lg"
    >
      <form onSubmit={submit} className="dialog-form">
        <div className="field">
          <label className="field-label" htmlFor="screenshot-set-title">Set title</label>
          <input className="input" id="screenshot-set-title" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={200} placeholder="Checkout flow" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="screenshot-files">Screenshots</label>
          <input
            className="input"
            id="screenshot-files"
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            multiple
            onChange={(event) => {
              const chosen = Array.from(event.target.files ?? [])
              event.target.value = ''
              if (chosen.length + screens.length > 30) {
                setSelectionError('A screenshot set can contain no more than 30 images.')
                return
              }
              setSelectionError('')
              setScreens((current) => [
                ...current,
                ...chosen.map((file) => ({ file, title: file.name })),
              ])
            }}
          />
          <span className="field-hint">PNG, JPEG or WebP. Up to 20 MB per image.</span>
        </div>
        {screens.length ? (
          <ol className="screenshot-upload-list">
            {screens.map((screen, index) => (
              <li key={`${screen.file.name}-${screen.file.lastModified}-${index}`}>
                <img src={previews[index]} alt="" />
                <span className="overline">{index + 1}</span>
                <input
                  className="input"
                  aria-label={`Name for screen ${index + 1}`}
                  value={screen.title}
                  maxLength={200}
                  onChange={(event) =>
                    setScreens((current) => current.map((item, at) => at === index ? { ...item, title: event.target.value } : item))
                  }
                />
                <Button type="button" variant="quiet" onClick={() => setScreens((current) => current.filter((_, at) => at !== index))}>Remove</Button>
              </li>
            ))}
          </ol>
        ) : null}
        <label className="source-test-data-confirm">
          <Checkbox checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          These screenshots use test data and contain no real customer details.
        </label>
        {selectionError || error ? <p className="field-error" role="alert">{selectionError || error}</p> : null}
        <div className="dialog-actions">
          <Button type="button" variant="quiet" disabled={busy} onClick={() => close(false)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy || !screens.length || !title.trim() || !confirmed}>
            {busy ? 'Uploading…' : 'Upload screenshot set'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

function PasteDialog({
  open,
  onOpenChange,
  busy,
  error,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  busy: boolean
  error: string | null
  onSubmit: (title: string, text: string) => void
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    onSubmit(String(form.get('title') ?? '').trim(), String(form.get('text') ?? ''))
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Paste a PRD"
      description="Greenlit reads the text and drafts requirements from it. Nothing counts until you accept it."
      size="md"
    >
      <form onSubmit={submit} className="dialog-form">
        <div className="field">
          <label className="field-label" htmlFor="source-title">
            Title
          </label>
          <input className="input" id="source-title" name="title" required maxLength={200} placeholder="Checkout PRD v3" autoFocus />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="source-text">
            Text
          </label>
          <textarea className="textarea" id="source-text" name="text" rows={12} required />
          <span className="field-hint">Markdown headings (#) are kept as sections. Use test data only.</span>
        </div>
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Reading…' : 'Add and draft requirements'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
