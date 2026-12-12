import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../design/useMediaQuery'
import { Mark, type MarkKind } from '../../design/Mark'
import { ReadinessChip } from '../releases/ReadinessChip'
import { REDUCED_MOTION } from './useReveal'

// One release card that stays pinned while the steps beside it scroll past: Not ready yet (a
// fix waiting for a retest), Not ready yet (a critical requirement with no cases), then Ready.
// The words, chip and blocker names are the product's own (ReadinessChip, ReleasePage; PRD
// FR-RPT-01). With reduced motion the three states sit side by side, each with its text.

type Blocker = { label: string; mark: MarkKind; note: string }
type State = { key: 'retest' | 'coverage' | 'ready'; ready: boolean; title: string; text: string; blockers: Blocker[] }

// Blocker names and marks as the release page shows them. A cleared blocker reads "None".
const NONE = { mark: 'pass', note: 'None' } as const

const STATES: State[] = [
  {
    key: 'retest',
    ready: false,
    title: 'BUG-1042 needs a retest',
    text: 'The fix is in, but nobody has run the failed case again. Readiness shows what is blocking and why, and links to the case that clears it.',
    blockers: [
      { label: 'Fixed but not retested', mark: 'hold', note: 'BUG-1042' },
      { label: 'Open critical defects', ...NONE },
      { label: 'Critical requirements without tests', ...NONE },
      { label: 'Failures without a defect', ...NONE },
    ],
  },
  {
    key: 'coverage',
    ready: false,
    title: 'REQ-07 has no test cases',
    text: 'The retest passed, but a critical requirement has nothing testing it. Readiness is worked out from the record, never ticked by hand.',
    blockers: [
      { label: 'Fixed but not retested', ...NONE },
      { label: 'Open critical defects', ...NONE },
      { label: 'Critical requirements without tests', mark: 'open', note: 'REQ-07' },
      { label: 'Failures without a defect', ...NONE },
    ],
  },
  {
    key: 'ready',
    ready: true,
    title: 'Nothing blocking',
    text: 'A named person can sign off with the evidence attached. Readiness is advice, not approval: a lead can still sign while it is not ready, with a written reason in the report.',
    blockers: [
      { label: 'Fixed but not retested', ...NONE },
      { label: 'Open critical defects', ...NONE },
      { label: 'Critical requirements without tests', ...NONE },
      { label: 'Failures without a defect', ...NONE },
    ],
  },
]

function ReleaseCard({ state, live = false }: { state: State; live?: boolean }) {
  return (
    <div className="landing-release" data-state={state.key}>
      <div className="landing-release-head">
        <span>
          <span className="eyebrow">Example release</span>
          <span className="landing-release-name">Checkout 2.4.1</span>
        </span>
        <ReadinessChip readiness={state.ready ? 'ready' : 'not_ready'} draw={live && state.ready} />
      </div>
      <ul className="landing-checks" aria-label="Blockers">
        {state.blockers.map((c) => (
          <li key={c.label}>
            <Mark kind={c.mark} />
            <span>{c.label}</span>
            <span className="landing-check-note">{c.note}</span>
          </li>
        ))}
      </ul>
      <p className="landing-release-foot" aria-live={live ? 'polite' : undefined}>
        {state.title}
      </p>
    </div>
  )
}

export function ReadinessSection() {
  const reduced = useMediaQuery(REDUCED_MOTION)
  const [active, setActive] = useState(0)
  const steps = useRef<(HTMLDivElement | null)[]>([])
  const pin = useRef<HTMLDivElement>(null)
  const ready = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (reduced || !('IntersectionObserver' in window)) return
    // The step crossing the middle of the screen is the one the card shows.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step))
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    )
    steps.current.forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [reduced])

  // On phones the steps scroll under the pinned card; their top padding is the card's height
  // (--ready-pin-h), so longer copy cannot slide beneath it.
  useEffect(() => {
    const el = pin.current
    const box = ready.current
    if (reduced || !el || !box || !('ResizeObserver' in window)) return
    // Keep the tallest state's height so the steps do not jump as the card changes; start again
    // when the width changes.
    let width = 0
    let tallest = 0
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth !== width) {
        width = el.offsetWidth
        tallest = 0
      }
      tallest = Math.max(tallest, Math.ceil(el.offsetHeight))
      box.style.setProperty('--ready-pin-h', `${tallest}px`)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [reduced])

  return (
    <section className="landing-section landing-band" id="readiness" aria-labelledby="readiness-title">
      <div className="landing-wrap">
        <div className="landing-intro landing-intro-wide">
          <p className="eyebrow">Release readiness</p>
          <h2 id="readiness-title" className="landing-h2">
            Readiness you can read at a glance.
          </h2>
          <p className="landing-lead">
            A release is Ready or Not ready yet, worked out from the record. When it is not ready, Greenlit lists each
            blocker and why it blocks.
          </p>
        </div>

        {reduced ? (
          <div className="landing-ready-flat">
            {STATES.map((s) => (
              <div key={s.key} className="landing-ready-flat-item">
                <ReleaseCard state={s} />
                <p className="landing-body">{s.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="landing-ready" ref={ready}>
            <div className="landing-ready-pin" ref={pin}>
              <ReleaseCard state={STATES[active]} live />
            </div>
            <div className="landing-ready-steps">
              {STATES.map((s, i) => (
                <div
                  key={s.key}
                  ref={(el) => {
                    steps.current[i] = el
                  }}
                  data-step={i}
                  data-active={i === active || undefined}
                  className="landing-ready-step"
                >
                  <ReadinessChip readiness={s.ready ? 'ready' : 'not_ready'} />
                  <h3 className="landing-h3">{s.title}</h3>
                  <p className="landing-body">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
