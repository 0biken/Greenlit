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

type Screen = { name: string; url: string; signedOut?: boolean }

const SCREENS: Screen[] = [
  // LANDING: a later task adds the landing page here, e.g.
  // { name: 'landing', url: '/', signedOut: true },
  { name: 'sign-in', url: '/sign-in', signedOut: true },
  { name: 'inbox', url: '/inbox' },
  { name: 'projects', url: '/projects' },
  { name: 'project-home', url: '/HUBE' },
  { name: 'release', url: '/HUBE/releases/2.4.1' },
  { name: 'run', url: '/HUBE/runs/19' },
  { name: 'bug', url: '/HUBE/bugs/1042' },
  { name: 'settings', url: '/settings' },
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

for (const screen of SCREENS) {
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
      test(`${screen.name} ${width} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
        await page.addInitScript(
          ([t, out]) => {
            localStorage.setItem('greenlit.theme', t)
            if (out) localStorage.setItem('greenlit.mock.signedOut', '1')
            else localStorage.removeItem('greenlit.mock.signedOut')
          },
          [theme, !!screen.signedOut] as const,
        )
        // A failing sample-data request means a mock handler is missing: say so.
        page.on('response', (r) => {
          if (/\/(api|_allauth|files)\//.test(r.url()) && r.status() >= 400 && !(screen.signedOut && r.url().includes('/auth/session')))
            console.warn(`[${screen.name}] ${r.status()} ${r.url()}`)
        })
        await page.goto(screen.url)
        await settle(page)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await page.screenshot({ path: path.join(OUT, `${screen.name}-${width}-${theme}.png`), fullPage: true, animations: 'disabled' })
      })
    }
  }
}
