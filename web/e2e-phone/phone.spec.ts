import { expect, test } from '@playwright/test'
import { asked, back, open, pair } from './phone.ts'
import { T0 } from './server.ts'

const later = (hours: number) => new Date(T0.getTime() + hours * 3600_000)

test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error
  })
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) throw new Error(message.text())
  })
})

test('the first start says how to connect', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('heading', { name: 'Your Guild Board, away from your PC' })).toBeVisible()
  await expect(page.getByText('You can only look here.')).toBeVisible()
})

test("a scan connects, takes the PC's theme and shows Today", async ({ page }) => {
  const stand = await pair(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'slate')
  await expect(page.getByTestId('resin').locator('.big')).toHaveAttribute('aria-label', '108')
  await expect(page.getByTestId('resin')).toContainText('Full at Wed 02:26')
  await expect(page.locator('.primo')).toContainText('75 pulls saved')
  await expect(page.locator('.primo b')).toHaveAttribute('aria-label', '9,840')
  await expect(page.getByTestId('expeditions')).toContainText('3 of 5 back')
  await expect(page.getByTestId('commissions')).toContainText('Done today')
  await expect(page.getByTestId('realm')).toContainText('1,800')
  await expect(page.getByTestId('next-up')).toContainText('3 expeditions are back')
  await expect(page.getByTestId('resets')).toContainText('Daily reset')
  expect(stand.calls[0]).toBe('phone_claim')
  expect(stand.calls).toContain('phone_parts')
})

test('every figure stands on the line and is as tall as the next, also in the built stylesheet', async ({ page }) => {
  await pair(page)
  const figures = (where: string) => expect(page.locator(where).first(), where)
  for (const where of ['body', '.hd h1', '.hd small', '[data-testid="realm"]']) await figures(where).toHaveCSS('font-variant-numeric', 'lining-nums tabular-nums')
  for (const where of ['.primo b', '.mid .big']) await figures(where).toHaveCSS('font-variant-numeric', 'lining-nums proportional-nums')
})

test('a moment passes while the PC says nothing new', async ({ page }) => {
  const stand = await pair(page)
  await expect(page.getByTestId('expeditions')).toContainText('3 of 5 back')
  stand.now = later(2.1)
  await page.clock.setFixedTime(stand.now)
  await expect(page.getByTestId('expeditions')).toContainText('4 of 5 back')
  await expect(page.getByTestId('next-up')).toContainText('4 expeditions are back')
})

test('a theme chosen under More is kept after a reload', async ({ page }) => {
  await pair(page)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('radio', { name: 'Inazuma' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'inazuma')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'inazuma')
})

test('offline at the start, the kept copy is shown and nothing is deleted', async ({ page }) => {
  const stand = await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  stand.state = 'down'
  await page.reload()
  await expect(page.getByTestId('offline')).toHaveText('Showing what your PC sent on Tue at 14:10')
  await expect(page.getByTestId('resin')).toBeVisible()
})

test("disconnected by the PC, the phone deletes its copy and shows the first start", async ({ page }) => {
  const stand = await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  stand.state = 'gone'
  await page.getByRole('button', { name: 'Last sync' }).click()
  await page.getByRole('button', { name: 'Check for a newer copy' }).click()
  await expect(page.getByText('Your PC disconnected this phone.')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('keep'))).toBeNull()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Scan the code' })).toBeVisible()
  await expect(page.getByText('Your PC disconnected this phone.')).toHaveCount(0)
})

test('the player disconnects the phone under More', async ({ page }) => {
  const stand = await pair(page)
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /Connected to your PC/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByRole('button', { name: 'Scan the code' })).toBeVisible()
  expect(stand.calls).toContain('phone_leave')
})

test('with no network, Disconnect keeps the phone connected and says so', async ({ page }) => {
  const stand = await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  stand.state = 'down'
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /Connected to your PC/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('This phone stays connected.')).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('keep'))).not.toBeNull()
})

test('before the first copy arrives it says so', async ({ page }) => {
  await pair(page, { state: 'none' })
  await expect(page.getByText('Your PC has not sent anything yet. Leave Guild Board running.')).toBeVisible()
})

test('a copy of a newer format asks for an update', async ({ page }) => {
  await pair(page, { format: 2 })
  await expect(page.getByTestId('update')).toHaveText('Update Guild Board on this phone.')
})

test('an old copy turns the dot amber, and the sheet says why', async ({ page }) => {
  await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  await page.clock.setFixedTime(later(50))
  await page.getByRole('button', { name: 'Last sync, this copy is old' }).click()
  await expect(page.getByRole('dialog')).toContainText('This copy is 2 days old.')
})

test('a code that is not ours gets one sentence', async ({ page }) => {
  await open(page, {}, 'https://example.org')
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByText('This is not a Guild Board code.')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Scan the code' })).toBeVisible()
})

test('a used or late code says to press Connect again', async ({ page }) => {
  await open(page, {}, `GB1:P:${'A'.repeat(86)}`)
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByText('This code has been used or is too old.')).toBeVisible()
})

