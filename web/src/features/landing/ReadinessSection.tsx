import { useEffect, useRef, useState } from 'react'
import { useMediaQuery } from '../../design/useMediaQuery'
import { Mark, type MarkKind } from '../../design/Mark'
import { StatusChip, type Status } from '../../design/StatusChip'
import { REDUCED_MOTION } from './useReveal'

// One release card that stays pinned while the steps beside it scroll past: Open, then Hold,
// then Ready. With reduced motion the three states sit side by side instead.

type Check = { label: string; mark: MarkKind; note: string }
type State = { key: 'open' | 'hold' | 'ready'; chip: Status; word: string; title: string; text: string; checks: Check[] }

const STATES: State[] = [
  {
    key: 'open',
    chip: 'open',
    word: 'Open',
    title: 'Work still in flight',
    text: 'Cases are still to run. Greenlit lists exactly which ones, so nobody has to ask.',
    checks: [
      { label: 'Requirements covered', mark: 'pass', note: '18 of 18' },
      { label: 'Cases run', mark: 'open', note: '31 of 40' },
      { label: 'Fixes retested', mark: 'open', note: '2 of 4' },
      { label: 'Evidence attached', mark: 'open', note: '29 of 31' },
    ],
  },
  {
    key: 'hold',
    chip: 'blocked',
    word: 'Hold',
    title: 'A fix with no retest',
    text: 'BUG-1042 is closed in the tracker but nobody has retested it. The release holds until QA confirms the fix.',
    checks: [
      { label: 'Requirements covered', mark: 'pass', note: '18 of 18' },
      { label: 'Cases run', mark: 'pass', note: '40 of 40' },
      { label: 'Fixes retested', mark: 'hold', note: 'BUG-1042 waiting' },
      { label: 'Evidence attached', mark: 'pass', note: '40 of 40' },
    ],
  },
  {
    key: 'ready',
    chip: 'passed',
    word: 'Ready',
    title: 'Ready for sign-off',
    text: 'Every case run, every fix retested, evidence on every result. A named person can now sign the release.',
    checks: [
      { label: 'Requirements covered', mark: 'pass', note: '18 of 18' },
      { label: 'Cases run', mark: 'pass', note: '40 of 40' },
      { label: 'Fixes retested', mark: 'pass', note: '4 of 4' },
      { label: 'Evidence attached', mark: 'pass', note: '40 of 40' },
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
        <StatusChip status={state.chip} word={state.word} />
      </div>
      <ul className="landing-checks">
        {state.checks.map((c) => (
          <li key={c.label}>
            <Mark kind={c.mark} draw={state.key === 'ready' && c.mark === 'pass' && c.label === 'Fixes retested'} />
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

  return (
    <section className="landing-section landing-band" id="readiness" aria-labelledby="readiness-title">
      <div className="landing-wrap">
        <div className="landing-intro landing-intro-wide">
          <p className="eyebrow">Release readiness</p>
          <h2 id="readiness-title" className="landing-h2">
            Readiness you can read at a glance.
          </h2>
          <p className="landing-lead">
            A release is Open, on Hold or Ready, worked out from the record, never ticked by hand. Each state says what
            is missing.
          </p>
        </div>

        {reduced ? (
          <div className="landing-ready-flat">
            {STATES.map((s) => (
              <ReleaseCard key={s.key} state={s} />
            ))}
          </div>
        ) : (
          <div className="landing-ready">
            <div className="landing-ready-pin">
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
                  <StatusChip status={s.chip} word={s.word} />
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
