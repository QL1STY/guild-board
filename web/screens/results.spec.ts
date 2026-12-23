import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { NO_RESULTS, RESULTS } from '../src/fixtures/results.ts'
import { type Core, expect, test } from '../e2e/fixtures.ts'
import { answerResults, HEAR_STREAM, RESULTS_NOW } from '../e2e/results-answers.ts'
import { SCREENS_OUT } from './out.ts'

/**
 * `npm run screens:results`: the Results page, the overlay's words and the settings, each in the usual window,
 * 1,640 × 1,100, and full screen on 2,560 × 1,400 as the window's zoom shows it, compared by eye with the accepted mockup of
 * the Results design (results.html). The results are made up (fixtures/results.ts) and
 * the faces drawn.
 */

const FOLDER = path.join(SCREENS_OUT, '2026-12-22-results-screens')
const RESULT_TAG = '@results'
const ZOOM = 2560 / 1640
const SIZES = [
  { suffix: '', viewport: { width: 1640, height: 1100 }, scale: 1 },
  { suffix: '-2560', viewport: { width: 1640, height: Math.round(1400 / ZOOM) }, scale: ZOOM },
]

test.use({ demoNow: RESULTS_NOW })
test.beforeAll(() => mkdirSync(FOLDER, { recursive: true }))

/** The pictures' still frame (e2e/fixtures.ts), for a browser of the test's own. */
const still = () => {
  ;(window as Window & { gbStill?: boolean }).gbStill = true
}

async function shot(page: Page, name: string): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(() => [...document.images].every((image) => image.hidden || (image.complete && image.naturalWidth > 0)))
  await page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== 'running'))
  await page.screenshot({ path: path.join(FOLDER, `${name}.png`) })
}

const results = async (page: Page, core: Core) => {
  await page.goto(`${core.origin}/#/results`)
  await expect(page.getByTestId('results-team')).toContainText('DPS')
}

const view = async (page: Page, name: 'My tests' | 'Summary') => {
  await page.getByRole('radio', { name, exact: true }).click()
  await page.mouse.move(0, 0)
}

/** A ranking of friends or everyone, chosen and read. */
const ranked = (name: 'Friends' | 'Everyone', more?: (page: Page) => Promise<void>) => async (page: Page, core: Core) => {
  await results(page, core)
  await page.getByRole('radio', { name, exact: true }).click()
  await expect(page.getByTestId('results-players')).toBeVisible()
  await more?.(page)
  await page.mouse.move(0, 0)
}

type Scene = { name: string; theme?: string; model?: typeof RESULTS; open: (page: Page, core: Core) => Promise<void> }

