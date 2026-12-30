import { MISSING, TODAY } from './story'

const COUNT = TODAY.lines.length
const SHEET = 'M-165 0 L-10 -78 L165 -6 L10 72 Z'
const WRITING = 'M-70 -10 l90 -45 M-40 4 l64 -32 M-10 18 l78 -39'

type Props = {
  /** Taken apart, with the retest missing, or closed up with every sheet in place. */
  apart: boolean
  /** The one sheet to pick out. */
  lit?: number
  /** Draw the sign-off tick on the top sheet. */
  signed?: boolean
}

// The release as a still drawing: what phones, reduced motion and browsers without WebGL see.
// Moving between the two states is a CSS transition (beta.css), so it is also how the stack closes.
export function StackStill({ apart, lit, signed }: Props) {
  const place = (i: number) =>
    apart
      ? `translate(${240 + (i % 2 ? 22 : -22)}px, ${96 + i * 62}px)`
      : `translate(240px, ${190 + i * 24}px)`
  return (
    <svg className="beta-still" viewBox="0 0 480 500" aria-hidden="true" focusable="false" strokeLinejoin="round">
      {Array.from({ length: COUNT }, (_, n) => COUNT - 1 - n).map((i) => (
        <g
          key={i}
          className="beta-still-sheet"
          data-lit={lit === i || undefined}
          data-missing={(apart && i === MISSING) || undefined}
          style={{ transform: place(i) }}
        >
          <path className="landing-poster-sheet" d={SHEET} />
          <path className="landing-poster-line" d={WRITING} />
          {i === 0 && signed ? <path className="landing-poster-tick beta-still-tick" pathLength={1} d="M-22 -8 l30 22 l58 -52" /> : null}
        </g>
      ))}
    </svg>
  )
}
