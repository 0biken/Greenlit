import { useEffect } from 'react'
import { AiDraftSection } from './AiDraftSection'
import { ChainSection } from './ChainSection'
import { HeroSection } from './HeroSection'
import { FinalCta, LandingFooter } from './LandingFooter'
import { LandingHeader } from './LandingHeader'
import { ReadinessSection } from './ReadinessSection'
import { ReportsSection } from './ReportsSection'
import { TrustSection } from './TrustSection'
import './landing.css'

const TITLE = 'Greenlit · Release QA with proof'
const DESCRIPTION =
  'Greenlit keeps requirements, test cases, runs, evidence and defects in one record, and ends every release with a named sign-off your client can read.'

// The public page at "/" for signed-out visitors (Gate renders it). Loaded on its own chunk;
// the three.js hero loads later still, and only when motion is allowed.
export default function Landing() {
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
