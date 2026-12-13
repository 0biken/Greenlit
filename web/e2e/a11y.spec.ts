import { expect, test } from '@playwright/test'

// Automated WCAG 2.2 AA & 375 px mobile accessibility checks across core demo screens (M9-03).
const DEMO_ROUTES = [
  '/privacy',
  '/terms',
  '/security',
  '/sign-in',
  '/inbox',
  '/projects',
  '/hube',
  '/hube/bugs',
  '/hube/bugs/1042',
  '/hube/releases/2.4.1',
  '/settings/members',
  '/settings/profile',
]

for (const route of DEMO_ROUTES) {
  test(`a11y landmarks, labels, and mobile fit: ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // The sample data starts signed in, which would send /sign-in on to the Inbox mid-check.
    if (route === '/sign-in') {
      await page.addInitScript(() => localStorage.setItem('greenlit.mock.signedOut', '1'))
    }
    await page.goto(route)
    await page.waitForSelector('h1', { timeout: 15_000 })

    const report = await page.evaluate(() => {
      const h1Count = document.querySelectorAll('h1').length
      const hasMain = Boolean(document.querySelector('main'))
      const unlabeledButtons: string[] = []
      for (const btn of document.querySelectorAll('button')) {
        const style = window.getComputedStyle(btn)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        const label =
          btn.getAttribute('aria-label')?.trim() ||
          btn.getAttribute('aria-labelledby')?.trim() ||
          btn.textContent?.trim() ||
          ''
        if (!label) unlabeledButtons.push(btn.outerHTML.slice(0, 80))
      }
      const missingAlt: string[] = []
      for (const img of document.querySelectorAll('img')) {
        if (!img.hasAttribute('alt')) missingAlt.push(img.src)
      }
      return { h1Count, hasMain, unlabeledButtons, missingAlt }
    })

    expect(report.h1Count, `${route}: expected at least one <h1>`).toBeGreaterThanOrEqual(1)
    expect(report.hasMain, `${route}: expected a <main> landmark`).toBe(true)
    expect(report.unlabeledButtons, `${route}: unlabeled buttons`).toEqual([])
    expect(report.missingAlt, `${route}: images missing alt attribute`).toEqual([])

    // Verify no horizontal overflow on a 375 px mobile phone viewport.
    await page.setViewportSize({ width: 375, height: 812 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, `${route}: horizontal overflow at 375px`).toBeLessThanOrEqual(2)
    expect(new URL(page.url()).pathname, `${route}: redirected, so it was not checked`).toBe(route)
  })
}
