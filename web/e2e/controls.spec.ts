// Our own dropdown and checkbox (design/Select.tsx, design/Checkbox.tsx), where they are hardest
// to get right: inside dialogs, on a phone's bottom sheet, and read back by a form.
import { expect as baseExpect, test } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 15_000 })

for (const [device, width] of [['a desktop dialog', 1200], ['a phone sheet', 375]] as const) {
  test(`a dropdown works inside ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 })
    await page.goto('/settings/members')
    await page.getByRole('button', { name: 'Invite member' }).click()
    const role = page.getByRole('dialog').getByRole('combobox', { name: 'Role' })
    await expect(role).toHaveText('QA engineer')
    await role.click()
    await page.getByRole('option', { name: 'Developer' }).click()
    await expect(role).toHaveText('Developer')
    await expect(page.locator('input[name="role"]')).toHaveValue('developer')
    // Choosing must not close the dialog underneath, and the keyboard must work too.
    await role.press('Enter')
    await expect(page.getByRole('option', { name: 'Developer' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('option', { name: 'QA engineer' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(role).toHaveText('QA engineer')
    await expect(page.getByRole('dialog')).toBeVisible()
  })
}

test('a checkbox is toggled by its label and by the space bar', async ({ page }) => {
  await page.goto('/settings/projects')
  const box = page.getByRole('checkbox', { name: /segregation of duties/ })
  const before = await box.isChecked()
  await page.getByText(/Enforce segregation of duties/).click()
  await expect(box).toBeChecked({ checked: !before })
  await box.press('Space')
  await expect(box).toBeChecked({ checked: before })
})

test('no screen is left with a browser dropdown or checkbox', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.staff', '1'))
  for (const route of ['/staff/orgs', '/staff/jobs', '/staff/users', '/staff/audit']) {
    await page.goto(route)
    await expect(page.locator('h1')).toBeVisible()
    // Radix keeps hidden native copies for forms; only ones a person could see count.
    await expect(page.locator('select:not([aria-hidden]), input[type="checkbox"]:not([aria-hidden])')).toHaveCount(0)
  }
})

test('the beta page lists what the product does', async ({ page }) => {
  await page.goto('/beta')
  const features = page.getByRole('region', { name: 'What you get in the beta.' })
  await expect(features.getByRole('heading', { level: 3 })).toHaveCount(4)
  await expect(features.getByText('Release readiness')).toBeVisible()
})
