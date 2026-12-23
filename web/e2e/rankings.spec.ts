import type { Locator, Page } from '@playwright/test'
import type { Results } from '../src/resultstypes.ts'
import { rankingAnswer, rankTeamAnswer } from '../src/fixtures/rankings.ts'
import { NO_RESULTS, RESULTS } from '../src/fixtures/results.ts'
import { expect, test } from './fixtures.ts'
import { answerRankings, answerResults, type Asked, RESULTS_NOW } from './results-answers.ts'

/**
 * The rankings of Friends and Everyone (the plan of the Results page, part 2, part F), against stand-in answers of the core
 * (contract Q4).
 */

test.use({ demoNow: RESULTS_NOW, viewport: { width: 1640, height: 1100 } })

const open = async (page: Page, origin: string) => {
  await page.goto(`${origin}/#/results`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Results')
}
const choose = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).click()
const teamsOf = (page: Page) => page.getByTestId('results-teams').getByRole('button')
const lead = (page: Page) => page.getByTestId('results-team')
const table = (page: Page) => page.getByTestId('results-players')

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  expect(found, 'the element is drawn').not.toBeNull()
  return found!
}
/** The list's card and the column beside it end on one line. */
async function endTogether(page: Page) {
  const [a, b] = [await box(page.getByTestId('results-teams')), await box(page.locator('.rs-right > :last-child'))]
  expect(Math.abs(a.y + a.height - (b.y + b.height))).toBeLessThan(1.5)
}

test('among everyone: who holds each team, her place and how far the next is, the dots and the table', async ({ page, core, api }) => {
  await api.put('/api/settings', { theme: 'slate' })
  await answerResults(page)
  await open(page, core.origin)
  await choose(page, 'Everyone')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Teams')
  await expect(teamsOf(page)).toHaveCount(6)
  await expect(lead(page)).toContainText('Your best')
  await expect(lead(page)).toContainText('346,910')
  await expect(lead(page)).toContainText(/#\d+ of 212 players, [\d,]+ DPS behind #\d+/)
  await expect(lead(page).locator('.rs-swarm circle')).toHaveCount(212)
  await expect(lead(page).locator('.rs-swarm text').first()).toHaveCSS('font-variant-numeric', 'lining-nums tabular-nums') // the page's figures, not the font's old-style ones
  await expect(lead(page).locator('.rs-you')).toContainText('You, #')
  await expect(table(page).getByRole('row')).toHaveCount(1 + 6 + 1 + 3)
  await expect(table(page).locator('tr.me')).toContainText('You')
  await expect(table(page)).toContainText('✓ Stats match')
  await expect(table(page).getByText('Not checked')).toHaveCount(0)
  await expect(table(page).getByText('✓ Stats match').first()).toHaveAttribute('title', /those HoYoLAB has/)
  await endTogether(page)
  await table(page).getByRole('button', { name: 'Show the first 100' }).click()
  expect(await table(page).locator('tbody tr').count()).toBeGreaterThan(99)
  await table(page).getByRole('button', { name: 'Show fewer' }).click()
  await endTogether(page)

  // The list scrolls inside the column's height, so that the two end together.
  await teamsOf(page).nth(1).click()
  await expect(lead(page)).toContainText('The best')
  await expect(lead(page)).toContainText('You have none with this team here.')
  await page.getByRole('searchbox', { name: 'Find a character' }).fill('flins')
  await expect(teamsOf(page)).toHaveCount(2)
})

test('among friends: a result without a check is marked, and Stats match only leaves the others out', async ({ page, core }) => {
  await answerResults(page)
  await open(page, core.origin)
  await choose(page, 'Friends')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Teams among friends')
  await expect(lead(page)).toContainText('#1 of 3 among friends, in front')
  await expect(table(page).getByText('Not checked').first()).toBeVisible()
  await expect(lead(page).locator('.rs-swarm')).toHaveCount(0) // too few for dots
  await endTogether(page)
  await expect(table(page).locator('.rs-nm').nth(1)).toContainText(/#\d{4}/)
  await expect(table(page).locator('tbody img:not(.rs-cs img)')).toHaveCount(0) // a name and a tag, no picture of a player

  // Stats match only is the server's to work out: it is asked, and nothing is left out here.
  const only = page.getByRole('button', { name: 'Stats match only' })
  const asked = page.waitForRequest((request) => request.url().includes('/api/results/ranking/team?') && request.url().includes('matched=1'))
  await only.click()
  await asked
  await expect(only).toHaveAttribute('aria-pressed', 'true')
  await expect(table(page)).toContainText('among results whose stats match alone')
  await expect(table(page).getByText('Not compared')).toHaveCount(0)
  await expect(lead(page)).toContainText('among friends with matching stats')
  await only.click()

  // The filter of extra copies is the server's to work out, and is said.
  await choose(page, 'Up to 3')
  await expect(lead(page)).toContainText('with up to 3 extra copies')
  await choose(page, 'My teams')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Your teams')
  await expect(only).toHaveCount(0)
})

test('the states are said in plain words: signed out, not sharing, offline and nobody yet', async ({ page, core }) => {
  const kept: Record<string, unknown>[] = []
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    kept.push(route.request().postDataJSON() as Record<string, unknown>)
    return route.fulfill({ json: {} })
  })
  await answerResults(page)
  let state = 'signed_out'
  await answerRankings(page, ({ kind }) => (kind === 'teams' ? (state === 'ok' ? { state, teams: [] } : { state, teams: [] }) : undefined))
  await open(page, core.origin)
  await choose(page, 'Friends')
  await expect(lead(page)).toContainText('Sign in to see the rankings')
  await expect(lead(page).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '#/settings')
  state = 'not_sharing'
  await choose(page, 'Everyone')
  await expect(lead(page)).toContainText('A ranking is read by those who share in it.')
  await expect(lead(page)).toContainText('All players see your name and tag')
  expect(kept).toEqual([])
  state = 'ok'
  await lead(page).getByRole('button', { name: 'Share with everyone' }).click()
  await expect(lead(page)).toContainText('Nobody yet.')
  expect(kept).toEqual([{ results_share_everyone: true }])
  state = 'offline'
  await choose(page, 'Friends')
  await expect(lead(page)).toContainText('The server could not be reached.')
  await expect(table(page)).toHaveCount(0)
  state = 'ok'
  await lead(page).getByRole('button', { name: 'Try again' }).click()
  await expect(lead(page)).toContainText('Nobody yet. A friend’s result shows here')
})

