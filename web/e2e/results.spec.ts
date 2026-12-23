import type { Locator, Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { NO_RESULTS, RESULTS } from '../src/fixtures/results.ts'
import { expect, test } from './fixtures.ts'
import { answerResults, HEAR_STREAM, RESULTS_NOW } from './results-answers.ts'

/**
 * The Results page (the plan of the Results page, part 1, part C), against stand-in answers of the core (contracts R3 to
 * R5). The core's clock stands on the fixture's evening.
 */

test.use({ demoNow: RESULTS_NOW, viewport: { width: 1640, height: 1100 } })

const PICTURE = fileURLToPath(new URL('../src/fixtures/report-pages/danica-yae-odette-anastasya.png', import.meta.url))

const open = async (page: Page, origin: string) => {
  await page.goto(`${origin}/#/results`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results')
}
const view = (page: Page, name: 'Ranking' | 'My tests' | 'Summary') => page.getByRole('radio', { name, exact: true }).click()

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  expect(found, 'the element is drawn').not.toBeNull()
  return found!
}

/** The two cards end on one line. */
async function endTogether(page: Page, one: string, other: string) {
  const [a, b] = [await box(page.locator(one)), await box(page.locator(other))]
  expect(Math.abs(a.y + a.height - (b.y + b.height))).toBeLessThan(1.5)
}

test('the ranking is my teams by their best result, between Ledger and Friends in the rail', async ({ page, core, api }) => {
  await api.put('/api/settings', { theme: 'slate' })
  await answerResults(page)
  await open(page, core.origin)
  const names = (await page.getByRole('navigation', { name: 'Pages' }).getByRole('link').allInnerTexts()).map((name) => name.trim())
  expect(names.indexOf('Results')).toBe(names.indexOf('Ledger') + 1)
  expect(names.indexOf('Friends')).toBe(names.indexOf('Results') + 1)
  const teams = page.getByTestId('results-teams').getByRole('button')
  await expect(teams).toHaveCount(3)
  await expect(teams.first()).toContainText('346,910')
  await expect(teams.first()).toContainText('13 tests')
  const lead = page.getByTestId('results-team')
  await expect(lead).toContainText('346,910')
  await expect(lead).toContainText('Anastasya')
  await expect(lead).toContainText('Silverdawn R2')
  await endTogether(page, '[data-testid=results-teams]', '[data-testid=results-team]')
  await expect(page.getByRole('radio', { name: 'My teams' })).toBeChecked()
  await teams.nth(1).click()
  await expect(lead).toContainText('118,600')
  await page.getByRole('radio', { name: 'None' }).click()
  await expect(teams).toHaveCount(1)
  await page.getByRole('radio', { name: 'Any' }).click()
  await page.getByRole('searchbox', { name: 'Find a character' }).fill('colum')
  await expect(teams).toHaveCount(1)
  await expect(lead).toContainText('118,600')
  await page.getByRole('button', { name: 'Open the team' }).click()
  await expect(page.getByTestId('results-record')).toContainText('118,600')
})

/** Keeps the cards and their faces as they are now, to ask later whether they are the same nodes. */
const keep = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { kept: [...document.querySelectorAll('.rs .gb-panel'), ...document.querySelectorAll('.rs .gb-panel .rs-face img')] })
  })

/**
 * Asked in the frame right after a change: whether every card and face kept is still the page's own node, and the
 * animations that run on a card or in the page's content.
 */
const after = (page: Page) =>
  page.evaluate(() => {
    const kept = (window as unknown as { kept: Element[] }).kept
    const now = [...document.querySelectorAll('.rs .gb-panel'), ...document.querySelectorAll('.rs .gb-panel .rs-face img')]
    const cards = [...document.querySelectorAll('.rs, .rs .gb-panel')]
    return {
      same: kept.length === now.length && kept.every((node, index) => node === now[index]),
      moving: document
        .getAnimations()
        .filter((animation) => animation instanceof CSSAnimation && animation.playState === 'running')
        .filter((animation) => cards.includes((animation.effect as KeyframeEffect).target as Element))
        .map((animation) => (animation as CSSAnimation).animationName),
    }
  })

/** The opening motion is over. */
const settled = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSAnimation) || animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity),
  )

