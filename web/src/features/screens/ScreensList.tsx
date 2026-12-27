import { useRef } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { serverMessage, useAddScreenSet, useScreenSets, type ScreenSetRow } from '../../api/queries'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { Mark } from '../../design/Mark'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { ProjectNav } from '../projects/ProjectNav'
import './screens.css'

// Screens (FR-SHOT-01, AI F3): screenshots of the app under test. The AI reads each set into
// test ideas per screen and the user flows across them; a person decides what becomes a case.

const MAX = 30
const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function setStatus(s: Pick<ScreenSetRow, 'state' | 'ideas' | 'flows'>): string {
  if (s.state === 'failed') return 'A screenshot could not be used'
  if (s.state === 'waiting') return 'Checking the files'
  if (s.state === 'parsing') return 'Reading the screens'
  return `${s.ideas} ${s.ideas === 1 ? 'idea' : 'ideas'} · ${s.flows} ${s.flows === 1 ? 'flow' : 'flows'}`
}

export function ScreensList() {
  const { projectKey = '' } = useParams()
  const key = projectKey.toUpperCase()
  const base = `/${projectKey.toLowerCase()}/screens`
  const navigate = useNavigate()
  const { membership } = useOrg()
  const canWrite = can(membership.role, 'write_testing')
  const sets = useScreenSets(key)
  const add = useAddScreenSet(key)
  const picker = useRef<HTMLInputElement>(null)

  function upload(list: FileList | null) {
    // Kept in the order the files are named, which is usually the order of the flow.
    const files = Array.from(list ?? []).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    if (!files.length) return
    add.mutate(
      { title: '', files: files.slice(0, MAX) },
      { onSuccess: (made) => navigate(`${base}/${made.id}`) },
    )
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
          <PageTitle>Screens</PageTitle>
        </div>
        {canWrite ? (
          <div className="source-add">
            <Button variant="primary" disabled={add.isPending} onClick={() => picker.current?.click()}>
              {add.isPending ? 'Uploading…' : 'Upload screenshots'}
            </Button>
            <input
              ref={picker}
              type="file"
              hidden
              multiple
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                upload(e.target.files)
                e.target.value = ''
              }}
            />
          </div>
        ) : null}
      </header>
      <ProjectNav projectKey={projectKey} />

      {canWrite ? (
        <p className="faint small source-notice">
          Up to {MAX} PNG, JPEG or WebP screenshots of one area of the app, named in the order a person sees them.
          Screenshots are sent to the AI provider: use test data, with no real customer names, card numbers or
          personal details.
        </p>
      ) : null}
      {add.isError ? (
        <p className="field-error" role="alert">
          {serverMessage(add.error) ?? "Couldn't add those screenshots. Try again."}
        </p>
      ) : null}

      {sets.isPending ? (
        <SkeletonRows rows={3} />
      ) : sets.isError && !sets.data ? (
        <ErrorState message="Couldn't load the screens." onRetry={() => sets.refetch()} />
      ) : !sets.data.length ? (
        <EmptyState
          title="No screenshots yet."
          art="draft"
          actions={canWrite ? <Button onClick={() => picker.current?.click()}>Upload screenshots</Button> : undefined}
        >
          Upload screenshots of the app and Greenlit suggests test ideas for each screen and the user flows across
          them. You decide what becomes a test case.
        </EmptyState>
      ) : (
        <ul className="ledger defect-list">
          {sets.data.map((s) => (
            <li key={s.id} className="ledger-row">
              <span className="ledger-margin">
                <span>{s.screens}</span>
                <Mark kind={s.state === 'failed' ? 'fail' : s.state === 'ready' ? 'draft' : 'open'} />
              </span>
              <Link to={`${base}/${s.id}`} className="ledger-body defect-row">
                <span className="defect-main">
                  <span className="defect-title">{s.title}</span>
                </span>
                <span className="defect-meta">
                  <span>{setStatus(s)}</span>
                  <span>Uploaded {when(s.created_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