test('while a ranking is read the page stays as it is and says so, and a slower older answer is never shown', async ({ page, core }) => {
  await answerResults(page)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await answerRankings(page, async ({ scope, kind }: Asked) => {
    if (scope === 'friends' && kind === 'teams') await held
    return undefined
  })
  await open(page, core.origin)
  const reading = page.getByRole('status').filter({ hasText: 'Reading' })
  const before = [await box(page.getByTestId('results-teams')), await box(page.getByRole('searchbox'))]
  await choose(page, 'Friends')
  await expect(reading).toHaveText('Reading the Friends ranking…')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Your teams') // still under its own name
  expect([await box(page.getByTestId('results-teams')), await box(page.getByRole('searchbox'))]).toEqual(before)
  expect(await page.getByTestId('results-teams').evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
  await choose(page, 'Everyone')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Teams')
  await expect(reading).toHaveCount(0)
  release()
  await page.waitForTimeout(400)
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Teams')
  await expect(teamsOf(page)).toHaveCount(rankingAnswer('everyone', null).teams.length)
})

test("in Anastasya's theme a change of ranking, team or filter changes the cards in place: none is made again or moves", async ({ page, core, api }) => {
  await api.put('/api/settings', { theme: 'anastasya' })
  await answerResults(page)
  await open(page, core.origin)
  await expect(teamsOf(page)).toHaveCount(3)
  const settled = () =>
    page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSAnimation) || animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity),
    )
  await settled()
  /** The two cards that stay, the table's card when it is there, and the faces in them. */
  const keep = () =>
    page.evaluate(() => {
      Object.assign(window, { kept: [...document.querySelectorAll('.rs .gb-panel'), ...document.querySelectorAll('.rs .rs-teams .rs-face img, .rs .rs-who img')] })
    })
  const after = () =>
    page.evaluate(() => {
      const kept = (window as unknown as { kept: Element[] }).kept
      const cards = [...document.querySelectorAll('.rs, .rs .gb-panel')]
      return {
        same: kept.every((node) => node.isConnected),
        moving: document
          .getAnimations()
          .filter((animation) => animation instanceof CSSAnimation && animation.playState === 'running')
          .filter((animation) => cards.includes((animation.effect as KeyframeEffect).target as Element))
          .map((animation) => (animation as CSSAnimation).animationName),
      }
    })

  await keep()
  await choose(page, 'Everyone') // three teams of one's own become six: the three rows' faces stay
  await expect(table(page)).toBeVisible()
  expect(await after()).toEqual({ same: true, moving: [] })
  await keep()
  await teamsOf(page).filter({ has: page.getByRole('img', { name: 'Arlecchino, Durin, Fischl, Chevreuse' }) }).click()
  await expect(lead(page)).toContainText('99,870')
  expect((await after()).moving).toEqual([])
  for (const name of ['Up to 8', 'Up to 3', 'Any']) {
    await choose(page, name)
    await expect(page.getByRole('status').filter({ hasText: 'Reading' })).toHaveCount(0)
    expect((await after()).moving, name).toEqual([])
  }
  await choose(page, 'Friends')
  await expect(page.getByTestId('results-teams').getByRole('heading')).toHaveText('Teams among friends')
  expect((await after()).moving).toEqual([])
  await keep()
  await choose(page, 'My teams')
  expect(await after()).toEqual({ same: false, moving: [] }) // the table and its faces go with the ranking
  expect(await page.locator('.rs .gb-panel').count()).toBe(2)
})

