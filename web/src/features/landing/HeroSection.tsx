import { Link } from 'react-router'
import { HeroObject } from './HeroObject'

export function HeroSection() {
  return (
    <section className="landing-hero" id="top" aria-labelledby="landing-title">
      <p className="landing-wordmark" aria-hidden="true">
        Greenlit
      </p>
      <div className="landing-wrap landing-hero-grid">
        <div className="landing-hero-words" data-enter>
          <p className="eyebrow">Release QA for teams and agencies</p>
          <h1 id="landing-title" className="landing-h1">
            Ship with <em>proof.</em>
          </h1>
          <p className="landing-lead">
            If it was found, it is filed. If it was fixed, it was retested. If it shipped, there is proof.
          </p>
          <p className="landing-hero-sub">
            Greenlit keeps requirements, test cases, runs, evidence and defects in one record, and ends every release
            with a named sign-off your client can read.
          </p>
          <div className="landing-actions">
            <Link to="/sign-up" className="btn btn-primary landing-btn">
              Get started
            </Link>
            <Link to="/sign-in" className="btn btn-secondary landing-btn">
              Sign in
            </Link>
          </div>
        </div>
        <div className="landing-hero-stage" data-enter>
          <HeroObject />
        </div>
      </div>
    </section>
  )
}
