import { Link } from 'react-router'
import { AiDraftSection } from './AiDraftSection'
import { ChainSection } from './ChainSection'
import { HeroSection } from './HeroSection'
import { FinalCta, LandingFooter } from './LandingFooter'
import { LandingHeader } from './LandingHeader'
import { ReadinessSection } from './ReadinessSection'
import { ReportsSection } from './ReportsSection'
import { TrustSection } from './TrustSection'
import { PUBLIC_PAGES } from '../../app/publicPages'
import { usePageMeta } from './usePageMeta'
import './landing.css'

const SECTIONS = [
  { href: '#chain', label: 'How it works' },
  { href: '#readiness', label: 'Readiness' },
  { href: '#ai', label: 'AI drafts' },
  { href: '#reports', label: 'Reports' },
  { href: '#trust', label: 'Trust' },
]

// The public page at "/" for signed-out visitors (Gate renders it). Loaded on its own chunk;
// the three.js hero loads later still, and only when motion is allowed.
export default function Landing() {
  usePageMeta(PUBLIC_PAGES.landing)

  return (
    <div className="landing">
      <a className="landing-skip" href="#landing-main">
        Skip to content
      </a>
      <LandingHeader
        home
        sections={SECTIONS}
        action={
          <Link to="/beta" className="btn btn-primary btn-sm">
            <span>
              Apply<span className="landing-long"> for the beta</span>
            </span>
          </Link>
        }
      />
      <main id="landing-main">
        <HeroSection />
        <ChainSection />
        <ReadinessSection />
        <AiDraftSection />
        <ReportsSection />
        <TrustSection />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  )
}
