import { AiDraftSection } from './AiDraftSection'
import { ChainSection } from './ChainSection'
import { HeroSection } from './HeroSection'
import { FinalCta, LandingFooter } from './LandingFooter'
import { LandingHeader } from './LandingHeader'
import { ReadinessSection } from './ReadinessSection'
import { ReportsSection } from './ReportsSection'
import { TrustSection } from './TrustSection'
import { usePageMeta } from './usePageMeta'
import './landing.css'

const TITLE = 'Greenlit · Release QA with proof'
const DESCRIPTION =
  'Greenlit keeps your requirements, tests, evidence and bugs in one record. Every release ends with a named sign-off you can send to a client.'

// The public page at "/" for signed-out visitors (Gate renders it). Loaded on its own chunk;
// the three.js hero loads later still, and only when motion is allowed.
export default function Landing() {
  usePageMeta(TITLE, DESCRIPTION)

  return (
    <div className="landing">
      <a className="landing-skip" href="#landing-main">
        Skip to content
      </a>
      <LandingHeader />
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
