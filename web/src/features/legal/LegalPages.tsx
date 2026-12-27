import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { PageTitle } from '../../design/PageTitle'
import { Logo } from '../../design/Logo'
import './legal.css'

function LegalLayout({
  title,
  updated,
  lead,
  children,
}: {
  title: string
  updated: string
  lead: string
  children: ReactNode
}) {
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
          </div>
        </div>
      </footer>
    </div>
  )
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      updated="December 2026"
      lead="How Greenlit collects, stores, processes, and deletes account and workspace data."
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
            <strong>Workspace QA records:</strong> projects, requirements, test plans, test cases, test runs, defects,
            retests, change requests, release reports, and uploaded evidence (PRDs, screenshots, recordings, QA
            reports).
          </li>
          <li>
            <strong>Beta applications:</strong> the name, work email, company, team type and note you send on the{' '}
            <Link to="/beta">beta page</Link>. We use them only to decide on your application and contact you about it.
            Email privacy@greenlit.app to have them deleted.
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
            facts are sent to our configured AI provider. Customer content is never used to train foundation models.
          </li>
          <li>
            <strong>Transactional email:</strong> verification links, password resets, invitations, critical alerts,
            assignment notices, and daily digests are sent via Brevo. Product emails carry only display IDs, titles,
            and links — never document text, reproduction steps, or uploaded evidence.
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
                <td>Render / Managed PostgreSQL &amp; Redis</td>
                <td>API hosting, background workers, database, and rate-limit cache</td>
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
                <td>On-demand AI drafting for QA workflows (no training on customer data)</td>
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
          <a href="mailto:privacy@greenlit.app">privacy@greenlit.app</a>.
        </p>
      </section>
    </LegalLayout>
  )
}

export function TermsPage() {
  return (
    <LegalLayout
      title="Terms of Service"
      updated="December 2026"
      lead="The terms governing your use of the Greenlit workspace and hosted release-readiness platform."
    >
      <section>
        <h2>1. Your workspace &amp; ownership</h2>
        <p>
          You retain full ownership of all requirements, test plans, defects, screenshots, recordings, and reports you
          upload or create in Greenlit. You grant Greenlit only the limited license required to store, process, and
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
          <li>Upload only documents, screenshots, and recordings you are authorized to use (prefer test data in demos).</li>
          <li>Do not attempt to bypass tenant isolation, rate limits, malware scanning, or authentication controls.</li>
          <li>Keep your credentials and two-step verification codes confidential.</li>
        </ul>
      </section>

      <section>
        <h2>4. Availability &amp; beta features</h2>
        <p>
          During private beta and hosted demos, features may evolve and specific modules are controlled via feature
          flags. We maintain daily encrypted backups and aim for high availability, but provide the beta service on an
          &ldquo;as-is&rdquo; basis.
        </p>
      </section>

      <section>
        <h2>5. Termination &amp; export</h2>
        <p>
          You may export your organisation data or delete your account at any time from Settings. Upon account
          deletion, active sessions are terminated immediately and personal details are erased.
        </p>
      </section>
    </LegalLayout>
  )
}

export function SecurityPage() {
  return (
    <LegalLayout
      title="Security"
      updated="December 2026"
      lead="How Greenlit isolates customer tenants, protects credentials and files, and hardens AI workflows."
    >
      <section>
        <h2>1. Database-enforced tenant isolation</h2>
        <p>
          Every tenant-owned table carries an <code>org_id</code> protected by PostgreSQL Row-Level Security (RLS).
          The running API and background workers connect exclusively as a restricted database role
          (<code>greenlit_app</code>, with <code>NOBYPASSRLS</code>), while schema migrations run separately under an
          isolated owner role. Our CI suite proves cross-tenant isolation on every pull request.
        </p>
      </section>

      <section>
        <h2>2. Authentication &amp; sessions</h2>
        <ul>
          <li>Passwords require at least 12 characters, are checked against breached-password lists, and are hashed with Argon2id.</li>
          <li>Mandatory email verification and 30-minute password recovery links.</li>
          <li>Two-step verification (TOTP + recovery codes) is enforced for organisation owners, admins, and Greenlit staff, with TOTP secrets encrypted at rest using Fernet keys.</li>
          <li>Cookies are <code>Secure</code>, <code>HttpOnly</code>, and <code>SameSite=Lax</code>, with 12-hour idle and 30-day absolute session limits plus one-click &ldquo;Sign out everywhere&rdquo;.</li>
        </ul>
      </section>

      <section>
        <h2>3. Operator access</h2>
        <p>
          Greenlit support and operations tools show metadata only. Operators never see customer documents, defect
          write-ups, screenshots, or evidence downloads, and every operator action is written to an append-only audit
          trail.
        </p>
      </section>

      <section>
        <h2>4. Files &amp; transport security</h2>
        <ul>
          <li>Uploaded files are stored in a private bucket and served only via short-lived (15-minute) signed URLs.</li>
          <li>Files are validated by detected content type and scanned before becoming available.</li>
          <li>Strict transport and browser security headers: HSTS preload, strict Content-Security-Policy, <code>X-Frame-Options: DENY</code>, <code>X-Content-Type-Options: nosniff</code>, and per-IP/user/org rate limits.</li>
        </ul>
      </section>

      <section>
        <h2>5. AI prompt-injection hardening</h2>
        <p>
          Untrusted document text is stripped of zero-width/format characters, markup-escaped, and isolated inside
          delimited prompt sections. Every AI reply is schema-validated before reaching the database, and CI runs a
          prompt-injection evaluation pack across hostile inputs.
        </p>
      </section>

      <section>
        <h2>6. Reporting a vulnerability</h2>
        <p>
          If you discover a security issue, please email{' '}
          <a href="mailto:security@greenlit.app">security@greenlit.app</a> with steps to reproduce. We investigate all
          reports promptly and never defer tenant-isolation issues.
        </p>
      </section>
    </LegalLayout>
  )
}
