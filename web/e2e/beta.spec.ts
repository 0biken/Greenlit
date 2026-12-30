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

// ---------- the story ----------

const line = (page: Page, i: number) => page.locator('.beta-lines li').nth(i)
// Scrolls a line to the middle of the screen, once the page has its fonts and has stopped growing:
// before that, the line moves away after the jump.
const bringToMiddle = (page: Page, i: number) =>
  line(page, i).evaluate(async (el) => {
    await document.fonts.ready
    for (let height = 0, steady = 0; steady < 5; steady++) {
      if (height !== document.documentElement.scrollHeight) steady = 0
      height = document.documentElement.scrollHeight
      await new Promise((r) => setTimeout(r, 100))
    }
    window.scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight / 2 + el.clientHeight / 2)
  })

test('every number names its source', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('link', { name: /Sonar developer survey/ })).toHaveAttribute('href', /sonarsource\.com/)
  await expect(page.getByRole('link', { name: /TestRail, Software Testing/ })).toHaveAttribute('href', /testrail\.com/)
})

test('the page says what it cannot do yet', async ({ page }) => {
  await open(page)
  const honest = page.getByRole('region', { name: /What works, and what doesn/ })
  await expect(honest.getByText('Running automated tests')).toBeVisible()
  await expect(honest.getByText('Jira, Figma and GitHub connections')).toBeVisible()
})

test('the bar offers the form from anywhere on the page', async ({ page }) => {
  await open(page)
  await page.evaluate(() => window.scrollTo(0, 2000))
  await page.getByRole('banner').getByRole('link', { name: 'Apply for the beta' }).click()
  await expect(page.getByLabel('Your name')).toBeInViewport()
})

const theme = (page: Page) => page.evaluate(() => [document.documentElement.dataset.theme, localStorage.getItem('greenlit.theme')])
const toggle = (page: Page) => page.getByRole('button', { name: 'Dark theme' })
const sweeping = (page: Page) => page.locator('canvas[data-symbiote]')

test('the theme button spreads the dark theme, cleans up and is remembered', async ({ page }) => {
  await open(page)
  await toggle(page).click()
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => theme(page)).toEqual(['dark', 'dark'])
  await expect(sweeping(page)).toHaveCount(0)
  await page.reload()
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
  expect(await theme(page)).toEqual(['dark', 'dark'])
})

test('a second click turns the theme back midway', async ({ page }) => {
  await open(page)
  await toggle(page).evaluate((button) => {
    const click = () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    click()
    setTimeout(click, 200)
  })
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false')
  await expect(sweeping(page)).toHaveCount(0)
  expect(await theme(page)).toEqual(['light', 'light'])
})

test('from the keyboard the theme changes at once', async ({ page }) => {
  await open(page)
  await toggle(page).focus()
  await page.keyboard.press('Enter')
  expect(await theme(page)).toEqual(['dark', 'dark'])
  await expect(sweeping(page)).toHaveCount(0)
})

test('on a wide screen the release stays put while its lines pass', async ({ page }) => {
  await open(page)
  await bringToMiddle(page, 0)
  await expect(line(page, 3)).toHaveAttribute('data-waiting', 'true')
  await bringToMiddle(page, 3)
  await expect(line(page, 3)).not.toHaveAttribute('data-waiting')
  await expect(line(page, 5)).toHaveAttribute('data-waiting', 'true')
  await expect(page.locator('.beta-stage')).toBeInViewport({ ratio: 0.9 })
})

for (const [name, options] of [
  ['a phone', { viewport: { width: 375, height: 812 } }],
  ['reduced motion', { reducedMotion: 'reduce' }],
] as const) {
  test(`${name}: nothing is pinned, nothing 3D is loaded, every line reads`, async ({ browser }) => {
    const page = await browser.newPage({ ...options, baseURL: 'http://localhost:5173' })
    const loaded: string[] = []
    page.on('request', (r) => loaded.push(r.url()))
    await open(page)
    await bringToMiddle(page, 5)
    for (let i = 0; i < 6; i++) await expect(line(page, i)).not.toHaveAttribute('data-waiting')
    await expect(page.locator('main canvas, .beta-stage')).toHaveCount(0)
    expect(loaded.filter((url) => /releaseScene|storyMotion|gsap/.test(url))).toEqual([])
    await page.close()
  })
}

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`does not scroll sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
}
