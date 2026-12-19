import type { Locator, Page } from '@playwright/test'
import type { Layout, Settings, Status } from '../src/types.ts'
import { changeAnswer } from './answers.ts'
import { type Api, expect, test, WINTER_NOW } from './fixtures.ts'

/*
 * The winter decorations and the sky (the winter design, sections 8.1, 9 and 10), against a demo core in Edge: in the season
 * the lights hang across the page and every card the design names wears a snow cap at its own width, with snow behind the
 * cards; Settings turns them off and moves the snow; the window is still while the game runs, while it is hidden and under
 * reduced motion; out of the season nothing shows; the Achievements bar is a card over a sky; never on the overlay.
 */

const classes = (page: Page): Promise<string[]> => page.evaluate(() => [...document.documentElement.classList])
const caps = (page: Page): Locator => page.getByTestId('snow-cap')
const plateCap = (page: Page): Locator => page.getByTestId('plate').getByTestId('snow-cap')
const profileCap = (page: Page): Locator => page.locator('.gb-who-card > [data-testid="snow-cap"]')
const lights = (page: Page): Locator => page.getByTestId('lights')
const widgets = (page: Page): Locator => page.getByTestId('board').locator('[data-widget]')
const setSettings = (api: Api, changes: Partial<Settings>) => api.put('/api/settings', changes)

/** The endless animations running now: the lights' breathing, Anastasya's motion. */
const endlessRunning = (page: Page): Promise<number> =>
  page.evaluate(
    () => document.getAnimations().filter((one) => one.playState === 'running' && one.effect?.getComputedTiming().iterations === Infinity).length,
  )

/** What the canvas behind the cards holds now: how many of its pixels are painted, and a sum of where and how much. */
const skyPixels = (page: Page): Promise<{ painted: number; sum: number }> =>
  page.getByTestId('sky-back').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    let sum = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 0) {
        painted += 1
        sum = (sum + index * data[index]) % 1_000_000_007
      }
    }
    return { painted, sum }
  })

/** How much the canvas behind the cards covers now: the sum of its pixels' alpha. */
const skyAlpha = (page: Page): Promise<number> =>
  page.getByTestId('sky-back').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let alpha = 0
    for (let index = 3; index < data.length; index += 4) alpha += data[index]
    return alpha
  })

/** Waits for the Board with its widgets. */
async function board(page: Page): Promise<void> {
  await expect(widgets(page).first()).toBeVisible()
}

/**
 * The points where a widget's snow cap is painted under the open panel `id`, and at how many of them the panel is what is drawn
 * on top. The caps take no clicks, so for the look they are made to take them, and the panel is hidden: the points where a cap
 * is then found are where it is painted. Shown again, the panel must be what elementFromPoint finds at each. The panel's
 * rounded corners are left out (16 pixels in from its edges).
 */
const capsUnder = (page: Page, id: string): Promise<{ points: number; covered: number }> =>
  page.getByTestId(id).evaluate((panel: HTMLElement) => {
    const caps = [...document.querySelectorAll<SVGSVGElement>('[data-widget] > [data-testid="snow-cap"]')]
    // Each part's own style (the page's policy takes no new style sheet), taken away again at the end.
    const parts = caps.flatMap((cap) => [cap, ...cap.querySelectorAll<SVGElement>('*')])
    for (const part of parts) part.style.setProperty('pointer-events', 'auto', 'important')
    const box = panel.getBoundingClientRect()
    panel.style.visibility = 'hidden'
    const points: [number, number][] = []
    for (const cap of caps) {
      const own = cap.getBoundingClientRect()
      const [left, right] = [Math.max(own.left, box.left + 16), Math.min(own.right, box.right - 16)]
      const [top, bottom] = [Math.max(own.top, box.top + 16), Math.min(own.bottom, box.bottom - 16)]
      for (let y = Math.ceil(top); y < bottom; y += 2) {
        for (let x = Math.ceil(left); x < right; x += 2) {
          if (cap.contains(document.elementFromPoint(x, y))) points.push([x, y])
        }
      }
    }
    panel.style.visibility = ''
    const covered = points.filter(([x, y]) => panel.contains(document.elementFromPoint(x, y))).length
    for (const part of parts) part.style.removeProperty('pointer-events')
    return { points: points.length, covered }
  })

