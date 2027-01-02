// Staff deciding on beta requests, against the sample data (three requests waiting).
import { expect, test, type Page } from '@playwright/test'

const REASON = 'Fits the design partner profile'

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
  await page.goto('/staff/beta')
  await expect(page.getByRole('heading', { level: 1, name: 'Beta requests' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('tab', { name: 'Waiting 3' })).toBeVisible()
}

const row = (page: Page, company: string) => page.getByRole('row').filter({ hasText: company })

test('accepting a request moves it to Accepted', async ({ page }) => {
  await open(page)
  await row(page, 'Agency Example').getByRole('button', { name: 'Accept' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Organisation name')).toHaveValue('Agency Example')
  // The invitation can only go to the address that applied, so it is shown, not editable.
  await expect(dialog.getByText('ada@agency.example')).toBeVisible()
  await expect(dialog.locator('input[type=email]')).toHaveCount(0)
  await expect(dialog.getByText("Kept permanently. Don't include names or email addresses.")).toBeVisible()

  await dialog.getByLabel(/^Reason/).fill(REASON)
  await dialog.getByRole('button', { name: 'Create and send invitation' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('status')).toHaveText(
    "Agency Example is set up and the invitation is on its way to ada@agency.example. If it doesn't arrive, send it again from Accepted.",
  )
  await expect(page.getByRole('tab', { name: 'Waiting 2' })).toBeVisible()

  await page.getByRole('tab', { name: 'Accepted 2' }).click()
  await expect(row(page, 'Agency Example')).toContainText('Waiting for owner')
  await row(page, 'Agency Example').getByRole('button', { name: 'Send again' }).click()
  await page.getByRole('dialog').getByLabel(/^Reason/).fill(REASON)
  await page.getByRole('dialog').getByRole('button', { name: 'Send again' }).click()
  await expect(page.getByRole('status')).toContainText('A new invitation is on its way to ada@agency.example.')
})

test('declining needs a reason and can be undone', async ({ page }) => {
  await open(page)
  await row(page, 'Agency Example').getByRole('button', { name: 'Decline' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^Reason/).fill('short')
  await dialog.getByRole('button', { name: 'Decline request' }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByLabel(/^Reason/).fill(REASON)
  await dialog.getByRole('button', { name: 'Decline request' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('tab', { name: 'Declined 1' }).click()
  await row(page, 'Agency Example').getByRole('button', { name: 'Move back to waiting' }).click()
  await page.getByRole('dialog').getByLabel(/^Reason/).fill(REASON)
  await page.getByRole('dialog').getByRole('button', { name: 'Move back to waiting' }).click()
  await expect(page.getByRole('tab', { name: 'Waiting 3' })).toBeVisible()
  await expect(page.getByText('No requests declined.')).toBeVisible()
})

test('a request someone else decided shows the error and refreshes', async ({ page }) => {
  await open(page)
  await row(page, 'Harbour Labs').getByRole('button', { name: 'Accept' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/^Reason/).fill(REASON)
  await dialog.getByRole('button', { name: 'Create and send invitation' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Someone has already decided on this request.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(row(page, 'Harbour Labs')).toHaveCount(0)
  await expect(page.getByRole('tab', { name: 'Declined 1' })).toBeVisible()
})

test('staff who cannot decide do not see the page or a link to it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('greenlit.mock.staff', '1')
    localStorage.setItem('greenlit.mock.staffRole', 'readonly')
  })
  await page.goto('/staff')
  await expect(page.getByText('Beta requests waiting')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('a[href="/staff/beta"]')).toHaveCount(0)
  await page.goto('/staff/beta')
  await expect(page.getByText("This page isn't here.")).toBeVisible({ timeout: 30_000 })
})

test('without an invitation there is no organisation to create, only a way to apply', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('greenlit.mock.inviteOnly', '1')
    localStorage.setItem('greenlit.mock.setup', '{}') // signed up, with no organisation
  })
  await page.goto('/welcome')
  await expect(page.getByRole('heading', { name: 'Greenlit is in private beta' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/open the link in your invitation email/)).toBeVisible()
  // Applying again is dropped as a repeat, so it must not look like the way to a new link.
  await expect(page.getByText(/applying again won't send one/)).toBeVisible()
  await expect(page.getByLabel('Organisation name')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Apply for the beta' })).toHaveAttribute('href', '/beta')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
})

test('an accepted request whose organisation is gone can be decided again', async ({ page }) => {
  await open(page)
  await page.getByRole('tab', { name: 'Accepted 1' }).click()
  await expect(row(page, 'Oldfield Studio')).toContainText('Organisation deleted')
  await row(page, 'Oldfield Studio').getByRole('button', { name: 'Move back to waiting' }).click()
  await page.getByRole('dialog').getByLabel(/^Reason/).fill(REASON)
  await page.getByRole('dialog').getByRole('button', { name: 'Move back to waiting' }).click()
  await expect(page.getByRole('tab', { name: 'Waiting 4' })).toBeVisible()
})

test('the Organisations page does not claim an owner invitation was delivered', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
  await page.goto('/staff/orgs')
  await page.getByRole('button', { name: 'Manage' }).first().click({ timeout: 30_000 })
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Owner email').fill('owner@agency.example')
  await dialog.locator('#owner-inv-reason').fill(REASON)
  await dialog.getByRole('button', { name: 'Send owner invitation' }).click()
  await expect(dialog.getByRole('status')).toContainText("If it doesn't arrive, send it again.")
})
