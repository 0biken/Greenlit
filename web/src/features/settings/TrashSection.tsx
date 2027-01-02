import { useRef } from 'react'
import { serverMessage, useRestoreTrash, useTrash } from '../../api/queries'
import { Button } from '../../design/Button'
import { ShowMore } from '../../design/ShowMore'
import { ErrorState, SkeletonRows } from '../../design/states'
import { useRowExit } from '../../design/useRowExit'

export function TrashSection() {
  const trash = useTrash(true)
  const restore = useRestoreTrash()
  const box = useRef<HTMLElement>(null)
  const leaving = useRowExit(box)
  const err = serverMessage(restore.error)

  return (
    <section ref={box} className="row-exit" aria-labelledby="trash-h">
      <h2 id="trash-h" className="overline dash-h">
        Recently deleted (30-day recovery)
      </h2>
      {err ? (
        <p className="field-error settings-banner" role="alert">
          {err}
        </p>
      ) : null}
      {trash.isPending ? (
        <SkeletonRows rows={3} />
      ) : trash.isError ? (
        <ErrorState message="Couldn't load deleted items." onRetry={() => trash.refetch()} />
      ) : !trash.data.rows.length ? (
        <p className="faint">Trash is empty. Deleted projects and defects stay here for 30 days before permanent purge.</p>
      ) : (
        <ul className="ledger settings-list">
          {trash.data.rows.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="ledger-row">
              <span className="ledger-margin">{item.kind}</span>
              <span className="ledger-body settings-member-row">
                <span className="settings-member-info">
                  <span className="settings-member-name">
                    <span className="mono">{item.display_id}</span> · {item.title}
                  </span>
                  <span className="faint small">
                    Purges{' '}
                    {new Date(item.purge_at).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={restore.isPending}
                  onClick={(e) => {
                    leaving(e.currentTarget.closest('li'))
                    restore.mutate({ kind: item.kind, id: item.id }, { onError: () => leaving(null) })
                  }}
                >
                  Restore
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ShowMore list={trash} noun="deleted items" />
    </section>
  )
}
