import type { Page } from '@playwright/test'
import type { Status } from '../src/types.ts'
import { changeAnswer } from './answers.ts'
import { expect, test } from './fixtures.ts'

/*
 * The commission streak in the window (the winter design, 7.5; the winter plan, Task 3): the top bar's cell and its
 * panel, the profile card's foot, their two switches in Settings, Restore with the note's Undo, and the Ledger's restored
 * day. On the demo's Thursday 17 December 2026, once the start's sync has read today's notes, its run is 6 days (today's
 * commissions done), the longest 20, and Friday 11 December, missed between two runs, is offered for a restore.
 */

test.use({ viewport: { width: 1640, height: 1100 }, demoNow: '2026-12-17T12:00:00+00:00' })

const cell = (page: Page) => page.getByTestId('streak-cell')
const panel = (page: Page) => page.getByTestId('streak-panel')
const foot = (page: Page) => page.getByTestId('streak-foot')
const note = (page: Page) => page.getByTestId('note')
const opener = (page: Page) => cell(page).getByRole('button', { name: /Commission streak/ })

async function showOnPlate(page: Page, origin: string) {
  await page.goto(`${origin}/#/settings`)
  const toggle = page.getByRole('button', { name: 'Commission streak on the top bar' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false') // off by default
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
}

test("the top bar's cell shows only once its switch is on, and its panel opens under it", async ({ page, api, core }) => {
  await expect(page.getByTestId('plate')).toBeVisible()
  await expect(cell(page)).toHaveCount(0)
  await showOnPlate(page, core.origin)
  await expect.poll(async () => (await api.get<{ streak_on_plate: boolean }>('/api/settings')).streak_on_plate).toBe(true)
  await page.goto(`${core.origin}/#/board`)
  // Before the sync cell, drawn like Resin's and the primogems'; amber while a restore is offered.
  await expect(cell(page)).toContainText('6 days')
  await expect(cell(page)).toContainText('Friday missed · restore it')
  await expect(cell(page)).toHaveClass(/gb-risk/)
  const order = await page.getByTestId('plate').evaluate((plate) =>
    [...plate.children].map((child) => (child as HTMLElement).dataset.testid ?? child.className),
  )
  expect(order.indexOf('streak-cell')).toBe(order.indexOf('sync') - 1)

  await expect(opener(page)).toHaveAttribute('aria-expanded', 'false')
  await opener(page).click()
  await expect(panel(page)).toBeVisible()
  await expect(opener(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(panel(page).getByRole('heading', { name: '6 days in a row' })).toBeVisible()
  await expect(panel(page)).toContainText('Commission streak · longest 20 days')
  await expect(panel(page)).toContainText('Friday was missed. Restore it to keep the streak going: one restore a month.')
  await expect(panel(page).getByRole('img', { name: 'Last week: 5 of 7 days done' })).toBeVisible()
  await expect(panel(page).getByRole('img', { name: 'This week: 4 of 4 days done' })).toBeVisible()
  await expect(panel(page)).toContainText('Today')
  await expect(panel(page).locator('.gb-pop-row').first()).toContainText(/^TodayDone/)
  await expect(panel(page)).toContainText('1 left in December')
  await expect(panel(page).getByRole('button', { name: 'Restore streak' })).toBeVisible()

  // Under its cell, centred on it, inside the window, the caret over the cell's middle.
  const place = await page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect()
    const cellBox = box(document.querySelector('[data-testid=streak-cell]')!)
    const pop = document.querySelector<HTMLElement>('[data-testid=streak-panel]')!
    const caret = parseFloat(getComputedStyle(pop).getPropertyValue('--caret'))
    const popBox = box(pop)
    return { cellBottom: cellBox.bottom, middle: cellBox.left + cellBox.width / 2, top: popBox.top, left: popBox.left, right: popBox.right, caret, width: document.documentElement.clientWidth }
  })
  expect(place.top).toBeGreaterThan(place.cellBottom)
  expect(place.top - place.cellBottom).toBeLessThan(16)
  expect(Math.abs(place.left + place.caret - place.middle)).toBeLessThanOrEqual(1)
  expect(place.left).toBeGreaterThanOrEqual(12)
  expect(place.right).toBeLessThanOrEqual(place.width - 12)

  // Escape closes it and gives the focus back to the cell; a press outside closes it too.
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(opener(page)).toBeFocused()
  await opener(page).click()
  await expect(panel(page)).toBeVisible()
  await page.getByRole('heading', { level: 1 }).click()
  await expect(panel(page)).toHaveCount(0)

  // The sync panel and this one are never open together.
  await page.getByTestId('sync').locator('.gb-sync-text').click()
  await expect(page.getByTestId('sync-panel')).toBeVisible()
  await opener(page).click()
  await expect(panel(page)).toBeVisible()
  await expect(page.getByTestId('sync-panel')).toHaveCount(0)
  await page.getByTestId('sync').locator('.gb-sync-text').click()
  await expect(page.getByTestId('sync-panel')).toBeVisible()
  await expect(panel(page)).toHaveCount(0)
})

test('Tab goes from the cell into its panel, which follows it in the page', async ({ page, api }) => {
  await api.put('/api/settings', { streak_on_plate: true })
  await page.reload()
  await opener(page).click()
  await expect(panel(page)).toBeVisible()
  await expect(opener(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(panel(page).getByRole('button', { name: 'Restore streak' })).toBeFocused()
  // The panel hangs inside the cell, as the mockup's caret points at it.
  expect(await panel(page).evaluate((pop) => pop.parentElement?.dataset.testid)).toBe('streak-cell')
})

test("the panel stays inside a narrow window", async ({ page, api }) => {
  await api.put('/api/settings', { streak_on_plate: true })
  await page.setViewportSize({ width: 1040, height: 900 })
  await page.reload()
  await opener(page).click()
  const box = await panel(page).boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(12)
  expect(box!.x + box!.width).toBeLessThanOrEqual(1040 - 12)
})

test("the profile card's foot shows by default, joined to the card, and its switch hides it", async ({ page, core }) => {
  await expect(foot(page)).toBeVisible()
  await expect(foot(page)).toContainText('6 days in a row')
  await expect(foot(page).getByRole('img', { name: 'The last seven days: 6 of 7 days done' })).toBeVisible()
  await expect(foot(page).locator('.sk-pips i')).toHaveCount(7)
  await expect(foot(page)).toContainText('Friday missed')
  await expect(foot(page).getByRole('button', { name: 'Restore' })).toBeVisible()
  const joined = await page.evaluate(() => {
    const card = document.querySelector('[data-testid=profile]')!
    const footBox = document.querySelector('[data-testid=streak-foot]')!.getBoundingClientRect()
    const style = getComputedStyle(card)
    return { radius: style.borderBottomLeftRadius, gap: footBox.top - card.getBoundingClientRect().bottom, left: footBox.left - card.getBoundingClientRect().left }
  })
  expect(joined.radius).toBe('0px')
  expect(joined.gap).toBeCloseTo(-1, 1) // the foot's top border lies on the card's bottom one
  expect(joined.left).toBeCloseTo(0, 1)

  await page.goto(`${core.origin}/#/settings`)
  const toggle = page.getByRole('button', { name: 'Commission streak in the profile card' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(foot(page)).toHaveCount(0)
  expect(await page.getByTestId('profile').evaluate((card) => getComputedStyle(card).borderBottomLeftRadius)).toBe('12px')
})

test("Restore joins the run, the note's Undo takes it back", async ({ page, api }) => {
  await api.put('/api/settings', { streak_on_plate: true })
  await page.reload()
  await opener(page).click()
  await panel(page).getByRole('button', { name: 'Restore streak' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Restored Friday')
  // The run joins up at once: 8 to 17 December, the 11th restored.
  await expect(cell(page)).toContainText('10 days')
  await expect(cell(page)).toContainText('commissions in a row')
  await expect(cell(page)).not.toHaveClass(/gb-risk/)
  await expect(panel(page).getByRole('heading', { name: '10 days in a row' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Restore streak' })).toHaveCount(0)
  await expect(panel(page)).toContainText('Next on 1 January')
  await expect(panel(page).getByRole('img', { name: 'Last week: 6 of 7 days done' }).locator('i.kept')).toHaveCount(1)
  await expect(foot(page)).toContainText('10 days in a row')
  await expect(foot(page).getByRole('button', { name: 'Restore' })).toHaveCount(0)
  expect((await api.get<Status>('/api/status')).streak?.now).toBe(10)

  await note(page).getByRole('button', { name: 'Undo' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Undone: Restored Friday')
  await expect(cell(page)).toContainText('6 days')
  await expect(cell(page)).toContainText('Friday missed · restore it')
  await expect(foot(page).getByRole('button', { name: 'Restore' })).toBeVisible()
  expect((await api.get<Status>('/api/status')).streak?.offer).toEqual({ day: '2026-12-11' })
})

test('Restore from the profile card, and a restore the core refuses shows its sentence', async ({ page, api }) => {
  await foot(page).getByRole('button', { name: 'Restore' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Restored Friday')
  await expect(foot(page)).toContainText('10 days in a row')
  // The window still offers the day (as it would before it hears of a restore pressed elsewhere): the core refuses.
  await page.route('**/api/events', (route) => route.abort())
  await changeAnswer<Status>(page, '/api/status', (data) => {
    if (data.streak !== null) data.streak.offer = { day: '2026-12-11' }
  })
  await page.reload()
  await foot(page).getByRole('button', { name: 'Restore' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('That day can no longer be restored.')
  await expect(note(page).getByRole('button', { name: 'Undo' })).toHaveCount(0)
  expect((await api.get<Status>('/api/status')).streak?.now).toBe(10)
})

test("the Ledger draws the restored day as done with its ring, and names it in the key", async ({ page, api, core }) => {
  // A restore is written only through its route: the settings refuse the list (the core checks each restore).
  await api.post('/api/streak/restore', { day: '2026-12-11' })
  await page.goto(`${core.origin}/#/ledger`)
  const commissions = page.getByTestId('ledger-commissions')
  const day = commissions.locator('.ld-cal i[title="11 December, missed, restored"]')
  await expect(day).toHaveClass('l2 restored')
  await expect(commissions.locator('.ld-keys')).toContainText('Restored')
  await expect(commissions.getByTestId('ledger-streak')).toContainText('10')
  // The lead names the restored day, so that the days done, restored and missed add up to the days known.
  const titles = await commissions.locator('.ld-cal i[title]').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('title') ?? ''))
  const count = (ending: string) => titles.filter((title) => title.endsWith(`, ${ending}`)).length
  const [done, missed, restored] = [count('done'), count('missed'), count('missed, restored')]
  expect(restored).toBe(1)
  await expect(commissions.locator('.ld-lead')).toHaveText(`Done on ${done} of ${done + missed + restored} days, 1 restored.`)
})

test('a streak the core could not work out shows in neither place', async ({ page, api }) => {
  await api.put('/api/settings', { streak_on_plate: true })
  await page.reload()
  await expect(cell(page)).toBeVisible()
  await expect(foot(page)).toBeVisible()
  await page.route('**/api/events', (route) => route.abort()) // only the edited status reaches the page
  await changeAnswer<Status>(page, '/api/status', (data) => {
    data.streak = null
  })
  await page.reload()
  await expect(page.getByTestId('plate')).toBeVisible()
  await expect(cell(page)).toHaveCount(0)
  await expect(foot(page)).toHaveCount(0)
  await expect(page.getByTestId('profile')).toBeVisible()
})

test.describe('with no history read', () => {
  test.use({ mode: 'live' })

  test('neither the top bar nor the profile card shows the streak', async ({ page, api }) => {
    await api.put('/api/settings', { streak_on_plate: true, streak_in_profile: true })
    expect((await api.get<Status>('/api/status')).streak?.known).toBe(false)
    await page.reload()
    await expect(page.getByTestId('plate')).toBeVisible()
    await expect(page.getByTestId('profile')).toBeVisible()
    await expect(cell(page)).toHaveCount(0)
    await expect(foot(page)).toHaveCount(0)
  })
})