test('a thousand dots are drawn without a slow frame, and each says what it is to the pointer and to the keys', async ({ page, core }) => {
  await answerResults(page)
  await open(page, core.origin)
  await choose(page, 'Everyone')
  await expect(lead(page).locator('.rs-swarm circle').first()).toBeVisible()
  await page.evaluate(() => {
    const frames: number[] = []
    let last = performance.now()
    const tick = (now: number) => {
      frames.push(now - last)
      last = now
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    Object.assign(window, { frames })
  })
  const slowest = () => page.evaluate(() => Math.max(...(window as unknown as { frames: number[] }).frames))
  await teamsOf(page).filter({ has: page.getByRole('img', { name: 'Columbina, Ineffa, Sucrose, Flins' }) }).click()
  await expect(lead(page).locator('.rs-swarm circle')).toHaveCount(1000 + 1) // hers is below the thousand sent
  await page.waitForTimeout(100)
  expect(await slowest()).toBeLessThan(150)

  const swarm = lead(page).locator('.rs-swarm')
  const chart = await box(swarm)
  const dot = lead(page).locator('.rs-swarm circle[data-place="1"]')
  await dot.hover({ force: true })
  await expect(swarm.getByRole('tooltip')).toContainText(/DPS.*#1, \d+ extra cop/s)
  await page.mouse.move(chart.x - 40, chart.y)
  await expect(swarm.getByRole('tooltip')).toHaveCount(0)
  await dot.focus()
  await expect(swarm.getByRole('tooltip')).toContainText('#1,')
  await page.keyboard.press('ArrowLeft')
  await expect(swarm.getByRole('tooltip')).toContainText('#2,')
  await page.keyboard.press('Home')
  await expect(swarm.getByRole('tooltip')).toContainText('#1,204,')
  expect(await swarm.locator('circle[tabindex="0"]').count()).toBe(1)
})

test('without a result of her own the page says how to get one, and a sharer sees the rankings', async ({ page, core }) => {
  const sharing: Results = { ...NO_RESULTS, sharing: { state: 'on', friends: true, everyone: false, refused: [] } }
  await answerResults(page, sharing)
  await open(page, core.origin)
  await expect(page.getByRole('radio', { name: 'Friends', exact: true })).toBeVisible()
  await expect(page.getByTestId('results-first')).toHaveCount(0)
  await choose(page, 'Friends')
  await expect(teamsOf(page)).not.toHaveCount(0)
  expect(RESULTS.teams.length).toBeGreaterThan(0)
})

test('Settings has the two switches, off at first, with what others see beside each, and says when one was not done', async ({ page, core }) => {
  let kept: Record<string, unknown> = { results_share_friends: false, results_share_everyone: false }
  await page.route('**/api/settings', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') {
      const answer = await route.fetch()
      return route.fulfill({ json: { ...(await answer.json()), ...kept } })
    }
    const changes = request.postDataJSON() as Record<string, unknown>
    if (changes.results_share_everyone === false) return route.fulfill({ status: 502, json: { error: 'Not done: the server could not be reached.' } })
    kept = { ...kept, ...changes }
    return route.fulfill({ json: {} })
  })
  await answerResults(page)
  await page.goto(`${core.origin}/#/settings`)
  const group = page.getByRole('region', { name: 'Map results' })
  await expect(group).toContainText('Friends see your results beside theirs.')
  await expect(group).toContainText('All players see your name and tag, your team with its constellations and weapons, and your best result with it.')
  const friends = group.getByRole('button', { name: 'Share with friends' })
  const everyone = group.getByRole('button', { name: 'Share with everyone' })
  await expect(friends).toHaveAttribute('aria-pressed', 'false')
  await expect(everyone).toHaveAttribute('aria-pressed', 'false')
  expect(kept).toEqual({ results_share_friends: false, results_share_everyone: false }) // nothing without a press
  await everyone.click()
  await expect(everyone).toHaveAttribute('aria-pressed', 'true')
  expect(kept.results_share_everyone).toBe(true)
  await everyone.click()
  await expect(group).toContainText('Not done: the server could not be reached.')
  await expect(everyone).toHaveAttribute('aria-pressed', 'true')
})