test("in Anastasya's theme a change of team, filter or month changes the cards in place: no card is made again or moves", async ({ page, core, api }) => {
  await api.put('/api/settings', { theme: 'anastasya' })
  await answerResults(page)
  await open(page, core.origin)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'anastasya')
  const teams = page.getByTestId('results-teams').getByRole('button')
  await expect(teams).toHaveCount(3)

  await settled(page)
  await keep(page)
  await teams.nth(2).click()
  expect(await after(page)).toEqual({ same: true, moving: [] })
  await expect(page.getByTestId('results-team')).toContainText('99,870')
  for (const name of ['Up to 3', 'None', 'Any']) {
    await page.getByRole('radio', { name, exact: true }).click()
    const found = await after(page)
    expect(found.moving, name).toEqual([])
  }
  await keep(page)
  await page.getByRole('radio', { name: 'Up to 8' }).click()
  expect(await after(page)).toEqual({ same: true, moving: [] })

  // My tests: its cards come in without a settle once a choice has been made, and another team changes them in place.
  await view(page, 'My tests')
  expect((await after(page)).moving).toEqual([])
  const strip = page.locator('.rs-strip button')
  await strip.first().click()
  await expect(page.getByTestId('results-record')).toContainText('99,870')
  await keep(page)
  await strip.nth(1).click() // the same count of characters and fewer tests
  const changed = await after(page)
  expect(changed).toEqual({ same: true, moving: [] })
  await expect(page.getByTestId('results-record')).toContainText('118,600')
  await strip.nth(2).click()
  expect(await after(page)).toEqual({ same: true, moving: [] })

  await view(page, 'Summary')
  expect((await after(page)).moving).toEqual([])
  await keep(page)
  await page.getByRole('radio', { name: 'November' }).click()
  const month = await after(page)
  expect(month.moving).toEqual([])
  await expect(page.getByTestId('results-month')).toContainText('231,050')
})

test('my tests: the record and its chart, who did the damage, the team in the last test and the tests', async ({ page, core }) => {
  const sent = await answerResults(page)
  await open(page, core.origin)
  await view(page, 'My tests')
  await page.locator('.rs-strip button').nth(2).click()
  const record = page.getByTestId('results-record')
  await expect(record).toContainText('Record')
  await expect(record).toContainText('346,910')
  await expect(record).toContainText('Last test 346,910')
  await expect(record.getByTestId('results-point')).toHaveCount(12)
  await expect(record.locator('.rs-chart text').first()).toHaveCSS('font-variant-numeric', 'lining-nums tabular-nums')
  await record.getByTestId('results-point').first().hover()
  await expect(record).toContainText('20 Nov')
  await expect(record.locator('.rs-amt')).toContainText('214,300')
  await expect(page.getByTestId('results-damage')).toContainText('63.0%')
  await expect(page.getByTestId('results-stats')).toContainText('Anastasya C2')
  await expect(page.getByTestId('results-stats').getByText('✓ Stats match')).toHaveCount(4)
  await endTogether(page, '[data-testid=results-record]', '[data-testid=results-damage]')

  const tests = page.getByTestId('results-tests')
  await expect(tests.locator('.rs-tx')).toHaveCount(6)
  await expect(tests).toContainText('Not ranked')
  await expect(tests).toContainText('only you see this')
  await tests.getByRole('button', { name: 'Show all 13' }).click()
  await expect(tests.locator('.rs-tx')).toHaveCount(13)
  const first = tests.locator('.rs-tx').first()
  await first.getByRole('button', { name: 'Keep this result to yourself' }).click()
  // The eye and the cross stand at the row's right end, the cross on the end of its line.
  const row = await box(first)
  const cross = await box(first.getByRole('button', { name: 'Remove this result' }).locator('svg'))
  expect(Math.abs(cross.x + cross.width - (row.x + row.width))).toBeLessThan(3)
  const said = await box(first.locator('.rs-show'))
  await first.getByRole('button', { name: 'Remove this result' }).click()
  expect(await box(first)).toEqual(row) // the question moves nothing
  expect(await box(first.locator('.rs-show'))).toEqual(said)
  // Asked first; the two answers are of one size, and end with the row.
  const [remove, stay] = [first.getByRole('button', { name: 'Remove', exact: true }), first.getByRole('button', { name: 'Keep', exact: true })]
  expect((await box(remove)).width).toBeCloseTo((await box(stay)).width, 0)
  expect((await box(stay)).x + (await box(stay)).width).toBeCloseTo(row.x + row.width, 0)
  await stay.click()
  await first.getByRole('button', { name: 'Remove this result' }).click()
  await remove.click()
  const newest = RESULTS.teams.find((team) => team.tests.length === 13)!.tests[0].id
  await expect.poll(() => sent).toEqual([
    { path: '/api/results/hide', body: { id: newest, hidden: true } },
    { path: '/api/results/remove', body: { id: newest } },
  ])
})

