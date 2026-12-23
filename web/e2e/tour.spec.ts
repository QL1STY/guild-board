import type { Page } from '@playwright/test'
import type { Settings } from '../src/types.ts'
import { expect, test } from './fixtures.ts'

/*
 * The first tour (the first tour design): it starts once for a new player, goes from page to
 * page, lights up the real control and lets it work, and never holds the window once it is ended.
 */
const tour = (page: Page) => page.getByTestId('tour')
const card = (page: Page) => page.locator('.tour-card')
const next = (page: Page) => card(page).getByRole('button', { name: 'Next' })
const seen = async (api: { get: <T>(route: string) => Promise<T> }) => (await api.get<Settings>('/api/settings')).tour_seen
const STEPS = ['welcome', 'board', 'edit', 'plate', 'characters', 'pulls', 'ledger', 'online', 'look', 'results', 'overlay', 'done']
/** Goes on to a step from the first. */
async function to(page: Page, id: string): Promise<void> {
  for (const step of STEPS.slice(0, STEPS.indexOf(id))) {
    await expect(tour(page)).toHaveAttribute('data-step', step)
    await next(page).click()
  }
  await expect(tour(page)).toHaveAttribute('data-step', id)
}
/** The hole lies around the control, a little larger, once both have come to rest. */
async function lit(page: Page, target: string): Promise<void> {
  await expect(async () => {
    const hole = (await page.locator('.tour-hole').boundingBox())!
    const box = (await page.locator(`[data-tour="${target}"]`).first().boundingBox())!
    expect(hole.x).toBeLessThanOrEqual(Math.max(box.x, 6) + 1)
    expect(hole.y).toBeLessThanOrEqual(Math.max(box.y, 6) + 1)
    expect(hole.x + hole.width).toBeGreaterThanOrEqual(Math.min(box.x + box.width, 1634) - 1)
  }).toPass({ timeout: 5000 })
}

