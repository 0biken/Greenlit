import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Logo } from '../../design/Logo'

const NAV = [
  { href: '#chain', label: 'How it works' },
  { href: '#readiness', label: 'Readiness' },
  { href: '#ai', label: 'AI drafts' },
  { href: '#reports', label: 'Reports' },
  { href: '#trust', label: 'Trust' },
]

// The sticky pill header. A sentinel at the top of the page tells it when the page has moved;
// then the pill tightens and takes a solid surface and a hairline border.
export function LandingHeader() {
  const sentinel = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const el = sentinel.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <>
      <div ref={sentinel} className="landing-sentinel" aria-hidden="true" />
      <header className="landing-header" data-scrolled={scrolled || undefined}>
        <div className="landing-pill">
          <a href="#top" className="landing-home" aria-label="Greenlit, back to top">
            <Logo width={104} />
          </a>
          <nav className="landing-nav" aria-label="Sections">
            {NAV.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
          <div className="landing-header-actions">
            <Link to="/sign-in" className="btn btn-quiet btn-sm">
              Sign in
            </Link>
            <Link to="/beta" className="btn btn-primary btn-sm">
              Apply for the beta
            </Link>
          </div>
        </div>
      </header>
    </>
  )
}
