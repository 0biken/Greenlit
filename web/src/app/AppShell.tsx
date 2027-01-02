import {
  Check,
  ChevronRight,
  ChevronsUpDown,
  FolderKanban,
  Inbox,
  Keyboard,
  LogOut,
  Monitor,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { useOrgIdentity } from '../api/queries'
import { Avatar } from '../design/Avatar'
import { Logo } from '../design/Logo'
import { Menu, MenuItem, MenuLabel, MenuSeparator, Sheet } from '../design/overlays'
import { useSignOut } from '../features/auth/session'
import { ProjectNav } from '../features/projects/ProjectNav'
import { CommandPalette } from './CommandPalette'
import { useOrg } from './Gate'
import { ROLE_WORD } from './roles'
import { useHotkeys } from './hotkeys'
import { ShortcutOverlay } from './ShortcutOverlay'
import { useTheme, type ThemePref } from './theme'
import './shell.css'

// App frame (design-system/components/sidebar-shell.md): a left sidebar on desktop. Under
// 900 px: a slim top bar (logo, and the section strip inside a project) and a bottom tab bar
// (Inbox, Projects, Jump, Account); Account opens a sheet with the sidebar's org and user menus.

const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const THEME_ICON: Record<ThemePref, LucideIcon> = { light: Sun, dark: Moon, system: Monitor }
const THEME_WORD: Record<ThemePref, string> = { light: 'Light', dark: 'Dark', system: 'System' }

// Project pages live at /:projectKey/*, so "Projects" stays lit inside any project.
function useWhere() {
  const { pathname } = useLocation()
  const first = /^\/([^/]+)/.exec(pathname)?.[1] ?? ''
  const top = first.toLowerCase()
  const inProject = !/^(inbox|settings)$/.test(top)
  const projectKey = first && !/^(inbox|settings|projects)$/.test(top) ? first : null
  return { inProject, projectKey, onSettings: top === 'settings' }
}

export function AppShell() {
  const navigate = useNavigate()
  const [help, setHelp] = useState(false)
  const [palette, setPalette] = useState(false)
  const [account, setAccount] = useState(false)
  const { pref, resolved, setTheme } = useTheme()
  const { projectKey } = useWhere()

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

  return (
    <div className={projectKey ? 'shell has-strip' : 'shell'}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <aside className="sidebar" aria-label="Main">
        <SidebarContent
          themePref={pref}
          onThemeChange={setTheme}
          onOpenPalette={() => setPalette(true)}
          onOpenHelp={() => setHelp(true)}
        />
      </aside>

      <header className="topbar">
        <div className="topbar-row">
          <Link to="/inbox" className="topbar-logo" aria-label="Greenlit, go to Inbox">
            <Logo width={84} />
          </Link>
        </div>
        {projectKey ? <ProjectNav projectKey={projectKey} /> : null}
      </header>

      <main id="main" className="page" tabIndex={-1}>
        <Outlet />
      </main>

      <TabBar
        accountOpen={account}
        onOpenPalette={() => setPalette(true)}
        onOpenAccount={() => setAccount(true)}
      />
      <AccountSheet
        open={account}
        onOpenChange={setAccount}
        themePref={pref}
        onThemeChange={setTheme}
        onOpenHelp={() => {
          setAccount(false)
          setHelp(true)
        }}
      />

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

// Phones and tablets: the four places you go, in thumb reach. Links are links (aria-current on
// the page you are on); Jump and Account open overlays, so they are buttons.
function TabBar({
  accountOpen,
  onOpenPalette,
  onOpenAccount,
}: {
  accountOpen: boolean
  onOpenPalette: () => void
  onOpenAccount: () => void
}) {
  const { inProject, onSettings } = useWhere()
  return (
    <nav className="tabbar" aria-label="Main">
      <NavLink to="/inbox" className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>
        {({ isActive }) => <TabFace icon={Inbox} label="Inbox" current={isActive} />}
      </NavLink>
      {/* inProject covers /projects itself; NavLink alone would not mark project pages current. */}
      <Link to="/projects" className={inProject ? 'tab active' : 'tab'} aria-current={inProject ? 'page' : undefined}>
        <TabFace icon={FolderKanban} label="Projects" current={inProject} />
      </Link>
      <button type="button" className="tab" onClick={onOpenPalette} aria-haspopup="dialog">
        <TabFace icon={Search} label="Jump" current={false} />
      </button>
      <button
        type="button"
        className={onSettings ? 'tab active' : 'tab'}
        onClick={onOpenAccount}
        aria-haspopup="dialog"
        aria-expanded={accountOpen}
      >
        <TabFace icon={UserRound} label="Account" current={onSettings} />
      </button>
    </nav>
  )
}

function TabFace({ icon: Icon, label, current }: { icon: LucideIcon; label: string; current: boolean }) {
  return (
    <>
      <span className="tab-icon" aria-hidden="true">
        <Icon size={22} strokeWidth={current ? 2.25 : 1.75} />
      </span>
      <span className="tab-label">{label}</span>
    </>
  )
}

function SidebarContent({
  themePref,
  onThemeChange,
  onOpenPalette,
  onOpenHelp,
}: {
  themePref: ThemePref
  onThemeChange: (next: ThemePref) => void
  onOpenPalette: () => void
  onOpenHelp: () => void
}) {
  const { inProject } = useWhere()
  return (
    <div className="sidebar-inner">
      <Link to="/inbox" className="sidebar-logo" aria-label="Greenlit, go to Inbox">
        <Logo width={96} />
      </Link>

      <OrgSwitcher />

      <button type="button" className="jump" onClick={onOpenPalette} aria-label="Jump to project or page (Ctrl+K)">
        <Search size={15} aria-hidden="true" />
        <span>Jump to…</span>
        <kbd>⌘K</kbd>
      </button>

      <nav className="side-nav" aria-label="Pages">
        {NAV.map(({ to, label, icon: Icon }) =>
          // NavLink only sets aria-current when its own path matches, so a project page marks
          // Projects as current by hand.
          to === '/projects' && inProject ? (
            <Link key={to} to={to} className="side-link active" aria-current="page">
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ) : (
            <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'side-link active' : 'side-link')}>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ),
        )}
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="side-link" onClick={onOpenHelp}>
          <Keyboard size={16} aria-hidden="true" />
          <span>Shortcuts</span>
          <kbd className="side-kbd">?</kbd>
        </button>
        <UserMenu themePref={themePref} onThemeChange={onThemeChange} />
      </div>
    </div>
  )
}

function OrgSwitcher() {
  const { me, membership, switchOrg } = useOrg()
  const identity = useOrgIdentity()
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
          <Avatar square name={membership.organisation.name} src={identity.data?.logo_url} />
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
          <span className="menu-item-text">{m.organisation.name}</span>
          <span className="menu-item-meta">
            {ROLE_WORD[m.role] ?? m.role}
          </span>
        </MenuItem>
      ))}
    </Menu>
  )
}

