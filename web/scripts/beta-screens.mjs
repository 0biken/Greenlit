// Takes the product screens shown on /beta, from the app's own sample data (no server needed).
// Start `pnpm dev:mock`, then run `node scripts/beta-screens.mjs`. Look at the result before committing.
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5173'
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'features', 'beta', 'screens')
mkdirSync(OUT, { recursive: true })

const SCREENS = {
  draft: '/hube/sources/40000000-0000-4000-8000-000000000001',
  inbox: '/inbox',
  release: '/HUBE/releases/2.4.1',
}
const SIZES = {
  wide: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 }, // 1600 x 1000
  phone: { viewport: { width: 375, height: 500 }, deviceScaleFactor: 2 }, // 750 x 1000
}

// The release is shown signed: who, when and why. Only the page's own sample data changes.
async function signOff(page) {
  await page.getByRole('button', { name: /^Sign off release/ }).click()
  await page.getByLabel('Reason for signing off anyway').fill('The client accepts the open risks for a 10% rollout. Retests are booked for Monday.')
  await page.getByRole('button', { name: 'Sign off anyway' }).click()
  const box = page.locator('.sign-box.signed')
  await box.waitFor()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await box.evaluate((el) => {
    const { top, height } = el.getBoundingClientRect()
    window.scrollTo(0, top + scrollY - Math.max(90, (innerHeight - height) * 0.6))
  })
}

const browser = await chromium.launch()
for (const [size, options] of Object.entries(SIZES)) {
  const context = await browser.newContext({ ...options, colorScheme: 'light', reducedMotion: 'reduce' })
  const page = await context.newPage()
  for (const [name, url] of Object.entries(SCREENS)) {
    await page.goto(ORIGIN + url)
    await page.locator('h1').first().waitFor({ timeout: 60_000 })
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .skeleton'), undefined, { timeout: 20_000 })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(800) // the sample answers arrive after a short delay
    if (name === 'release') {
      await signOff(page)
      await page.waitForTimeout(500)
    }
    const png = (await page.screenshot({ animations: 'disabled' })).toString('base64')
    // The browser is the encoder: no image library to install.
    const webp = await page.evaluate(async (data) => {
      const img = new Image()
      img.src = `data:image/png;base64,${data}`
      await img.decode()
      const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height })
      canvas.getContext('2d').drawImage(img, 0, 0)
      return canvas.toDataURL('image/webp', 0.86).split(',')[1]
    }, png)
    writeFileSync(path.join(OUT, `${name}-${size}.webp`), Buffer.from(webp, 'base64'))
    console.log(`${name}-${size}.webp`)
  }
  await context.close()
}
await browser.close()
