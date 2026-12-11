import * as RDialog from '@radix-ui/react-dialog'
import {
  Check,
  ChevronsUpDown,
  FolderKanban,
  Inbox,
  Keyboard,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { Logo } from '../design/Logo'
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../design/overlays'
import { useSignOut } from '../features/auth/session'
import { CommandPalette } from './CommandPalette'
import { useOrg } from './Gate'
import { ROLE_WORD } from './roles'
import { useHotkeys } from './hotkeys'
import { ShortcutOverlay } from './ShortcutOverlay'
import { useTheme, type ThemePref } from './theme'
import './shell.css'

// App frame (design-system/components/sidebar-shell.md): a left sidebar on desktop; under
// 900 px a slim top bar whose menu button opens the same sidebar as a drawer.

const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const THEME_ICON: Record<ThemePref, LucideIcon> = { light: Sun, dark: Moon, system: Monitor }

export function AppShell() {
  const navigate = useNavigate()
  const [help, setHelp] = useState(false)
  const [palette, setPalette] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const { pref, resolved, setTheme } = useTheme()

  useHotkeys({
    '?': () => setHelp(true),
    'g i': () => navigate('/inbox'),
    'g p': () => navigate('/projects'),
    'g s': () => navigate('/settings'),
  })

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((o) => !o)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Choosing a page in the drawer closes it (a no-op on desktop).
  const sidebar = (
    <SidebarContent
      onNavigate={() => setDrawer(false)}
      themePref={pref}
      onThemeChange={setTheme}
      onOpenPalette={() => {
        setDrawer(false)
        setPalette(true)
      }}
      onOpenHelp={() => {
        setDrawer(false)
        setHelp(true)
      }}
    />
  )

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Main">
        {sidebar}
      </aside>

      <header className="mobilebar">
        <RDialog.Root open={drawer} onOpenChange={setDrawer}>
          <RDialog.Trigger asChild>
            <button type="button" className="icon-btn" aria-label="Open navigation">
              <PanelLeft size={18} aria-hidden="true" />
            </button>
          </RDialog.Trigger>
          <RDialog.Portal>
            <RDialog.Overlay className="drawer-overlay" />
            <RDialog.Content className="drawer" aria-label="Navigation">
              <RDialog.Title className="sr-only">Navigation</RDialog.Title>
              <RDialog.Description className="sr-only">Pages, organisation and account</RDialog.Description>
              <RDialog.Close asChild>
                <button type="button" className="icon-btn drawer-close" aria-label="Close navigation">
                  <X size={18} aria-hidden="true" />
                </button>
              </RDialog.Close>
              {sidebar}
            </RDialog.Content>
          </RDialog.Portal>
        </RDialog.Root>
        <Link to="/inbox" className="mobilebar-logo" aria-label="Greenlit, go to Inbox">
          <Logo width={84} />
        </Link>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setPalette(true)}
          aria-label="Jump to project or page"
        >
          <Search size={18} aria-hidden="true" />
        </button>
      </header>

      <main id="main" className="page" tabIndex={-1}>
        <Outlet />
      </main>

      <ShortcutOverlay open={help} onOpenChange={setHelp} />
      <CommandPalette
        open={palette}
        onOpenChange={setPalette}
        onOpenShortcuts={() => setHelp(true)}
        onToggleTheme={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
      />
    </div>
  )
}

