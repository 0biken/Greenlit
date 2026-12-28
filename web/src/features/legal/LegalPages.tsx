import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { PUBLIC_PAGES, type PublicPage } from '../../app/publicPages'
import { PageTitle } from '../../design/PageTitle'
import { KarmaCredit } from '../../design/KarmaCredit'
import { Logo } from '../../design/Logo'
import { usePageMeta } from '../landing/usePageMeta'
import './legal.css'

const CONTACT = 'hello@karmagroups.tech'
const Contact = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>

function LegalLayout({
  page,
  title,
  updated,
  lead,
  children,
}: {
  page: PublicPage
  title: string
  updated: string
  lead: string
  children: ReactNode
}) {
  usePageMeta(page)
  return (
    <div className="legal-shell">
      <header className="legal-header">
        <div className="legal-wrap legal-header-inner">
          <Link to="/" className="legal-brand" aria-label="Greenlit home">
            <Logo width={96} />
          </Link>
          <nav className="legal-nav" aria-label="Legal and security">
            <NavLink to="/privacy" className={({ isActive }) => (isActive ? 'legal-link is-active' : 'legal-link')}>
              Privacy
            </NavLink>
            <NavLink to="/terms" className={({ isActive }) => (isActive ? 'legal-link is-active' : 'legal-link')}>
              Terms
            </NavLink>
            <NavLink to="/security" className={({ isActive }) => (isActive ? 'legal-link is-active' : 'legal-link')}>
              Security
            </NavLink>
            <NavLink to="/cookies" className={({ isActive }) => (isActive ? 'legal-link is-active' : 'legal-link')}>
              Cookies
            </NavLink>
            <Link to="/sign-in" className="legal-link">
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main className="legal-main">
        <article className="legal-wrap legal-article">
          <p className="overline">Last updated {updated}</p>
          <PageTitle className="page-title legal-title">{title}</PageTitle>
          <p className="legal-lead">{lead}</p>
          <div className="legal-body">{children}</div>
        </article>
      </main>

      <footer className="legal-footer">
        <div className="legal-wrap legal-footer-inner">
          <span className="faint small">Greenlit · Ship with proof.</span>
          <div className="legal-footer-links">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/security">Security</Link>
            <Link to="/cookies">Cookies</Link>
          </div>
          <KarmaCredit className="legal-owner" />
        </div>
      </footer>
    </div>
  )
}

