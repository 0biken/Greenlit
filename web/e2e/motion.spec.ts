// Motion that explains: the tab pill, the copy tick and rows leaving. Each records what the page
// asked the browser to animate, because the motion itself is over in a fifth of a second.
import { expect as baseExpect, test, type Page } from '@playwright/test'

const expect = baseExpect.configure({ timeout: 15_000 })

type Move = { what: string; pseudo: string | null; props: string[] }

async function recordMoves(page: Page) {
  await page.addInitScript(() => {
    const moves: Move[] = []
    Object.assign(window, { moves })
    const real = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const pseudo = typeof options === 'object' ? (options.pseudoElement ?? null) : null
      const list = frames as Keyframe[]
      moves.push({ what: this.className, pseudo, props: Object.keys(list[0]) })
      return real.call(this, frames, options)
    }
  })
}
const moves = (page: Page) => page.evaluate(() => (window as unknown as { moves: Move[] }).moves)
const slides = async (page: Page) => (await moves(page)).filter((m) => m.pseudo === '::before')
const rowMoves = async (page: Page) => (await moves(page)).filter((m) => m.pseudo === null)

test.describe('tab pill', () => {
  for (const { name, url, tab, at } of [
    { name: 'settings', url: '/settings/members', tab: 'Trash', at: /trash$/ },
    { name: 'project sections', url: '/hube/bugs', tab: 'Runs', at: /runs$/ },
  ]) {
    test(`slides on a click: ${name}`, async ({ page }) => {
      await recordMoves(page)
      await page.goto(url)
      const link = page.locator('.page nav').getByRole('link', { name: tab, exact: true })
      await link.click()
      await expect(page).toHaveURL(at)
      await expect.poll(async () => (await slides(page)).length).toBe(1)
      expect((await slides(page))[0].props).toEqual(['transform'])
    })

    test(`stays still from the keyboard: ${name}`, async ({ page }) => {
      await recordMoves(page)
      await page.goto(url)
      const link = page.locator('.page nav').getByRole('link', { name: tab, exact: true })
      await link.focus()
      await page.keyboard.press('Enter')
      await expect(page).toHaveURL(at)
      await expect(link).toHaveAttribute('aria-current', 'page')
      expect(await slides(page)).toEqual([])
    })
  }

  test('stays still under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await recordMoves(page)
    await page.goto('/settings/members')
    const link = page.locator('.page nav').getByRole('link', { name: 'Trash' })
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    expect(await slides(page)).toEqual([])
  })
})

test.describe('copy button', () => {
  async function toCodes(page: Page) {
    await page.goto('/two-step/setup')
    await page.getByLabel('Code from the app').fill('123456')
    await page.getByRole('button', { name: 'Turn on two-step verification' }).click()
  }

  test('says it copied, then goes back', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await toCodes(page)
    await page.getByRole('button', { name: 'Copy codes' }).click()
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
    await expect(page.locator('.copy [role="status"]')).toHaveText('Copied')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('sample-01')
    await expect(page.getByRole('button', { name: 'Copy codes' })).toBeVisible()
  })

  test('says so when copying fails', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
    })
    await toCodes(page)
    await page.getByRole('button', { name: 'Copy codes' }).click()
    await expect(page.getByText("Couldn't copy. Select the codes and copy them.")).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copied' })).toHaveCount(0)
  })
})

test.describe('rows leaving', () => {
  async function snoozeFirst(page: Page) {
    const row = page.locator('.inbox-row').first()
    const label = await row.getAttribute('aria-label')
    await row.getByRole('button', { name: /^More for/ }).click()
    await page.getByRole('menuitem', { name: 'Snooze…' }).click()
    await page.getByLabel('Reason').fill('Waiting for staging')
    await page.getByRole('button', { name: /^Snooze for/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    return label!
  }

  test('a snoozed row fades, the rest slide up, and focus goes to the next row', async ({ page }) => {
    await recordMoves(page)
    await page.goto('/inbox')
    const next = await page.locator('.inbox-row').nth(1).getAttribute('aria-label')
    const gone = await snoozeFirst(page)
    await expect(page.locator(`.inbox-row[aria-label="${gone}"]`)).toHaveCount(0)
    const props = (await rowMoves(page)).map((m) => m.props.join())
    expect(props).toContain('opacity')
    expect(props).toContain('transform')
    await expect(page.locator(`.inbox-row[aria-label="${next}"]`)).toBeFocused()
  })

  test('nothing moves when the server refuses', async ({ page }) => {
    await page.addInitScript(() => {
      const real = window.fetch
      window.fetch = (input, init) =>
        String(input).endsWith('/restore/')
          ? Promise.resolve(new Response('{"detail":"That key is in use."}', { status: 400 }))
          : real(input, init)
    })
    await recordMoves(page)
    await page.goto('/settings/trash')
    await page.getByRole('button', { name: 'Restore' }).first().click()
    await expect(page.getByText('That key is in use.')).toBeVisible()
    expect(await rowMoves(page)).toEqual([])
  })

  test('restoring moves focus to the next row, and to the heading after the last', async ({ page }) => {
    await page.goto('/settings/trash')
    const restore = page.getByRole('button', { name: 'Restore' })
    await expect(restore).toHaveCount(2)
    await restore.first().click()
    await expect(restore).toHaveCount(1)
    await expect(restore).toBeFocused()
    await restore.click()
    await expect(page.getByText('Trash is empty.')).toBeVisible()
    await expect(page.getByRole('heading', { name: /Recently deleted/ })).toBeFocused()
  })

  test('a removed member leaves the same way', async ({ page }) => {
    await recordMoves(page)
    await page.goto('/settings/members')
    const list = page.getByRole('region', { name: 'Members' })
    await list.getByRole('button', { name: 'Remove' }).first().click()
    await page.getByRole('button', { name: 'Remove member' }).click()
    // While the dialog is open the page behind it is hidden, so wait for it before looking.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(list.getByText('Ngozi Eze')).toHaveCount(0)
    expect((await rowMoves(page)).map((m) => m.props.join())).toContain('opacity')
    await expect(list.getByRole('button', { name: 'Remove' })).toBeFocused()
  })

  test('under reduced motion rows just go', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await recordMoves(page)
    await page.goto('/inbox')
    const gone = await snoozeFirst(page)
    await expect(page.locator(`.inbox-row[aria-label="${gone}"]`)).toHaveCount(0)
    expect(await rowMoves(page)).toEqual([])
  })
})
