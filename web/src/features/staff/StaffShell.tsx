import {
  Activity,
  ArrowLeft,
  Building2,
  Database,
  Cpu,
  FileSearch,
  Flag,
  LayoutDashboard,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { KarmaCredit } from '../../design/KarmaCredit'
import { Logo } from '../../design/Logo'
import { TitleSection } from '../../design/usePageTitle'
import { useStaff, type StaffArea } from './staffContext'
import { staffRoles } from './staffFormat'
import './staff.css'

const STAFF_NAV: { to: string; label: string; icon: LucideIcon; end?: boolean; needs?: StaffArea }[] = [
  { to: '/staff', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/staff/orgs', label: 'Organisations', icon: Building2 },
  { to: '/staff/beta', label: 'Beta requests', icon: UserPlus, needs: 'orgs' },
  { to: '/staff/ai', label: 'AI spend', icon: Cpu },
  { to: '/staff/flags', label: 'Features', icon: Flag },
  { to: '/staff/jobs', label: 'Jobs', icon: Activity },
  { to: '/staff/users', label: 'Users', icon: Users },
  { to: '/staff/audit', label: 'Audit log', icon: FileSearch },
]

export function StaffShell() {
  const { me, canMutate } = useStaff()
  const { pathname } = useLocation()
  const phoneNav = useRef<HTMLElement>(null)
  // The phone menu is wider than the screen: bring the current section into view, sideways only.
  useEffect(() => {
    const showCurrent = () => {
      const menu = phoneNav.current
      const current = menu?.querySelector<HTMLElement>('.is-active')
      if (!menu || !current) return
      menu.scrollLeft = current.offsetLeft - menu.offsetLeft - (menu.clientWidth - current.offsetWidth) / 2
    }
    showCurrent()
    // The web font makes the menu wider when it arrives.
    void document.fonts.ready.then(showCurrent)
  }, [pathname])
  const nav = STAFF_NAV.filter((item) => !item.needs || canMutate(item.needs))
  const roleLabel = staffRoles(me.staff_roles) || 'Staff'
  // Django's model admin is effectively superadmin-only: the ops, billing and readonly groups
  // carry no model permissions there (docs/staff-access.md).
  const showDjangoAdmin = me.staff_roles?.includes('superadmin') ?? false

  return (
    <div className="staff-shell">
      <a className="skip-link" href="#staff-main">
        Skip to content
      </a>

      <aside className="staff-sidebar" aria-label="Admin Portal">
        <div className="staff-sidebar-inner">
          <div className="staff-brand-row">
            <Link to="/staff" className="staff-logo-link" aria-label="Greenlit Admin Portal">
              <Logo width={86} />
            </Link>
            <span className="chip chip-draft">Admin Portal</span>
          </div>

          <div className="staff-operator-badge">
            <div className="staff-operator-email">{me.email}</div>
            <div className="caption">{roleLabel}</div>
          </div>

          <nav className="staff-nav" aria-label="Admin sections">
            {nav.map((item) => {
              const Icon = item.icon
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => (isActive ? 'staff-nav-link is-active' : 'staff-nav-link')}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              )
            })}
          </nav>

          <div className="staff-sidebar-foot">
            {showDjangoAdmin ? (
              // A server page, not a SPA route: a full navigation, not a router link.
              <a href="/admin/" className="staff-back-link">
                <Database size={15} aria-hidden="true" />
                <span>Django admin</span>
              </a>
            ) : null}
            <Link to="/inbox" className="staff-back-link">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>Back to workspace</span>
            </Link>
          </div>
        </div>
      </aside>

      <div className="staff-content-wrap">
        <header className="staff-mobile-bar">
          <div className="staff-mobile-top">
            <Link to="/staff" className="staff-logo-link">
              <Logo width={80} />
            </Link>
            <span className="chip chip-draft">Admin</span>
            <Link to="/inbox" className="btn btn-quiet btn-sm">
              App
            </Link>
          </div>
          <nav ref={phoneNav} className="staff-mobile-nav" aria-label="Admin sections">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'staff-pill is-active' : 'staff-pill')}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main id="staff-main" className="staff-main">
          <TitleSection value="Admin">
            <Outlet />
          </TitleSection>
          <KarmaCredit className="page-credit" />
        </main>
      </div>
    </div>
  )
}
