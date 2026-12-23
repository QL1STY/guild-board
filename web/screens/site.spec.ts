import type { Page, Route } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { widgetById } from '../e2e/board.ts'
import { expect, test, type Api, type Core } from '../e2e/fixtures.ts'
import { answerResults, RESULTS_NOW } from '../e2e/results-answers.ts'
import { SCREENS_OUT } from './out.ts'

/**
 * The site's pictures (site/index.html): the real interface on the demo core, in Slate, the site's own look, and in Parchment, which its
 * button turns to; each at one and a half times its size, once its motion has settled. They are one to one with the app as a player
 * sees it, game pictures included: the demo core here is the one the site's recording is made on (tools/site_demo_core.py), which
 * names each picture of the demo's list, and the test alone routes `/api/art/<key>` to the official address in `pictures.json`, so that the
 * pictures are those of HoYoverse's own host and none is kept in this repository. The pictures of the icon cache (`/api/icon/<key>`)
 * are routed likewise, to the addresses of the recording's `icons.json`, and a character's face to the wiki's address in
 * `inventory.json`. Where the host refuses, the page shows its drawn sign, as the app does. The ranking's players are made up.
 *
 * They go to `screenshots/site/raw` (git ignores it) as PNG; `uv run python tools/site-pictures.py` makes the site's own files of them,
 * which are published to the `site-assets` branch, never committed to this one. The overlay's picture is over an
 * official view of the game. Only the tests tagged @site write here, and only `npm run screens:site` runs them.
 */
const FOLDER = path.join(SCREENS_OUT, 'site', 'raw')
const SITE = '@site'
const SIZE = { width: 1640, height: 1000 }
const HERE = path.dirname(fileURLToPath(import.meta.url))
const PICTURES = path.resolve(HERE, '..', '..', 'src', 'guildboard', 'characters', 'demo', 'pictures.json')
const INVENTORY = path.resolve(HERE, '..', '..', 'src', 'guildboard', 'reference', 'characters', 'inventory.json')
/** The official address of each picture of the icon cache, by key: written by tools/record-site-demo.py beside the recording. */
const ICONS = path.resolve(HERE, '..', 'site-demo', 'recording', 'icons.json')

test.use({ siteArt: true, endgame: false, demoNow: RESULTS_NOW, deviceScaleFactor: 1.5, viewport: SIZE })

/** The picture at `url`, fetched once through the route and kept for the next time; a host that refuses gives a 404 (the sign shows). */
function official(listed: (key: string) => string | undefined, kept: Map<string, { status: number; contentType: string; body: Buffer }>) {
  return async (route: Route): Promise<void> => {
    const key = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '')
    const url = listed(key)
    if (url === undefined) return route.fulfill({ status: 404 })
    let answer = kept.get(url)
    if (answer === undefined) {
      try {
        const fetched = await route.fetch({ url })
        answer = { status: fetched.status(), contentType: fetched.headers()['content-type'] ?? 'image/png', body: await fetched.body() }
      } catch {
        answer = { status: 404, contentType: 'text/plain', body: Buffer.alloc(0) }
      }
      kept.set(url, answer)
      if (answer.status !== 200) console.warn(`The host answered ${answer.status} for ${url}: the page shows its sign.`)
    }
    return route.fulfill(answer.status === 200 ? { status: 200, contentType: answer.contentType, body: answer.body } : { status: 404 })
  }
}

/** The characters of the made-up results, by the end of their id. */
const FACE_NAMES: Record<number, string> = {
  31: 'Fischl', 43: 'Sucrose', 58: 'Yae Miko', 90: 'Chevreuse', 96: 'Arlecchino', 116: 'Ineffa', 120: 'Flins', 123: 'Durin', 125: 'Columbina', 147: 'Danica',
  149: 'Anastasya', 150: 'Odette',
}

/** `/api/art/<key>` and `/api/icon/<key>` of the demo core, answered with the picture at the official address of the demo's lists. */
async function officialArt(page: Page): Promise<void> {
  const art = JSON.parse(readFileSync(PICTURES, 'utf-8')) as Record<string, { url: string }>
  const icons = JSON.parse(readFileSync(ICONS, 'utf-8')) as Record<string, { url: string }>
  const people = (JSON.parse(readFileSync(INVENTORY, 'utf-8')) as { characters: { icon: string; name: string }[] }).characters
  const faces = new Map(Object.entries(FACE_NAMES).map(([id, name]) => [`results.face.${10_000_000 + Number(id)}`, people.find((one) => one.name === name)?.icon]))
  const kept = new Map<string, { status: number; contentType: string; body: Buffer }>()
  await page.route('**/api/art/**', official((key) => art[key]?.url, kept))
  await page.route('**/api/icon/**', official((key) => faces.get(key) ?? icons[key]?.url, kept))
  // The page fixture has loaded the app before these routes were set, so the plate's primogem and resin were asked for of the core,
  // which gave 404 and left their signs in place (a hash change does not load the page again): it is loaded once more with the routes.
  await page.reload()
}

