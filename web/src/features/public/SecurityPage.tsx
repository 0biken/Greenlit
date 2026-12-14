import { useEffect } from 'react'
import { Link } from 'react-router'
import { DatabaseZap, FileCheck2, KeyRound, Lock, ScrollText, ShieldCheck } from 'lucide-react'
import { Logo } from '../../design/Logo'
import { LandingFooter } from '../landing/LandingFooter'
import '../landing/landing.css'

const TITLE = 'Security · Greenlit'
const DESCRIPTION =
  'How Greenlit isolates organisations in PostgreSQL, scans uploaded files, restricts AI access, and handles deletion and export requests.'

const CONTROLS = [
  {
    icon: DatabaseZap,
    title: 'PostgreSQL row-level security',
    text: 'Every tenant table carries an organisation ID with enabled and forced row-level security. The running app uses a restricted database role and cannot query across organisations.',
  },
  {
    icon: Lock,
    title: 'Zero-content operator boundary',
    text: 'Greenlit support and operations tools expose metadata only. Operators never view customer PRDs, defect write-ups, screenshots, or evidence downloads.',
  },
  {
    icon: FileCheck2,
    title: 'Scanned uploads & expiring links',
    text: 'Uploads are checked by file bytes rather than filename alone (HTML and SVG are refused), malware-scanned before release, and served via 15-minute signed attachment links.',
  },
  {
    icon: KeyRound,
    title: 'Two-step verification & encrypted secrets',
    text: 'Passwords use Argon2id with k-anonymity breached-password checks. TOTP two-step verification is mandatory for organisation owners, admins, and Greenlit staff.',
  },
  {
    icon: ShieldCheck,
    title: 'AI grounding & non-training terms',
    text: 'Every AI request uses one organisation’s records only, runs with zero tools, requires human approval before acceptance, and never trains provider models on customer data.',
  },
  {
    icon: ScrollText,
    title: 'Append-only audit trail & 30-day purge',
    text: 'Audit events cannot be modified or deleted by the application. Owners can export complete organisation data or delete workspaces with a 30-day recovery window.',
  },
]

export function SecurityPage() {
  useEffect(() => {
    const before = document.title
    document.title = TITLE
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const added = !meta
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.append(meta)
    }
    meta.content = DESCRIPTION
    return () => {
      document.title = before
      if (added) meta?.remove()
    }
  }, [])

  return (
    <div className="landing" id="top">
      <a className="landing-skip" href="#security-main">
        Skip to content
      </a>
      <header className="landing-header" data-scrolled="true">
        <div className="landing-pill">
          <Link to="/" className="landing-home" aria-label="Greenlit home">
            <Logo width={104} />
          </Link>
          <nav className="landing-nav" aria-label="Public navigation">
            <Link to="/">Product</Link>
            <Link to="/security">Security</Link>
          </nav>
          <div className="landing-header-actions">
            <Link to="/sign-in" className="btn btn-quiet btn-sm">
              Sign in
            </Link>
            <Link to="/sign-up" className="btn btn-primary btn-sm">
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="security-main">
        <section className="landing-section">
          <div className="landing-wrap">
            <div className="landing-intro-wide">
              <p className="eyebrow">Security &amp; tenancy</p>
              <h1 className="landing-h1">
                Every organisation kept apart by <em>design</em>.
              </h1>
              <p className="landing-lead">
                Greenlit holds release proof for software teams and agencies running several client products at once.
                Isolation, encryption, malware scanning, and auditability are enforced in the database and server code,
                not only in the interface.
              </p>
            </div>

            <ul className="landing-facts">
              {CONTROLS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="landing-fact">
                  <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
                  <h2 className="landing-h3">{title}</h2>
                  <p className="landing-body">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing-section landing-band" aria-labelledby="compliance-docs-heading">
          <div className="landing-wrap">
            <div className="landing-intro-wide">
              <p className="eyebrow">Compliance &amp; accountability</p>
              <h2 id="compliance-docs-heading" className="landing-h2">
                Plain documentation before you upload real work.
              </h2>
              <p className="landing-lead">
                Design partners receive our Data Processing Addendum (NDPA 2023 and GDPR aligned), sub-processor
                register, and 72-hour incident response commitments prior to onboarding. Report security concerns or
                request compliance packets directly through your onboarding contact.
              </p>
              <div className="landing-actions">
                <Link to="/sign-up" className="btn btn-primary landing-btn">
                  Create workspace
                </Link>
                <Link to="/" className="btn btn-secondary landing-btn">
                  Back to overview
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  )
}