function UserMenu({ themePref, onThemeChange }: { themePref: ThemePref; onThemeChange: (next: ThemePref) => void }) {
  const { me } = useOrg()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const identity = useOrgIdentity()
  return (
    <Menu
      align="start"
      side="top"
      trigger={
        <button type="button" className="account" aria-label={`Account: ${me.name || me.email}`}>
          <Avatar name={me.name || me.email} src={identity.data?.photo_url} />
          <span className="account-text">
            <span className="account-name">{me.name || me.email}</span>
            {me.name ? <span className="account-email">{me.email}</span> : null}
          </span>
          <ChevronsUpDown size={15} aria-hidden="true" />
        </button>
      }
    >
      <MenuLabel>{me.email}</MenuLabel>
      <MenuItem onSelect={() => navigate('/settings')}>
        <Settings size={15} aria-hidden="true" />
        Settings
      </MenuItem>
      {me.is_staff ? (
        <MenuItem onSelect={() => navigate('/staff')}>
          <ShieldCheck size={15} aria-hidden="true" />
          Staff portal
        </MenuItem>
      ) : null}
      <MenuSeparator />
      <MenuLabel>Appearance</MenuLabel>
      {(['light', 'dark', 'system'] as const).map((mode) => {
        const Icon = THEME_ICON[mode]
        return (
          <MenuItem key={mode} onSelect={() => onThemeChange(mode)}>
            <Icon size={15} aria-hidden="true" />
            <span className="menu-item-text">{THEME_WORD[mode]}</span>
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

// The account sheet (under 900 px): the sidebar's organisation switcher and account menu as
// one calm list. Organisations are a plain list here, not a menu inside a sheet.
function AccountSheet({
  open,
  onOpenChange,
  themePref,
  onThemeChange,
  onOpenHelp,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  themePref: ThemePref
  onThemeChange: (next: ThemePref) => void
  onOpenHelp: () => void
}) {
  const { me, membership, switchOrg } = useOrg()
  const signOut = useSignOut()
  const identity = useOrgIdentity()
  const orgs = me.memberships.filter((m) => m.status === 'active')
  const current = membership.organisation.slug
  const close = () => onOpenChange(false)
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Account"
      description="Organisation, appearance and sign-out"
      className="account-sheet"
      hideHeading
    >
      <div className="acct-head">
        <Avatar size="lg" name={me.name || me.email} src={identity.data?.photo_url} />
        <span className="acct-who">
          <span className="acct-name">{me.name || me.email}</span>
          {me.name ? <span className="acct-email">{me.email}</span> : null}
        </span>
      </div>

      <section className="acct-section" aria-labelledby="acct-orgs">
        <h2 id="acct-orgs" className="acct-label">
          {orgs.length > 1 ? 'Organisations' : 'Organisation'}
        </h2>
        <ul className="acct-list">
          {orgs.map((m) => {
            const isCurrent = m.organisation.slug === current
            const body = (
              <>
                <span className="acct-row-text">
                  <span className="acct-row-title">{m.organisation.name}</span>
                  <span className="acct-row-meta">{ROLE_WORD[m.role] ?? m.role}</span>
                </span>
                {isCurrent && orgs.length > 1 ? <Check size={18} aria-hidden="true" className="acct-check" /> : null}
              </>
            )
            return (
              <li key={m.organisation.id}>
                {orgs.length > 1 ? (
                  <button
                    type="button"
                    className="acct-row"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => {
                      if (!isCurrent) switchOrg(m.organisation.slug)
                      close()
                    }}
                  >
                    {body}
                  </button>
                ) : (
                  <div className="acct-row acct-row-static">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <fieldset className="acct-section">
        <legend className="acct-label">Appearance</legend>
        <div className="seg-track">
          {(['light', 'dark', 'system'] as const).map((mode) => {
            const Icon = THEME_ICON[mode]
            return (
              <label key={mode} className="seg">
                <input
                  type="radio"
                  name="appearance"
                  value={mode}
                  checked={themePref === mode}
                  onChange={() => onThemeChange(mode)}
                />
                <span>
                  <Icon size={16} aria-hidden="true" />
                  {THEME_WORD[mode]}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <ul className="acct-list acct-section">
        <li>
          <Link to="/settings" className="acct-row" onClick={close}>
            <Settings size={18} aria-hidden="true" />
            <span className="acct-row-title">Settings</span>
            <ChevronRight size={18} aria-hidden="true" className="acct-chevron" />
          </Link>
        </li>
        {me.is_staff ? (
          <li>
            <Link to="/staff" className="acct-row" onClick={close}>
              <ShieldCheck size={18} aria-hidden="true" />
              <span className="acct-row-title">Staff portal</span>
              <ChevronRight size={18} aria-hidden="true" className="acct-chevron" />
            </Link>
          </li>
        ) : null}
        <li>
          <button type="button" className="acct-row" onClick={onOpenHelp}>
            <Keyboard size={18} aria-hidden="true" />
            <span className="acct-row-title">Shortcuts</span>
            <ChevronRight size={18} aria-hidden="true" className="acct-chevron" />
          </button>
        </li>
        <li>
          <button
            type="button"
            className="acct-row"
            onClick={() => {
              close()
              signOut()
            }}
          >
            <LogOut size={18} aria-hidden="true" />
            <span className="acct-row-title">Sign out</span>
          </button>
        </li>
      </ul>
    </Sheet>
  )
}
