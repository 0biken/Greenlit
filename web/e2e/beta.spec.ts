// The public beta page: the form's own states, driven by sample answers from the API.
import { expect, test, type Page } from '@playwright/test'

type Answer = { status: number; body: string } | null // null: the connection fails
type Sent = { sentApplication?: Record<string, string> }

// The mock worker answers before page.route can, so the one request is answered inside the page.
async function open(page: Page, answer: Answer = null) {
  await page.addInitScript((reply) => {
    const real = window.fetch
    window.fetch = (input, init) => {
      if (!String(input).includes('/api/beta/applications/')) return real(input, init)
      ;(window as unknown as Sent).sentApplication = JSON.parse(String(init?.body))
      return reply ? Promise.resolve(new Response(reply.body, { status: reply.status })) : Promise.reject(new TypeError())
    }
  }, answer)
  await page.goto('/beta')
  await expect(page.locator('h1')).toBeVisible({ timeout: 30_000 })
}

async function fill(page: Page) {
  await page.getByLabel('Your name').fill('Ada Tester')
  await page.getByLabel('Company').fill('Agency Example')
  await page.getByLabel('Work email').fill('ada@agency.example')
  await page.getByText('Agency or studio').click()
}

const send = (page: Page) => page.getByRole('button', { name: 'Send application' }).click()

test('an empty form names each missing answer and focuses the first', async ({ page }) => {
  await open(page)
  await send(page)
  for (const message of ['Enter your name.', 'Enter your company.', /Enter an email address/, /Choose the kind of team/]) {
    await expect(page.getByText(message)).toBeVisible()
  }
  await expect(page.getByLabel('Your name')).toBeFocused()
})

test('a sent application is confirmed, and focus moves to the confirmation', async ({ page }) => {
  await open(page, { status: 201, body: '{"received":true}' })
  await fill(page)
  await send(page)
  await expect(page.getByRole('heading', { name: 'We have your application.' })).toBeFocused()
  const sent = await page.evaluate(() => (window as unknown as Sent).sentApplication)
  expect(sent).toMatchObject({ email: 'ada@agency.example', team_type: 'agency', website: '' })
})

for (const [name, answer, message] of [
  ['rate limit', { status: 429, body: '{}' }, /Too many applications/],
  ['server error', { status: 500, body: 'oops' }, /was not saved/],
  ['refused email', { status: 400, body: '{"email":["no"]}' }, /Enter an email address/],
] as const) {
  test(`${name}: says what happened and keeps what was typed`, async ({ page }) => {
    await open(page, answer)
    await fill(page)
    await send(page)
    await expect(page.getByText(message)).toBeVisible()
    await expect(page.getByLabel('Your name')).toHaveValue('Ada Tester')
  })
}

test('no connection: says so and keeps what was typed', async ({ page }) => {
  await open(page)
  await fill(page)
  await send(page)
  await expect(page.getByText(/Couldn't reach Greenlit/)).toBeVisible()
  await expect(page.getByLabel('Your name')).toHaveValue('Ada Tester')
})
