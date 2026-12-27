import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useTabIndicator } from '../../design/useTabIndicator'
import './projects.css'

// Inside a project, in the order work usually happens (UX navigation map).
// On desktop it sits under the page header; under 900 px the app shell shows it as the section
// strip under the top bar (one scrolling row), and the copy in the page is hidden.
export function ProjectNav({ projectKey }: { projectKey: string }) {
  const base = `/${projectKey.toLowerCase()}`
  const ref = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const onClickCapture = useTabIndicator(ref, `project:${base}`, pathname)

  // Keep the current section in view, and mark which edges have more to scroll to, so the
  // fade (projects.css) only ever sits over an edge with hidden items, never the current one.
  useEffect(() => {
    const nav = ref.current
    if (!nav) return
    const centre = () => {
      const active = nav.querySelector<HTMLElement>('a.active')
      if (!active || nav.scrollWidth <= nav.clientWidth) return
      const box = nav.getBoundingClientRect()
      const a = active.getBoundingClientRect()
      nav.scrollLeft += a.left - box.left - (box.width - a.width) / 2
    }
    const mark = () => {
      const max = nav.scrollWidth - nav.clientWidth
      nav.toggleAttribute('data-more-before', nav.scrollLeft > 1)
      nav.toggleAttribute('data-more-after', nav.scrollLeft < max - 1)
    }
    // Tab widths change when the web font arrives, so re-centre on resize until the person
    // touches the strip themselves; after that, only the edge marks update.
    let touched = false
    const touch = () => {
      touched = true
    }
    const refit = () => {
      if (!touched) centre()
      mark()
    }
    refit()
    nav.addEventListener('scroll', mark, { passive: true })
    nav.addEventListener('pointerdown', touch, { passive: true })
    nav.addEventListener('wheel', touch, { passive: true })
    nav.addEventListener('keydown', touch)
    const ro = new ResizeObserver(refit)
    ro.observe(nav)
    for (const link of nav.children) ro.observe(link)
    return () => {
      nav.removeEventListener('scroll', mark)
      nav.removeEventListener('pointerdown', touch)
      nav.removeEventListener('wheel', touch)
      nav.removeEventListener('keydown', touch)
      ro.disconnect()
    }
  }, [pathname])

  return (
    <nav
      ref={ref}
      className="project-nav tab-slide"
      aria-label={`${projectKey.toUpperCase()} sections`}
      onClickCapture={onClickCapture}
    >
      <NavLink to={base} end>
        Home
      </NavLink>
      <NavLink to={`${base}/sources`}>Sources</NavLink>
      <NavLink to={`${base}/screens`}>Screens</NavLink>
      <NavLink to={`${base}/requirements`}>Requirements</NavLink>
      {/* A test case is reached through its plan. */}
      <NavLink
        to={`${base}/plans`}
        className={({ isActive }) => (isActive || pathname.startsWith(`${base}/cases/`) ? 'active' : undefined)}
      >
        Plans
      </NavLink>
      <NavLink to={`${base}/runs`}>Runs</NavLink>
      <NavLink to={`${base}/bugs`}>Defects</NavLink>
      <NavLink to={`${base}/changes`}>Changes</NavLink>
      <NavLink to={`${base}/releases`}>Releases</NavLink>
    </nav>
  )
}
