// The invitation page when the link is refused, and when the server can't be reached.
import { expect, test } from '@playwright/test'

test('a refused invitation says who is signed in and lets them switch account', async ({ page }) => {
  await page.goto('/invite/refused')
  await expect(page.getByRole('heading', { name: "This invitation can't be used" })).toBeVisible()
  await expect(page.getByText("You're signed in as")).toContainText('@')
  await page.getByRole('button', { name: 'Use a different account' }).click()

  // Signed out, and the invitation is picked up again after signing in.
  await expect(page).toHaveURL(/\/sign-in\?next=%2Finvite%2Frefused$/)
  await page.getByLabel('Email').fill('sam@acme.example')
  await page.getByLabel('Password', { exact: true }).fill('a long enough password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/invite\/refused$/)
})

test('a server error does not blame the invitation, and trying again sends it again', async ({ page }) => {
  const posts: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/invites/accept/')) posts.push(r.url())
  })
  await page.goto('/invite/server-down')
  await expect(page.getByRole('heading', { name: "Couldn't open your invitation" })).toBeVisible()
  await expect(page.getByText("can't be used")).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => posts.length).toBe(2)
  await expect(page.getByRole('heading', { name: "Couldn't open your invitation" })).toBeVisible()
})
