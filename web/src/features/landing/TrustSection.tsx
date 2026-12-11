import { Fingerprint, KeyRound, ScrollText } from 'lucide-react'

// Three facts from the Security and Tenancy design. No badges, no certifications we do not hold.
const FACTS = [
  {
    icon: ScrollText,
    title: 'Sign-off is on the record',
    text: 'Who signed, when, and what the release looked like at that moment. The audit log keeps it.',
  },
  {
    icon: KeyRound,
    title: 'Two-step verification for owners and admins',
    text: 'People who can change an organisation must turn on two-step verification before they use it.',
  },
  {
    icon: Fingerprint,
    title: 'Each organisation kept apart',
    text: 'The database itself keeps one organisation’s records out of another’s reach, not just the screens.',
  },
]

export function TrustSection() {
  return (
    <section className="landing-section" id="trust" aria-labelledby="trust-title">
      <div className="landing-wrap">
        <div className="landing-intro landing-intro-wide">
          <p className="eyebrow">Trust</p>
          <h2 id="trust-title" className="landing-h2">
            Built for work you answer to a client for.
          </h2>
        </div>
        <ul className="landing-facts">
          {FACTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="landing-fact">
              <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
              <h3 className="landing-h3">{title}</h3>
              <p className="landing-body">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
