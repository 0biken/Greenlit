import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { PUBLIC_PAGES } from '../../app/publicPages'
import { Logo } from '../../design/Logo'
import { useMediaQuery } from '../../design/useMediaQuery'
import { HeroObject } from '../landing/HeroObject'
import { LandingFooter } from '../landing/LandingFooter'
import { usePageMeta } from '../landing/usePageMeta'
import { useReveal } from '../landing/useReveal'
import '../landing/landing.css'
import { BetaForm } from './BetaForm'
import './beta.css'
import { Photo } from './Photo'
import { Screen } from './Screen'
import { StackStill } from './StackStill'
import { ANSWER, APPLY, COST, HERO, HONEST, SHIFT, TEAMS, TOOLS } from './story'
import { TodaySection } from './TodaySection'

function Source({ text, href }: { text: string; href: string }) {
  return (
    <p className="beta-source">
      Source:{' '}
      <a href={href} target="_blank" rel="noreferrer">
        {text}
      </a>
    </p>
  )
}

// The public page at /beta, told as one story: the problem, how it is handled today, what that
// costs, then Greenlit, its limits and the invitation. The words live in story.ts.
export default function BetaPage() {
  usePageMeta(PUBLIC_PAGES.beta)
  const wide = useMediaQuery('(min-width: 1024px)')
  const heroAction = useRef<HTMLAnchorElement>(null)
  const [pastHero, setPastHero] = useState(false)
  // One 3D scene at a time: the hero's is put away when the pinned one is close.
  const [storyNear, setStoryNear] = useState(false)
  const [closing, closed] = useReveal<HTMLDivElement>('0px 0px -35% 0px')

  useEffect(() => {
    const el = heroAction.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([entry]) => setPastHero(!entry.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div className="landing beta">
      <a className="landing-skip" href="#beta-main">
        Skip to content
      </a>
      <header className="beta-header" data-past={pastHero || undefined}>
        <div className="landing-wrap beta-header-row">
          <Link to="/" className="beta-home" aria-label="Greenlit home">
            <Logo width={104} />
          </Link>
          <div className="beta-header-actions">
            <a href="#apply" className="btn btn-primary beta-header-apply">
              Apply for the beta
            </a>
            <Link to="/sign-in" className="btn btn-quiet">
              Sign in
            </Link>
          </div>
        </div>
      </header>

      <main id="beta-main">
        <section className="landing-wrap beta-hero" aria-labelledby="beta-title">
          <div data-enter>
            <h1 id="beta-title" className="landing-h1 beta-h1">
              {HERO.title}
            </h1>
            <p className="beta-lead">{HERO.lead}</p>
            <a href="#apply" ref={heroAction} className="btn btn-primary landing-btn">
              Apply for the beta
            </a>
            <p className="beta-status">{HERO.status}</p>
          </div>
          <div className="landing-hero-stage" data-enter>
            <HeroObject still={!wide || storyNear} />
          </div>
        </section>

        <section className="landing-section landing-band" aria-labelledby="beta-shift">
          <div className="landing-wrap">
            <h2 id="beta-shift" className="landing-h2 beta-h2 beta-h2-wide">
              {SHIFT.title}
            </h2>
            <dl className="beta-bars">
              {SHIFT.bars.map(({ value, text }) => (
                <div key={value} className="beta-bar">
                  <dt>{value}%</dt>
                  <dd>
                    <span className="beta-bar-track" aria-hidden="true">
                      <span style={{ width: `${value}%` }} />
                    </span>
                    {text}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="beta-close">{SHIFT.close}</p>
            <Source {...SHIFT.source} />
          </div>
        </section>

        <TodaySection onNear={setStoryNear} />

        <section className="landing-section landing-band" aria-labelledby="beta-cost">
          <div className="landing-wrap">
            <h2 id="beta-cost" className="landing-h2 beta-h2 beta-h2-wide">
              {COST.title}
            </h2>
            <ol className="beta-timeline">
              {COST.planned.map((step) => (
                <li key={step}>{step}</li>
              ))}
              {COST.unplanned.map((step) => (
                <li key={step} data-unplanned>
                  {step}
                </li>
              ))}
            </ol>
            <p className="beta-close">{COST.close}</p>
            <p className="beta-figure">
              <strong>{COST.figure.value}%</strong> {COST.figure.text}
            </p>
            <Source {...COST.source} />
          </div>
        </section>

        <section className="landing-section" aria-labelledby="beta-teams">
          <div className="landing-wrap">
            <h2 id="beta-teams" className="landing-h2 beta-h2 beta-h2-wide">
              {TEAMS.title}
            </h2>
            <div className="beta-teams">
              {TEAMS.people.map(({ photo, name, text, alt }) => (
                <div key={photo}>
                  <Photo
                    name={photo}
                    alt={alt}
                    className="beta-photo"
                    sizes={photo === 'pairing' ? '(max-width: 1200px) 100vw, 1136px' : '(max-width: 639.98px) 100vw, 560px'}
                  />
                  <h3 className="landing-h3">{name}</h3>
                  <p className="landing-body">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-band" aria-labelledby="beta-answer">
          <div className="landing-wrap">
            <div className="beta-answer-head" ref={closing}>
              <h2 id="beta-answer" className="landing-h2 beta-h2">
                {ANSWER.title}
              </h2>
              <StackStill apart={!closed} signed={closed} />
            </div>
            {ANSWER.points.map(({ screen, title, text, alt }) => (
              <div key={screen} className="beta-point">
                <div>
                  <h3 className="landing-h3">{title}</h3>
                  <p className="landing-body">{text}</p>
                </div>
                <Screen name={screen} alt={alt} />
              </div>
            ))}
          </div>
        </section>

        <section className="landing-section" aria-labelledby="beta-tools">
          <div className="landing-wrap beta-split">
            <h2 id="beta-tools" className="landing-h2 beta-h2">
              {TOOLS.title}
            </h2>
            <dl className="beta-tools">
              {TOOLS.rows.map(({ name, text }) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="landing-section landing-band" aria-labelledby="beta-honest">
          <div className="landing-wrap">
            <h2 id="beta-honest" className="landing-h2 beta-h2 beta-h2-wide">
              {HONEST.title}
            </h2>
            <div className="beta-honest">
              {HONEST.lists.map(({ title, items }) => (
                <div key={title}>
                  <h3 className="landing-h3">{title}</h3>
                  <ul>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section" id="apply" aria-labelledby="beta-apply">
          <div className="landing-wrap beta-split">
            <div>
              <h2 id="beta-apply" className="landing-h2 beta-h2">
                {APPLY.title}
              </h2>
              <p className="landing-lead">{APPLY.lead}</p>
              <p className="landing-body beta-privacy">
                We use your answers only to decide on your application and to contact you about it. The{' '}
                <Link to="/privacy">privacy policy</Link> says how to have them deleted.
              </p>
            </div>
            <BetaForm />
          </div>
        </section>
      </main>
      <LandingFooter credit="Photographs by NESA by Makers, Mapbox and Musemind on Unsplash." />
    </div>
  )
}