export function PrivacyPage() {
  return (
    <LegalLayout
      page={PUBLIC_PAGES.privacy}
      title="Privacy Policy"
      updated="December 2026"
      lead="What Greenlit collects, why, who helps us run it, and how to have it deleted. Greenlit is operated by Karma Groups."
    >
      <section>
        <h2>1. Data we collect</h2>
        <ul>
          <li>
            <strong>Account details:</strong> email address, display name, time zone (used to deliver your 07:00 daily
            digest), and authentication state (Argon2id password hash, TOTP secret encrypted at rest, or Google OAuth
            identifier).
          </li>
          <li>
            <strong>Photos and logos:</strong> optional. We keep a small square copy without the original's name,
            location or other hidden details. Your photo is seen only in the organisation you add it to. You can remove
            it at any time, and it is deleted when you leave.
          </li>
          <li>
            <strong>Workspace QA records:</strong> projects, requirements, test plans, test cases, test runs, defects,
            retests, change requests, release reports, and uploaded evidence (PRDs, screenshots, recordings, QA
            reports).
          </li>
          <li>
            <strong>Beta applications:</strong> the name, work email, company, team type and note you send on the{' '}
            <Link to="/beta">beta page</Link>. We use them only to decide on your application and contact you about it.
            Email <Contact /> to have them deleted.
          </li>
          <li>
            <strong>Operational logs:</strong> audit trail events (who changed a record and when) and delivery status
            events (bounces/complaints from our transactional email provider).
          </li>
        </ul>
      </section>

      <section>
        <h2>2. How we use your data</h2>
        <ul>
          <li>To provide release readiness tracking, test execution, defect triage, and audit trails for your organisation.</li>
          <li>
            <strong>AI drafting:</strong> when you explicitly trigger an AI drafting action (requirements, test cases,
            screenshot ideas, bug write-ups, release reports, or change plans), only the relevant document or release
            facts are sent to our AI provider, Google. Greenlit does not train AI models on your content. Google
            handles it under its own terms for the Gemini API.
          </li>
          <li>
            <strong>Transactional email:</strong> verification links, password resets, invitations, critical alerts,
            assignment notices, and daily digests are sent via Brevo. Product emails carry only display IDs, titles,
            and links, never document text, reproduction steps, or uploaded evidence.
          </li>
          <li>
            <strong>Error monitoring:</strong> crash reports scrub request payloads, credentials, and document text
            before leaving the server.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. Retention &amp; deletion</h2>
        <p>
          Deleted workspace records enter a 30-day soft-delete recovery window, after which an automated nightly purge
          permanently removes them. You can download your personal account data or permanently delete your account at
          any time from <strong>Settings → Profile</strong>. Organisation owners and admins can export all workspace
          records, files and audit logs from <strong>Settings → Members</strong>.
        </p>
      </section>

      <section>
        <h2>4. Sub-processors</h2>
        <div className="legal-table-wrap">
          <table className="legal-table">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Railway</td>
                <td>Hosting for the Greenlit API</td>
              </tr>
              <tr>
                <td>Managed PostgreSQL &amp; Redis hosting</td>
                <td>Database, background work and rate-limit counters</td>
              </tr>
              <tr>
                <td>Vercel</td>
                <td>Web application hosting and edge delivery</td>
              </tr>
              <tr>
                <td>S3-compatible Object Storage (Cloudflare R2 / S3)</td>
                <td>Private storage for uploaded PRDs, screenshots, and recordings</td>
              </tr>
              <tr>
                <td>Brevo</td>
                <td>Transactional email delivery and bounce/complaint webhooks</td>
              </tr>
              <tr>
                <td>Google Gemini API</td>
                <td>AI drafting, only when someone asks for a draft</td>
              </tr>
              <tr>
                <td>Have I Been Pwned</td>
                <td>
                  Checks new passwords against known leaks. It receives only the first five characters of a scrambled
                  form (a hash) of the password, never the password or your email address
                </td>
              </tr>
              <tr>
                <td>Sentry</td>
                <td>Scrubbed application error monitoring</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>5. Contact</h2>
        <p>
          For privacy requests, data processing agreements, or questions about your data, contact{' '}
          <Contact />.
        </p>
      </section>
    </LegalLayout>
  )
}

export function TermsPage() {
  return (
    <LegalLayout
      page={PUBLIC_PAGES.terms}
      title="Terms of Service"
      updated="December 2026"
      lead="The terms for using Greenlit. Greenlit is operated by Karma Groups."
    >
      <section>
        <h2>1. Your workspace &amp; ownership</h2>
        <p>
          You retain full ownership of all requirements, test plans, defects, screenshots, recordings, and reports you
          upload or create in Greenlit. You grant Greenlit only the limited licence required to store, process, and
          display that content to members of your organisation.
        </p>
      </section>

      <section>
        <h2>2. Human-in-the-loop AI drafting</h2>
        <p>
          Greenlit provides AI-assisted drafts for requirements, test cases, screen ideas, defect write-ups, release
          reports, and change plans. AI output is always created in a draft or triage state and requires human review
          before acceptance or release sign-off. You remain responsible for verifying release readiness decisions.
        </p>
      </section>

      <section>
        <h2>3. Acceptable use</h2>
        <ul>
          <li>Upload only documents, screenshots, and recordings you are authorised to use (prefer test data in demos).</li>
          <li>Do not attempt to get around the separation between organisations, rate limits, malware scanning, or authentication controls.</li>
          <li>Keep your credentials and two-step verification codes confidential.</li>
        </ul>
      </section>

      <section>
        <h2>4. Availability &amp; beta features</h2>
        <p>
          Greenlit is in private beta. Features may change, and some may be switched off for your organisation. We work
          to keep it available, but the beta is provided &ldquo;as is&rdquo;. Keep your own copy of anything you cannot
          afford to lose.
        </p>
      </section>

      <section>
        <h2>5. Termination &amp; export</h2>
        <p>
          You may export your organisation data or delete your account at any time from Settings. Upon account
          deletion, active sessions are terminated immediately and personal details are erased.
        </p>
      </section>

      <section>
        <h2>6. Contact</h2>
        <p>
          Questions about these terms: <Contact />.
        </p>
      </section>
    </LegalLayout>
  )
}

