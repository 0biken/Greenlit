import { expect as baseExpect, test, type Locator } from '@playwright/test'

// Pages opened directly by address, not through the Inbox. Each page loads its own styles, so a
// rule that lives in another page's stylesheet only goes missing here.

// The dev server compiles each page the first time it is opened, which takes a while in CI.
const expect = baseExpect.configure({ timeout: 15_000 })

/** Where something is. It has no box for a moment if the page redraws it, so ask until it has. */
const box = async (locator: Locator) => {
  let found: Awaited<ReturnType<Locator['boundingBox']>> = null
  await expect.poll(async () => (found = await locator.boundingBox()), { message: 'not on screen' }).not.toBeNull()
  return found!
}

for (const route of ['/hube/bugs', '/hube/requirements']) {
  test(`filters are styled when ${route} is opened directly`, async ({ page }) => {
    await page.goto(route)
    const filter = page.locator('.filter').first()
    await expect(filter).toBeVisible()
    await expect(filter).toHaveCSS('display', 'flex')
    await expect(filter).toHaveCSS('padding-left', '12px')
  })
}

test('every record tag on the project page opens a page that exists', async ({ page }) => {
  await page.goto('/hube')
  await expect(page.locator('.activity-list')).toBeVisible()
  const hrefs = await page.locator('a.id-link').evaluateAll((els) => els.map((a) => a.getAttribute('href')))
  expect(hrefs.length).toBeGreaterThan(0)
  expect(hrefs.filter((h) => /\/(evidence|reports|records)\//.test(h ?? ''))).toEqual([])
  // The evidence is still named, just not as a link.
  await expect(page.locator('.activity-list span.id', { hasText: 'EV-' }).first()).toBeVisible()
})

const TITLES: [route: string, title: string][] = [
  ['/inbox', 'Inbox · Greenlit'],
  ['/hube/bugs/1042', 'BUG-1042 Payment times out on card checkout · Greenlit'],
  ['/privacy', 'Privacy Policy · Greenlit'],
  ['/staff/orgs', 'Organisations · Admin · Greenlit'],
]
for (const [route, title] of TITLES) {
  test(`${route} names itself in the browser tab`, async ({ page }) => {
    if (route.startsWith('/staff')) {
      await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
    }
    await page.goto(route)
    await expect(page).toHaveTitle(title)
  })
}

test('the tab title follows the page', async ({ page }) => {
  await page.goto('/inbox')
  await expect(page).toHaveTitle('Inbox · Greenlit')
  await page.getByRole('link', { name: 'Projects' }).first().click()
  await expect(page).toHaveTitle('Projects · Greenlit')
})

for (const route of ['/hube/nope/x', '/hube/bugs/999999']) {
  test(`a missing page has one main heading: ${route}`, async ({ page }) => {
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1, name: "This page isn't here." })).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
  })
}

test('settings headings sit clear of the lists under them', async ({ page }) => {
  await page.goto('/settings/members')
  await expect(page.locator('.settings-list').first()).toBeVisible()
  const gaps = await page.locator('.dash-h').evaluateAll((els) =>
    els
      .filter((el) => el.nextElementSibling)
      .map((el) => el.nextElementSibling!.getBoundingClientRect().top - el.getBoundingClientRect().bottom),
  )
  expect(gaps.length).toBeGreaterThan(0)
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(8)
})

test('the open settings tab is a pill', async ({ page }) => {
  await page.goto('/settings/members')
  const radius = await page
    .locator('.settings-tab')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))
  expect(radius).toBeGreaterThanOrEqual(16)
})

test('QA health is set apart from the counts above it', async ({ page }) => {
  await page.goto('/hube')
  const heading = page.getByRole('heading', { name: 'QA health' })
  await expect(heading).toBeVisible()
  const above = await box(page.locator('.counts').first())
  expect((await box(heading)).y - (above.y + above.height)).toBeGreaterThanOrEqual(24)
})

test('short words stay on one line on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/hube')
  await expect(page.locator('.open-age').first()).toBeVisible()
  const wrapped = await page.locator('.open-age, .release-strip-state .muted').evaluateAll((els) =>
    els
      .filter((el) => el.textContent && el.getBoundingClientRect().height > 1.7 * parseFloat(getComputedStyle(el).lineHeight))
      .map((el) => el.textContent),
  )
  expect(wrapped).toEqual([])
})

test('Inbox titles wrap to a second line instead of being cut', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/inbox')
  await expect(page.locator('.inbox-title').first()).toBeVisible()
  const cut = await page
    .locator('.inbox-title')
    .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent))
  expect(cut).toEqual([])
})

test('list rows use the whole width on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/hube/sources')
  const row = page.locator('.defect-row').first()
  await expect(row).toBeVisible()
  // The chip goes under the text instead of squeezing it into a column one word wide.
  expect((await box(row.locator('.defect-meta'))).width).toBeGreaterThan(180)
})

test('record titles are not cut off', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  for (const route of ['/hube/plans', '/hube/plans/3/edit', '/hube/runs/19']) {
    await page.goto(route)
    const titles = page.locator('.defect-title, .editor-case-title, .run-case-title')
    await expect(titles.first()).toBeVisible()
    const cut = await titles.evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2).map((el) => el.textContent),
    )
    expect(cut, route).toEqual([])
  }
})

test('the key on the chosen result can be read in dark theme', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('greenlit.theme', 'dark'))
  await page.goto('/hube/runs/19')
  const chosen = page.locator('.outcome-key[data-on]')
  await expect(chosen).toBeVisible()
  // The key takes the button's own text colour, which is set against its fill in both themes.
  const [button, key] = await chosen.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.querySelector('kbd')!).color])
  expect(key).toBe(button)
})

test('project home fits its cards on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/hube')
  const strip = page.locator('.release-strip')
  await expect(strip).toBeVisible()
  const outer = await box(strip)
  const button = await box(strip.locator('.btn'))
  expect(button.x + button.width).toBeLessThanOrEqual(outer.x + outer.width - 8)
  // Text runs on after the tag instead of being squeezed beside it.
  const text = page.locator('.recs .ledger-body').first()
  await expect(text).toBeVisible()
  expect((await box(text)).height).toBeLessThan(110)
})

test('role names keep clear of the card edge', async ({ page }) => {
  await page.goto('/settings/members')
  const roles = page.locator('.ledger-margin')
  await expect(roles.first()).toBeVisible()
  const gaps = await roles.evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return Math.round(range.getBoundingClientRect().left - el.getBoundingClientRect().left)
    }),
  )
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(8)
})

test('member controls stay inside the card on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/settings/members')
  const card = page.locator('.settings-list').first()
  const remove = card.getByRole('button', { name: /remove/i }).first()
  await expect(remove).toBeVisible()
  const outer = await box(card)
  const inner = await box(remove)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width)
})
