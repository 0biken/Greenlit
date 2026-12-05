import { useRecommendations } from '../../api/queries'
import { Mark, type MarkKind } from '../../design/Mark'
import { ErrorState, SkeletonRows } from '../../design/states'
import { Linkified } from '../projects/ProjectHome'

// What to do next (FR-RPT-06). Every item is computed from the records: blockers first, then
// the deadline, then triage, coverage and what the documents leave open. Nothing here is the
// AI's opinion; the AI only words the release report's own "What to do next" section.

const MARK_FOR_RANK: Record<number, MarkKind> = { 1: 'fail', 2: 'hold', 3: 'hold', 4: 'open', 5: 'open' }

export function Recommendations({ projectKey, version = '', limit = 8 }: { projectKey: string; version?: string; limit?: number }) {
  const recs = useRecommendations(projectKey, version)
  const headingId = `recs-h-${version || 'project'}`

  return (
    <section className="dash-section recs" aria-labelledby={headingId}>
      <h2 id={headingId} className="overline dash-h">
        What to do next
      </h2>
      {recs.isPending ? (
        <SkeletonRows rows={3} />
      ) : recs.isError ? (
        <ErrorState message="Couldn't work out what to do next." onRetry={() => recs.refetch()} />
      ) : recs.data.length ? (
        <ol className="ledger">
          {recs.data.slice(0, limit).map((rec, i) => (
            <li key={`${rec.kind}-${i}`} className="ledger-row">
              <span className="ledger-margin">
                <Mark kind={MARK_FOR_RANK[rec.rank] ?? 'open'} />
              </span>
              <span className="ledger-body">
                <Linkified text={rec.text} refs={rec.refs} projectKey={projectKey} />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="faint">Nothing waiting. The records show no blockers, gaps or stale cases.</p>
      )}
      {recs.data && recs.data.length > limit ? (
        <p className="faint small">and {recs.data.length - limit} more.</p>
      ) : null}
    </section>
  )
}
