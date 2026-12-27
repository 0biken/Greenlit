import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { ApiError } from '../../api/client'
import {
  serverMessage,
  usePlans,
  useScreenAction,
  useScreenSet,
  useScreensToPlan,
  type Screen,
  type ScreenIdea,
  type UserFlow,
} from '../../api/queries'
import { Button } from '../../design/Button'
import { IdTag } from '../../design/IdTag'
import { ErrorState, SkeletonRows } from '../../design/states'
import { NotFound } from '../NotFound'
import { ProjectNav } from '../projects/ProjectNav'
import { setStatus } from './ScreensList'
import { Select } from '../../design/Select'
import './screens.css'

// One screenshot set (FR-SHOT-02 to 04): each screen with the AI's test ideas beside it, the
// part of the screen an idea is about outlined on the image, and the user flows across the
// set. Accepted ideas, or a whole flow, become cases in a plan's draft.

const KIND_WORD: Record<string, string> = {
  happy: 'Main path',
  validation: 'Validation',
  empty: 'Empty state',
  error: 'Error',
  loading: 'Loading',
  long_content: 'Long content',
  navigation: 'Navigation',
}

export function ScreenSetPage() {
  const { projectKey = '', id = '' } = useParams()
  const key = projectKey.toUpperCase()
  const set = useScreenSet(key, id)
  const act = useScreenAction(key, id)
  const toPlan = useScreensToPlan(key, id)
  const plans = usePlans(key)
  const [plan, setPlan] = useState('')
  const [made, setMade] = useState<string[]>([])

  if (set.error instanceof ApiError && set.error.isNotFound) return <NotFound />
  const data = set.data
  const busy = data && (data.job?.running || data.state === 'waiting' || data.state === 'parsing')
  const accepted = data?.screen_list.flatMap((s) => s.ideas.filter((i) => i.state === 'accepted').map((i) => i.id)) ?? []
  const drafts = (plans.data ?? []).filter((p) => p.has_draft)
  const problem = serverMessage(act.error) ?? serverMessage(toPlan.error)

  function send(body: { idea_ids?: string[]; flow_id?: string }) {
    if (!plan) return
    toPlan.mutate({ plan, ...body }, { onSuccess: (r) => setMade(r.cases) })
  }

  return (
    <div className="screens-page">
      <header className="page-head">
        <div>
          <p className="crumbs">
            <Link to={`/${projectKey.toLowerCase()}`} className="mono">
              {key}
            </Link>
            <span aria-hidden="true">/</span>
            <Link to={`/${projectKey.toLowerCase()}/screens`}>Screens</Link>
          </p>
          <PageTitle>{data?.title ?? 'Screens'}</PageTitle>
          {data ? <p className="page-sub">{setStatus(data)}</p> : null}
        </div>
      </header>
      <ProjectNav projectKey={projectKey} />

      {set.isPending ? (
        <SkeletonRows rows={4} />
      ) : set.isError || !data ? (
        <ErrorState message="Couldn't load the screens." onRetry={() => set.refetch()} />
      ) : (
        <>
          <p className="faint small source-notice">{data.notice}</p>
          {data.state === 'failed' ? <p className="report-alert">{data.failure}</p> : null}
          {busy ? (
            <p className="report-alert" role="status">
              {data.job?.progress || setStatus(data)}
            </p>
          ) : data.job?.error ? (
            <p className="report-alert">
              {data.job.error}{' '}
              {data.can_edit ? (
                <Button size="sm" onClick={() => act.mutate({ do: 'read' })} disabled={act.isPending}>
                  Read again
                </Button>
              ) : null}
            </p>
          ) : null}

          {data.can_edit ? (
            <div className="screens-plan-bar">
              <label>
                <span className="field-label">Add to plan</span>
                <Select className="input" value={plan} onChange={(e) => setPlan(e.target.value)}>
                  <option value="">Choose a plan with an open draft</option>
                  {drafts.map((p) => (
                    <option key={p.number} value={String(p.number)}>
                      {p.display_id} {p.title}
                    </option>
                  ))}
                </Select>
              </label>
              <Button
                variant="primary"
                size="sm"
                disabled={!plan || !accepted.length || toPlan.isPending}
                onClick={() => send({ idea_ids: accepted })}
              >
                {accepted.length ? `Add ${accepted.length} accepted ${accepted.length === 1 ? 'idea' : 'ideas'}` : 'Accept ideas to add them'}
              </Button>
              {plans.data && !drafts.length ? (
                <span className="faint small">
                  No plan has an open draft. <Link to={`/${projectKey.toLowerCase()}/plans`}>Open a draft on a plan</Link>{' '}
                  first.
                </span>
              ) : null}
              {made.length ? (
                <span className="small" role="status">
                  Added {made.map((c) => <IdTag key={c} id={c} />)}
                </span>
              ) : null}
              {problem ? <span className="field-error">{problem}</span> : null}
            </div>
          ) : null}

          {data.flow_list.length ? (
            <section className="dash-section" aria-labelledby="flows-h">
              <h2 id="flows-h" className="overline dash-h">
                User flows · {data.flow_list.length}
              </h2>
              <ul className="screens-flows">
                {data.flow_list.map((flow) => (
                  <FlowRow
                    key={flow.id}
                    flow={flow}
                    canAdd={data.can_edit && !!plan && !toPlan.isPending}
                    onAdd={() => send({ flow_id: flow.id })}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          <ol className="screens-list">
            {data.screen_list.map((screen) => (
              <ScreenBlock
                key={screen.id}
                screen={screen}
                canEdit={data.can_edit}
                busy={act.isPending}
                onDecide={(idea, decision) => act.mutate({ do: 'decide', ideaId: idea.id, decision })}
              />
            ))}
          </ol>
        </>
      )}
    </div>
  )
}

function FlowRow({ flow, canAdd, onAdd }: { flow: UserFlow; canAdd: boolean; onAdd: () => void }) {
  return (
    <li className="screens-flow">
      <span className="screens-flow-name">{flow.name}</span>
      <span className="screens-flow-steps">
        {flow.steps.map((step, i) => (
          <span key={i} className="screens-flow-step" title={step.action}>
            <span className="mono">{step.label}</span> {step.name}
            {i < flow.steps.length - 1 ? <span aria-hidden="true"> → </span> : null}
          </span>
        ))}
      </span>
      <Button size="sm" disabled={!canAdd} onClick={onAdd}>
        Draft a case for this flow
      </Button>
    </li>
  )
}

function ScreenBlock({
  screen,
  canEdit,
  busy,
  onDecide,
}: {
  screen: Screen
  canEdit: boolean
  busy: boolean
  onDecide: (idea: ScreenIdea, decision: 'accepted' | 'rejected' | 'draft') => void
}) {
  const [focus, setFocus] = useState<string | null>(null)
  const shown = screen.ideas.find((i) => i.id === focus)?.region ?? null
  return (
    <li className="screen-block">
      <figure className="screen-shot">
        {screen.image_url ? (
          <div className="screen-frame">
            <img src={screen.image_url} alt={`Screenshot ${screen.label}: ${screen.name}`} loading="lazy" />
            {shown ? (
              <svg className="screen-region" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                <rect x={shown.x} y={shown.y} width={shown.width} height={shown.height} />
              </svg>
            ) : null}
          </div>
        ) : (
          <div className="screen-frame screen-missing faint small">Still being checked</div>
        )}
        <figcaption>
          <span className="mono">{screen.label}</span> {screen.name}
        </figcaption>
      </figure>
      <div className="screen-ideas">
        {screen.purpose ? <p className="screen-purpose">{screen.purpose}</p> : null}
        {screen.ideas.length ? (
          <ul>
            {screen.ideas.map((idea) => (
              <li
                key={idea.id}
                className="screen-idea"
                data-state={idea.state}
                onMouseEnter={() => setFocus(idea.id)}
                onFocus={() => setFocus(idea.id)}
                tabIndex={0}
              >
                <span className="screen-idea-head">
                  <span className="chip">{KIND_WORD[idea.kind] ?? idea.kind}</span>
                  <strong>{idea.title}</strong>
                  {idea.assumption ? <span className="faint small">Assumes what the image cannot show</span> : null}
                </span>
                <ol className="screen-steps">
                  {idea.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <p className="small">
                  <span className="faint">Expected:</span> {idea.expected}
                </p>
                <span className="screen-idea-actions">
                  {idea.state === 'used' ? (
                    <span className="faint small">Added to a plan</span>
                  ) : idea.state === 'draft' ? (
                    canEdit ? (
                      <>
                        <Button size="sm" disabled={busy} onClick={() => onDecide(idea, 'accepted')}>
                          Accept
                        </Button>
                        <Button size="sm" variant="quiet" disabled={busy} onClick={() => onDecide(idea, 'rejected')}>
                          Reject
                        </Button>
                      </>
                    ) : null
                  ) : (
                    <>
                      <span className="small">{idea.state === 'accepted' ? 'Accepted' : 'Rejected'}</span>
                      {canEdit ? (
                        <Button size="sm" variant="quiet" disabled={busy} onClick={() => onDecide(idea, 'draft')}>
                          Undo
                        </Button>
                      ) : null}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="faint small">No ideas for this screen yet.</p>
        )}
      </div>
    </li>
  )
}
