import type { Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { putFirst, widgetById } from '../e2e/board.ts'
import { type Api, type Core, expect, test, WINTER_NOW } from '../e2e/fixtures.ts'
import type { Achievements } from '../src/types.ts'
import { SCREENS_OUT } from './out.ts'

/*
 * The promo footage for Claude's design system (the winter design, section 11.2), which only `npm run promo` films: scripted
 * scenes of the demo, in a headless Edge at 1920 × 1080 and in a portrait 1080 × 1350, each a few seconds, on the demo's Sunday
 * 20 December 2026, in the winter season, with the window's motion running (not the pictures' still frame):
 *   - board-anastasya-night: the Board in Anastasya night, with the lights, the snow and her sky;
 *   - theme-switch: the Board on Parchment, switched to Anastasya and back, as a change in Settings switches it;
 *   - streak-restore: the streak's panel opened from the top bar, and Restore pressed: Saturday the 19th, missed, is restored
 *     and the run of 1 day joins up to 9;
 *   - achievements-version: the Achievements page, filtered to a version, then scrolled under its bar;
 *   - pulls-7-3: the Pulls page with the demo's 7.3 banners, scrolled.
 * Each scene is filmed with Chrome DevTools' screencast (`Page.startScreencast`, every frame, PNG), each frame kept with the time
 * the browser gave it, into `promo/.frames/<scene>[-portrait]/` of the pictures' folder (`screenshots`, which git ignores, or the
 * folder GB_SCREENS_DIR names) with `frames.json`; `screens/encode.mjs` then makes each a 60 fps MP4 in `promo/`, timed by those
 * times. The demo's data is made up; the demo core never sees the game (`--demo-no-game`).
 */

const PROMO = '@promo'
const FILMED = path.join(SCREENS_OUT, 'promo', '.frames')

test.use({ demoNow: WINTER_NOW, still: false })

const SIZES = [
  { suffix: '', width: 1920, height: 1080 },
  { suffix: '-portrait', width: 1080, height: 1350 },
] as const

/** The Commission streak widget, first on the demo's Board. */
const STREAK = { id: 'promo-streak', type: 'streak', w: 3, h: 2, settings: {} }

type Frame = { file: string; t: number }

/**
 * Films what `act` does on the page: every frame the screencast sends, as a PNG with the time the browser gave it (seconds), and
 * when the filming ended, into `folder`, which is emptied first.
 */
async function film(page: Page, folder: string, act: () => Promise<void>): Promise<void> {
  fs.rmSync(folder, { recursive: true, force: true })
  fs.mkdirSync(folder, { recursive: true })
  const { width, height } = page.viewportSize()!
  const session = await page.context().newCDPSession(page)
  const frames: Frame[] = []
  const writes: Promise<void>[] = []
  session.on('Page.screencastFrame', (event) => {
    const file = `f${String(frames.length).padStart(5, '0')}.png`
    frames.push({ file, t: event.metadata.timestamp ?? Date.now() / 1000 })
    writes.push(fs.promises.writeFile(path.join(folder, file), Buffer.from(event.data, 'base64')))
    session.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined) // the next frame comes once this one is taken
  })
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: width, maxHeight: height })
  const started = Date.now() / 1000
  await act()
  const ended = Date.now() / 1000
  await session.send('Page.stopScreencast')
  await Promise.all(writes)
  await session.detach()
  expect(frames.length, 'the screencast sent no frame').toBeGreaterThan(0)
  fs.writeFileSync(path.join(folder, 'frames.json'), JSON.stringify({ width, height, started, ended, frames }))
}

/** Waits for the fonts and the pictures, and puts the pointer out of the way. */
async function ready(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.hidden || !image.getBoundingClientRect().width || (image.complete && image.naturalWidth > 0)),
  )
  await page.mouse.move(0, 0)
}

/** Scrolls the window smoothly to `top`, and waits while it goes. */
async function glide(page: Page, top: number, ms: number): Promise<void> {
  await page.evaluate((to) => window.scrollTo({ top: to, behavior: 'smooth' }), top)
  await page.waitForTimeout(ms)
}

async function openBoard(page: Page, core: Core): Promise<void> {
  await page.goto(`${core.origin}/#/board`)
  await expect(widgetById(page, STREAK.id)).toBeVisible()
  await expect(page.getByTestId('lights')).toHaveCount(1)
}

type Scene = {
  name: string
  /** Done through the core before the page loads: the look, the layout. */
  prepare: (api: Api) => Promise<void>
  /** Opens the page, ready to be filmed. */
  open: (page: Page, core: Core, api: Api) => Promise<void>
  /** What is filmed. */
  act: (page: Page, api: Api) => Promise<void>
}

