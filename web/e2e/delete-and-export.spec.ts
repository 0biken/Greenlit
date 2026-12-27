// Deleting a defect or a project, and preparing an export, on the sample data.
import { expect, test, type Page } from '@playwright/test'

/** The unsafe requests the page sends, seen from inside it: the mock worker answers them. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch
    const sent: string[] = []
    Object.assign(window, { sentRequests: sent })
    window.fetch = (input, init) => {
      if (init?.method && init.method !== 'GET') sent.push(`${init.method} ${input}`)
      return real(input, init)
    }
  })
}
const sent = (page: Page) => page.evaluate(() => (window as unknown as { sentRequests: string[] }).sentRequests)

test.beforeEach(({ page }) => watch(page))

test('a defect is deleted only after confirming, then the list is shown', async ({ page }) => {
  await page.goto('/hube/bugs/1042')
  await page.getByRole('button', { name: 'Delete' }).click({ timeout: 30_000 })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('30 days')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden() // it fades out before it goes
  expect(await sent(page)).toEqual([])

  await page.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Delete defect' }).click()
  await expect(page).toHaveURL(/\/hube\/bugs$/)
  expect(await sent(page)).toEqual(['DELETE /api/projects/HUBE/defects/BUG-1042/'])
})

test('a project is deleted only when its key is typed', async ({ page }) => {
  await page.goto('/settings/projects')
  await page.getByRole('button', { name: 'Delete project' }).click({ timeout: 30_000 })
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: 'Delete project' })
  const key = (await dialog.getByText(/^Type .* to confirm$/).innerText()).split(' ')[1]
  await dialog.getByRole('textbox').fill('WRONG')
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('textbox').fill(key.toLowerCase())
  await confirm.click()
  await expect(dialog).toBeHidden()
  expect(await sent(page)).toEqual([`DELETE /api/projects/${key}/`])
})

test('an export is prepared, then offered as a download', async ({ page }) => {
  await page.goto('/settings/members')
  await page.getByRole('button', { name: 'Prepare an export' }).click({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Preparing…' })).toBeDisabled()
  await expect(page.getByRole('link', { name: 'Download the export' })).toBeVisible({ timeout: 15_000 })
})
