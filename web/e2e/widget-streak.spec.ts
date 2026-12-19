import type { Locator, Page } from '@playwright/test'
import type { Layout, Status } from '../src/types.ts'
import { changeAnswer } from './answers.ts'
import { setBoard, widgetById, widgetIds } from './board.ts'
import { expect, test } from './fixtures.ts'

/*
 * The Commission streak widget on the Board (the winter design, 7.5; the winter plan, Task 4): 2 × 1, 2 × 2 (where it is
 * added) and 3 × 2, everything in it scaled with the widget. On the demo's Thursday 17 December 2026, once the start's
 * sync has read today's notes, the run is 6 days (today's commissions done), the longest 20, and Friday 11 December,
 * missed between two runs, is offered for a restore.
 */

test.use({ viewport: { width: 1640, height: 1100 }, demoNow: '2026-12-17T12:00:00+00:00' })

const streak = (id: string, w: number, h: number) => ({ id, type: 'streak', w, h, settings: {}, x: 0, y: 0 })
const note = (page: Page) => page.getByTestId('note')

/** The widget's size in cells: the Board's rows are 96 pixels tall and its columns share its width, with 12-pixel gaps. */
function cellsOf(frame: Locator): Promise<number[]> {
  return frame.evaluate((section) => {
    const grid = section.closest('[data-testid="board"]')!
    const column = parseFloat(getComputedStyle(grid).gridTemplateColumns)
    const { width, height } = section.getBoundingClientRect()
    return [Math.round((width + 12) / (column + 12)), Math.round((height + 12) / 108)]
  })
}

/** Each element of the widget whose box leaves the widget's box, and the body if it scrolls; none when all fits. */
function spill(frame: Locator): Promise<string[]> {
  return frame.evaluate((section) => {
    const outer = section.getBoundingClientRect()
    const found: string[] = []
    const body = section.querySelector('.w-body')!
    if (body.scrollHeight > body.clientHeight + 1) found.push(`.w-body scrolls: ${body.scrollHeight} high in ${body.clientHeight}`)
    if (body.scrollWidth > body.clientWidth + 1) found.push(`.w-body is ${body.scrollWidth} wide in ${body.clientWidth}`)
    for (const element of section.querySelectorAll('*')) {
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden' || element.closest('svg') !== null) continue
      const box = element.getBoundingClientRect()
      if (box.width === 0 && box.height === 0) continue
      if (box.left < outer.left - 0.5 || box.top < outer.top - 0.5 || box.right > outer.right + 0.5 || box.bottom > outer.bottom + 0.5) {
        found.push(`${element.tagName.toLowerCase()}.${String(element.className).trim().replace(/\s+/g, '.')} "${(element.textContent ?? '').trim().slice(0, 30)}" lies outside`)
      }
    }
    return found
  })
}

/** Resizes a widget in Edit, a cell at a time with Shift and an arrow key, and goes back to the Board. */
async function resize(page: Page, frame: Locator, keys: string[]): Promise<void> {
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await frame.focus()
  for (const key of keys) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible()
}

async function fontsReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
}

