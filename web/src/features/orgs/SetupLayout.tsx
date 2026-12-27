import type { ReactNode } from 'react'
import { KarmaCredit } from '../../design/KarmaCredit'
import { Logo } from '../../design/Logo'
import { PageTitle } from '../../design/PageTitle'
import { useSignOut } from '../auth/session'
import './setup.css'

export type SetupStep = 1 | 2 | 3 | 4
const STEPS: SetupStep[] = [1, 2, 3, 4]

/** One step of setup: the form on the left, what it makes on the right (wide screens only). */
export function SetupLayout({
  step,
  title,
  lead,
  preview,
  children,
}: {
  step: SetupStep
  title: string
  lead: ReactNode
  preview: ReactNode
  children: ReactNode
}) {
  const signOut = useSignOut()
  return (
    <div className="setup">
      <div className="setup-side">
        <header className="setup-head">
          <Logo width={104} />
          <button type="button" className="link-button" onClick={signOut}>
            Sign out
          </button>
        </header>
        <main className="setup-main">
          <p className="setup-count">Step {step} of 4</p>
          <div className="setup-bar" aria-hidden="true">
            {STEPS.map((s) => (
              <span key={s} data-done={s <= step || undefined} />
            ))}
          </div>
          <div className="setup-step" data-moved={step > 1 || undefined}>
            <PageTitle className="auth-title">{title}</PageTitle>
            <p className="auth-lead">{lead}</p>
            {children}
          </div>
        </main>
        <KarmaCredit />
      </div>
      {preview}
    </div>
  )
}