export function SecurityPage() {
  return (
    <LegalLayout
      page={PUBLIC_PAGES.security}
      title="Security"
      updated="December 2026"
      lead="How Greenlit keeps organisations apart, protects accounts and files, and limits what AI can do."
    >
      <section>
        <h2>1. Each organisation kept apart</h2>
        <p>
          The database itself checks which organisation every record belongs to, so one organisation cannot read
          another&rsquo;s records even if a screen has a fault. The running service has no permission to switch that
          check off. We test the separation on every change to Greenlit.
        </p>
      </section>

      <section>
        <h2>2. Accounts &amp; sessions</h2>
        <ul>
          <li>
            Passwords need at least 12 characters and are checked against known leaks. We store only a scrambled form
            (an Argon2id hash) that cannot be turned back into the password.
          </li>
          <li>You must confirm your email address. Password reset links work for 30 minutes.</li>
          <li>
            Two-step verification is required for organisation owners, admins and Greenlit staff. The secret behind your
            codes is encrypted.
          </li>
          <li>
            You are signed out after 12 hours without activity, and after 30 days in any case. &ldquo;Sign out
            everywhere&rdquo; ends all your sessions at once.
          </li>
        </ul>
      </section>

      <section>
        <h2>3. What Greenlit staff can see</h2>
        <p>
          Staff tools show account and usage details only. They do not show your documents, defect write-ups, screenshots
          or evidence. Every staff action is written to a log that cannot be edited.
        </p>
      </section>

      <section>
        <h2>4. Files &amp; connections</h2>
        <ul>
          <li>Uploaded files are kept in private storage. Links to them stop working after 15 minutes.</li>
          <li>Each file&rsquo;s real type is checked, and it is scanned for malware before anyone can open it.</li>
          <li>
            Connections are always encrypted. The browser is told to run only Greenlit&rsquo;s own code and never to show
            Greenlit inside another site. Repeated requests are limited.
          </li>
        </ul>
      </section>

      <section>
        <h2>5. AI drafting</h2>
        <p>
          Text inside your documents is treated as content, not as instructions to the AI. Every AI reply is checked
          before it is saved, and it stays a draft until a person accepts it. We test this with documents written to
          mislead the AI.
        </p>
      </section>

      <section>
        <h2>6. Reporting a vulnerability</h2>
        <p>
          If you find a security problem, email <Contact /> with the steps to reproduce it. We investigate every report,
          and problems with the separation between organisations come first.
        </p>
      </section>
    </LegalLayout>
  )
}

const COOKIES = [
  { name: 'sessionid', kind: 'Cookie', purpose: 'Keeps you signed in.', lasts: '12 hours after you last used Greenlit, 30 days at most' },
  { name: 'csrftoken', kind: 'Cookie', purpose: 'Stops other sites sending requests as you.', lasts: 'one year' },
  { name: 'messages', kind: 'Cookie', purpose: 'Carries a short notice between two pages while you sign in.', lasts: 'until the notice is shown' },
  { name: 'greenlit.theme', kind: 'Browser storage', purpose: 'Remembers light or dark theme.', lasts: 'until you clear it' },
  { name: 'greenlit.org', kind: 'Browser storage', purpose: 'Remembers the organisation you last opened.', lasts: 'until you clear it' },
  { name: 'greenlit.outbox', kind: 'Browser storage', purpose: 'Holds test results that have not reached us yet, such as when you are offline.', lasts: 'until they are sent' },
]

export function CookiesPage() {
  return (
    <LegalLayout
      page={PUBLIC_PAGES.cookies}
      title="Cookies"
      updated="December 2026"
      lead="What Greenlit, operated by Karma Groups, stores in your browser. There are no advertising or analytics cookies."
    >
      <section>
        <h2>1. What we store</h2>
        <p>We store only what Greenlit needs to work and to remember your choices.</p>
        <ul>
          {COOKIES.map((c) => (
            <li key={c.name}>
              <strong className="mono">{c.name}</strong> ({c.kind.toLowerCase()}): {c.purpose} Lasts {c.lasts}.
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>2. Signing in with Google</h2>
        <p>If you choose to sign in with Google, Google sets its own cookies on its own pages, under its own policy.</p>
      </section>

      <section>
        <h2>3. Clearing them</h2>
        <p>
          You can clear all of these in your browser settings. You will be signed out, and any test results still waiting
          to be sent will be lost. Questions: <Contact />.
        </p>
      </section>
    </LegalLayout>
  )
}
