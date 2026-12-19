import type { Browser, Locator, Page } from '@playwright/test'
import path from 'node:path'
import { changeAnswer } from '../e2e/answers.ts'
import { layoutOf, putFirst, widgetById } from '../e2e/board.ts'
import { type Api, type Core, expect, test, WINTER_NOW } from '../e2e/fixtures.ts'
import type { Achievements, Status, Streak, StreakDayState, Widget } from '../src/types.ts'
import { SCREENS_OUT } from './out.ts'

/*
 * The winter release's pictures, which only `npm run screens:winter` takes, to be looked at against the winter design
 * (`2026-12-17-guild-board-winter-2-3-0-design.md`, sections 6 to 10) and the accepted mockup's pictures
 * (`assets/2026-12-17-winter-mockups/pictures/`). Each is what the window shows in the player's usual window, 1,640 × 1,100, and
 * full screen on their 2,560-pixel display as the window's zoom shows it (the page lays out as the usual window, enlarged), once
 * the fonts are in and the motion has settled, on the demo's Sunday 20 December 2026, in the season, with the decorations on:
 *   - the Board in Anastasya, Anastasya night and Snezhnaya night, the streak's widget first on the demo's Board and its cell on the
 *     top bar;
 *   - the streak's states in its three places (the top bar's cell, the profile card's foot, and the widget at 2 × 2, 3 × 2 and
 *     2 × 1), on Parchment and Anastasya night: broken (Saturday missed, offered for a restore, as the demo has it), restored
 *     (Restore pressed), done, due (1 of 4 today), with a day not read yet, and with no history;
 *   - the top bar's panel open, broken, due and done, on the same two;
 *   - the Achievements page with all versions and filtered to one, its bar a card over the snow on Parchment and over her sky on
 *     Anastasya night, at the top and scrolled;
 *   - the theme picker on Anastasya night, with the Characters mark.
 * Every picture is of the still frame (`still`, playwright.screens.config.ts): the sky is drawn once from a fixed seed and the
 * endless motion is paused. The states other than broken and restored are the demo's status edited in the answers the page gets.
 * The demo's data is made up.
 *
 * They go into the folder 2026-12-17-winter-screens of the directory GB_SCREENS_DIR names (the design's assets folder), else of
 * `screenshots`.
 */

const FOLDER = path.join(SCREENS_OUT, '2026-12-17-winter-screens')
const WINTER = '@winter'

test.use({ demoNow: WINTER_NOW })

/** The two looks the mockup drew the streak in: the base and a dark theme with a sky. */
const STREAK_LOOKS = ['parchment', 'anastasya-night'] as const

/** Waits until no animation or transition runs (a paused one rests) and every counted number shows its value (look pass spec 6.3). */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const moving = document.getAnimations().some((animation) => animation.playState === 'running')
    const counting = [...document.querySelectorAll('span[aria-hidden="true"] + .sr-only')].some(
      (real) => real.previousElementSibling?.textContent !== real.textContent,
    )
    return !moving && !counting
  })
}

type ShotOptions = {
  /** How far down the page is scrolled for the picture; the top by default. */
  scroll?: number
  /** The element alone, instead of the window. */
  only?: Locator
}

/** The window's picture, or of one element, once the fonts and pictures are in and the motion has settled; the pointer is out of the window. */
async function shot(page: Page, name: string, options: ShotOptions = {}): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(() =>
    [...document.images].every((image) => image.hidden || (image.complete && image.naturalWidth > 0)),
  )
  await page.evaluate((top) => window.scrollTo(0, top), options.scroll ?? 0)
  await page.mouse.move(0, 0)
  await settled(page)
  if (options.only === undefined) await page.screenshot({ path: path.join(FOLDER, `${name}.png`) })
  else await options.only.screenshot({ path: path.join(FOLDER, `${name}.png`) })
}

/** Sets a day of the streak's two weeks to a state. */
function setDay(streak: Streak, day: string, state: StreakDayState): void {
  for (const week of streak.weeks) for (const one of week.days) if (one.day === day) one.state = state
}

/**
 * The streak's states. On the demo's Sunday 20 December, once the start's sync has read today's notes, today is done, Saturday
 * the 19th was missed and is offered for a restore, and the run is 1 day: broken. Restore joins 12 to 20 December: 9 days.
 */
type StreakState = {
  name: string
  /** Done through the core before the page loads (a restore). */
  prepare?: (api: Api) => Promise<void>
  /** An edit of the status's streak, made in the answers the page gets. */
  edit?: (streak: Streak) => void
}

