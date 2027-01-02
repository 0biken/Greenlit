import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// Screenshot harness: every screen x width x theme, full page, into SHOTS_DIR.
// File names: <page>-<width>-<theme>.png
//
// Mock session (src/mocks/handlers.ts): signed in by default. Setting
// localStorage['greenlit.mock.signedOut'] = '1' makes the session endpoint report
// signed out (the sign-in page then stays put). Theme: localStorage['greenlit.theme'].

const OUT = path.resolve(process.env.SHOTS_DIR ?? 'e2e-shots')
mkdirSync(OUT, { recursive: true })

const WIDTHS = [375, 768, 1280] as const
const THEMES = ['light', 'dark'] as const

// A new account partway through guided setup.
const SETTING_UP = { org: { slug: 'acme-studio', name: 'Acme Studio' }, mfa: true }

type Screen = { name: string; url: string; signedOut?: boolean; staff?: boolean; setup?: object }

const SCREENS: Screen[] = [
  { name: 'landing', url: '/', signedOut: true },
  { name: 'sign-in', url: '/sign-in', signedOut: true },
  { name: 'inbox', url: '/inbox' },
  { name: 'projects', url: '/projects' },
  { name: 'project-home', url: '/HUBE' },
  { name: 'release', url: '/HUBE/releases/2.4.1' },
  { name: 'run', url: '/HUBE/runs/19' },
  { name: 'bug', url: '/HUBE/bugs/1042' },
  { name: 'settings', url: '/settings' },
  { name: 'settings-profile', url: '/settings/profile' },
  { name: 'settings-ai', url: '/settings/ai' },
  { name: 'settings-trash', url: '/settings/trash' },
  { name: 'two-step', url: '/two-step/setup' },
  { name: 'welcome', url: '/welcome', setup: {} },
  { name: 'setup-project', url: '/welcome/project', setup: SETTING_UP },
  { name: 'setup-team', url: '/welcome/team', setup: SETTING_UP },
  { name: 'beta', url: '/beta', signedOut: true },
  { name: 'privacy', url: '/privacy', signedOut: true },
  { name: 'terms', url: '/terms', signedOut: true },
  { name: 'security', url: '/security', signedOut: true },
  { name: 'cookies', url: '/cookies', signedOut: true },
  { name: 'sign-up', url: '/sign-up', signedOut: true },
  { name: 'reset-password', url: '/reset-password', signedOut: true },
  { name: 'sources', url: '/hube/sources' },
  { name: 'source', url: '/hube/sources/40000000-0000-4000-8000-000000000001' },
  { name: 'screens', url: '/hube/screens' },
  { name: 'screen-set', url: '/hube/screens/40000000-0000-4000-8000-000000000501' },
  { name: 'requirements', url: '/hube/requirements' },
  { name: 'requirement', url: '/hube/requirements/101' },
  { name: 'requirement-new', url: '/hube/requirements/new' },
  { name: 'plans', url: '/hube/plans' },
  { name: 'plan', url: '/hube/plans/3' },
  { name: 'plan-edit', url: '/hube/plans/3/edit' },
  { name: 'plan-diff', url: '/hube/plans/3/diff' },
  { name: 'plan-drafts', url: '/hube/plans/3/drafts' },
  { name: 'case', url: '/hube/cases/15' },
  { name: 'runs', url: '/hube/runs' },
  { name: 'bugs', url: '/hube/bugs' },
  { name: 'bug-new', url: '/hube/bugs/new' },
  { name: 'bug-report', url: '/hube/bugs/report' },
  { name: 'changes', url: '/hube/changes' },
  { name: 'releases', url: '/hube/releases' },
  { name: 'staff', url: '/staff', staff: true },
  { name: 'staff-orgs', url: '/staff/orgs', staff: true },
  { name: 'shared-report', url: '/shared/sample-token', signedOut: true },
]

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  // Mock handlers delay 280-500ms; let skeletons resolve, then let late renders land.
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), undefined, { timeout: 10_000 }).catch(() => {})
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
}

// Overlays on a phone, 375 px only, viewport-sized (a sheet is pinned to the screen, not the page).
type Overlay = { name: string; url: string; open: (page: Page) => Promise<void> }

const OVERLAYS: Overlay[] = [
  {
    name: 'account-sheet',
    url: '/inbox',
    open: async (page) => {
      await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Account', exact: true }).click()
    },
  },
  {
    // A shared Dialog (SnoozeDialog) rendered as a bottom sheet.
    name: 'dialog-sheet',
    url: '/inbox',
    open: async (page) => {
      await page.getByRole('button', { name: /^More for / }).first().click()
      await page.getByRole('menuitem', { name: 'Snooze…' }).click()
    },
  },
]

async function prepare(page: Page, theme: (typeof THEMES)[number], signedOut: boolean, label: string) {
  // Shots are taken with reduced motion on, on purpose: the list entrance (patterns.css,
  // .list-enter), menu pops, dialog scale and press scale are all off under it, so no row is
  // caught half-faded. The motion itself is checked in a browser, not by these shots.
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
  await page.addInitScript(
    ([t, out]) => {
      localStorage.setItem('greenlit.theme', t)
      if (out) localStorage.setItem('greenlit.mock.signedOut', '1')
      else localStorage.removeItem('greenlit.mock.signedOut')
    },
    [theme, signedOut] as const,
  )
  // A failing sample-data request means a mock handler is missing: say so.
  page.on('response', (r) => {
    if (/\/(api|_allauth|files)\//.test(r.url()) && r.status() >= 400 && !(signedOut && r.url().includes('/auth/session')))
      console.warn(`[${label}] ${r.status()} ${r.url()}`)
  })
}

for (const overlay of OVERLAYS) {
  for (const theme of THEMES) {
    test(`${overlay.name} 375 ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 })
      await prepare(page, theme, false, overlay.name)
      await page.goto(overlay.url)
      await settle(page)
      await overlay.open(page)
      const sheet = page.locator('[data-vaul-drawer]')
      await expect(sheet).toBeVisible()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: path.join(OUT, `${overlay.name}-375-${theme}.png`), animations: 'disabled' })
    })
  }
}

// Under reduced motion the landing page shows the still poster: no canvas, the three.js chunk is
// never fetched, and the readiness states sit side by side instead of pinning.
test('landing rests under reduced motion', async ({ page }) => {
  const sceneRequests: string[] = []
  page.on('request', (r) => {
    if (/heroScene|three/.test(r.url())) sceneRequests.push(r.url())
  })
  await prepare(page, 'light', true, 'landing')
  await page.goto('/')
  await settle(page)
  await expect(page.locator('.landing-poster')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.locator('.landing-ready-flat')).toBeVisible()
  expect(sceneRequests).toEqual([])
})

for (const screen of SCREENS) {
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      test(`${screen.name} ${width} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await prepare(page, theme, !!screen.signedOut, screen.name)
        if (screen.staff) await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
        if (screen.setup) {
          await page.addInitScript((state) => {
            localStorage.setItem('greenlit.mock.setup', state)
            localStorage.setItem('greenlit.setup', 'acme-studio')
          }, JSON.stringify(screen.setup))
        }
        await page.goto(screen.url)
        await settle(page)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await page.screenshot({ path: path.join(OUT, `${screen.name}-${width}-${theme}.png`), fullPage: true, animations: 'disabled' })
      })
    }
  }
}