test('a refused camera says where to allow it', async ({ page }) => {
  await open(page, {}, null)
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByRole('heading', { name: 'Guild Board may not use the camera' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  // Android draws a grey sign of its own in a video with no picture.
  await expect(page.locator('.eye video')).toHaveCSS('opacity', '0')
})

test('at 360 by 640 nothing scrolls sideways and the buttons are 44 pixels', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  const wide = () => page.evaluate(() => [...document.querySelectorAll('.screen')].some((el) => el.scrollWidth > el.clientWidth))
  expect(await wide()).toBe(false)
  for (const name of ['Last sync', 'Today', 'More']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox()
    expect(Math.round(Math.min(box!.width, box!.height)), name).toBeGreaterThanOrEqual(44)
  }
  const ring = await page.locator('.exp .rg').evaluateAll((all) => new Set(all.map((el) => el.getBoundingClientRect().top)).size)
  expect(ring, 'the expedition rings stand in one line').toBe(1)
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('radiogroup')).toBeVisible()
  expect(await wide()).toBe(false)
  expect(await page.locator('.app').evaluate((el) => (el.scrollTo(0, 100), el.scrollTop)), 'the frame cannot be scrolled').toBe(0)
})

test('a newer copy is shown without the entrance being played again', async ({ page }) => {
  const stand = await pair(page)
  const entering = () => page.evaluate(() => document.querySelector('.screen')!.getAnimations({ subtree: true }).filter((a) => !('transitionProperty' in a) && !('animationName' in a)).length)
  await expect.poll(entering).toBeGreaterThan(0)
  await expect.poll(entering).toBe(0)
  stand.number = 2
  await page.getByRole('button', { name: 'Last sync' }).click()
  await page.getByRole('button', { name: 'Check for a newer copy' }).click()
  await expect(page.getByText('Up to date.')).toBeVisible()
  expect(await entering()).toBe(0)
})

test("the phone's back button closes what is open, then goes to Today, then leaves", async ({ page }) => {
  await pair(page)
  await page.evaluate(() => void (navigator.mediaDevices.getUserMedia = () => new Promise(() => {}))) // no second code to scan
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Connect a PC' }).click()
  await expect(page.getByRole('dialog', { name: 'Scan a code' })).toBeVisible()
  await back(page)
  await expect(page.getByRole('dialog', { name: 'Scan a code' })).toHaveCount(0)
  await page.getByRole('button', { name: /Connected to your PC/ }).click()
  await expect(page.locator('.sheet.on')).toBeVisible()
  await back(page)
  await expect(page.locator('.sheet.on')).toHaveCount(0)
  await back(page)
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  expect((await asked(page)).left).toBe(0)
  await back(page)
  expect((await asked(page)).left).toBe(1)
})

test("the phone's bars have light letters on a dark theme and in the scanner, on the page's own colours", async ({ page }) => {
  await pair(page)
  expect(await asked(page)).toMatchObject({ bars: 'DARK', ground: '#2c333f #2c333f' })
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('radio', { name: 'Parchment' }).click()
  await expect.poll(() => asked(page)).toMatchObject({ bars: 'LIGHT', ground: '#f3ecdd #e6ddca' })
  await page.getByRole('button', { name: 'Connect a PC' }).click()
  await expect.poll(() => asked(page)).toMatchObject({ bars: 'DARK', ground: '#0c0f1a #0c0f1a' })
})

test('the app put aside while it connects is connected when it comes back', async ({ page }) => {
  const stand = await open(page)
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/rpc/phone_claim', async (route) => {
    await held
    await route.fallback()
  })
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByRole('heading', { name: 'Connecting' })).toBeVisible()
  for (const hidden of [true, false]) {
    await page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  }
  await page.waitForTimeout(600) // long enough for a second scan, which a code that works once would refuse
  answer()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  expect(stand.calls.filter((call) => call === 'phone_claim')).toHaveLength(1)
})

for (const step of ['Connecting', 'Connected']) {
  test(`back at "${step}" leaves the phone connected, and on Today`, async ({ page }) => {
    await open(page)
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('**/rpc/phone_claim', async (route) => {
      if (step === 'Connecting') await held
      await route.fallback()
    })
    await page.getByRole('button', { name: 'Scan the code' }).click()
    await expect(page.getByRole('heading', { name: step, exact: true })).toBeVisible()
    await back(page)
    answer()
    await expect(page.getByRole('dialog', { name: 'Scan a code' })).toHaveCount(0)
    await expect(page.getByTestId('resin')).toBeVisible()
  })
}

test('a new code scanned while an old check waits is not told as a disconnect', async ({ page }) => {
  const stand = await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/rpc/phone_manifest', async (route) => {
    await held
    await route.fallback()
  }, { times: 1 })
  await page.getByRole('button', { name: 'Last sync' }).click()
  await page.getByRole('button', { name: 'Check for a newer copy' }).click()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Connect a PC' }).click()
  await expect(page.getByRole('heading', { name: 'Connected', exact: true })).toBeVisible()
  answer()
  await expect(page.getByTestId('resin')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.getByText('Your PC disconnected this phone')).toHaveCount(0)
  expect(stand.calls).toContain('phone_leave') // the place of the old pairing is given up
})

test('a copy this version cannot show says so, and leaves the rest of the app', async ({ page }) => {
  const stand = await pair(page, { spoil: true })
  await expect(page.getByText('This phone cannot show what your PC sent.')).toBeVisible()
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('radiogroup')).toBeVisible()
  await page.getByRole('button', { name: 'Today' }).click()
  Object.assign(stand, { spoil: false, number: 2 })
  await page.getByRole('button', { name: 'Check for a newer copy' }).click()
  await expect(page.getByTestId('resin')).toBeVisible()
})

test('an account the PC has not read for days is marked, however new the copy is', async ({ page }) => {
  await pair(page, { readAt: '2026-10-10T08:00:00+00:00' })
  await page.getByRole('button', { name: 'Last sync, this copy is old' }).click()
  await expect(page.getByRole('dialog')).toContainText('has not read your account for 3 days')
})

test('under reduced motion nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await pair(page)
  await expect(page.getByTestId('resin')).toBeVisible()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
})
