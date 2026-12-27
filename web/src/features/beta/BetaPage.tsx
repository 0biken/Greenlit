import { Link } from 'react-router'
import { Logo } from '../../design/Logo'
import { LandingFooter } from '../landing/LandingFooter'
import { usePageMeta } from '../landing/usePageMeta'
import '../landing/landing.css'
import { BetaForm } from './BetaForm'
import './beta.css'
import { Photo } from './Photo'

const TITLE = 'Apply for the beta · Greenlit'
const DESCRIPTION =
  'Greenlit is opening a private beta for product teams that ship their own software. Bring a real release and run it from requirement to sign-off.'

// A real sequence, so it is numbered. No price, length or number of places: none is decided.
const STEPS = [
  { title: 'Apply', text: 'Tell us who you are and how you test a release today.' },
  { title: 'Get an invitation', text: 'If the beta fits your team, we email you an invitation.' },
  {
    title: 'Bring one release',
    text: 'Start from the PRD you already have. Greenlit drafts the requirements and you approve them. Then you test, retest and sign off.',
  },
]

// Everything a beta team gets, in the order a release goes through it. Only what the product does.
const FEATURES = [
  {
    stage: 'Plan the release',
    items: [
      ['Requirements from your PRD', 'Upload a PDF, DOCX or Markdown file, or paste the text. Greenlit drafts the requirements and you approve them.'],
      ['Test plans and cases', 'Write them or have them drafted, linked to requirements, with every approved version kept.'],
      ['Screens and user flows', 'Upload screenshots to get test ideas and flows, and turn them into cases.'],
      ['Change requests', 'When the scope changes, see what has to be planned and tested again.'],
      ['Past QA reports', 'Bring in an earlier report and review its defects before they count.'],
    ],
  },
  {
    stage: 'Test and fix',
    items: [
      ['Test runs', 'Record results from the keyboard. They are kept and sent later if the connection drops.'],
      ['Bug reports from a screenshot', 'Attach a screenshot or recording and get a written report to check.'],
      ['Defects and retests', 'A fix is not done until it is retested, with evidence.'],
      ['The QA Inbox', 'What still needs a test, a retest or a decision, with a daily email.'],
      ['Coverage', 'See which requirements have no test, and which tests are out of date.'],
    ],
  },
  {
    stage: 'Sign off',
    items: [
      ['Release readiness', 'What is blocking the release, and what to do next.'],
      ['Named sign-off', 'Who approved the release, when, and why, kept as it was.'],
      ['Reports you can share', 'A release report as a private link or a PDF.'],
    ],
  },
  {
    stage: 'For your team',
    items: [
      ['Roles and two-step verification', 'Each person can do what their role allows; owners and admins use a second step.'],
      ['Your data stays yours', 'Each organisation is kept apart, with an audit log, a full export and 30 days to undo a deletion.'],
      ['Search', 'Find any requirement, case, defect or release by name or number.'],
    ],
  },
]

// The public page at /beta. It borrows the landing page's canvas and type, and leads with
// photographs. They are stock: nothing here calls the people in them customers or staff.
export default function BetaPage() {
  usePageMeta(TITLE, DESCRIPTION)
  return (
    <div className="landing beta">
      <a className="landing-skip" href="#beta-main">
        Skip to content
      </a>
      <header className="landing-wrap beta-header">
        <Link to="/" className="beta-home" aria-label="Greenlit home">
          <Logo width={104} />
        </Link>
        <Link to="/sign-in" className="btn btn-quiet">
          Sign in
        </Link>
      </header>

      <main id="beta-main">
        <section className="landing-wrap beta-hero" aria-labelledby="beta-title">
          <div className="beta-hero-words" data-enter>
            <h1 id="beta-title" className="landing-h1 beta-h1">
              Bring your next release. Leave with proof.
            </h1>
            <div className="beta-hero-side">
              <p className="beta-lead">
                We are opening a private beta for product teams that ship their own software. Take one
                real release from requirement to a named sign-off.
              </p>
              <a href="#apply" className="btn btn-primary landing-btn">
                Apply for the beta
              </a>
            </div>
          </div>
          <Photo
            name="pairing"
            className="beta-photo beta-hero-photo"
            alt="A woman reaches for a laptop keyboard while a man beside her studies the code on screen."
            sizes="(max-width: 1200px) 100vw, 1136px"
            priority
          />
        </section>

        <section className="landing-section" aria-labelledby="beta-who">
          <div className="landing-wrap">
            <h2 id="beta-who" className="landing-h2 beta-h2">
              For product teams who answer for their own releases.
            </h2>
            <div className="beta-who">
              <div>
                <Photo
                  name="table"
                  className="beta-photo beta-who-photo"
                  alt="People with laptops around a meeting table, smiling as a colleague speaks."
                  sizes="(max-width: 1023px) 100vw, 660px"
                />
                <h3 className="landing-h3">Product managers</h3>
                <p className="landing-body">
                  See whether a release is ready, and what is blocking it, before you say yes to shipping.
                </p>
              </div>
              <div>
                <Photo
                  name="office"
                  className="beta-photo beta-who-photo"
                  alt="An open-plan office with rows of people working at computers."
                  sizes="(max-width: 1023px) 100vw, 450px"
                />
                <h3 className="landing-h3">Engineers and QA</h3>
                <p className="landing-body">
                  Fixes get closed before anyone retests them. The QA Inbox shows what still needs a test, a retest or a
                  decision.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section" aria-labelledby="beta-features">
          <div className="landing-wrap">
            <h2 id="beta-features" className="landing-h2 beta-h2">
              What you get in the beta.
            </h2>
            {FEATURES.map(({ stage, items }) => (
              <div key={stage} className="beta-stage">
                <h3 className="landing-h3">{stage}</h3>
                <ul className="beta-features">
                  {items.map(([title, text]) => (
                    <li key={title}>
                      <h4>{title}</h4>
                      <p className="landing-body">{text}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <a href="#apply" className="btn btn-primary landing-btn beta-features-cta">
              Apply for the beta
            </a>
          </div>
        </section>

        <section className="landing-section landing-band" aria-labelledby="beta-next">
          <div className="landing-wrap beta-next">
            <Photo
              name="devices"
              className="beta-photo beta-next-photo"
              alt="A laptop showing code beside a web page, with a smartphone and an older keypad phone next to it."
              sizes="(max-width: 1023px) 100vw, 500px"
            />
            <div>
              <h2 id="beta-next" className="landing-h2 beta-h2">
                How the beta works.
              </h2>
              <ol className="beta-steps">
                {STEPS.map((step, i) => (
                  <li key={step.title}>
                    <span className="beta-step-no" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="landing-h3">{step.title}</h3>
                      <p className="landing-body">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="landing-section" id="apply" aria-labelledby="beta-apply">
          <div className="landing-wrap beta-apply">
            <div>
              <h2 id="beta-apply" className="landing-h2 beta-h2">
                Apply for the beta.
              </h2>
              <p className="landing-lead">
                We use your answers only to decide on your application and to contact you about it. The{' '}
                <Link to="/privacy">privacy policy</Link> says how to have them deleted.
              </p>
            </div>
            <BetaForm />
          </div>
        </section>
      </main>
      <LandingFooter credit="Photographs by NESA by Makers, Mapbox, Musemind and X (@disruptxn) on Unsplash." />
    </div>
  )
}
