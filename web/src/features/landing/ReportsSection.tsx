import type { ReportSection } from '../../api/records'
import { Mark } from '../../design/Mark'
import { ReportSections } from '../../design/report/ReportSections'

// The real report body, fed an example release. Every line keeps the record IDs it came from.
const SAMPLE: ReportSection[] = [
  {
    key: 'scope',
    heading: 'What was tested',
    lines: [
      { text: 'Checkout, payment and password reset, against plan version 3.', refs: ['PLAN-3'] },
      { text: '40 test cases run across 18 requirements.', refs: ['RUN-19'] },
    ],
  },
  {
    key: 'defects',
    heading: 'What was fixed',
    lines: [
      { text: 'Reset link accepted after it expired. Fixed and retested.', refs: ['BUG-1042'] },
      { text: 'Card form lost the postcode on retry. Fixed and retested.', refs: ['BUG-1037'] },
    ],
  },
  {
    key: 'known',
    heading: 'Known and accepted',
    lines: [{ text: 'Receipt email can arrive a minute late. Deferred to 2.5.', refs: ['BUG-1029'] }],
  },
]

export function ReportsSection() {
  return (
    <section className="landing-section landing-band" id="reports" aria-labelledby="reports-title">
      <div className="landing-wrap landing-split">
        <div className="landing-intro">
          <p className="eyebrow">For agencies</p>
          <h2 id="reports-title" className="landing-h2">
            A release report your client can read.
          </h2>
          <p className="landing-lead">
            Testing several client products at once? Each release ends in a plain report: what was tested, what was
            fixed, what is known. Every line links back to its record, and you share it with a link.
          </p>
        </div>

        <div className="landing-sheets">
          <article className="landing-sheet" aria-label="An example release report">
            <header className="landing-sheet-head">
              <p className="eyebrow">Release report</p>
              <p className="landing-sheet-title">Checkout 2.4.1</p>
            </header>
            <ReportSections sections={SAMPLE} />
            <footer className="landing-sheet-sign">
              <Mark kind="verified" size={18} />
              <span>
                Signed off by the QA lead
                <span className="caption">Named and dated in the audit log</span>
              </span>
            </footer>
          </article>
        </div>
      </div>
    </section>
  )
}