test('a test is marked under the pointer, chosen by a press, and set beside another', async ({ page, core }) => {
  await answerResults(page)
  await open(page, core.origin)
  await view(page, 'My tests')
  await page.locator('.rs-strip button').nth(2).click()
  const record = page.getByTestId('results-record')
  const chart = record.locator('.rs-chart svg')
  const held = record.locator('.rs-held')
  const cards = page.getByTestId('results-stats')
  const first = page.getByLabel('Test', { exact: true })
  const second = page.getByLabel('Compared with')
  await expect(held).toHaveCSS('opacity', '0')

  // The last test beside the whole one before it: the half minute between them says nothing.
  await expect(first.locator('option:checked')).toContainText('346,910 DPS, record')
  await expect(second.locator('option:checked')).toContainText('334,480 DPS')
  await expect(cards.locator('.rs-total')).toContainText('+12,430')
  await expect(cards.locator('.rs-stats > div').last()).toContainText('+12.3%')

  // Between two tests, away from every dot, the nearer one is marked; nothing of the cards moves.
  const points = record.getByTestId('results-point')
  const area = await box(chart)
  const at = await box(points.nth(1))
  const before = await box(cards)
  await page.mouse.move(at.x + at.width / 2 + 12, area.y + area.height - 60)
  await expect(held).toHaveCSS('opacity', '1')
  expect(await held.getAttribute('cx')).toBe(await points.nth(1).getAttribute('cx'))
  await expect(record.locator('.rs-lbl')).toContainText('28 Nov')
  await expect(record.locator('.rs-amt')).toContainText('231,050')
  expect(await box(cards)).toEqual(before)

  // A press chooses it: the cards are of it, and it stays once the pointer has gone.
  await page.mouse.down()
  await page.mouse.up()
  await page.mouse.move(5, 5)
  await expect(held).toHaveCSS('opacity', '0')
  await expect(record.locator('.rs-amt')).toContainText('231,050')
  await expect(first.locator('option:checked')).toContainText('231,050')
  await expect(second.locator('option:checked')).toContainText('214,300')
  await expect(cards.locator('.rs-total')).toContainText('+16,750')
  await expect(page.getByTestId('results-damage')).toContainText('28 Nov')
  expect(await record.locator('.rs-ring:not(.other)').getAttribute('cx')).toBe(await points.nth(1).getAttribute('cx'))
  expect(await record.locator('.rs-ring.other').getAttribute('cx')).toBe(await points.nth(0).getAttribute('cx'))

  // Beside the record: what the build was then is said, and Nothing takes the differences away.
  await second.selectOption({ label: (await second.locator('option', { hasText: 'record' }).textContent())! })
  await expect(cards.locator('.rs-total')).toContainText('−115,860')
  await expect(cards).toContainText('In the other test: C2')
  await expect(cards).toContainText('In the other test: Freedom-Sworn')
  await second.selectOption('')
  await expect(cards.locator('.rs-by')).toHaveCount(0)
  await expect(record.locator('.rs-ring.other')).toHaveCSS('opacity', '0')

  // A row of the list shows its test, and its eye still hides it alone.
  const row = page.getByTestId('results-tests').locator('.rs-tx').nth(2)
  await row.click()
  await expect(row.locator('.rs-show')).toHaveAttribute('aria-pressed', 'true')
  await expect(first.locator('option:checked')).toContainText('334,480')

  // Another team begins with its own last test.
  await page.locator('.rs-strip button').first().click()
  await expect(first.locator('option:checked')).toContainText('99,870')
})

