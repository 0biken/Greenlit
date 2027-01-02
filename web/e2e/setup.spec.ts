// Guided setup: from a new account to the first project, including leaving and coming back.
import { expect as baseExpect, test, type Page } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 15_000 })

type Mock = { org?: { slug: string; name: string }; mfa?: boolean; role?: string }
const ACME = { slug: 'acme-studio', name: 'Acme Studio' }

/** Start as a new person, or partway through. Set once, so a reload keeps what the page did. */
async function start(page: Page, mock: Mock = {}, settingUp = Boolean(mock.org)) {
  await page.addInitScript(
    ([state, slug]) => {
      if (localStorage.getItem('greenlit.mock.setup')) return
      localStorage.setItem('greenlit.mock.setup', state)
      if (slug) localStorage.setItem('greenlit.setup', slug)
    },
    [JSON.stringify(mock), settingUp ? mock.org!.slug : ''] as const,
  )
}

function countPosts(page: Page, path: string) {
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === path) sent.push(r.postData() ?? '')
  })
  return sent
}

async function createOrg(page: Page) {
  await page.getByLabel('Your name').fill('Zainab Musa')
  await page.getByLabel('Organisation name').fill('Acme Studio')
  await page.getByRole('button', { name: 'Create organisation' }).click()
}

async function turnOnTwoStep(page: Page) {
  await page.getByLabel('Code from the app').fill('123456')
  await page.getByRole('button', { name: 'Turn on two-step verification' }).click()
  await page.getByRole('button', { name: "I've saved them, continue" }).click()
}

test('a new owner goes from account to first project', async ({ page }) => {
  await start(page)
  await page.goto('/welcome')
  await expect(page.getByText('Step 1 of 4')).toBeVisible()
  await createOrg(page)

  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  await turnOnTwoStep(page)

  await expect(page.getByText('Step 3 of 4')).toBeVisible()
  await page.getByLabel('Project name').fill('Checkout app')
  await expect(page.getByLabel('Project key')).toHaveValue('CA')
  await page.getByRole('button', { name: 'Create project' }).click()

  await expect(page.getByText('Step 4 of 4')).toBeVisible()
  await page.getByLabel('Email address 1').fill('sam@acme.example')
  await page.getByRole('button', { name: 'Send invitations' }).click()

  await expect(page).toHaveURL(/\/ca$/)
  await expect(page.getByText('Checkout app is ready.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Upload a PRD' })).toBeVisible()
})

test('someone who already has an organisation cannot make a second by going back', async ({ page }) => {
  const posts = countPosts(page, '/api/orgs/')
  await page.goto('/welcome')
  await expect(page).toHaveURL(/\/inbox$/)
  expect(posts).toEqual([])
})

test('leaving before two-step verification picks up at step 2', async ({ page }) => {
  const posts = countPosts(page, '/api/orgs/')
  await start(page)
  await page.goto('/welcome')
  await createOrg(page)
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  await page.goto('/welcome')
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  await turnOnTwoStep(page)
  await expect(page.getByText('Step 3 of 4')).toBeVisible()
  expect(posts).toHaveLength(1)
})

test('a lost reply does not create the organisation twice', async ({ page }) => {
  await start(page)
  // The server creates it, but the answer never arrives. Inside the page: the mock worker
  // answers before page.route can.
  await page.addInitScript(() => {
    const real = window.fetch
    let lost = false
    window.fetch = async (input, init) => {
      const answer = await real(input, init)
      if (!lost && String(input) === '/api/orgs/') {
        lost = true
        throw new TypeError('Failed to fetch')
      }
      return answer
    }
  })
  const posts = countPosts(page, '/api/orgs/')
  await page.goto('/welcome')
  await createOrg(page)
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
  expect(posts).toHaveLength(1)
})

test('a name the server cannot make an address from still works', async ({ page }) => {
  await start(page)
  // The server's answer to a name with fewer than three Latin letters or digits.
  await page.addInitScript(() => {
    const real = window.fetch
    window.fetch = (input, init) =>
      String(input) === '/api/orgs/' && !JSON.parse(String(init?.body)).slug
        ? Promise.resolve(
            new Response('{"detail":"Choose an address for the organisation: letters, numbers and hyphens."}', { status: 400 }),
          )
        : real(input, init)
  })
  await page.goto('/welcome')
  await page.getByLabel('Your name').fill('Zainab Musa')
  await page.getByLabel('Organisation name').fill('東京')
  const sent = page.waitForRequest((r) => r.url().endsWith('/api/orgs/'))
  await page.getByRole('button', { name: 'Create organisation' }).click()
  expect(JSON.parse((await sent).postData()!).slug).toMatch(/^team-[0-9a-f]{4}$/)
  await expect(page.getByText('Step 2 of 4')).toBeVisible()
})

