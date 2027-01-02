import { expect, test } from '@playwright/test'

// Automated WCAG 2.2 AA & 375 px mobile accessibility checks across core demo screens (M9-03).
const DEMO_ROUTES = [
  '/beta',
  '/privacy',
  '/terms',
  '/security',
  '/cookies',
  '/sign-in',
  '/inbox',
  '/projects',
  '/hube',
  '/hube/bugs',
  '/hube/bugs/1042',
  '/hube/releases/2.4.1',
  '/',
  '/sign-up',
  '/reset-password',
  '/two-step/setup',
  '/welcome',
  '/welcome/project',
  '/welcome/team',
  '/shared/sample-token',
  '/hube/sources',
  '/hube/sources/40000000-0000-4000-8000-000000000001',
  '/hube/sources/40000000-0000-4000-8000-000000000003',
  '/hube/screens',
  '/hube/screens/40000000-0000-4000-8000-000000000501',
  '/hube/screens/40000000-0000-4000-8000-000000000502',
  '/hube/requirements',
  '/hube/requirements/new',
  '/hube/requirements/101',
  '/hube/plans',
  '/hube/plans/3',
  '/hube/plans/3/edit',
  '/hube/plans/3/diff',
  '/hube/plans/3/drafts',
  '/hube/cases/15',
  '/hube/runs',
  '/hube/runs/19',
  '/hube/bugs/new',
  '/hube/bugs/report',
  '/hube/changes',
  '/hube/releases',
  '/settings/ai',
  '/settings/export',
  '/settings/members',
  '/settings/projects',
  '/settings/trash',
  '/settings/profile',
  '/staff',
  '/staff/orgs',
  '/staff/beta',
]

// Guided setup is only for a new account, partway through.
const SETTING_UP = { org: { slug: 'acme-studio', name: 'Acme Studio' }, mfa: true }

const SIGNED_OUT = new Set(['/', '/sign-in', '/sign-up', '/reset-password'])

for (const route of DEMO_ROUTES) {
  test(`a11y landmarks, labels, and mobile fit: ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    // The sample data starts signed in, which would send these on to the Inbox mid-check.
    if (SIGNED_OUT.has(route)) {
      await page.addInitScript(() => localStorage.setItem('greenlit.mock.signedOut', '1'))
    }
    if (route.startsWith('/staff')) {
      await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
    }
    if (route.startsWith('/welcome')) {
      await page.addInitScript((state) => {
        localStorage.setItem('greenlit.mock.setup', state)
        localStorage.setItem('greenlit.setup', 'acme-studio')
      }, JSON.stringify(route === '/welcome' ? {} : SETTING_UP))
    }
    // Without this, a page with no sample data passes on the strength of its error message.
    const broken: string[] = []
    page.on('response', (r) => {
      if (r.status() >= 500) broken.push(`${r.status()} ${new URL(r.url()).pathname}`)
    })
    await page.goto(route)
    await page.waitForSelector('h1', { timeout: 15_000 })
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 })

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
          btn.labels?.[0]?.textContent?.trim() || // our checkbox is a button named by its <label>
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

    expect(broken, `${route}: requests with no sample data`).toEqual([])

    // Verify no horizontal overflow on a 375 px mobile phone viewport.
    await page.setViewportSize({ width: 375, height: 812 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, `${route}: horizontal overflow at 375px`).toBeLessThanOrEqual(2)
    expect(new URL(page.url()).pathname, `${route}: redirected, so it was not checked`).toBe(route)
  })
}

const STAFF_ROUTES = [
  '/staff',
  '/staff/orgs',
  '/staff/beta',
  '/staff/ai',
  '/staff/flags',
  '/staff/jobs',
  '/staff/users',
  '/staff/audit',
]

test('non-staff user visiting /staff sees 404 NotFound', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/staff')
  await expect(page.getByText("This page isn't here.")).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Platform overview')).toHaveCount(0)
})

for (const route of STAFF_ROUTES) {
  test(`staff a11y landmarks, labels, touch targets, and mobile fit: ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
    await page.goto(route)
    await page.waitForSelector('h1', { timeout: 15_000 })
    await page.waitForTimeout(350)

    const report = await page.evaluate(() => {
      const h1Count = document.querySelectorAll('h1').length
      const hasMain = Boolean(document.querySelector('main#staff-main'))
      const unlabeledButtons: string[] = []
      const smallTargets: string[] = []
      for (const btn of document.querySelectorAll<HTMLElement>('.staff-main button, .staff-main a.btn')) {
        const style = window.getComputedStyle(btn)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        const label =
          btn.getAttribute('aria-label')?.trim() ||
          btn.getAttribute('aria-labelledby')?.trim() ||
          btn.textContent?.trim() ||
          (btn as HTMLButtonElement).labels?.[0]?.textContent?.trim() ||
          ''
        if (!label) unlabeledButtons.push(btn.outerHTML.slice(0, 80))
        // A checkbox is drawn small; its touch area is widened in CSS.
        if (btn.getAttribute('role') === 'checkbox') continue
        const rect = btn.getBoundingClientRect()
        if (rect.height > 0 && rect.height < 44) {
          smallTargets.push(`${label || btn.tagName}:${Math.round(rect.height)}px`)
        }
      }
      const unlabeledInputs: string[] = []
      for (const el of document.querySelectorAll('.staff-main input:not([aria-hidden]), .staff-main select:not([aria-hidden]), .staff-main textarea')) {
        const style = window.getComputedStyle(el)
        if (style.display === 'none' || style.visibility === 'hidden') continue
        const id = el.getAttribute('id')
        const hasForLabel = id ? Boolean(document.querySelector(`label[for="${id}"]`)) : false
        const hasParentLabel = Boolean(el.closest('label'))
        const hasAria = Boolean(el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby')?.trim())
        if (!hasForLabel && !hasParentLabel && !hasAria) {
          unlabeledInputs.push(el.outerHTML.slice(0, 80))
        }
      }
      return { h1Count, hasMain, unlabeledButtons, smallTargets, unlabeledInputs }
    })

    expect(report.h1Count, `${route}: expected >= 1 <h1>`).toBeGreaterThanOrEqual(1)
    expect(report.hasMain, `${route}: expected <main id="staff-main">`).toBe(true)
    expect(report.unlabeledButtons, `${route}: unlabeled buttons`).toEqual([])
    expect(report.unlabeledInputs, `${route}: unlabeled form controls`).toEqual([])
    expect(report.smallTargets, `${route}: interactive buttons < 44px`).toEqual([])

    // Keyboard focus check
    await page.keyboard.press('Tab')
    const focused = await page.evaluate(() => document.activeElement?.tagName ?? '')
    expect(focused).not.toBe('BODY')

    await page.setViewportSize({ width: 375, height: 812 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, `${route}: horizontal overflow at 375px`).toBeLessThanOrEqual(2)
    expect(new URL(page.url()).pathname, `${route}: redirected`).toBe(route)
  })
}