test('the summary of a month: its best, its weeks, the characters, the elements and the crit luck', async ({ page, core }) => {
  await answerResults(page)
  await open(page, core.origin)
  await view(page, 'Summary')
  const month = page.getByTestId('results-month')
  await expect(month).toContainText('Your best test of December')
  await expect(month).toContainText('346,910')
  await expect(month).toContainText('17')
  await expect(month).toContainText('records broken')
  await expect(page.getByTestId('results-weeks')).toContainText('21 to 22 Dec')
  await expect(page.getByTestId('results-characters').locator('.rs-sh > div')).toHaveCount(8)
  await expect(page.getByTestId('results-elements')).toContainText('Cryo')
  await expect(page.getByTestId('results-luck')).toContainText('CRIT Rate says')
  await endTogether(page, '[data-testid=results-month]', '[data-testid=results-weeks]')
  await endTogether(page, '[data-testid=results-characters]', '[data-testid=results-luck]')
})

test('with no result yet the page says how to get the first one', async ({ page, core }) => {
  await answerResults(page, NO_RESULTS)
  await open(page, core.origin)
  const first = page.getByTestId('results-first')
  await expect(first).toContainText('Turn on Read results from the screen in Settings.')
  await expect(first).toContainText('open Report')
  await expect(first).toContainText('Press Ctrl+Alt+R')
  await expect(page.getByRole('button', { name: 'Add a screenshot' })).toBeVisible()
})

test('a screenshot added is read in the page: only the numbers go to the core, and the answer is said', async ({ page, core }) => {
  const sent = await answerResults(page, RESULTS, { outcome: 'record', dps: 396649, characters: [10000147, 10000058, 10000150, 10000149], by: 1234, best: 396649, at: null })
  await open(page, core.origin)
  await page.getByTestId('results-file').setInputFiles(PICTURE)
  const card = page.getByTestId('results-said')
  await expect(card).toContainText('New record with this team')
  await expect(card).toContainText('+1,234 on your best.')
  await expect(card.getByRole('img', { name: 'Danica, Yae Miko, Odette, Anastasya' })).toBeVisible()
  expect(sent).toHaveLength(1)
  const body = sent[0].body as Record<string, unknown> & { characters: Record<string, unknown>[] }
  expect(Object.keys(body).sort()).toEqual(['characters', 'check', 'crits', 'damage', 'day', 'dps', 'hits', 'minute', 'own', 'seconds', 'targets', 'whole', 'window'])
  expect(Object.keys(body.characters[0]).sort()).toEqual(['atk', 'biggest_hit', 'crit_dmg', 'crit_rate', 'crits', 'damage', 'dps', 'energy_recharge', 'hits', 'id', 'max_hp', 'name'])
  expect(JSON.stringify(body).length).toBeLessThan(2_000) // numbers, no picture
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(card).toHaveCount(0)

  // A picture with no Report page on it is answered here, and nothing goes to the core.
  const blank = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByTestId('results-file').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(blank, 'base64') })
  await expect(card).toContainText('No result in the picture')
  expect(sent).toHaveLength(1)
})

test('a screenshot can be pasted or dropped on the page', async ({ page, core }) => {
  const sent = await answerResults(page, NO_RESULTS, { outcome: 'known', dps: 396649, characters: [], by: null, best: null, at: '2026-12-22T19:06:00+00:00' })
  await open(page, core.origin)
  await expect(page.getByTestId('results-first')).toBeVisible()
  const png = (await (await import('node:fs/promises')).readFile(PICTURE)).toString('base64')
  for (const type of ['paste', 'drop']) {
    await page.evaluate(
      ([data, name]) => {
        const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))
        const transfer = new DataTransfer()
        transfer.items.add(new File([bytes], 'report.png', { type: 'image/png' }))
        const event = name === 'paste' ? new ClipboardEvent('paste', { clipboardData: transfer, cancelable: true }) : new DragEvent('drop', { dataTransfer: transfer, cancelable: true })
        window.dispatchEvent(event)
      },
      [png, type],
    )
    await expect(page.getByTestId('results-said')).toContainText('You have this result already')
    await page.getByTestId('results-said').getByRole('button', { name: 'Close' }).click()
  }
  expect(sent).toHaveLength(2)
})

