import { UserCheck } from 'lucide-react'
import { Mark } from '../../design/Mark'
import { StatusChip } from '../../design/StatusChip'

// The AI rule from the AI Behaviour spec: drafts carry the blue-pencil mark and count for
// nothing until a person accepts them. The card is a picture of the review, not a live control,
// so its buttons are drawn, not focusable.
export function AiDraftSection() {
  return (
    <section className="landing-section" id="ai" aria-labelledby="ai-title">
      <div className="landing-wrap landing-split landing-split-flip">
        <div className="landing-intro">
          <p className="eyebrow">AI drafts, people approve</p>
          <h2 id="ai-title" className="landing-h2">
            The AI writes drafts. You decide what counts.
          </h2>
          <p className="landing-lead">
            Upload a PRD and Greenlit drafts requirements and test cases from it. A draft counts towards nothing,
            not coverage, not readiness, not a report, until a person accepts it.
          </p>
          <ul className="landing-points">
            <li>
              <Mark kind="draft" />
              Every draft carries the blue-pencil mark.
            </li>
            <li>
              <UserCheck className="landing-point-icon" size={16} strokeWidth={1.7} aria-hidden="true" focusable="false" />
              Accept, edit or reject each one.
            </li>
            <li>
              <Mark kind="verified" />
              The record keeps who accepted it, and any edit made after.
            </li>
          </ul>
        </div>

        <figure className="landing-draft" aria-label="An example AI-drafted test case waiting for review">
          <div className="landing-draft-head">
            <StatusChip status="draft" />
            <span className="caption">Suggested from REQ-12</span>
          </div>
          <p className="landing-draft-title">Reset link stops working after 30 minutes</p>
          <ol className="landing-draft-steps">
            <li>Request a password reset for a known account.</li>
            <li>Wait 31 minutes, then open the link from the email.</li>
            <li>The page says the link has expired and offers a new one.</li>
          </ol>
          <div className="landing-draft-actions" aria-hidden="true">
            <span className="btn btn-primary btn-sm">Accept</span>
            <span className="btn btn-secondary btn-sm">Edit</span>
            <span className="btn btn-quiet btn-sm">Reject</span>
          </div>
        </figure>
      </div>
    </section>
  )
}