const SCENES: Scene[] = [
  {
    name: 'board-anastasya-night',
    prepare: async (api) => {
      await api.put('/api/settings', { theme: 'anastasya-night', streak_on_plate: true })
      await putFirst(api, STREAK)
    },
    open: async (page, core) => {
      await openBoard(page, core)
      await page.waitForTimeout(1_500) // her veil has faded in (1.2 s)
    },
    act: async (page) => {
      await page.waitForTimeout(7_000)
    },
  },
  {
    name: 'theme-switch',
    prepare: async (api) => {
      await api.put('/api/settings', { theme: 'parchment', streak_on_plate: true })
      await putFirst(api, STREAK)
    },
    open: openBoard,
    act: async (page, api) => {
      await page.waitForTimeout(1_500)
      await api.put('/api/settings', { theme: 'anastasya' }) // the window hears of it as of a change in Settings
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'anastasya')
      await page.waitForTimeout(4_000)
      await api.put('/api/settings', { theme: 'parchment' })
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'parchment')
      await page.waitForTimeout(1_500)
    },
  },
  {
    name: 'streak-restore',
    prepare: async (api) => {
      await api.put('/api/settings', { theme: 'parchment', streak_on_plate: true })
      await putFirst(api, STREAK)
    },
    open: async (page, core) => {
      await openBoard(page, core)
      await expect(page.getByTestId('streak-cell')).toContainText('Saturday missed · restore it')
    },
    act: async (page) => {
      await page.waitForTimeout(1_000)
      await page.getByTestId('streak-cell').getByRole('button', { name: /Commission streak/ }).click()
      const panel = page.getByTestId('streak-panel')
      await expect(panel).toBeVisible()
      await page.waitForTimeout(1_800)
      await panel.getByRole('button', { name: 'Restore streak' }).click()
      await expect(page.getByTestId('note').locator('.note-text')).toHaveText('Restored Saturday')
      await expect(panel.getByRole('heading', { name: '9 days in a row' })).toBeVisible()
      await page.waitForTimeout(2_500)
      await page.keyboard.press('Escape')
      await page.mouse.move(0, 0)
      await page.waitForTimeout(1_200)
    },
  },
  {
    name: 'achievements-version',
    prepare: async (api) => {
      await api.put('/api/settings', { theme: 'parchment' })
    },
    open: async (page, core) => {
      await page.goto(`${core.origin}/#/achievements`)
      await expect(page.getByTestId('ach-group').first()).toBeVisible()
    },
    act: async (page, api) => {
      // The newest version among the opening category's cards, so that the filter shows some.
      const opening = await api.get<Achievements>('/api/achievements')
      const versions = [...new Set(opening.groups.map((group) => group.stages[0].version))]
      const newest = versions.sort((one, other) => other.localeCompare(one, 'en', { numeric: true }))[0]!
      await page.waitForTimeout(1_200)
      await page.getByRole('combobox', { name: 'Version' }).selectOption(newest)
      await expect(page.getByTestId('ach-group').first()).toContainText(`Added in ${newest}`)
      await page.mouse.move(0, 0)
      await page.waitForTimeout(1_800)
      await page.getByRole('combobox', { name: 'Version' }).selectOption('')
      await page.mouse.move(0, 0)
      await page.waitForTimeout(1_000)
      await glide(page, 600, 1_600)
      await page.waitForTimeout(1_200)
    },
  },
  {
    name: 'pulls-7-3',
    prepare: async (api) => {
      await api.put('/api/settings', { theme: 'parchment' })
    },
    open: async (page, core) => {
      await page.goto(`${core.origin}/#/pulls`)
      await expect(page.getByTestId('pity-card').first()).toBeVisible()
    },
    act: async (page) => {
      await page.waitForTimeout(2_200)
      await glide(page, 700, 1_800)
      await page.waitForTimeout(1_800)
    },
  },
]

for (const scene of SCENES) {
  for (const size of SIZES) {
    test(`promo: ${scene.name}${size.suffix}`, { tag: PROMO }, async ({ page, core, api }) => {
      test.setTimeout(120_000)
      await page.setViewportSize({ width: size.width, height: size.height })
      await scene.prepare(api)
      await page.reload() // the page fixture loaded the page before the look was set
      await scene.open(page, core, api)
      await ready(page)
      await film(page, path.join(FILMED, `${scene.name}${size.suffix}`), () => scene.act(page, api))
    })
  }
}
