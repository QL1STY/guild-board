import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { layoutOf, widgetById } from '../e2e/board.ts'
import { type Core, expect, test } from '../e2e/fixtures.ts'
import { answerResults, HEAR_STREAM, RESULTS_NOW } from '../e2e/results-answers.ts'
import { NAMES } from '../src/results/report.ts'
import { snap } from './snap.ts'

/**
 * `npm run screens:teaser`: the pages the teaser of 3.0 shows, each kept as the app's own elements and styles (snap.ts), into `ui/` of its
 * storyboard, the folder GB_TEASER_DIR names (it is no part of the public tree; without it nothing is taken). The demo's made-up account
 * in the usual window, the winter decorations off. The characters' portraits are those the player's map draws out of shapes; nothing is
 * fetched.
 */
const here = path.resolve(process.env.GB_TEASER_DIR ?? '.')
test.skip(process.env.GB_TEASER_DIR === undefined, 'GB_TEASER_DIR names no folder')
const UI = path.join(here, 'ui')
const CHECK = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'build', 'teaser', 'pages')
const TAG = { tag: '@teaser' }
type Emblems = { FACES: string[]; faceFile: (name: string) => string; coin: (name: string, size?: number, rim?: boolean, face?: string | null) => string; EMBLEM: Record<string, { element: string }> }
let emblems: Emblems

test.use({ demoNow: RESULTS_NOW, viewport: { width: 1640, height: 1000 } })
test.beforeAll(async () => {
  emblems = (await import(pathToFileURL(path.join(here, 'emblems.js')).href)) as Emblems // here, so that a tree without the storyboard can still list its tests
})

const picture = (name: string, element = 'cryo') => {
  const face = emblems.FACES.includes(name) ? `data:image/webp;base64,${readFileSync(path.join(here, emblems.faceFile(name))).toString('base64')}` : null
  return emblems.coin(name in emblems.EMBLEM ? name : element.toLowerCase(), 256, false, face)
}

/** Every character the core names gets its coin, wherever an answer has one with no picture. */
async function portraits(page: Page): Promise<void> {
  await page.route('**/api/icon/results.face.*', (route) => route.fulfill({ contentType: 'image/svg+xml', body: picture(NAMES[Number(route.request().url().split('.').pop()) % 10_000_000] ?? '') }))
  await page.route('**/api/icon/teaser.*', (route) => {
    const [, element, name] = decodeURIComponent(route.request().url()).split('teaser.')[1].match(/^(\w+)\.(.*)$/) ?? ['', 'cryo', '']
    return route.fulfill({ contentType: 'image/svg+xml', body: picture(name, element) })
  })
  await page.route(/\/api\/(characters|plan|today|endgame)([/?].*)?$/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback()
    const response = await route.fetch()
    const json = await response.json().catch(() => null)
    if (json === null) return route.fulfill({ response })
    const walk = (one: unknown): void => {
      if (Array.isArray(one)) return one.forEach(walk)
      if (one === null || typeof one !== 'object') return
      const it = one as Record<string, unknown>
      if (typeof it.name === 'string' && typeof it.element === 'string' && 'icon' in it && !it.icon) it.icon = `/api/icon/teaser.${it.element}.${encodeURIComponent(it.name)}`
      Object.values(it).forEach(walk)
    }
    walk(json)
    return route.fulfill({ response, json })
  })
}

/** Keeps the page once it is what the film is to show: in the theme asked for and with nothing of the season on it. */
async function keep(page: Page, name: string, theme = 'slate'): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
  await expect(page.getByTestId('lights')).toHaveCount(0)
  await snap(page, UI, name, CHECK)
}

test.beforeEach(async ({ page, core, api }) => {
  await api.put('/api/settings', { theme: 'slate', winter_decorations: false, streak_on_plate: true })
  await portraits(page)
  // The page may have asked for the settings before they were changed.
  await page.goto(`${core.origin}/#/board`)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'slate')
})

test('the rankings', TAG, async ({ page, core }) => {
  await answerResults(page)
  await portraits(page) // after the answers' own drawn faces, so that these are asked first
  await page.goto(`${core.origin}/#/results`)
  await expect(page.getByTestId('results-team')).toContainText('DPS')
  await keep(page, 'results-mine')
  await page.getByRole('radio', { name: 'Friends', exact: true }).click()
  await expect(page.getByText('Players with this team')).toBeVisible()
  await keep(page, 'results-friends')
  await page.getByRole('radio', { name: 'Everyone', exact: true }).click()
  await expect(page.locator('.rs-swarm circle')).toHaveCount(212)
  await keep(page, 'results-everyone')
  await page.getByRole('radio', { name: 'Up to 8', exact: true }).click()
  await expect(page.locator('.rs-swarm circle')).not.toHaveCount(212)
  await keep(page, 'results-some')
})