/**
 * The points where the lights are painted over the straight part of the pill `target` (its rounded ends left out), and at how
 * many of them `target` is what is drawn on top. The lights take no clicks, so for the look their shapes are made to take them,
 * and `target` is hidden: the points where a light is then found are where it is painted. Shown again, `target` must be what
 * elementFromPoint finds at each, as at its centre.
 */
const lightsUnder = (target: Locator): Promise<{ points: number; covered: number; centre: boolean }> =>
  target.evaluate((element: HTMLElement) => {
    const lights = document.querySelector('[data-testid="lights"]')!
    const shapes = [...lights.querySelectorAll<SVGElement>('svg *')]
    for (const shape of shapes) shape.style.setProperty('pointer-events', 'auto', 'important')
    const box = element.getBoundingClientRect()
    const end = box.height / 2
    element.style.visibility = 'hidden'
    const points: [number, number][] = []
    for (let y = Math.ceil(box.top + 1); y < box.bottom - 1; y += 1) {
      for (let x = Math.ceil(box.left + end); x < box.right - end; x += 1) {
        if (lights.contains(document.elementFromPoint(x, y))) points.push([x, y])
      }
    }
    element.style.visibility = ''
    const covered = points.filter(([x, y]) => element.contains(document.elementFromPoint(x, y))).length
    const centre = element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
    for (const shape of shapes) shape.style.removeProperty('pointer-events')
    return { points: points.length, covered, centre }
  })