async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
  })
  await page.waitForFunction(
    () => {
      const moving = document.getAnimations().some((animation) => animation.playState === 'running')
      const counting = [...document.querySelectorAll('span[aria-hidden="true"] + .sr-only')].some(
        (real) => real.previousElementSibling?.textContent !== real.textContent,
      )
      const loaded = [...document.images].every((image) => image.hidden || (image.complete && image.naturalWidth > 0))
      return !moving && !counting && loaded
    },
    undefined,
    { timeout: 45_000 },
  )
  await page.mouse.move(0, 0) // no tooltip in the picture
}

async function take(page: Page, name: string): Promise<void> {
  await settled(page)
  await page.screenshot({ path: path.join(FOLDER, `${name}.png`) })
}

/** The Board of the site's first picture and of its browser demo: nine widgets with no gap between them. */
const BOARD = JSON.parse(readFileSync(path.resolve(HERE, '..', '..', 'tools', 'site-board.json'), 'utf-8')) as { id: string }[]

async function board(page: Page, core: Core, api: Api): Promise<void> {
  const { revision } = await api.get<{ revision: number }>('/api/layouts/board')
  await api.put('/api/layouts/board', { revision, widgets: BOARD })
  await page.goto(`${core.origin}/#/board`)
  await page.reload()
  for (const one of BOARD) await expect(widgetById(page, one.id)).toBeVisible()
  const end = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-widget]')].map((one) => one.getBoundingClientRect().bottom)))
  await page.setViewportSize({ width: SIZE.width, height: Math.ceil(end) + 20 })
}

for (const theme of ['slate', 'parchment'] as const) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page, api }) => {
      await api.put('/api/settings', { theme, winter_decorations: false })
      await officialArt(page)
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    })

    test(`site: the Board, and the same with nothing on it, in ${theme}`, { tag: SITE }, async ({ page, core, api }) => {
      await board(page, core, api)
      await take(page, `board-${theme}`)
      // Where each widget lies, in hundredths of the picture: the site lets them fly in (PIECES in site/site.js).
      const pieces = await page.evaluate(() =>
        [...document.querySelectorAll('[data-widget]')].map((one) => {
          const { x, y, width, height } = one.getBoundingClientRect()
          return [x / innerWidth, y / innerHeight, width / innerWidth, height / innerHeight].map((part) => Math.round(part * 1e4) / 100)
        }),
      )
      console.log(`${theme}: ${await page.evaluate(() => `${innerWidth} x ${innerHeight}`)} ${JSON.stringify(pieces)}`)
      await page.evaluate(() => document.querySelectorAll<HTMLElement>('[data-widget]').forEach((one) => (one.style.visibility = 'hidden')))
      await take(page, `board-empty-${theme}`)
    })

    test(`site: the ranking of everyone, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await answerResults(page)
      await officialArt(page) // after the answers' own drawn faces, so that these are asked first
      await page.goto(`${core.origin}/#/results`)
      await page.getByRole('radio', { name: 'Everyone', exact: true }).click()
      await expect(page.locator('.rs-swarm circle')).toHaveCount(212)
      await take(page, `results-${theme}`)
      // The team alone, on nothing, for the site's own ranking.
      const who = page.locator('.rs-lead .rs-who')
      await who.evaluate((element) => {
        for (let one: HTMLElement | null = element as HTMLElement; one !== null; one = one.parentElement) {
          one.style.background = 'none'
          one.style.boxShadow = 'none'
          one.style.borderColor = 'transparent'
        }
      })
      await who.screenshot({ path: path.join(FOLDER, `team-${theme}.png`), omitBackground: true })
    })

    test(`site: the stat simulator, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await page.goto(`${core.origin}/#/characters/sandrone/plan`)
      await expect(page.locator('.pp-piece[data-slot="flower"]')).toContainText('42.8')
      await page.locator('.pp-piece[data-slot="goblet"]').click()
      await page.locator('.pp-editor select').nth(1).selectOption('cd') // a substat that helps
      await expect(page.locator('.pp-verdict .v')).toHaveText(/^Hits harder: /)
      await page.evaluate(() => window.scrollTo(0, 0))
      await take(page, `simulator-${theme}`)
    })

    test(`site: Pulls, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await page.goto(`${core.origin}/#/pulls`)
      await expect(page.getByTestId('pity-card')).toHaveCount(4)
      const art = page.getByTestId('pulls-banner').locator('img') // the banners show their official art, not the drawn sign
      await expect(art).toHaveCount(3)
      for (const one of await art.all()) await expect(one).toBeVisible()
      await take(page, `pulls-${theme}`)
    })

    test(`site: the Ledger, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await page.goto(`${core.origin}/#/ledger`)
      await expect(page.getByTestId('ledger-wishes')).toBeVisible()
      await take(page, `ledger-${theme}`)
    })

    test(`site: Achievements, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await page.goto(`${core.origin}/#/achievements`)
      await expect(page.getByText(/of [\d,]+ ticked/).first()).toBeVisible()
      await take(page, `achievements-${theme}`)
    })

    test(`site: the Year, in ${theme}`, { tag: SITE }, async ({ page, core }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' }) // Wrapped at rest: its counters at their values
      await page.goto(`${core.origin}/#/stats/year`)
      await expect(page.getByTestId('year-hero')).toBeVisible()
      await expect(page.getByTestId('year-card').first()).toBeVisible()
      await take(page, `year-${theme}`)
    })
  })
}