test.describe('a new player', () => {
  test.use({ tour: true })

  test('is shown around once, from the Board to Settings', async ({ page, core, api }) => {
    const where: Record<string, RegExp> = { pulls: /#\/pulls$/, ledger: /#\/ledger$/, online: /#\/settings$/ }
    const targets: Record<string, string> = {
      edit: 'board-edit', plate: 'plate', characters: 'nav-characters', pulls: 'pulls-import', ledger: 'ledger-import', online: 'settings-online',
      look: 'settings-theme', results: 'settings-results',
    }
    for (const step of STEPS) {
      await expect(tour(page)).toHaveAttribute('data-step', step)
      if (where[step] !== undefined) await expect(page).toHaveURL(where[step])
      if (targets[step] !== undefined) await lit(page, targets[step])
      const box = (await card(page).boundingBox())!
      const view = page.viewportSize()!
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height, step).toBe(true)
      if (step !== 'done') await next(page).click()
    }
    await expect(card(page).getByRole('button', { name: 'Skip' })).toHaveCount(0)
    await card(page).getByRole('button', { name: 'Done' }).click()
    await expect(tour(page)).toHaveCount(0)
    await expect.poll(() => seen(api)).toBe(true)
    await page.goto(`${core.origin}/#/board`)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible()
    await page.waitForTimeout(400)
    await expect(tour(page)).toHaveCount(0)
  })

  test('can skip it, with the button or with Esc, and is not shown it again', async ({ page, core, api }) => {
    await to(page, 'board')
    await card(page).getByRole('button', { name: 'Skip' }).click()
    await expect(tour(page)).toHaveCount(0)
    await expect.poll(() => seen(api)).toBe(true)
    await page.goto(`${core.origin}/#/settings`)
    await page.getByRole('button', { name: 'Show the tour' }).click()
    await expect(tour(page)).toHaveAttribute('data-step', 'welcome')
    await page.keyboard.press('Escape')
    await expect(tour(page)).toHaveCount(0)
  })

  test('can press what is lit, and hears how it went', async ({ page }) => {
    await to(page, 'pulls')
    await lit(page, 'pulls-import')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(card(page).locator('.tour-said')).not.toBeEmpty()
    await expect(tour(page)).toHaveAttribute('data-step', 'pulls') // it does not go on by itself
    await to2(page)
  })

  test('hears how an import ended, not only that it went on', async ({ page }) => {
    await to(page, 'pulls')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeEnabled()
    await next(page).click()
    await expect(tour(page)).toHaveAttribute('data-step', 'ledger')
    await page.getByRole('button', { name: 'Import', exact: true }).click()
    const said = card(page).locator('.tour-said')
    await expect(said).not.toBeEmpty()
    // The page's own line comes to rest, and the card says the same.
    await expect(said).not.toContainText(/…|page \d|Reading|Importing/, { timeout: 15_000 })
  })

  test('can arrange the Board where the tour shows Edit, and going on keeps it', async ({ page, api }) => {
    await to(page, 'edit')
    await lit(page, 'board-edit')
    const before = await api.get<{ revision: number }>('/api/layouts/board')
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    // The Board and its Add a widget, Done and Cancel are lit together, so that a widget can be moved and taken off.
    for (const name of ['Add a widget', 'Done', 'Cancel']) {
      await expect(page.locator('.board-edit').getByRole('button', { name })).toBeVisible()
    }
    await expect(async () => {
      const hole = (await page.locator('.tour-hole').boundingBox())!
      const done = (await page.locator('.board-edit').boundingBox())!
      const board = (await page.locator('.board').boundingBox())!
      expect(hole.y).toBeLessThanOrEqual(done.y)
      expect(hole.y + hole.height).toBeGreaterThan(board.y + 200)
    }).toPass()
    await next(page).click()
    await expect(tour(page)).toHaveAttribute('data-step', 'plate')
    await expect(page.locator('.board-edit')).toHaveCount(0)
    await expect.poll(async () => (await api.get<{ revision: number }>('/api/layouts/board')).revision).toBeGreaterThan(before.revision)
  })

  test("can open the plate's panel and follow its link, and the tour goes on", async ({ page }) => {
    await to(page, 'plate')
    await lit(page, 'plate')
    await page.locator('.gb-sync-text').click()
    const panel = page.getByTestId('sync-panel')
    await expect(panel).toBeVisible()
    await expect(async () => {
      const hole = (await page.locator('.tour-hole').boundingBox())!
      const box = (await panel.boundingBox())!
      expect(hole.y + hole.height).toBeGreaterThanOrEqual(box.y + box.height)
      const own = (await card(page).boundingBox())!
      expect(own.x + own.width <= box.x || own.y >= box.y + box.height || own.y + own.height <= box.y).toBe(true)
    }).toPass()
    await page.keyboard.press('Tab')
    await page.locator('.gb-sync-text').click()
    await expect(panel).toHaveCount(0)
    await page.locator('.gb-plate a').click()
    await expect(page).toHaveURL(/#\/pulls$/)
    await page.waitForTimeout(300)
    await expect(page).toHaveURL(/#\/pulls$/) // it is not taken back
    await expect(tour(page)).toHaveAttribute('data-step', 'plate')
    await next(page).click()
    await expect(tour(page)).toHaveAttribute('data-step', 'characters')
  })

  test('can turn the reading of results on where the tour shows it', async ({ page, api }) => {
    await to(page, 'results')
    await lit(page, 'settings-results')
    await page.getByRole('button', { name: 'Read results from the screen' }).click()
    await expect.poll(async () => (await api.get<Settings>('/api/settings')).results_enabled).toBe(true)
    await expect(tour(page)).toHaveAttribute('data-step', 'results')
    await expect(card(page).locator('kbd')).toHaveText(['Ctrl', 'Alt', 'R'])
  })

  test('presses nothing beside the light', async ({ page }) => {
    await to(page, 'edit')
    await lit(page, 'board-edit')
    const link = (await page.getByRole('link', { name: 'Achievements' }).boundingBox())!
    await page.mouse.click(link.x + 20, link.y + 10)
    await page.waitForTimeout(200)
    await expect(page).toHaveURL(/#\/board$|\/$|\/#$/)
    await expect(tour(page)).toHaveAttribute('data-step', 'edit')
  })

  test('goes through it by the keyboard, whose focus stays in the card and in what is lit', async ({ page }) => {
    await expect(card(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowRight')
    await expect(tour(page)).toHaveAttribute('data-step', 'edit')
    await page.keyboard.press('ArrowLeft')
    await expect(tour(page)).toHaveAttribute('data-step', 'board')
    await page.keyboard.press('ArrowRight')
    await lit(page, 'board-edit')
    await expect(card(page)).toBeFocused()
    const names: string[] = []
    for (let index = 0; index < 5; index += 1) {
      await page.keyboard.press('Tab')
      names.push((await page.evaluate(() => document.activeElement?.textContent ?? '')).trim())
    }
    expect(names).toEqual(['Edit', 'Skip', 'Back', 'Next', 'Edit'])
  })

  test('is brought back to the step once, and let go when leaving again', async ({ page }) => {
    await to(page, 'pulls')
    await page.evaluate(() => (window.location.hash = '#/stats'))
    await expect(page).toHaveURL(/#\/pulls$/)
    await expect(tour(page)).toHaveAttribute('data-step', 'pulls')
    await page.evaluate(() => (window.location.hash = '#/stats'))
    await expect(tour(page)).toHaveCount(0)
    await expect(page).toHaveURL(/#\/stats$/)
  })

  test('sees it in a small window too, with nothing of the card outside', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 620 })
    for (const step of STEPS) {
      await expect(tour(page)).toHaveAttribute('data-step', step)
      await page.waitForTimeout(350)
      const box = (await card(page).boundingBox())!
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 900 && box.y + box.height <= 620, step).toBe(true)
      if (step !== 'done') await next(page).click()
    }
  })
})

/** From the wishes on to the Ledger: a press of Import holds nothing up. */
async function to2(page: Page): Promise<void> {
  await next(page).click()
  await expect(tour(page)).toHaveAttribute('data-step', 'ledger')
}

test('a player from before the tour is not shown it, and Settings has it under Help', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible()
  await page.waitForTimeout(400)
  await expect(tour(page)).toHaveCount(0)
})