const SCENES: Scene[] = [
  { name: 'ranking', open: results },
  { name: 'ranking-friends', open: ranked('Friends') },
  { name: 'ranking-everyone', open: ranked('Everyone') },
  { name: 'ranking-everyone-foot', open: ranked('Everyone', async (page) => { await page.getByTestId('results-players').getByRole('button').last().scrollIntoViewIfNeeded() }) },
  { name: 'ranking-everyone-thousand', open: ranked('Everyone', async (page) => { await page.getByTestId('results-teams').getByRole('button').filter({ has: page.getByRole('img', { name: 'Columbina, Ineffa, Sucrose, Flins' }) }).click(); await expect(page.getByTestId('results-team')).toContainText('1,204') }) },
  { name: 'ranking-everyone-tip', open: async (page, core) => { await ranked('Everyone')(page, core); await page.locator('.rs-swarm circle[data-place="1"]').hover({ force: true }) } },
  { name: 'ranking-everyone-parchment', theme: 'parchment', open: ranked('Everyone') },
  { name: 'ranking-everyone-midnight', theme: 'midnight', open: ranked('Everyone') },
  { name: 'ranking-everyone-mist', theme: 'mist', open: ranked('Everyone') },
  { name: 'ranking-everyone-anastasya', theme: 'anastasya', open: ranked('Everyone') },
  { name: 'ranking-everyone-anastasya-night', theme: 'anastasya-night', open: ranked('Everyone') },
  { name: 'ranking-everyone-natlan', theme: 'natlan', open: ranked('Everyone') },
  { name: 'ranking-friends-sumeru', theme: 'sumeru', open: ranked('Friends') },
  { name: 'my-tests', open: async (page, core) => { await results(page, core); await view(page, 'My tests'); await page.locator('.rs-strip button').nth(2).click(); await page.mouse.move(0, 0) } },
  { name: 'my-tests-foot', open: async (page, core) => { await results(page, core); await view(page, 'My tests'); await page.locator('.rs-strip button').nth(2).click(); await page.getByTestId('results-tests').scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.mouse.move(0, 0) } },
  { name: 'summary', open: async (page, core) => { await results(page, core); await view(page, 'Summary') } },
  { name: 'first', model: NO_RESULTS, open: async (page, core) => { await page.goto(`${core.origin}/#/results`); await expect(page.getByTestId('results-first')).toBeVisible() } },
  {
    name: 'added',
    open: async (page, core) => {
      await results(page, core)
      await page.getByTestId('results-file').setInputFiles(path.resolve(FOLDER, '..', '..', 'web', 'src', 'fixtures', 'report-pages', 'danica-yae-odette-anastasya.png'))
      await expect(page.getByTestId('results-said')).toBeVisible()
    },
  },
  { name: 'settings', open: async (page, core) => { await page.goto(`${core.origin}/#/settings`); const group = page.getByRole('region', { name: 'Map results' }); await group.evaluate((element) => element.scrollIntoView({ block: 'center' })); await expect(group).toContainText('reads the result on the screen') } },
  { name: 'ranking-parchment', theme: 'parchment', open: results },
  { name: 'ranking-anastasya-night', theme: 'anastasya-night', open: results },
  { name: 'my-tests-anastasya', theme: 'anastasya', open: async (page, core) => { await results(page, core); await view(page, 'My tests') } },
  { name: 'summary-midnight', theme: 'midnight', open: async (page, core) => { await results(page, core); await view(page, 'Summary') } },
]

const SAID = { outcome: 'record', dps: 346910, characters: [10000147, 10000058, 10000150, 10000149], by: 12480, best: 346910, at: null }

for (const size of SIZES) {
  for (const scene of SCENES) {
    test(`results: ${scene.name}${size.suffix}`, { tag: RESULT_TAG }, async ({ browser, core, api }) => {
      await api.put('/api/settings', { theme: scene.theme ?? 'slate' })
      const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: size.scale })
      try {
        await context.addInitScript(still)
        await context.request.get(core.launch, { maxRedirects: 0 })
        const page = await context.newPage()
        await answerResults(page, scene.model ?? RESULTS, SAID)
        await scene.open(page, core)
        await shot(page, `${scene.name}${size.suffix}`)
      } finally {
        await context.close()
      }
    })
  }

  test(`results: the overlay's words${size.suffix}`, { tag: RESULT_TAG }, async ({ browser, core, api }) => {
    void api
    const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: size.scale })
    try {
      await context.addInitScript(still)
      await context.request.get(core.launch, { maxRedirects: 0 })
      const page = await context.newPage()
      await page.addInitScript(HEAR_STREAM)
      await answerResults(page)
      await page.goto(`${core.origin}/#/overlay`)
      await page.reload() // the stand-in for the stream is in the page from its next load on
      await expect(page.getByTestId('overlay')).toBeAttached()
      // A dark stand-in for the game behind the see-through page.
      await page.evaluate(() => {
        document.documentElement.style.background = 'linear-gradient(135deg, #0B1020 0%, #1E2A3A 55%, #26331F 100%) fixed' // the core's policy refuses a style tag
      })
      await page.evaluate((data) => {
        ;(window as unknown as { stream: EventSource }).stream.dispatchEvent(new MessageEvent('map_result', { data }))
      }, JSON.stringify({ type: 'map_result', ...SAID }))
      await expect(page.getByTestId('results-said')).toBeVisible()
      await shot(page, `overlay${size.suffix}`)
    } finally {
      await context.close()
    }
  })
}
