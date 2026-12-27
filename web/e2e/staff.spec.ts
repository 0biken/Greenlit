// The Admin Portal on a phone: every table becomes labelled rows, with nothing off to the side.
import { expect, test, type Page } from '@playwright/test'

const PAGES: [path: string, tabs?: string[]][] = [
  ['/staff'],
  ['/staff/orgs'],
  ['/staff/beta', ['Accepted 1']],
  ['/staff/ai'],
  ['/staff/jobs'],
  ['/staff/users'],
  ['/staff/audit', ['Access review', 'Deletions and exports']],
]

async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 812 })
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
  await page.goto(path)
  await expect(page.locator('.staff-table').first()).toBeVisible({ timeout: 30_000 })
}

/** Everything wrong with the tables on screen, in words. */
const tableProblems = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = []
    for (const wrap of document.querySelectorAll('.staff-table-wrap')) {
      if (wrap.scrollWidth > wrap.clientWidth + 1) found.push(`scrolls sideways: ${wrap.textContent?.slice(0, 40)}`)
    }
    for (const cell of document.querySelectorAll<HTMLElement>('.staff-table td')) {
      if (!cell.innerText.trim() && !cell.children.length) continue
      const label = getComputedStyle(cell, '::before').content
      if (label === 'none' || label === '""' || label === 'normal') found.push(`no label: ${cell.innerText.slice(0, 40)}`)
    }
    for (const target of document.querySelectorAll('.staff-table :is(button:not(.checkbox), a.btn, label)')) {
      const box = target.getBoundingClientRect()
      if (box.height < 43.5 || box.right > innerWidth) found.push(`hard to press: ${target.textContent}`)
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways')
    return found
  })

for (const [path, tabs = []] of PAGES) {
  test(`${path} reads as labelled rows on a phone`, async ({ page }) => {
    await open(page, path, 375)
    expect(await tableProblems(page)).toEqual([])
    for (const name of tabs) {
      await page.getByRole('tab', { name }).click()
      await expect(page.locator('.staff-table').first()).toBeVisible()
      expect(await tableProblems(page), name).toEqual([])
    }
  })
}

test('an organisation is chosen with the keyboard on the AI page', async ({ page }) => {
  await open(page, '/staff/ai', 1280)
  const choose = page.getByRole('button', { name: 'Karma Groups' })
  await choose.focus()
  await page.keyboard.press('Enter')
  await expect(choose).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('This month', { exact: true })).toBeVisible()
})

test('every retryable job can be selected on a phone', async ({ page }) => {
  await open(page, '/staff/jobs', 375)
  await page.getByLabel('Select all that can be retried').check()
  await expect(page.getByRole('button', { name: 'Retry selected (1)' })).toBeVisible()
})

test('feature switches are named, with their code beside them', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
  await page.goto('/staff/flags')
  await expect(page.getByLabel('Test cases')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('.staff-flag-item', { hasText: 'Test cases' })).toContainText('tc')
  for (const width of [375, 1000, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    const spills = await page.evaluate(
      () =>
        [...document.querySelectorAll('.staff-flag-item')].filter(
          (item) => item.querySelector('.staff-select')!.getBoundingClientRect().right > item.getBoundingClientRect().right - 8,
        ).length,
    )
    expect(spills, `${width}px`).toBe(0)
  }
})

test('the phone menu shows the section you are in', async ({ page }) => {
  await open(page, '/staff/audit', 375)
  await expect(page.locator('.staff-mobile-nav .is-active')).toBeInViewport({ ratio: 1 })
})
