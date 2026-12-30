// What the public pages say and where they lead: the credit, one way in during the beta, and
// legal pages that match the facts.
import { expect as baseExpect, test, type Page } from '@playwright/test'

// The dev server compiles each page the first time it is opened, which takes a while in CI.
const expect = baseExpect.configure({ timeout: 15_000 })

async function open(page: Page, route: string) {
  await page.addInitScript((path) => {
    if (['/', '/sign-in', '/sign-up'].includes(path)) localStorage.setItem('greenlit.mock.signedOut', '1')
    if (path.startsWith('/staff')) localStorage.setItem('greenlit.mock.staff', '1')
  }, route)
  await page.goto(route)
  await expect(page.locator('h1').first()).toBeVisible()
}

for (const route of ['/', '/beta', '/privacy', '/sign-in', '/shared/sample-token', '/settings/profile', '/staff']) {
  test(`${route} credits Karma Groups once`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, route)
    const link = page.getByRole('link', { name: 'Karma Groups', exact: true })
    await expect(link).toHaveCount(1)
    await expect(link).toHaveAttribute('href', 'https://karmagroups.tech')
    await expect(link.locator('..')).toHaveText('A property of Karma Groups')
    // At the end of the page, the phone tab bar must not cover it.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await link.click({ trial: true })
  })
}

test('the landing page leads to the beta, not to open sign-up', async ({ page }) => {
  await open(page, '/')
  const apply = page.getByRole('link', { name: 'Apply for the beta' })
  await expect(apply).toHaveCount(3)
  for (const link of await apply.all()) await expect(link).toHaveAttribute('href', '/beta')
  await expect(page.locator('a[href="/sign-up"]')).toHaveCount(0)
})

test('the beta page has no link to open sign-up', async ({ page }) => {
  await open(page, '/beta')
  await expect(page.locator('h1')).toHaveText('Software ships faster than teams can check it.')
  await expect(page.locator('a[href="/sign-up"]')).toHaveCount(0)
})

test('sign-up says who it is for and links what people agree to', async ({ page }) => {
  await open(page, '/sign-up')
  await expect(page.getByText('If you were invited, use the email address your invitation went to.')).toBeVisible()
  const consent = page.getByText('By creating an account you agree to')
  await expect(consent.getByRole('link', { name: 'Terms' })).toHaveAttribute('href', '/terms')
  await expect(consent.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
  await expect(page.locator('.auth-logo')).toHaveAttribute('href', '/')
})

for (const route of ['/privacy', '/terms', '/security', '/cookies']) {
  test(`${route} gives an address we use and names who runs Greenlit`, async ({ page }) => {
    await open(page, route)
    const text = await page.locator('main').innerText()
    expect(text).toContain('hello@karmagroups.tech')
    expect(text).not.toContain('greenlit.app')
    expect(text).not.toMatch(/org_id|greenlit_app|NOBYPASSRLS|Fernet/)
    await expect(page.locator('footer a[href="/cookies"]')).toHaveCount(1)
  })
}

test('the privacy policy names the services we use', async ({ page }) => {
  await open(page, '/privacy')
  const table = page.getByRole('table')
  await expect(table).toContainText('Render')
  await expect(table).not.toContainText('Railway')
  await expect(table).toContainText('Have I Been Pwned')
  await expect(page.locator('main')).toContainText('operated by Karma Groups')
})

test('the cookies page lists everything the site stores', async ({ page }) => {
  await open(page, '/cookies')
  for (const name of ['sessionid', 'csrftoken', 'greenlit.theme', 'greenlit.org']) {
    await expect(page.locator('main')).toContainText(name)
  }
})

for (const route of ['/sign-in', '/sign-up', '/reset-password/sample-key']) {
  test(`${route} lets you look at the password you typed`, async ({ page }) => {
    await open(page, route)
    const box = page.locator('input[name="password"]')
    await box.fill('a long sample phrase')
    await expect(box).toHaveAttribute('type', 'password')
    await page.getByRole('button', { name: 'Show password' }).click()
    await expect(box).toHaveAttribute('type', 'text')
    await expect(box).toHaveValue('a long sample phrase')
    await page.getByRole('button', { name: 'Hide password' }).click()
    await expect(box).toHaveAttribute('type', 'password')
  })
}