/* What a link to the site shows where it is shared, 1,200 by 630: the site's words and the Board, in Slate. Run after the Board's picture. */
test('site: the picture of a link', { tag: '@site-card' }, async ({ page }) => {
  const data = (file: string, type: string) => `data:${type};base64,${readFileSync(file).toString('base64')}`
  const font = data(path.resolve(HERE, '..', 'node_modules', '@fontsource', 'alegreya-sans', 'files', 'alegreya-sans-latin-800-normal.woff2'), 'font/woff2')
  await page.goto('about:blank')
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.setContent(`<style>@font-face { font-family: A; font-weight: 800; src: url(${font}); }
    body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #2C333F; color: #EEF0F4; font: 800 90px/.92 A; letter-spacing: -.03em; }
    p { position: absolute; left: 60px; top: 48px; display: flex; gap: 12px; margin: 0; color: #DDBB72; font-size: 32px; letter-spacing: 0; line-height: 1; }
    svg { width: 30px; height: 30px; fill: currentColor; } h1 { position: absolute; left: 58px; top: 104px; margin: 0; font-size: inherit; white-space: nowrap; }
    img { position: absolute; left: 60px; top: 236px; width: 1080px; border-radius: 14px 14px 0 0; box-shadow: 0 0 0 1px #4A5466, 0 30px 80px #0009; }</style>
    <p><svg viewBox="0 0 24 24"><path d="M12 1 14.6 9.4 23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z"/></svg>Guild Board</p>
    <h1>Your Genshin day on one board</h1><img src="${data(path.join(FOLDER, 'board-slate.png'), 'image/png')}">`)
  await page.evaluate(() => Promise.all([document.fonts.ready, document.images[0].decode()]))
  await page.screenshot({ path: path.join(FOLDER, 'card.png') })
})

/** The view the overlay stands over: the square of Snezhnaya, 2,560 by 1,440, one of HoYoverse's own pictures on the game's site. */
const SNEZHNAYA = 'https://fastcdn.hoyoverse.com/content-v2/hk4e/159175/28fc0f6bce2539262ede83d8be5af049_2176264054255711717.png'

/** Few widgets, at the sides of the display, so that the game is seen between them. */
const OVERLAY = [
  { id: 'o-resin', type: 'resin', w: 2, h: 2, x: 0, y: 0 },
  { id: 'o-expeditions', type: 'expeditions', w: 2, h: 2, x: 0, y: 2 },
  { id: 'o-next', type: 'next-up', w: 2, h: 4, x: 11, y: 0 },
]

/*
 * The overlay, as it stands over the game: the real page on the demo's data, open, with its bar and the game dimmed
 * under it, over an official view of the game. The display is nearly 2,560 by 1,440, thirteen of the overlay's
 * columns, cut to the other pictures' shape, so that the widgets are as small as they are on a player's screen.
 */
test.describe('the overlay', () => {
  test.use({ viewport: { width: 2360, height: 1440 }, deviceScaleFactor: 1.0424 })

  test('site: the overlay', { tag: SITE }, async ({ page, core, api }) => {
    await officialArt(page)
    await page.route('**/snezhnaya.png', async (route) => route.fulfill({ response: await route.fetch({ url: SNEZHNAYA }) }))
    const { revision } = await api.get<{ revision: number }>('/api/layouts/overlay')
    await api.put('/api/layouts/overlay', { revision, widgets: OVERLAY.map((one) => ({ ...one, pinned: true, settings: {} })) })
    await page.goto(`${core.origin}/#/overlay/open`)
    for (const one of OVERLAY) await expect(widgetById(page, one.id)).toBeVisible()
    await page.evaluate(async () => {
      const view = new Image()
      view.src = '/snezhnaya.png'
      await view.decode()
      // The palace stands a little left of the view's middle: moved so that its tower is under the overlay's bar.
      document.documentElement.style.background = 'url(/snezhnaya.png) 27% 50% / cover no-repeat fixed'
    })
    await take(page, 'overlay')
  })
})