test('a taken project key is explained on the key', async ({ page }) => {
  await start(page, { org: ACME, mfa: true })
  await page.goto('/welcome/project')
  await page.getByLabel('Project name').fill('Hube')
  await page.getByRole('button', { name: 'Create project' }).click()
  const key = page.getByLabel('Project key')
  await expect(key).toHaveAttribute('aria-invalid', 'true')
  await expect(key).toBeFocused()
  await expect(page.locator('#key-error')).toContainText('pick another key')
})

test('one refused invitation keeps the others sent', async ({ page }) => {
  const posts = countPosts(page, '/api/invites/')
  await start(page, { org: ACME, mfa: true })
  await page.goto('/welcome/team')
  await page.getByLabel('Email address 1').fill('sam@acme.example')
  await page.getByLabel('Email address 2').fill('ngozi@karmagroups.example')
  await page.getByRole('button', { name: 'Send invitations' }).click()
  await expect(page.getByText('That person is already a member.')).toBeVisible()
  await expect(page.getByText('Invited sam@acme.example')).toBeVisible()
  // Correcting the address sends only that one.
  await page.getByLabel('Email address 2').fill('lee@acme.example')
  await page.getByRole('button', { name: 'Send invitations' }).click()
  await expect(page).toHaveURL(/\/inbox$/)
  expect(posts.map((p) => JSON.parse(p).email)).toEqual(['sam@acme.example', 'ngozi@karmagroups.example', 'lee@acme.example'])
})

test('steps 3 and 4 can wait, and a project can be made later', async ({ page }) => {
  await start(page, { org: ACME, mfa: true })
  await page.goto('/welcome/project')
  await page.getByRole('button', { name: 'Do this later' }).click()
  await expect(page.getByText('Step 4 of 4')).toBeVisible()
  await page.getByRole('button', { name: 'Do this later' }).click()
  await expect(page).toHaveURL(/\/inbox$/)
  await page.goto('/projects')
  await page.getByRole('button', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill('Checkout app')
  await page.getByRole('button', { name: 'Create project' }).click()
  await expect(page).toHaveURL(/\/ca$/)
})

test('an invited owner sets up two-step verification but skips the setup steps', async ({ page }) => {
  await start(page)
  await page.goto('/invite/sample-token')
  await expect(page.getByLabel('Code from the app')).toBeVisible()
  await expect(page.getByText(/Step \d of 4/)).toHaveCount(0)
  await turnOnTwoStep(page)
  await expect(page).toHaveURL(/\/inbox$/)
  await page.goto('/welcome/project')
  await expect(page).toHaveURL(/\/inbox$/)
})

test('a beta owner, invited to an empty organisation, is taken through setup', async ({ page }) => {
  await start(page)
  await page.addInitScript(() => localStorage.setItem('greenlit.mock.newOrg', '1'))
  await page.goto('/invite/sample-token')
  await turnOnTwoStep(page)
  await expect(page).toHaveURL(/\/welcome\/project$/)
})

test('a refused invitation says who is signed in and lets them switch account', async ({ page }) => {
  await start(page)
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
  await start(page)
  const posts = countPosts(page, '/api/invites/accept/')
  await page.goto('/invite/server-down')
  await expect(page.getByRole('heading', { name: "Couldn't open your invitation" })).toBeVisible()
  await expect(page.getByText("can't be used")).toHaveCount(0)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => posts.length).toBe(2)
  await expect(page.getByRole('heading', { name: "Couldn't open your invitation" })).toBeVisible()
})

test('the preview shows what is typed and stays out of the way', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await start(page)
  await page.goto('/welcome')
  const preview = page.locator('.setup-preview')
  await page.getByLabel('Organisation name').fill('Acme Studio')
  await expect(preview).toContainText('Acme Studio')
  await expect(preview).toHaveAttribute('aria-hidden', 'true')
  await expect(preview.locator('a, button, input, select, [tabindex]')).toHaveCount(0)

  await page.getByLabel('Organisation name').fill('W'.repeat(200))
  const spill = await preview.evaluate((el) => {
    const edge = el.getBoundingClientRect().right
    return [...el.querySelectorAll('*')].filter((n) => n.getBoundingClientRect().right > edge + 1).length
  })
  expect(spill).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await page.setViewportSize({ width: 900, height: 800 })
  await expect(preview).toBeHidden()
})

test('nothing slides under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page, { org: ACME, mfa: true })
  await page.goto('/welcome/project')
  await expect(page.getByText('Step 3 of 4')).toBeVisible()
  await expect(page.locator('.setup-step')).toHaveCSS('animation-name', 'none')
})