function SidebarContent({
  onNavigate,
  themePref,
  onThemeChange,
  onOpenPalette,
  onOpenHelp,
}: {
  onNavigate: () => void
  themePref: ThemePref
  onThemeChange: (next: ThemePref) => void
  onOpenPalette: () => void
  onOpenHelp: () => void
}) {
  // Project pages live at /:projectKey/*, so "Projects" stays lit inside any project.
  const { pathname } = useLocation()
  const inProject = !/^\/(inbox|settings)(\/|$)/.test(pathname)
  return (
    <div className="sidebar-inner">
      <Link to="/inbox" className="sidebar-logo" aria-label="Greenlit, go to Inbox" onClick={onNavigate}>
        <Logo width={96} />
      </Link>

      <OrgSwitcher />

      <button type="button" className="jump" onClick={onOpenPalette} aria-label="Jump to project or page (Ctrl+K)">
        <Search size={15} aria-hidden="true" />
        <span>Jump to…</span>
        <kbd>⌘K</kbd>
      </button>

      <nav className="side-nav" aria-label="Pages">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              isActive || (to === '/projects' && inProject) ? 'side-link active' : 'side-link'
            }
            {...(to === '/projects' && inProject ? { 'aria-current': 'page' as const } : {})}
            onClick={onNavigate}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="side-link" onClick={onOpenHelp}>
          <Keyboard size={16} aria-hidden="true" />
          <span>Shortcuts</span>
          <kbd className="side-kbd">?</kbd>
        </button>
        <UserMenu themePref={themePref} onThemeChange={onThemeChange} onNavigate={onNavigate} />
      </div>
    </div>
  )
}

function OrgSwitcher() {
  const { me, membership, switchOrg } = useOrg()
  const active = me.memberships.filter((m) => m.status === 'active')
  return (
    <Menu
      align="start"
      trigger={
        <button
          type="button"
          className="org-trigger"
          aria-label={`Organisation: ${membership.organisation.name}. Switch organisation`}
        >
          <span className="org-text">
            <span className="org-name">{membership.organisation.name}</span>
            <span className="org-role">{ROLE_WORD[membership.role] ?? membership.role}</span>
          </span>
          <ChevronsUpDown size={15} aria-hidden="true" />
        </button>
      }
    >
      <MenuLabel>Organisations</MenuLabel>
      {active.map((m) => (
        <MenuItem
          key={m.organisation.id}
          onSelect={() => m.organisation.slug !== membership.organisation.slug && switchOrg(m.organisation.slug)}
        >
          <span className="menu-check" aria-hidden="true">
            {m.organisation.slug === membership.organisation.slug ? <Check size={14} /> : null}
          </span>
          <span style={{ flex: 1 }}>{m.organisation.name}</span>
          <span className="faint" style={{ fontSize: 12.5 }}>
            {ROLE_WORD[m.role] ?? m.role}
          </span>
        </MenuItem>
      ))}
    </Menu>
  )
}

function UserMenu({
  themePref,
  onThemeChange,
  onNavigate,
}: {
  themePref: ThemePref
  onThemeChange: (next: ThemePref) => void
  onNavigate: () => void
}) {
  const { me } = useOrg()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const initials = (me.name || me.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
  return (
    <Menu
      align="start"
      side="top"
      trigger={
        <button type="button" className="account" aria-label={`Account: ${me.name || me.email}`}>
          <span className="avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="account-text">
            <span className="account-name">{me.name || me.email}</span>
            {me.name ? <span className="account-email">{me.email}</span> : null}
          </span>
          <ChevronsUpDown size={15} aria-hidden="true" />
        </button>
      }
    >
      <MenuLabel>{me.email}</MenuLabel>
      <MenuItem
        onSelect={() => {
          onNavigate()
          navigate('/settings')
        }}
      >
        <Settings size={15} aria-hidden="true" />
        Settings
      </MenuItem>
      <MenuSeparator />
      <MenuLabel>Appearance</MenuLabel>
      {(['light', 'dark', 'system'] as const).map((mode) => {
        const Icon = THEME_ICON[mode]
        return (
          <MenuItem key={mode} onSelect={() => onThemeChange(mode)}>
            <Icon size={15} aria-hidden="true" />
            <span style={{ flex: 1 }}>{mode[0]!.toUpperCase() + mode.slice(1)}</span>
            <span className="menu-check" aria-hidden="true">
              {themePref === mode ? <Check size={14} /> : null}
            </span>
          </MenuItem>
        )
      })}
      <MenuSeparator />
      <MenuItem onSelect={signOut}>
        <LogOut size={15} aria-hidden="true" />
        Sign out
      </MenuItem>
    </Menu>
  )
}