test('it is in Add a widget, and added at 2 × 2 it shows the count, the seal and the two weeks', async ({ page, api }) => {
  await setBoard(api, page, [])
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByRole('button', { name: 'Add a widget' }).click()
  const sheet = page.getByRole('region', { name: 'Add a widget' })
  await expect(sheet).toContainText('Commission streak Days in a row with your daily commissions done.')
  await sheet.getByRole('button', { name: 'Add Commission streak', exact: true }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  const [id] = await widgetIds(page)
  expect(id).toMatch(/^streak-/)
  const frame = widgetById(page, id)
  expect(await cellsOf(frame)).toEqual([2, 2])
  await expect(frame).toHaveAttribute('aria-label', 'Commission streak')
  await expect(frame.locator('.w-head .w-name')).toHaveText('Commission streak')
  await expect(frame.locator('.w-head svg')).toBeVisible()
  await expect(frame.locator('.w-meta')).toHaveText('longest 20 days')

  await expect(frame.locator('.sk-top .fig')).toHaveText('6days in a row')
  await expect(frame.locator('.sk-state .seal')).toHaveText('Done today')
  await expect(frame.getByRole('img', { name: 'Last week: 5 of 7 days done' })).toBeVisible()
  await expect(frame.getByRole('img', { name: 'This week: 4 of 4 days done' })).toBeVisible()
  await expect(frame.locator('.sk-pips i')).toHaveCount(14)
  await expect(frame.locator('.sk-initials')).toHaveText('MTWTFSS')
  await expect(frame.locator('.sk-restore')).toContainText('Friday was missed')
  await expect(frame.locator('.sk-restore')).toContainText('1 restore left in December')
  await expect(frame.getByRole('button', { name: 'Restore' })).toBeVisible()
  await expect(frame.locator('[data-centre]')).toBeVisible()
  await fontsReady(page)
  expect(await spill(frame)).toEqual([])
})

test('resized to 2 × 1 it is one row, the count on the left and the state on the right, and this week under it', async ({ page, api }) => {
  await setBoard(api, page, [streak('streak-a', 2, 2)])
  const frame = widgetById(page, 'streak-a')
  await expect(frame.locator('.sk-body.full')).toBeVisible()
  await resize(page, frame, ['Shift+ArrowUp'])
  expect(await cellsOf(frame)).toEqual([2, 1])
  await expect(frame.locator('.sk-body.row')).toBeVisible()
  await expect(frame.locator('.w-meta')).toHaveText('longest 20 days')
  const row = frame.locator('.sk-compact')
  await expect(row).toContainText('Friday missed')
  await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible()
  // One week of diamonds, without its name or the days' initials, across the width.
  await expect(frame.getByRole('img', { name: 'This week: 4 of 4 days done' })).toBeVisible()
  await expect(frame.getByRole('img', { name: /^Last week/ })).toHaveCount(0)
  await expect(frame.getByText('This week', { exact: true })).toBeHidden()
  await expect(frame.locator('.sk-initials')).toBeHidden()
  await fontsReady(page)
  const place = await frame.evaluate((section) => {
    const box = (selector: string) => section.querySelector(selector)!.getBoundingClientRect()
    const [body, figure, state, pips] = [box('.w-body'), box('.sk-top .fig'), box('.sk-compact'), box('.sk-pips')]
    return {
      sameLine: Math.abs((figure.top + figure.bottom) / 2 - (state.top + state.bottom) / 2),
      stateRight: body.right - state.right,
      apart: state.left - figure.right,
      under: pips.top - Math.max(figure.bottom, state.bottom),
      across: pips.width / body.width,
    }
  })
  expect(place.sameLine).toBeLessThan(6)
  expect(place.stateRight).toBeLessThan(30) // the state on the right
  expect(place.apart).toBeGreaterThan(8)
  expect(place.under).toBeGreaterThanOrEqual(0)
  expect(place.across).toBeGreaterThan(0.8)
  expect(await spill(frame)).toEqual([])

  // Restore from the row: the run joins up, and the row says today is done.
  await row.getByRole('button', { name: 'Restore' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Restored Friday')
  await expect(frame.locator('.sk-top .fig')).toHaveText('10days in a row')
  await expect(frame.locator('.sk-compact .seal')).toHaveText('Done today')
  await expect(frame.getByRole('button', { name: 'Restore' })).toHaveCount(0)
})

test('at 2 × 1, 2 × 2 and 3 × 2 nothing leaves the widget, and its contents grow with it', async ({ page, api }) => {
  const sizes: [number, number][] = [[2, 1], [2, 2], [3, 2]]
  const figures: number[] = []
  for (const [w, h] of sizes) {
    await setBoard(api, page, [streak('streak-s', w, h)])
    const frame = widgetById(page, 'streak-s')
    await expect(frame.locator('.sk-top .fig')).toHaveText('6days in a row')
    await fontsReady(page)
    expect(await cellsOf(frame), `${w} × ${h}`).toEqual([w, h])
    expect(await spill(frame), `${w} × ${h}`).toEqual([])
    figures.push(await frame.locator('.sk-top .fig').evaluate((figure) => parseFloat(getComputedStyle(figure).fontSize)))
  }
  // The count is larger at two cells tall than at one, and no smaller three cells wide than two.
  expect(figures[1]).toBeGreaterThan(figures[0] * 1.3)
  expect(figures[2]).toBeGreaterThanOrEqual(figures[1])
  // With the restore used, the Restore line names the day mended and the next restore, and still fits.
  await api.post('/api/streak/restore', { day: '2026-12-11' })
  for (const [w, h] of sizes) {
    await setBoard(api, page, [streak('streak-s', w, h)])
    const frame = widgetById(page, 'streak-s')
    await expect(frame.locator('.sk-top .fig')).toHaveText('10days in a row')
    await fontsReady(page)
    expect(await spill(frame), `${w} × ${h} restored`).toEqual([])
  }
})

test("Restore works from the widget, and the note's Undo takes it back", async ({ page, api }) => {
  await setBoard(api, page, [streak('streak-r', 2, 2)])
  const frame = widgetById(page, 'streak-r')
  await frame.locator('.sk-restore').getByRole('button', { name: 'Restore' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Restored Friday')
  await expect(frame.locator('.sk-top .fig')).toHaveText('10days in a row')
  await expect(frame.locator('.sk-restore')).toContainText('Friday restored')
  await expect(frame.locator('.sk-restore')).toContainText('Next restore on 1 January')
  await expect(frame.getByRole('button', { name: 'Restore' })).toHaveCount(0)
  await expect(frame.getByRole('img', { name: 'Last week: 6 of 7 days done' }).locator('i.kept')).toHaveCount(1)
  expect((await api.get<Status>('/api/status')).streak?.now).toBe(10)

  await note(page).getByRole('button', { name: 'Undo' }).click()
  await expect(note(page).locator('.note-text')).toHaveText('Undone: Restored Friday')
  await expect(frame.locator('.sk-top .fig')).toHaveText('6days in a row')
  await expect(frame.locator('.sk-restore')).toContainText('Friday was missed')
  await expect(frame.getByRole('button', { name: 'Restore' })).toBeVisible()
})

test('while today is due the seal is quiet, and the time to the reset is in the warning ink', async ({ page, api }) => {
  await setBoard(api, page, [streak('streak-d', 2, 2)])
  await page.route('**/api/events', (route) => route.abort()) // only the edited status reaches the page
  await changeAnswer<Status>(page, '/api/status', (data) => {
    if (data.streak === null) return
    // As the mockup's due day: 1 of 4 done today, and no restore offered (one row has room for one state).
    data.streak.today = { state: 'due', done: 1, of: 4 }
    for (const week of data.streak.weeks) for (const day of week.days) if (day.day === '2026-12-17') day.state = 'due'
    data.streak.now = 5
    data.streak.offer = null
  })
  await page.reload()
  const frame = widgetById(page, 'streak-d')
  await expect(frame.locator('.sk-state .seal')).toHaveText('1 of 4 today')
  await expect(frame.locator('.sk-state .seal')).toHaveClass(/quiet/)
  const resets = frame.locator('.sk-state small')
  await expect(resets).toHaveText(/^resets in \d+ h \d+ min$/)
  await expect(frame.locator('.sk-pips i.due')).toHaveCount(1)
  const ink = (locator: Locator) =>
    locator.evaluate((element) => {
      const probe = document.createElement('i')
      probe.style.color = 'var(--w-warn)'
      element.append(probe)
      const colours = [getComputedStyle(element).color, getComputedStyle(probe).color]
      probe.remove()
      return colours
    })
  const [shown, warn] = await ink(resets)
  expect(warn).toBe('rgb(122, 84, 24)') // Parchment's --warn-ink
  expect(shown).toBe(warn)

  await resize(page, frame, ['Shift+ArrowUp'])
  await expect(frame.locator('.sk-compact .seal')).toHaveText('1 of 4 today')
  const left = frame.locator('.sk-compact small')
  await expect(left).toHaveText(/^\d+ h left$/)
  const [rowShown, rowWarn] = await ink(left)
  expect(rowShown).toBe(rowWarn)
})

test('on the overlay it offers no Restore, which could not be undone there, and keeps the missed day in its words', async ({ page, api, core }) => {
  // The overlay has no undo note: a Restore pressed over the game would spend the month's one restore with no way back.
  const { revision } = await api.get<Layout>('/api/layouts/overlay')
  await api.put('/api/layouts/overlay', {
    revision,
    widgets: [
      { id: 'streak-o1', type: 'streak', w: 2, h: 1, x: 0, y: 0, settings: {}, pinned: true },
      { id: 'streak-o2', type: 'streak', w: 2, h: 2, x: 3, y: 0, settings: {}, pinned: true },
    ],
  })
  await page.goto(`${core.origin}/#/overlay/open`)
  const row = widgetById(page, 'streak-o1')
  const full = widgetById(page, 'streak-o2')
  await expect(row.locator('.sk-top .fig')).toHaveText('6days in a row')
  await expect(row.locator('.sk-compact')).toHaveText('Friday missed')
  await expect(full.locator('.sk-restore')).toContainText('Friday was missed')
  await expect(full.locator('.sk-restore')).toContainText('1 restore left in December')
  await expect(page.locator('[data-widget^="streak-"]').getByRole('button')).toHaveCount(0)
  // The overlay's columns are 168 pixels: one cell tall, the row fits them.
  expect((await row.boundingBox())!.width).toBeCloseTo(2 * 168 + 12, 0)
  await fontsReady(page)
  expect(await spill(row), '2 × 1 on the overlay').toEqual([])
  expect(await spill(full), '2 × 2 on the overlay').toEqual([])
  expect((await api.get<Status>('/api/status')).streak?.offer).toEqual({ day: '2026-12-11' })
})

test('at 2 × 1 on a Board of 168-pixel columns, the missed day and Restore fit the row', async ({ page, api }) => {
  await setBoard(api, page, [streak('streak-c', 2, 1)])
  // The Board's columns are 168 pixels when it is 180 × n - 12 wide: six of them, the window sized to give that.
  const around = 1640 - (await page.getByTestId('board').boundingBox())!.width
  await page.setViewportSize({ width: Math.ceil(180 * 6 - 12 + around), height: 1100 })
  const column = () => page.getByTestId('board').evaluate((grid) => parseFloat(getComputedStyle(grid).gridTemplateColumns))
  await expect.poll(column).toBeGreaterThanOrEqual(168)
  expect(await column()).toBeLessThan(168.5)
  const frame = widgetById(page, 'streak-c')
  const row = frame.locator('.sk-compact')
  await expect(row).toContainText('Friday missed')
  await expect(row.getByRole('button', { name: 'Restore' })).toBeVisible()
  await fontsReady(page)
  expect(await spill(frame)).toEqual([])
  const apart = await frame.evaluate((section) => {
    const figure = section.querySelector('.sk-top .fig')!.getBoundingClientRect()
    return section.querySelector('.sk-compact')!.getBoundingClientRect().left - figure.right
  })
  expect(apart).toBeGreaterThan(4)
})

test('a streak the core could not work out says so', async ({ page, api }) => {
  await setBoard(api, page, [streak('streak-n', 2, 2)])
  await page.route('**/api/events', (route) => route.abort())
  await changeAnswer<Status>(page, '/api/status', (data) => {
    data.streak = null
  })
  await page.reload()
  const frame = widgetById(page, 'streak-n')
  await expect(frame.locator('[data-centre]')).toHaveText('The streak could not be counted. Guild Board will try again.')
  await expect(frame.locator('.w-meta')).toHaveCount(0)
})

test.describe('with no history read', () => {
  test.use({ mode: 'live' })

  test('it says where the streak comes from, and opens the Ledger', async ({ page, api, core }) => {
    expect((await api.get<Status>('/api/status')).streak?.known).toBe(false)
    for (const [w, h] of [[2, 1], [3, 2], [2, 2]]) {
      await setBoard(api, page, [streak('streak-e', w, h)])
      const frame = widgetById(page, 'streak-e')
      await expect(frame).toContainText('Your streak is counted from your primogem history, which Guild Board has not read yet.')
      await expect(frame.locator('.w-meta')).toHaveCount(0)
      await expect(frame.locator('[data-centre]')).toBeVisible()
      await fontsReady(page)
      expect(await spill(frame), `${w} × ${h}`).toEqual([])
    }
    const frame = widgetById(page, 'streak-e')
    const link = frame.getByRole('link', { name: 'Open the Ledger' })
    await expect(link).toHaveAttribute('href', '#/ledger')
    await link.click()
    await expect(page).toHaveURL(`${core.origin}/#/ledger`)
  })

  test("on the overlay it says so without the way to the Ledger, which would take the overlay's window there", async ({ page, api, core }) => {
    const { revision } = await api.get<Layout>('/api/layouts/overlay')
    await api.put('/api/layouts/overlay', {
      revision,
      widgets: [{ id: 'streak-oe', type: 'streak', w: 2, h: 1, x: 0, y: 0, settings: {}, pinned: true }],
    })
    await page.goto(`${core.origin}/#/overlay/open`)
    const frame = widgetById(page, 'streak-oe')
    await expect(frame).toContainText('Your streak is counted from your primogem history, which Guild Board has not read yet.')
    await expect(frame.getByRole('link')).toHaveCount(0)
    await fontsReady(page)
    expect(await spill(frame)).toEqual([])
  })
})
