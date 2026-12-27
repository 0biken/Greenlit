import { Link } from 'react-router'
import { KarmaCredit } from '../../design/KarmaCredit'
import { Logo } from '../../design/Logo'

export function FinalCta() {
  return (
    <section className="landing-section landing-cta" aria-labelledby="cta-title">
      <div className="landing-wrap landing-cta-inner">
        <h2 id="cta-title" className="landing-h2 landing-cta-title">
          Run your next release through Greenlit.
        </h2>
        <p className="landing-lead">
          We are inviting teams a few at a time. Bring one release and the PRD you already have.
        </p>
        <div className="landing-actions">
          <Link to="/beta" className="btn btn-primary landing-btn">
            Apply for the beta
          </Link>
          <Link to="/sign-in" className="btn btn-secondary landing-btn">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  )
}

export function LandingFooter({ credit }: { credit?: string }) {
  return (
    <footer className="landing-footer">
      <div className="landing-wrap landing-footer-inner">
        <Logo width={96} />
        <p className="landing-footer-motto">Ship with proof.</p>
        <nav className="landing-footer-links" aria-label="Footer">
          <Link to="/beta">Beta</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/security">Security</Link>
          <Link to="/cookies">Cookies</Link>
          <Link to="/sign-in">Sign in</Link>
        </nav>
        {credit ? <p className="landing-footer-credit">{credit}</p> : null}
        <KarmaCredit className="landing-footer-owner" />
      </div>
    </footer>
  )
}