const STREAK_STATES: StreakState[] = [
  { name: 'broken' },
  {
    name: 'restored',
    prepare: async (api) => {
      await api.post('/api/streak/restore', { day: '2026-12-19' })
    },
  },
  {
    name: 'done',
    edit: (streak) => {
      setDay(streak, '2026-12-19', 'done')
      Object.assign(streak, { now: 9, offer: null })
    },
  },
  {
    name: 'due',
    edit: (streak) => {
      setDay(streak, '2026-12-19', 'done')
      setDay(streak, '2026-12-20', 'due')
      Object.assign(streak, { now: 8, offer: null, today: { state: 'due', done: 1, of: 4 } })
    },
  },
  {
    // Saturday not read yet: it neither counts nor breaks the run (the winter design, 7.2).
    name: 'pending',
    edit: (streak) => {
      setDay(streak, '2026-12-19', 'pending')
      Object.assign(streak, { now: 8, offer: null })
    },
  },
  {
    // No history read: the top bar and the profile card show nothing, the widget says how the streak is counted.
    name: 'none',
    edit: (streak) => {
      Object.assign(streak, { known: false, now: 0, longest: 0, weeks: [], offer: null, restores_left: 0, next_restore: null })
    },
  },
]

/** The widget at its three sizes, side by side: 2 × 2 (where it is added), 3 × 2 and 2 × 1. */
const STREAK_WIDGETS: Widget[] = [
  { id: 'sk-22', type: 'streak', w: 2, h: 2, x: 0, y: 0, settings: {} },
  { id: 'sk-32', type: 'streak', w: 3, h: 2, x: 2, y: 0, settings: {} },
  { id: 'sk-21', type: 'streak', w: 2, h: 1, x: 5, y: 0, settings: {} },
]

/** The look and the streak's cell on the top bar (off by default), before the page loads. */
async function prepareLook(api: Api, theme: string): Promise<void> {
  await api.put('/api/settings', { theme, streak_on_plate: true })
}

/** The streak's three widgets on the Board, and the state's edit and restore, before the page loads. */
async function prepareStreak(page: Page, api: Api, state: StreakState): Promise<void> {
  const { revision } = await layoutOf(api)
  await api.put('/api/layouts/board', { revision, widgets: STREAK_WIDGETS })
  await state.prepare?.(api)
  const edit = state.edit
  if (edit !== undefined) {
    await page.route('**/api/events', (route) => route.abort()) // only the edited status reaches the page
    await changeAnswer<Status>(page, '/api/status', (status) => {
      if (status.streak !== null) edit(status.streak)
    })
  }
}

/** Opens the Board with its widgets shown, the streak's places as the state has them. */
async function openStreakBoard(page: Page, core: Core, state: StreakState): Promise<void> {
  await page.goto(`${core.origin}/#/board`)
  await page.reload() // the answers a test changed are read by a page that loads after its routes
  await expect(page.getByTestId('board')).toBeVisible()
  for (const one of STREAK_WIDGETS) await expect(widgetById(page, one.id)).toBeVisible()
  if (state.name === 'none') {
    await expect(widgetById(page, 'sk-22')).toContainText('Open the Ledger')
    await expect(page.getByTestId('streak-cell')).toHaveCount(0)
    await expect(page.getByTestId('streak-foot')).toHaveCount(0)
  } else {
    await expect(page.getByTestId('streak-cell')).toBeVisible()
    await expect(page.getByTestId('streak-foot')).toBeVisible()
  }
}

async function openPanel(page: Page): Promise<void> {
  await page.getByTestId('streak-cell').getByRole('button', { name: /Commission streak/ }).click()
  await expect(page.getByTestId('streak-panel')).toBeVisible()
}

type Scene = {
  name: string
  /** What is done through the core and the page's routes before the page loads: the look, the layout, the answers. */
  prepare: (page: Page, api: Api) => Promise<void>
  /** Opens the page and brings it to the state the picture shows. */
  open: (page: Page, core: Core, api: Api) => Promise<void>
  shot?: (page: Page) => ShotOptions
}