test('signed out, a switch cannot be turned on, and says why', async ({ page, core }) => {
  const sent: unknown[] = []
  await page.route('**/api/settings', (route) => {
    if (route.request().method() === 'GET') return route.fallback()
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: {} })
  })
  await answerResults(page, { ...RESULTS, sharing: { state: 'signed_out', friends: false, everyone: false, refused: [] } })
  await page.goto(`${core.origin}/#/settings`)
  const group = page.getByRole('region', { name: 'Map results' })
  await expect(group).toContainText('Sharing needs a sign-in, under Online on this page.')
  const friends = group.getByRole('button', { name: 'Share with friends' })
  await expect(friends).toHaveAttribute('aria-disabled', 'true')
  await friends.click({ force: true })
  expect(sent).toEqual([])
})

test('a result the server would not take says why beside it in My tests', async ({ page, core }) => {
  const team = RESULTS.teams.find((one) => one.tests.length === 13)!
  const refused = [{ id: team.tests[0].id, why: 'This result was sent from another account.' }]
  await answerResults(page, { ...RESULTS, sharing: { state: 'on', friends: true, everyone: true, refused } })
  await open(page, core.origin)
  await choose(page, 'My tests')
  await page.locator('.rs-strip button').nth(2).click()
  const tests = page.getByTestId('results-tests')
  await expect(tests.locator('.rs-tx').first()).toContainText('Not shared: This result was sent from another account.')
  await expect(tests.locator('.rs-tx').nth(1)).not.toContainText('Not shared')
})

test('a best without a check is not in Everyone, and the page says so where her place would be', async ({ page, core }) => {
  await answerResults(page, { ...RESULTS, sharing: { state: 'on', friends: false, everyone: true, refused: [] } })
  await answerRankings(page, ({ kind, scope, team, max, matched }) => {
    if (kind !== 'team') return undefined
    const answer = rankTeamAnswer(scope, team, max, matched)
    const rows = answer.rows.filter((row) => !row.mine)
    return { ...answer, players: rows.length, my_place: null, rows, dots: rows.map((row) => [row.dps, row.extra]) }
  })
  await open(page, core.origin)
  await choose(page, 'Everyone')
  await expect(lead(page)).toContainText('Your best with this team has no check from the map, so it is not in this ranking.')
})