test('the message over the game', TAG, async ({ page, core }) => {
  await page.addInitScript(HEAR_STREAM)
  await answerResults(page)
  await portraits(page)
  await page.goto(`${core.origin}/#/overlay`)
  await page.reload()
  await expect(page.getByTestId('overlay')).toBeAttached()
  const said = { type: 'map_result', outcome: 'record', dps: 346910, characters: [10000147, 10000058, 10000150, 10000149], by: 12480, best: 346910, at: null }
  await page.evaluate((data) => { ;(window as unknown as { stream: EventSource }).stream.dispatchEvent(new MessageEvent('map_result', { data })) }, JSON.stringify(said))
  await expect(page.getByTestId('results-said')).toBeVisible()
  await snap(page, UI, 'message', CHECK)
})

test('the year', TAG, async ({ page, core }) => {
  await page.goto(`${core.origin}/#/stats/year`)
  await expect(page.getByTestId('year-hero')).toBeVisible()
  await keep(page, 'year')
})

test('the ledger', TAG, async ({ page, core }) => {
  await page.goto(`${core.origin}/#/ledger`)
  await expect(page.getByTestId('ledger-wishes')).toBeVisible()
  await expect(page.getByTestId('ledger-chart-label')).toBeVisible()
  await keep(page, 'ledger')
})

test('the simulator, before a piece is changed and after', TAG, async ({ page, core }) => {
  await page.goto(`${core.origin}/#/characters/sandrone/plan`)
  await expect(page.locator('.pp-piece[data-slot="flower"]')).toContainText('42.8')
  await page.locator('.pp-piece[data-slot="goblet"]').click()
  await expect(page.locator('.pp-editor select').first()).toBeVisible()
  await keep(page, 'simulator-before')
  await page.locator('.pp-editor select').nth(1).selectOption('cd') // a substat that helps
  await expect(page.locator('.pp-verdict .v')).toHaveText(/^Hits harder: /)
  await keep(page, 'simulator-after')
})

const board = async (page: Page, core: Core, api: Parameters<typeof layoutOf>[0], widgets: { id: string; type: string; w: number; h: number; x: number; y: number }[]) => {
  const { revision } = await layoutOf(api)
  await api.put('/api/layouts/board', { revision, widgets: widgets.map((one) => ({ ...one, settings: {} })) })
  await page.goto(`${core.origin}/#/board`)
  await page.reload()
  for (const one of widgets) await expect(widgetById(page, one.id)).toBeVisible()
}

test('a Board with no gap in it', TAG, async ({ page, core, api }) => {
  await answerResults(page) // for the faces' addresses
  await portraits(page)
  await board(page, core, api, [
    { id: 't-resin', type: 'resin', w: 2, h: 2, x: 0, y: 0 },
    { id: 't-expeditions', type: 'expeditions', w: 3, h: 2, x: 2, y: 0 },
    { id: 't-streak', type: 'streak', w: 3, h: 2, x: 5, y: 0 },
    { id: 't-calendar', type: 'calendar', w: 6, h: 4, x: 0, y: 2 },
    { id: 't-next', type: 'next-up', w: 2, h: 4, x: 6, y: 2 },
    { id: 't-pity', type: 'pity', w: 2, h: 2, x: 0, y: 6 },
    { id: 't-savings', type: 'savings', w: 2, h: 2, x: 2, y: 6 },
    { id: 't-endgame', type: 'endgame-resets', w: 2, h: 2, x: 4, y: 6 },
    { id: 't-friends', type: 'friends-online', w: 2, h: 2, x: 6, y: 6 },
  ])
  // The window ends where the last row does, as far below it as the page's own margin.
  const end = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-widget]')].map((one) => one.getBoundingClientRect().bottom)))
  await page.setViewportSize({ width: 1640, height: Math.ceil(end) + 20 })
  // A player's own account has faces where the demo draws a bust.
  await page.evaluate(async (faces) => {
    const all = [...document.querySelectorAll('[data-widget=t-expeditions] .pic, [data-widget=t-calendar] .pic')]
    await Promise.all(all.map((one, i) => { const image = new Image(); image.src = `/api/icon/results.face.${10_000_000 + faces[i % faces.length]}`; one.querySelector('img')?.remove(); one.prepend(image); return image.decode() }))
  }, [31, 43, 96, 123, 90, 149, 147, 116, 120, 125, 150, 58, 31, 43, 123])
  await page.waitForTimeout(500)
  await keep(page, 'board')
})

test('the streak, before a restore and after', TAG, async ({ page, core, api }) => {
  await board(page, core, api, [{ id: 't-streak', type: 'streak', w: 4, h: 2, x: 0, y: 0 }])
  await expect(widgetById(page, 't-streak')).toContainText('was missed')
  await keep(page, 'streak-before')
  await widgetById(page, 't-streak').getByRole('button', { name: /Restore/ }).click()
  await expect(widgetById(page, 't-streak')).not.toContainText('was missed')
  await page.waitForTimeout(1500)
  await keep(page, 'streak-after')
})