const SCENES: Scene[] = [
  // The Board in the three new themes, with the lights, the caps and the snow, and the streak in its three places: on the top bar,
  // in the profile card, and its widget first on the demo's Board.
  ...(['anastasya', 'anastasya-night', 'snezhnaya-night'] as const).map((theme): Scene => ({
    name: `board-${theme}`,
    prepare: async (_page, api) => {
      await prepareLook(api, theme)
      await putFirst(api, { id: 'sk-board', type: 'streak', w: 2, h: 2, settings: {} })
    },
    open: async (page, core) => {
      await page.goto(`${core.origin}/#/board`)
      await expect(widgetById(page, 'sk-board')).toBeVisible()
      await expect(page.getByTestId('lights')).toHaveCount(1)
      await expect(page.getByTestId('streak-cell')).toBeVisible()
    },
  })),
  // The streak's states in its three places.
  ...STREAK_LOOKS.flatMap((theme) =>
    STREAK_STATES.map((state): Scene => ({
      name: `streak-${state.name}-${theme}`,
      prepare: async (page, api) => {
        await prepareLook(api, theme)
        await prepareStreak(page, api, state)
      },
      open: (page, core) => openStreakBoard(page, core, state),
    })),
  ),
  // The top bar's panel, open under its cell.
  ...STREAK_LOOKS.flatMap((theme) =>
    STREAK_STATES.filter((state) => ['broken', 'due', 'done'].includes(state.name)).map((state): Scene => ({
      name: `panel-${state.name}-${theme}`,
      prepare: async (page, api) => {
        await prepareLook(api, theme)
        await prepareStreak(page, api, state)
      },
      open: async (page, core) => {
        await openStreakBoard(page, core, state)
        await openPanel(page)
      },
    })),
  ),
  // The Achievements page: every version, and one version chosen; its bar a card over the sky, at the top and scrolled.
  ...STREAK_LOOKS.flatMap((theme): Scene[] => [
    {
      name: `achievements-all-${theme}`,
      prepare: (_page, api) => prepareLook(api, theme),
      open: openAchievements,
    },
    {
      name: `achievements-all-${theme}-scrolled`,
      prepare: (_page, api) => prepareLook(api, theme),
      open: openAchievements,
      shot: () => ({ scroll: 520 }),
    },
  ]),
  {
    name: 'achievements-version',
    prepare: (_page, api) => prepareLook(api, 'parchment'),
    open: async (page, core, api) => {
      await openAchievements(page, core)
      // The newest version among the opening category's cards, so that the filter shows some.
      const opening = await api.get<Achievements>('/api/achievements')
      const versions = [...new Set(opening.groups.map((group) => group.stages[0].version))]
      const newest = versions.sort((one, other) => other.localeCompare(one, 'en', { numeric: true }))[0]!
      await page.getByRole('combobox', { name: 'Version' }).selectOption(newest)
      await expect(page.locator('.ach-version')).toHaveClass(/\bon\b/)
      await expect(page.getByTestId('ach-group').first()).toContainText(`Added in ${newest}`)
    },
  },
  // The picker on Anastasya night, which Settings opens scrolled to her tile: the Characters mark before her two tiles, each with "Moves".
  {
    name: 'picker-characters',
    prepare: (_page, api) => prepareLook(api, 'anastasya-night'),
    open: async (page, core) => {
      await page.goto(`${core.origin}/#/settings`)
      await expect(themeRow(page).getByRole('radiogroup', { name: 'Theme' })).toBeVisible()
      await expect(page.getByTestId('tp-characters')).toBeVisible()
      await page.waitForTimeout(400) // the row's own scroll to the chosen tile
      await page.locator('.tp-tile.on').focus() // the focus ring shows on the chosen tile
    },
    shot: (page) => ({ only: themeRow(page) }),
  },
]

async function openAchievements(page: Page, core: Core): Promise<void> {
  await page.goto(`${core.origin}/#/achievements`)
  await expect(page.getByTestId('ach-bar')).toBeVisible()
  await expect(page.getByTestId('ach-group').first()).toBeVisible()
}

/** The picker's row: the first of Settings' Guild Board group. */
function themeRow(page: Page): Locator {
  return page.getByRole('region', { name: 'Guild Board', exact: true }).locator('.set-row').first()
}

/**
 * Full screen on the 2,560-pixel display, the window zooms its page by 2,560 / 1,640 (the scaling pass spec, section 5): a browser
 * context of its own does the same, at 1,640 × 897 and 2,560 / 1,640 device pixels to a pixel, logged in through the launch link,
 * with the still frame the fixture's page has.
 */
async function zoomed(browser: Browser, core: Core, take: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1640, height: 897 }, deviceScaleFactor: 2560 / 1640 })
  try {
    await context.addInitScript(() => {
      ;(window as Window & { gbStill?: boolean }).gbStill = true
    })
    await context.request.get(core.launch, { maxRedirects: 0 })
    await take(await context.newPage())
  } finally {
    await context.close()
  }
}

for (const scene of SCENES) {
  test(`winter: ${scene.name} in the usual window`, { tag: WINTER }, async ({ page, core, api }) => {
    await page.setViewportSize({ width: 1640, height: 1100 })
    await scene.prepare(page, api)
    await page.reload() // the page fixture loaded the page before the look was set
    await scene.open(page, core, api)
    await shot(page, `${scene.name}-1640`, scene.shot?.(page))
  })

  test(`winter: ${scene.name} full screen at 2560, zoomed`, { tag: WINTER }, async ({ browser, core, api }) => {
    await zoomed(browser, core, async (page) => {
      await scene.prepare(page, api)
      await scene.open(page, core, api)
      await shot(page, `${scene.name}-2560`, scene.shot?.(page))
    })
  })
}
