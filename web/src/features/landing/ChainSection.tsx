import { Mark } from '../../design/Mark'
import { useMediaQuery } from '../../design/useMediaQuery'
import { REDUCED_MOTION, useReveal } from './useReveal'

// A release's chain as a ledger page: the Marks down the margin tick in, one after another,
// when the page reaches them. The IDs are an example release, not anyone's data.
const CHAIN = [
  { id: 'REQ-12', name: 'Requirement', line: 'Accepted from the PRD you uploaded.' },
  { id: 'PLAN v3', name: 'Test plan', line: 'Versioned. A new version shows what changed and which tests went stale.' },
  { id: 'TC-118', name: 'Test case', line: 'Linked to the requirement it checks, so coverage is counted, not guessed.' },
  { id: 'RUN-19', name: 'Run', line: 'The result recorded by the person who ran it.' },
  { id: 'EV-204', name: 'Evidence', line: 'The screenshot or log attached to the step it proves.' },
  { id: 'BUG-1042', name: 'Defect', line: 'Fixed in the tracker, then retested here before it counts as verified.' },
  { id: 'Release 2.4.1', name: 'Sign-off', line: 'A named person signs, and the audit log keeps it.' },
]

export function ChainSection() {
  const [ref, revealed] = useReveal<HTMLOListElement>()
  // With reduced motion nothing waits for the scroll: the Marks are simply there.
  const reduced = useMediaQuery(REDUCED_MOTION)
  const shown = revealed || reduced
  return (
    <section className="landing-section" id="chain" aria-labelledby="chain-title">
      <div className="landing-wrap landing-split">
        <div className="landing-intro">
          <p className="eyebrow">How it works</p>
          <h2 id="chain-title" className="landing-h2">
            One record from requirement to sign-off.
          </h2>
          <p className="landing-lead">
            Each step links to the one before it. When a link is missing, a fix with no retest, a run with no
            evidence, Greenlit puts it in the QA Inbox instead of letting it slip.
          </p>
        </div>
        <ol ref={ref} className="landing-ledger" data-shown={shown || undefined}>
          {CHAIN.map((step, i) => {
            const last = i === CHAIN.length - 1
            return (
              <li key={step.id}>
                <span className="landing-ledger-mark">
                  {shown ? <Mark kind={last ? 'verified' : 'pass'} size={18} draw={!reduced} /> : null}
                </span>
                <span className="landing-ledger-body">
                  <span className="landing-ledger-head">
                    <span className="landing-ledger-name">{step.name}</span>
                    <span className="id">{step.id}</span>
                  </span>
                  <span className="landing-ledger-line">{step.line}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
