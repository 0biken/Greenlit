// The production build under the production security headers. The dev server sends no CSP, so
// only this shows what the policy blocks. Run `pnpm build` first.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(web, 'dist')
const ORIGIN = 'https://greenlit.test'

type Header = { key: string; value: string }
const vercel = JSON.parse(readFileSync(path.join(web, 'vercel.json'), 'utf8'))
const headers = Object.fromEntries((vercel.headers[0].headers as Header[]).map((h) => [h.key, h.value]))

// Reduced motion keeps the landing page's 3D scene off: it is slow without a GPU.
test.use({ serviceWorkers: 'block', contextOptions: { reducedMotion: 'reduce' } })
test.skip(!existsSync(path.join(dist, 'index.html')), 'run `pnpm build` first')
test.describe.configure({ timeout: 180_000 })
const rendered = (page: Page) => expect(page.locator('h1')).toBeVisible({ timeout: 60_000 })

async function serveBuild(page: Page) {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url())
    // Signed out: enough of the API for the public pages.
    if (pathname.startsWith('/_allauth/')) {
      return route.fulfill({ status: 401, json: { status: 401, data: { flows: [] }, meta: {} } })
    }
    const ownFile = (vercel.rewrites as { source: string; destination: string }[]).find((r) => r.source === pathname)
    const file = path.join(dist, ownFile?.destination ?? pathname)
    const found = existsSync(file) && statSync(file).isFile()
    await route.fulfill({ path: found ? file : path.join(dist, 'index.html'), headers })
  })
}

test.beforeEach(async ({ page }) => {
  await serveBuild(page)
})

test('a dark-mode visitor gets the dark theme without a blocked script', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = []
    Object.assign(window, { blockedScripts: blocked })
    document.addEventListener('securitypolicyviolation', (e) => {
      if (e.effectiveDirective.startsWith('script-src')) blocked.push(e.blockedURI)
    })
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(`${ORIGIN}/`)
  await rendered(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => (window as unknown as { blockedScripts: string[] }).blockedScripts)).toEqual([])
})

test('the structured data is allowed, and each public page starts from its own description', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = []
    Object.assign(window, { blocked })
    document.addEventListener('securitypolicyviolation', (e) => {
      // Styles are left out: vaul's own <style> tag is blocked on purpose (src/design/vaul.css).
      if (!e.effectiveDirective.startsWith('style-src')) blocked.push(`${e.effectiveDirective} ${e.blockedURI}`)
    })
  })
  const description = page.locator('meta[name="description"]')
  await page.goto(`${ORIGIN}/`)
  await rendered(page)
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1)
  expect(await page.evaluate(() => (window as unknown as { blocked: string[] }).blocked)).toEqual([])
  const home = await description.getAttribute('content')

  // Moving inside the app keeps title and description in step with the page.
  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
  await expect(page).toHaveTitle('Privacy Policy · Greenlit')
  await expect(description).toHaveAttribute('content', /What Greenlit collects/)
  await page.goBack()
  await expect(page).toHaveTitle('Greenlit · Release QA with proof')
  await expect(description).toHaveAttribute('content', home!)

  await page.goto(`${ORIGIN}/cookies`)
  await rendered(page)
  await expect(page).toHaveTitle('Cookies · Greenlit')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://greenlit.karmagroups.tech/cookies')
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('a public page still says what it is', async ({ page }) => {
    await page.goto(`${ORIGIN}/beta`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Apply for the beta')
    // Not getByText, which skips everything inside <noscript>.
    const contact = page.locator('noscript p').nth(2)
    await expect(contact).toBeVisible()
    await expect(contact).toContainText('hello@karmagroups.tech')
    await expect(page.locator('noscript h2')).toHaveCount(9)
  })
})

for (const width of [375, 1024]) {
  test(`the home page does not scroll sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(`${ORIGIN}/`)
    await rendered(page)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBe(0)
  })
}

test('the drawer library styles apply to bottom sheets', async ({ page }) => {
  await page.goto(`${ORIGIN}/`)
  await rendered(page)
  const touchAction = await page.evaluate(() => {
    const el = document.body.appendChild(document.createElement('div'))
    el.setAttribute('data-vaul-drawer', '')
    return getComputedStyle(el).touchAction
  })
  expect(touchAction).toBe('none')
})

test('files can be sent to and shown from object storage', async ({ page }) => {
  // The address signed links use: FILE_STORAGE_ENDPOINT, then the bucket (api/apps/files/storage.py).
  const storage = 'https://account.r2.cloudflarestorage.com/greenlit-files/file'
  await page.route(`${storage}*`, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>' })
      : route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'PUT' } }),
  )
  await page.goto(`${ORIGIN}/`)
  await rendered(page)
  const result = await page.evaluate(async (url) => {
    const sent = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: new Blob(['x']) })
    const shown = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(true)
      img.onerror = () => resolve(false)
      img.src = url
    })
    const elsewhere = await fetch('https://elsewhere.test/').then(() => true, () => false)
    return { sent: sent.ok, shown, elsewhere }
  }, storage)
  expect(result).toEqual({ sent: true, shown: true, elsewhere: false })
})

test('the beta page shows its photographs and the product', async ({ page }) => {
  await page.goto(`${ORIGIN}/beta`)
  await rendered(page)
  const pictures = page.locator('main img')
  await expect(pictures).toHaveCount(6)
  for (const picture of await pictures.all()) {
    await picture.scrollIntoViewIfNeeded()
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  }
})