test.describe('in the season', () => {
  test.use({ demoNow: WINTER_NOW })

  test('the title row\'s badge and buttons hang in front of the lights, as the plate does', async ({ page }) => {
    // At 1,080 pixels a bulb hangs where the Demo data badge is; at 1,640 one hangs at the edge of the Board's Edit button.
    await page.setViewportSize({ width: 1080, height: 900 })
    await board(page)
    const badge = page.locator('.gb-top .gb-badge')
    await expect(badge).toHaveText('Demo data')
    await expect(lights(page).locator('.glass').first()).toBeAttached()
    const overBadge = await lightsUnder(badge)
    expect(overBadge.points, 'a light hangs where the badge is at 1,080 pixels').toBeGreaterThan(0)
    expect(overBadge).toEqual({ points: overBadge.points, covered: overBadge.points, centre: true })
    await page.setViewportSize({ width: 1640, height: 1100 })
    const edit = page.locator('.gb-top').getByRole('button', { name: 'Edit' })
    await expect
      .poll(async () => (await lightsUnder(edit)).points, { message: 'a light hangs at the Edit button at 1,640 pixels' })
      .toBeGreaterThan(0)
    const overEdit = await lightsUnder(edit)
    expect(overEdit.covered).toBe(overEdit.points)
    // The quiet button has no fill of its own: in front of the lights it takes the cards' colour, so no bulb shows through it.
    const fill = await edit.evaluate((button) => getComputedStyle(button).backgroundColor)
    expect(fill).toMatch(/^rgb\(/)
  })

  test('the core says it is the season, and the Board wears the lights, the caps and the snow behind the cards', async ({ page, api }) => {
    const status = await api.get<Status>('/api/status')
    expect(status.winter).toBe(true)
    expect(status.game.running).toBe(false) // whether or not the game runs on this PC (--demo-no-game, e2e/fixtures.ts)
    await board(page)
    await expect.poll(() => classes(page)).toEqual(expect.arrayContaining(['winter', 'sky']))
    expect(await classes(page)).not.toContain('sky-still')
    // The lights: a cable with its hooks and bulbs, breathing.
    await expect(lights(page).locator('.cable')).toHaveCount(1)
    expect(await lights(page).locator('.glass').count()).toBeGreaterThanOrEqual(12)
    await expect(lights(page).locator('.halo')).toHaveCount(await lights(page).locator('.glass').count())
    await expect.poll(() => endlessRunning(page)).toBeGreaterThan(0)
    // The glows breathe in five rhythms, each a layer of its own that the compositor fades.
    const rhythms = await lights(page).locator('.lights-glow').evaluateAll((all) =>
      all.map((one) => `${getComputedStyle(one).animationName} ${getComputedStyle(one).animationDuration}`),
    )
    expect(rhythms).toHaveLength(5)
    expect(new Set(rhythms).size).toBe(5)
    expect(rhythms.every((rhythm) => rhythm.startsWith('lights-breathe '))).toBe(true)
    // The caps: the plate with four icicles, the profile card with two, and one on every widget.
    await expect(plateCap(page)).toHaveCount(1)
    await expect(plateCap(page).locator('.ice')).toHaveCount(4)
    await expect(profileCap(page)).toHaveCount(1)
    await expect(profileCap(page).locator('.ice')).toHaveCount(2)
    const count = await widgets(page).count()
    expect(count).toBeGreaterThan(0)
    await expect(widgets(page).locator('> [data-testid="snow-cap"]')).toHaveCount(count)
    // No two caps are alike.
    const shapes = await caps(page).locator('.snow').evaluateAll((all) => all.map((one) => one.getAttribute('d')))
    expect(new Set(shapes).size).toBe(shapes.length)
    // Snow behind the cards: the canvas behind, none in front, and the snow falls.
    await expect(page.getByTestId('sky-back')).toHaveCount(1)
    await expect(page.getByTestId('sky-front')).toHaveCount(0)
    const before = await skyPixels(page)
    expect(before.painted).toBeGreaterThan(200)
    await expect.poll(() => skyPixels(page)).not.toEqual(before)
  })

  test('the lights stay still when the page changes, while the page\'s content fades in', async ({ page }) => {
    await board(page)
    await expect(lights(page).locator('.glass').first()).toBeAttached()
    await page.getByRole('link', { name: 'Achievements' }).click()
    await expect(page.getByTestId('ach-bar')).toBeVisible()
    // The animation each part is given, which stays named after its 160 ms have run: the page's content fades in, the
    // lights have none, and none runs on them.
    const fades = await page.evaluate(() => {
      const main = document.querySelector('.gb-main')!
      const lightsBox = document.querySelector('[data-testid="lights"]')!
      return {
        lights: getComputedStyle(lightsBox).animationName,
        running: lightsBox.getAnimations().length,
        page: [...main.children].filter((one) => one !== lightsBox).map((one) => getComputedStyle(one).animationName),
      }
    })
    expect(fades.lights).toBe('none')
    expect(fades.running).toBe(0)
    expect(fades.page).toContain('fade-in')
  })

  test('the switch in Settings takes them away and brings them back, and says when they show', async ({ page, core, api }) => {
    await page.goto(`${core.origin}/#/settings`)
    const row = page.locator('.set-row', { hasText: 'Winter decorations' })
    await expect(row).toContainText('Shown from 18 December to 7 January.')
    await expect(plateCap(page)).toHaveCount(1)
    await expect(lights(page)).toHaveCount(1)
    const toggle = row.getByRole('button', { name: 'Winter decorations' })
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await expect(caps(page)).toHaveCount(0)
    await expect(lights(page)).toHaveCount(0)
    await expect(page.getByTestId('sky-back')).toHaveCount(0)
    expect(await classes(page)).not.toContain('winter')
    await expect.poll(async () => (await api.get<Settings>('/api/settings')).winter_decorations).toBe(false)
    await toggle.click()
    await expect(plateCap(page)).toHaveCount(1)
    await expect(lights(page)).toHaveCount(1)
    await expect.poll(async () => (await api.get<Settings>('/api/settings')).winter_decorations).toBe(true)
  })

  test('the snow choice moves the snow: behind the cards, in front of them, or none', async ({ page, core, api }) => {
    await page.goto(`${core.origin}/#/settings`)
    const snow = page.getByRole('radiogroup', { name: 'Snow' })
    await expect(snow.getByRole('radio', { name: 'Behind the cards' })).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByTestId('sky-back')).toHaveCount(1)
    await expect(page.getByTestId('sky-front')).toHaveCount(0)
    expect(await classes(page)).toContain('sky')

    await snow.getByRole('radio', { name: 'In front' }).click()
    await expect(page.getByTestId('sky-front')).toHaveCount(1)
    await expect(page.getByTestId('sky-back')).toHaveCount(1) // a fainter fall behind the cards
    await expect.poll(() => classes(page)).toContain('sky') // over which the bars are cards, as over the snow behind them
    await expect.poll(async () => (await api.get<Settings>('/api/settings')).winter_snow).toBe('front')
    // The front canvas lies over the page and takes no clicks.
    const front = await page.getByTestId('sky-front').evaluate((canvas) => {
      const style = getComputedStyle(canvas)
      return { z: style.zIndex, events: style.pointerEvents }
    })
    expect(front).toEqual({ z: '9000', events: 'none' })

    await snow.getByRole('radio', { name: 'Off' }).click()
    await expect(page.getByTestId('sky-front')).toHaveCount(0)
    await expect(page.getByTestId('sky-back')).toHaveCount(0)
    await expect(plateCap(page)).toHaveCount(1) // the caps and the lights stay
    await expect(lights(page)).toHaveCount(1)
    await expect.poll(() => classes(page)).not.toContain('sky')
    await expect.poll(async () => (await api.get<Settings>('/api/settings')).winter_snow).toBe('off')

    await snow.getByRole('radio', { name: 'Behind the cards' }).click()
    await expect(page.getByTestId('sky-back')).toHaveCount(1)
    await expect.poll(() => classes(page)).toContain('sky')
  })

  test('while the game runs, nothing moves: the window is still and the lights stay lit', async ({ page }) => {
    await board(page)
    await expect.poll(() => endlessRunning(page)).toBeGreaterThan(0)
    await page.route('**/api/events', (route) => route.abort()) // only the edited status reaches the page
    await changeAnswer<Status>(page, '/api/status', (status) => {
      status.game = { running: true, session_started_at: new Date(Date.parse(status.now) - 30 * 60_000).toISOString(), last_session_minutes: 40 }
    })
    await page.reload()
    await board(page)
    await expect(page.getByTestId('game')).toContainText('Game running')
    await expect.poll(() => classes(page)).toContain('sky-still')
    await expect.poll(() => endlessRunning(page)).toBe(0)
    await expect(lights(page).locator('.glass').first()).toBeAttached()
    await expect(plateCap(page)).toHaveCount(1)
    await expect(page.getByTestId('sky-back')).toHaveCount(1) // its last frame stays, and the snow does not fall
    const still = await skyPixels(page)
    expect(still.painted).toBeGreaterThan(200)
    await page.waitForTimeout(300)
    expect(await skyPixels(page)).toEqual(still)
  })

  test('a hidden window is still, and moves again when it shows', async ({ page }) => {
    await board(page)
    expect(await classes(page)).not.toContain('sky-still')
    const hide = (hidden: boolean) =>
      page.evaluate((state) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (state ? 'hidden' : 'visible') })
        document.dispatchEvent(new Event('visibilitychange'))
      }, hidden)
    await hide(true)
    await expect.poll(() => classes(page)).toContain('sky-still')
    await expect.poll(() => endlessRunning(page)).toBe(0)
    await hide(false)
    await expect.poll(() => classes(page)).not.toContain('sky-still')
    await expect.poll(() => endlessRunning(page)).toBeGreaterThan(0)
  })

  test('under reduced motion the window is still, with the lights lit and the caps on', async ({ page }) => {
    await board(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(() => classes(page)).toContain('sky-still')
    await expect.poll(() => endlessRunning(page)).toBe(0)
    await expect(lights(page).locator('.lights-glow').first()).toHaveCSS('opacity', '1') // lit, at their brightest
    await expect(plateCap(page)).toHaveCount(1)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => classes(page)).not.toContain('sky-still')
  })

  test('at 2,560 × 1,400 the lights span the page area and each cap is as wide as its card', async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 1400 })
    await board(page)
    for (const size of [{ width: 2560, height: 1400 }, { width: 1640, height: 1100 }]) {
      await page.setViewportSize(size)
      await expect
        .poll(() =>
          page.evaluate(() => {
            const main = document.querySelector('.gb-main')!.getBoundingClientRect()
            const svg = document.querySelector('[data-testid="lights"] svg')!.getBoundingClientRect()
            return Math.max(Math.abs(svg.left - main.left), Math.abs(svg.right - main.right))
          }),
        )
        .toBeLessThanOrEqual(1)
      await expect
        .poll(() =>
          page.getByTestId('snow-cap').evaluateAll((all) =>
            Math.max(...all.map((cap) => Math.abs(cap.getBoundingClientRect().width - cap.parentElement!.getBoundingClientRect().width))),
          ),
        )
        .toBeLessThanOrEqual(12)
      // Each cap sits on its card's top edge, 12 pixels above the inside of its border and 5 to the left of it.
      const placed = await page.getByTestId('snow-cap').evaluateAll((all) =>
        all.map((cap) => {
          const own = cap.getBoundingClientRect()
          const parent = cap.parentElement!
          const card = parent.getBoundingClientRect()
          return [Math.round(card.top + parent.clientTop - own.top), Math.round(card.left + parent.clientLeft - own.left)]
        }),
      )
      for (const offsets of placed) expect(offsets).toEqual([12, 5])
    }
  })

  test('the top bar\'s panels and the profile panel are drawn over every widget\'s snow cap', async ({ page, api }) => {
    await api.put('/api/settings', { streak_on_plate: true })
    for (const size of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(size)
      await page.reload()
      await board(page)
      await expect(widgets(page).locator('> [data-testid="snow-cap"]').first()).toBeVisible()
      const panels = [
        { id: 'streak-panel', opener: page.getByTestId('streak-cell').getByRole('button', { name: /Commission streak/ }) },
        { id: 'sync-panel', opener: page.getByTestId('sync').locator('.gb-sync-text') },
        { id: 'profile-panel', opener: page.getByTestId('profile') },
      ]
      for (const { id, opener } of panels) {
        await opener.click()
        const panel = page.getByTestId(id)
        await expect(panel).toBeVisible()
        await panel.evaluate((box) => Promise.all(box.getAnimations({ subtree: true }).map((one) => one.finished)))
        const seen = await capsUnder(page, id)
        expect(seen.points, `the ${id} at ${size.width} × ${size.height} lies over a widget's cap`).toBeGreaterThan(0)
        expect(seen.covered, `the ${id} at ${size.width} × ${size.height} is drawn over the caps`).toBe(seen.points)
        await page.keyboard.press('Escape')
        await expect(panel).toHaveCount(0)
      }
    }
  })

  test('a sky that cannot be drawn takes nothing else with it: the page shows, without the sky', async ({ page }) => {
    // The canvases of the sky refuse to be drawn, as one whose context is lost would; the page's other canvases draw.
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        if (this.classList.contains('sky-back') || this.classList.contains('sky-front')) throw new Error('The canvas cannot be drawn')
        return (real as (...given: unknown[]) => RenderingContext | null).apply(this, args)
      } as typeof real
    })
    const said: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && message.text().includes('The sky could not be drawn')) said.push(message.text())
    })
    await page.reload()
    await board(page)
    await expect(page.getByTestId('plate')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Board')
    await expect(page.locator('canvas.sky-back, canvas.sky-front')).toHaveCount(0)
    await expect.poll(() => classes(page)).not.toContain('sky')
    expect(said).toHaveLength(1)
    // Another page is drawn as well.
    await page.getByRole('link', { name: 'Achievements' }).click()
    await expect(page.getByTestId('ach-bar')).toBeVisible()
  })

  test('the Achievements bar is drawn as a card over the snow behind the cards', async ({ page, core }) => {
    await page.goto(`${core.origin}/#/achievements`)
    const bar = page.getByTestId('ach-bar')
    await expect(bar).toBeVisible()
    await expect(bar).toHaveCSS('border-top-width', '1px')
    await expect(bar).toHaveCSS('border-top-left-radius', '14px')
    await expect(bar).toHaveCSS('margin-bottom', '10px')
  })

  test('with the snow in front, the Achievements bar is a card over the fainter fall behind the cards', async ({ page, core, api }) => {
    await setSettings(api, { winter_snow: 'front' })
    await page.goto(`${core.origin}/#/achievements`)
    await expect(page.getByTestId('sky-front')).toHaveCount(1)
    await expect(page.getByTestId('sky-back')).toHaveCount(1)
    const bar = page.getByTestId('ach-bar')
    await expect(bar).toBeVisible()
    await expect(bar).toHaveCSS('border-top-width', '1px')
    await expect(bar).toHaveCSS('border-top-left-radius', '14px')
  })

  test('the overlay is never decorated', async ({ page, core, api }) => {
    const { revision } = await api.get<Layout>('/api/layouts/overlay')
    await api.put('/api/layouts/overlay', {
      revision,
      widgets: [{ id: 'ov-clock', type: 'clock', w: 2, h: 1, x: 0, y: 0, settings: {}, pinned: true }],
    })
    await page.goto('about:blank') // the overlay's window is a page of its own
    await page.goto(`${core.origin}/#/overlay/open`)
    await expect(page.locator('[data-widget="ov-clock"]')).toBeVisible()
    await expect(caps(page)).toHaveCount(0)
    await expect(lights(page)).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    expect(await classes(page)).not.toContain('winter')
  })
})

