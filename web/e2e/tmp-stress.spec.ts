// TEMPORARY (task 5). Do not commit.
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { test, type Page } from '@playwright/test'

const OUT = path.resolve(process.env.STRESS_DIR ?? 'stress-shots')
mkdirSync(OUT, { recursive: true })
const MODE = process.env.STRESS_MODE ?? 'empty'
const THEMES = (process.env.STRESS_THEMES ?? 'light').split(',')
const WIDTHS = [375, 1280]

const EMPTY = [
  ['inbox', '/inbox'],
  ['inbox-snoozed', '/inbox?group=snoozed'],
  ['projects', '/projects'],
  ['project-home', '/HUBE'],
  ['defects', '/HUBE/bugs'],
  ['defects-filtered', '/HUBE/bugs?state=open'],
  ['runs', '/HUBE/runs'],
  ['run-nocases', '/HUBE/runs/19'],
  ['releases', '/HUBE/releases'],
  ['plans', '/HUBE/plans'],
  ['requirements', '/HUBE/requirements'],
  ['sources', '/HUBE/sources'],
  ['notfound', '/HUBE/nowhere/at/all'],
]
const WORST = [
  ['inbox', '/inbox'],
  ['projects', '/projects'],
  ['project-home', '/HUBE'],
  ['release', '/HUBE/releases/2.4.1'],
  ['releases', '/HUBE/releases'],
  ['defects', '/HUBE/bugs'],
  ['bug', '/HUBE/bugs/1042'],
  ['run', '/HUBE/runs/19'],
  ['runs', '/HUBE/runs'],
  ['settings', '/settings'],
]
const LIST = (process.env.STRESS_ONLY ?? '') ? (MODE === 'worst' ? WORST : EMPTY).filter(([n]) => process.env.STRESS_ONLY!.split(',').includes(n)) : MODE === 'worst' ? WORST : EMPTY

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), undefined, { timeout: 10_000 }).catch(() => {})
  await page.waitForTimeout(300)
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    for (const [name, url] of LIST) {
      test(`${MODE} ${name} ${width} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ colorScheme: theme as 'light' | 'dark', reducedMotion: 'reduce' })
        await page.addInitScript(
          ([t, m]) => {
            localStorage.setItem('greenlit.theme', t)
            localStorage.setItem('greenlit.stress', m)
            localStorage.removeItem('greenlit.mock.signedOut')
          },
          [theme, MODE] as const,
        )
        await page.goto(url)
        await settle(page)
        const overflow = await page.evaluate(() => {
          const w = document.documentElement.clientWidth
          const bad: string[] = []
          for (const el of Array.from(document.querySelectorAll('body *'))) {
            const r = el.getBoundingClientRect()
            if (r.width && r.right > w + 1 && getComputedStyle(el).position !== 'fixed') {
              bad.push(`${el.tagName.toLowerCase()}.${(el.className && typeof el.className === 'string' ? el.className : '').split(' ').join('.')} right=${Math.round(r.right)}`)
            }
          }
          return { scrollW: document.documentElement.scrollWidth, w, bad: bad.slice(0, 12) }
        })
        console.log(`OVERFLOW ${MODE} ${name} ${width} ${theme}: scrollW=${overflow.scrollW} w=${overflow.w} ${overflow.bad.join(' | ')}`)
        await page.screenshot({ path: path.join(OUT, `${MODE}-${name}-${width}-${theme}.png`), fullPage: true })
      })
    }
  }
}
