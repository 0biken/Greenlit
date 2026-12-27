import { Button } from './Button'

type PagedList = {
  data?: { rows: unknown[]; total: number }
  hasNextPage: boolean
  isFetchingNextPage: boolean
  isFetchNextPageError: boolean
  fetchNextPage: () => unknown
}

/** Under a long list: how much of it is on screen, and the way to the rest. */
export function ShowMore({ list, noun }: { list: PagedList; noun: string }) {
  if (!list.data || !list.hasNextPage) return null
  const { rows, total } = list.data
  return (
    <div className="show-more">
      <p className="faint small" role="status">
        Showing {rows.length.toLocaleString()} of {total.toLocaleString()} {noun}.
      </p>
      {list.isFetchNextPageError ? (
        <p className="field-error" role="alert">
          Couldn't load more. Check your connection and try again.
        </p>
      ) : null}
      <Button disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
        {list.isFetchingNextPage ? 'Loading…' : 'Show more'}
      </Button>
    </div>
  )
}