test('Settings has the group Map results: the switch, the key and what is looked at', async ({ page, core }) => {
  // The settings with the two of contract R4, which the core joined to this page keeps.
  let kept: Record<string, unknown> = { results_enabled: false, results_hotkey: 'Ctrl+Alt+R' }
  await page.route('**/api/settings', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      const answer = await route.fetch()
      return route.fulfill({ json: { ...(await answer.json()), ...kept } })
    }
    const changes = request.postDataJSON() as Record<string, unknown>
    if (changes.results_hotkey === 'Ctrl+Shift+G') return route.fulfill({ status: 400, json: { error: "That is the overlay's hotkey." } })
    kept = { ...kept, ...changes }
    return route.fulfill({ json: {} })
  })
  await answerResults(page, { ...NO_RESULTS, hotkey_state: 'taken' })
  await page.goto(`${core.origin}/#/settings`)
  const group = page.getByRole('region', { name: 'Map results' })
  await expect(group).toContainText('takes one picture of the overlay’s display')
  await expect(group).toContainText('It is never saved and never sent.')
  const read = group.getByRole('button', { name: 'Read results from the screen' })
  await expect(read).toHaveAttribute('aria-pressed', 'false')
  await read.click()
  await expect(read).toHaveAttribute('aria-pressed', 'true')
  expect(kept.results_enabled).toBe(true)
  await expect(group).toContainText('Another program uses Ctrl+Alt+R. Choose another.')
  const field = group.getByRole('textbox', { name: 'Key' })
  await expect(field).toHaveValue('Ctrl+Alt+R')
  await field.press('Control+Shift+KeyG')
  await group.getByRole('button', { name: 'Save hotkey' }).click()
  await expect(group).toContainText("That is the overlay's hotkey.")
  await field.press('Control+Alt+KeyK')
  await group.getByRole('button', { name: 'Save hotkey' }).click()
  await expect.poll(() => kept.results_hotkey).toBe('Ctrl+Alt+K')
})

test('the open overlay has Read result while reading is on, which asks the shell by the address alone', async ({ page, core }) => {
  let on = false
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    return route.fulfill({ response, json: { ...(await response.json()), results_enabled: on } })
  })
  await page.goto(`${core.origin}/#/overlay/open`)
  const bar = page.locator('.ov-bar')
  await expect(bar.getByRole('button', { name: 'Close' })).toBeVisible()
  await expect(bar.getByRole('button', { name: 'Read result' })).toHaveCount(0)
  on = true
  await page.reload()
  await page.screenshot({ path: test.info().outputPath('bar.png'), clip: { x: 300, y: 0, width: 1040, height: 160 } })
  await bar.getByRole('button', { name: 'Read result' }).click()
  expect(new URL(page.url()).hash).toBe('#/overlay/read')
  await expect(bar).toHaveCount(0) // drawn closed at once, so that nothing of it is in the picture
})

test('over the game the overlay says what was read, one at a time, open or closed, for eight seconds', async ({ page, core }) => {
  // The stream's events are sent by the test: the core that raises them is the other part's.
  await page.addInitScript(HEAR_STREAM)
  await answerResults(page)
  const say = (message: object) =>
    page.evaluate((data) => {
      ;(window as unknown as { stream: EventSource }).stream.dispatchEvent(new MessageEvent('map_result', { data }))
    }, JSON.stringify({ type: 'map_result', ...message }))
  await page.goto(`${core.origin}/#/overlay`)
  await page.reload() // the stand-in for the stream is in the page from its next load on
  await expect(page.getByTestId('overlay')).toBeAttached()
  const card = page.getByTestId('results-said')
  await say({ outcome: 'record', dps: 346910, characters: [10000147, 10000058, 10000150, 10000149], by: 12480, best: 346910, at: null })
  await expect(card).toContainText('New record with this team')
  await expect(card).toContainText('346,910')
  await expect(card).toContainText('+12,480 on your best.')
  await expect(card).toContainText('Ctrl+Alt+R')
  await expect(card.getByRole('img', { name: 'Danica, Yae Miko, Odette, Anastasya' })).toBeVisible()
  await say({ outcome: 'no_picture', dps: null, characters: [], by: null, best: null, at: null })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('The screen could not be read')
  await expect(card).toContainText('borderless works')
  await page.goto(`${core.origin}/#/overlay/open`)
  await say({ outcome: 'no_report', dps: null, characters: [], by: null, best: null, at: null })
  const bar = await box(page.locator('.ov-bar'))
  expect((await box(card)).y).toBeGreaterThan(bar.y + bar.height) // under the bar, over nothing of it
  await expect(card).toHaveCount(0, { timeout: 12_000 })
})
