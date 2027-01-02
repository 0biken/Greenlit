// Organisation logos and member photos: adding, replacing, removing, and what shows without one.
import { expect as baseExpect, test, type Page } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 15_000 })

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const picture = (name = 'me.png', buffer = PNG, mimeType = 'image/png') => ({ name, buffer, mimeType })

const photo = (page: Page) => page.getByRole('group', { name: 'Your photo' })
const logo = (page: Page) => page.getByRole('group', { name: 'Organisation logo' })
const account = (page: Page) => page.getByRole('button', { name: /^Account:/ })

/** Choose a picture the way a person does: the button opens the browser's file window. */
async function choose(page: Page, button: ReturnType<Page['getByRole']>, file = picture()) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button.press('Enter')])
  await chooser.setFiles(file)
}

test('someone adds, replaces and removes their photo with the keyboard', async ({ page }) => {
  await page.goto('/settings/profile')
  const mine = photo(page)
  await expect(account(page).locator('img')).toHaveCount(0)
  await expect(account(page).locator('.avatar')).toHaveText(/^[A-Z]{1,2}$/)

  await choose(page, mine.getByRole('button', { name: 'Add photo' }))
  await expect(mine.getByRole('status')).toHaveText('Photo saved.')
  await expect(mine.locator('img')).toBeVisible()
  await expect(account(page).locator('img')).toBeVisible()
  const first = await mine.locator('img').getAttribute('src')

  await choose(page, mine.getByRole('button', { name: 'Replace photo' }))
  await expect(mine.locator('img')).not.toHaveAttribute('src', first!)

  await mine.getByRole('button', { name: 'Remove photo' }).press('Enter')
  await expect(mine.getByRole('status')).toHaveText('Photo removed.')
  await expect(mine.locator('img')).toHaveCount(0)
  await expect(account(page).locator('img')).toHaveCount(0)
  // The button that was pressed has gone, so the keyboard moves to the one that is left.
  await expect(mine.getByRole('button', { name: 'Add photo' })).toBeFocused()
})

test('an owner adds the logo and it shows beside the organisation', async ({ page }) => {
  await page.goto('/settings/members')
  await choose(page, logo(page).getByRole('button', { name: 'Add logo' }))
  await expect(logo(page).getByRole('status')).toHaveText('Logo saved.')
  await expect(page.locator('.org-trigger img')).toBeVisible()
})

for (const [what, file, says] of [
  ['the wrong kind of file', picture('logo.svg', Buffer.from('<svg/>'), 'image/svg+xml'), 'Use a PNG, JPEG or WebP picture.'],
  ['a file over 5 MB', picture('big.png', Buffer.alloc(5 * 1024 * 1024 + 1)), 'This picture is over 5 MB. Choose a smaller one.'],
  // Named and typed as a picture, so only the server can tell.
  ['a renamed file', picture('fake.png', Buffer.from('%PDF-1.7')), 'Use a PNG, JPEG or WebP picture.'],
] as const) {
  test(`${what} is refused beside the button, and can be tried again`, async ({ page }) => {
    await page.goto('/settings/profile')
    const mine = photo(page)
    await choose(page, mine.getByRole('button', { name: 'Add photo' }), file)
    await expect(mine.getByRole('alert')).toHaveText(says)
    await expect(mine.locator('img')).toHaveCount(0)

    await choose(page, mine.getByRole('button', { name: 'Add photo' }))
    await expect(mine.getByRole('alert')).toHaveCount(0)
    await expect(mine.locator('img')).toBeVisible()
  })
}

for (const width of [375, 1280]) {
  test(`pictures sit beside their names and buttons keep their size at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/settings/members')
    const row = page.locator('.ledger-row', { hasText: 'Femi Adeyemi' })
    const face = (await row.locator('.avatar').boundingBox())!
    const name = (await row.locator('.settings-member-name').boundingBox())!
    expect(name.x - (face.x + face.width)).toBeLessThan(24)
    expect(name.x).toBeGreaterThan(face.x + face.width)

    await page.evaluate(() => {
      localStorage.setItem('greenlit.mock.setup', JSON.stringify({ org: { slug: 'acme', name: 'Acme' }, mfa: true }))
      localStorage.setItem('greenlit.setup', 'acme')
    })
    await page.goto('/welcome/team')
    await choose(page, logo(page).getByRole('button', { name: 'Add logo' }))
    const remove = (await logo(page).getByRole('button', { name: 'Remove logo' }).boundingBox())!
    expect(remove.width).toBeLessThan(150)
  })
}

test('a picture that will not load shows initials, never a broken image', async ({ page }) => {
  // Ngozi's link in the sample data has expired.
  await page.goto('/settings/members')
  const row = page.locator('.ledger-row', { hasText: 'Ngozi Eze' })
  await expect(row.locator('.avatar')).toHaveText('NE')
  await expect(row.locator('img')).toHaveCount(0)
})

test('the last step of setup offers a logo and a photo, and shows both in the picture', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'greenlit.mock.setup',
      JSON.stringify({ org: { slug: 'acme-studio', name: 'Acme Studio' }, mfa: true }),
    )
    localStorage.setItem('greenlit.setup', 'acme-studio')
  })
  await page.goto('/welcome/team')
  await expect(page.getByLabel('Email address 1')).toBeFocused()
  await choose(page, logo(page).getByRole('button', { name: 'Add logo' }))
  await choose(page, photo(page).getByRole('button', { name: 'Add photo' }))
  await expect(page.locator('.setup-window img')).toHaveCount(2)
  await expect(page.getByText('Step 4 of 4')).toBeVisible()
})
