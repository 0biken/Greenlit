import type { ReactNode } from 'react'
import { Button } from './Button'
import { PageTitle } from './PageTitle'

// Empty, loading and error states (UX "Empty, loading and error states").
// An empty screen says what the thing is, why it is empty, and what to do next.

/** `as="h1"` when the state replaces the whole page, so the page still has its main heading. */
function StateTitle({ as, children }: { as: 'h1' | 'p'; children: ReactNode }) {
  return as === 'h1' ? <PageTitle className="state-title">{children}</PageTitle> : <p className="state-title">{children}</p>
}

/**
 * Empty-state art, drawn from the Greenlit Marks: a small ledger page whose margin shows the
 * state. Neutral greys throughout; blurple only for `draft`. Never green: an empty screen has
 * nothing verified on it. Decorative, so hidden from assistive tech.
 *
 * - `waiting`: an open box in the margin, waiting for its first record.
 * - `draft`:   a draft stroke in blurple: Greenlit drafts from what you add here.
 * - `clear`:   a clean page, nothing in the margins: nothing needs you.
 * - `search`:  dashed boxes and dashed lines: nothing matched the filters.
 * - `missing`: a dashed, empty page: the record is not here.
 */
export type EmptyArt = 'waiting' | 'draft' | 'clear' | 'search' | 'missing'

export function EmptyState({
  title,
  children,
  actions,
  art = 'waiting',
  as = 'p',
}: {
  as?: 'h1' | 'p'
  title: string
  children?: ReactNode
  actions?: ReactNode
  art?: EmptyArt
}) {
  return (
    <div className="state state-empty">
      <StateArt kind={art} />
      <StateTitle as={as}>{title}</StateTitle>
      {children ? <div className="state-body">{children}</div> : null}
      {actions ? <div className="state-actions">{actions}</div> : null}
    </div>
  )
}

// 72 x 64 page: frame, a margin rule at x 22, rows centred on y 14, 32 and 50.
const ROWS = [14, 32, 50] as const
const LINE_END = [56, 48, 52] as const

function StateArt({ kind }: { kind: EmptyArt }) {
  const dashed = kind === 'search'
  return (
    <svg
      className={`state-art state-art-${kind}`}
      viewBox="0 0 72 64"
      width="72"
      height="64"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <rect
          className="art-frame"
          x="3"
          y="3"
          width="66"
          height="58"
          rx="8"
          strokeDasharray={kind === 'missing' ? '5 4' : undefined}
        />
        {kind === 'missing' ? (
          <path className="art-mark" d="M29 32h14" />
        ) : (
          <>
            <path className="art-rule" d="M22 3v58M3 23h66M3 41h66" />
            {ROWS.map((y, i) => (
              <path
                key={y}
                className={i === 0 && kind === 'draft' ? 'art-line art-line-draft' : 'art-line'}
                d={`M30 ${y}H${LINE_END[i]}`}
                strokeDasharray={dashed ? '3 4' : undefined}
              />
            ))}
            {kind === 'waiting' ? <rect className="art-mark" x="7.5" y="9.5" width="9" height="9" rx=".7" /> : null}
            {kind === 'draft' ? <path className="art-mark" d="M8 18.5L16 9.5" /> : null}
            {kind === 'search'
              ? ROWS.slice(0, 2).map((y) => (
                  <rect key={y} className="art-mark" x="7.5" y={y - 4.5} width="9" height="9" rx=".7" strokeDasharray="2.2 1.9" />
                ))
              : null}
          </>
        )}
      </g>
    </svg>
  )
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Try again',
  as = 'p',
}: {
  as?: 'h1' | 'p'
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <div className="state state-error" role="alert">
      <StateTitle as={as}>{message}</StateTitle>
      {onRetry ? (
        <div className="state-actions">
          <Button onClick={onRetry}>{retryLabel}</Button>
        </div>
      ) : null}
    </div>
  )
}

/** Skeleton rows shaped like the real ledger rows they stand in for. */
export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton-rows" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div className="ledger-row skeleton-row" key={i}>
          <span className="ledger-margin">
            <span className="skel skel-mark" />
          </span>
          <span className="ledger-body">
            <span className="skel skel-id" />
            <span className="skel skel-text" />
          </span>
        </div>
      ))}
    </div>
  )
}
