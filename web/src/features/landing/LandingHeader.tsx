import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Logo } from '../../design/Logo'
import { Glass } from './Glass'
import { ThemeToggle } from './ThemeToggle'

type Props = {
  sections: readonly { href: string; label: string }[]
  /** The page's one main action, shown at every width. */
  action: ReactNode
  /** Only the home page's own logo leads back to its top. */
  home?: boolean
}

// The floating glass bar of the public pages. Phones keep the logo, the theme and the action;
// signing in is in the footer there.
export function LandingHeader({ sections, action, home = false }: Props) {
  return (
    <header className="landing-header">
      <div className="landing-pill">
        <Glass />
        {home ? (
          <a href="#top" className="landing-home" aria-label="Greenlit, back to top">
            <Logo width={104} />
          </a>
        ) : (
          <Link to="/" className="landing-home" aria-label="Greenlit home">
            <Logo width={104} />
          </Link>
        )}
        <nav className="landing-nav" aria-label="Sections">
          {sections.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="landing-header-actions">
          <ThemeToggle />
          <Link to="/sign-in" className="btn btn-quiet btn-sm landing-header-sign-in">
            Sign in
          </Link>
          {action}
        </div>
      </div>
    </header>
  )
}