test.describe('on a scaled screen', () => {
  test.use({ demoNow: WINTER_NOW, deviceScaleFactor: 1.5625 })

  test('the sky is drawn at one pixel per CSS pixel, stretched to the window', async ({ page, api }) => {
    await setSettings(api, { theme: 'anastasya-night', winter_snow: 'front' })
    await page.reload()
    await board(page)
    const sizes = await page.locator('canvas').evaluateAll((all) =>
      all.map((canvas) => {
        const box = canvas.getBoundingClientRect()
        return [(canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height, Math.round(box.width), Math.round(box.height)]
      }),
    )
    const viewport = await page.evaluate(() => [innerWidth, innerHeight])
    expect(sizes).toHaveLength(2)
    for (const size of sizes) expect(size).toEqual([...viewport, ...viewport])
  })
})

test.describe('the pictures\' still frame', () => {
  test.use({ demoNow: WINTER_NOW, still: true })

  test('nothing moves, and the sky is drawn once, the same each time', async ({ page, api }) => {
    await setSettings(api, { theme: 'anastasya-night' })
    await page.reload()
    await board(page)
    await expect.poll(() => classes(page)).toEqual(expect.arrayContaining(['winter', 'sky', 'sky-still']))
    await expect.poll(() => endlessRunning(page)).toBe(0)
    // The page's own motion ends, and the endless motion waits paused: a picture's wait for the motion to settle ends.
    await page.waitForFunction(() => !document.getAnimations().some((animation) => animation.playState === 'running'))
    const drawn = () => skyPixels(page)
    const first = await drawn()
    expect(first.painted).toBeGreaterThan(500)
    await page.waitForTimeout(300)
    expect(await drawn()).toEqual(first) // it does not fall
    await page.reload()
    await board(page)
    await expect.poll(drawn).toEqual(first) // the same sky each time
  })
})

test.describe('out of the season', () => {
  test('nothing of the winter shows, and Settings keeps the switch and says when it shows', async ({ page, core, api }) => {
    expect((await api.get<Status>('/api/status')).winter).toBe(false)
    await board(page)
    await expect(lights(page)).toHaveCount(0)
    await expect(caps(page)).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveCount(0)
    const now = await classes(page)
    expect(now).not.toContain('winter')
    expect(now).not.toContain('sky')
    await page.goto(`${core.origin}/#/settings`)
    const row = page.locator('.set-row', { hasText: 'Winter decorations' })
    await expect(row).toContainText('Shown from 18 December to 7 January.')
    await expect(row.getByRole('button', { name: 'Winter decorations' })).toHaveAttribute('aria-pressed', 'true')
    await page.goto(`${core.origin}/#/achievements`)
    await expect(page.getByTestId('ach-bar')).toHaveCSS('border-top-width', '0px')
  })

  test('Anastasya\'s themes have their sky all year: the crystals and the veil behind the cards, and her motion', async ({ page, core, api }) => {
    await setSettings(api, { theme: 'anastasya' })
    await page.reload()
    await board(page)
    await expect.poll(() => classes(page)).toContain('sky')
    expect(await classes(page)).not.toContain('winter')
    await expect(page.getByTestId('sky-back')).toHaveCount(1)
    await expect(caps(page)).toHaveCount(0)
    // Her veil is drawn on the canvas behind the cards, under her crystals: once it has faded in (1.2 s), its two lights cover
    // much of the window, and it drifts. Nothing under the cards is an element that moves.
    const area = await page.getByTestId('sky-back').evaluate((canvas: HTMLCanvasElement) => canvas.width * canvas.height)
    await expect.poll(async () => (await skyPixels(page)).painted).toBeGreaterThan(area * 0.25)
    // Her rail's sheen, the title's star and its glow, and the plate's glint move for ever, by opacity and transform alone.
    await expect.poll(() => endlessRunning(page)).toBeGreaterThanOrEqual(4)
    await expect(page.getByTestId('plate').locator('.sky-glint')).toBeVisible()
    const moved = await page.evaluate(() =>
      [...new Set(document.getAnimations()
        .filter((one) => one.effect?.getComputedTiming().iterations === Infinity)
        .flatMap((one) => (one.effect as KeyframeEffect).getKeyframes().flatMap((frame) => Object.keys(frame)))
        .filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key)))].sort(),
    )
    expect(moved.filter((property) => !['opacity', 'transform', 'translate', 'rotate', 'scale'].includes(property))).toEqual([])
    // The Achievements bar is a card over her sky.
    await page.goto(`${core.origin}/#/achievements`)
    await expect(page.getByTestId('ach-bar')).toHaveCSS('border-top-width', '1px')
    // The overlay has no theme and no sky.
    await page.goto('about:blank')
    await page.goto(`${core.origin}/#/overlay/open`)
    await expect(page.locator('canvas, .sky-glint')).toHaveCount(0)
  })

  test('her veil fades in again each time her theme is chosen again, after a theme with no sky', async ({ page, api }) => {
    // The canvas behind the cards as it is three frames after her theme is chosen, when the veil has only begun to fade in,
    // and once its 1.2 s have run.
    const chosen = async (): Promise<{ soon: number; settled: number }> => {
      const soon = page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const look = (framesLeft: number) => {
              const canvas = document.querySelector<HTMLCanvasElement>('canvas.sky-back')
              if (canvas === null) requestAnimationFrame(() => look(3))
              else if (framesLeft > 0) requestAnimationFrame(() => look(framesLeft - 1))
              else {
                const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
                let alpha = 0
                for (let index = 3; index < data.length; index += 4) alpha += data[index]
                resolve(alpha)
              }
            }
            look(3)
          }),
      )
      await setSettings(api, { theme: 'anastasya' })
      const early = await soon
      await page.waitForTimeout(1600)
      return { soon: early, settled: await skyAlpha(page) }
    }
    await board(page)
    await expect(page.locator('canvas')).toHaveCount(0)
    const first = await chosen()
    expect(first.soon).toBeLessThan(first.settled * 0.4)
    // Parchment out of the season has no sky: the canvases go, and the sky the window keeps waits.
    await setSettings(api, { theme: 'parchment' })
    await expect(page.locator('canvas')).toHaveCount(0)
    const again = await chosen()
    expect(again.soon).toBeLessThan(again.settled * 0.4)
  })

  test('out of her themes the plate\'s glint is not shown', async ({ page }) => {
    await board(page)
    await expect(page.getByTestId('plate').locator('.sky-glint')).toBeHidden()
  })
})
