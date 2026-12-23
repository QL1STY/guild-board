/*
 * The phone app's pictures (`npm run screens:phone`): Today in every theme and each state in Slate, 412 x 915, to be
 * compared by eye with the accepted mockups. They go to `screenshots/phone`
 * (GB_SCREENS_DIR names another folder), of the recorded demo copy, with the motion reduced so that each is at rest.
 */
import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { open, pair } from '../e2e-phone/phone.ts'
import { T0 } from '../e2e-phone/server.ts'
import { THEME_NAMES } from '../src/theme.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const out = path.join(process.env.GB_SCREENS_DIR ?? path.join(root, 'screenshots'), 'phone')

async function shot(page: Page, name: string) {
  // The dock's pill and the sheet come to rest.
  await page.waitForTimeout(900)
  await page.screenshot({ path: path.join(out, `${name}.png`) })
}

const today = (page: Page) => expect(page.getByTestId('resin')).toBeVisible()

for (const theme of THEME_NAMES) {
  test(`Today in ${theme}`, async ({ page }) => {
    await pair(page, { theme })
    await today(page)
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await shot(page, `today-${theme}`)
  })
}

test('Today in full, scrolled to the end', async ({ page }) => {
  await pair(page)
  await today(page)
  await page.locator('.screen').first().evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await shot(page, 'today-slate-end')
})

test('the states', async ({ page }) => {
  const stand = await pair(page)
  await today(page)
  await page.getByRole('button', { name: 'Last sync' }).click()
  await shot(page, 'sheet-sync')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'More' }).click()
  await shot(page, 'more')
  await page.getByRole('button', { name: /Connected to your PC/ }).click()
  await shot(page, 'sheet-disconnect')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Today' }).click()
  await page.clock.setFixedTime(new Date(T0.getTime() + 50 * 3600_000))
  await shot(page, 'old')
  stand.state = 'down'
  await page.reload()
  await today(page)
  await shot(page, 'offline')
  stand.state = 'gone'
  await page.reload()
  await expect(page.getByText('Your PC disconnected this phone.')).toBeVisible()
  await shot(page, 'disconnected')
})

test('the first start and the scanner', async ({ page }) => {
  await open(page, {}, 'https://example.org')
  await shot(page, 'first-start')
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await expect(page.getByText('This is not a Guild Board code.')).toBeVisible()
  await shot(page, 'scanner')
})

test('no camera', async ({ page }) => {
  await open(page, {}, null)
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await shot(page, 'no-camera')
})

test('nothing sent yet, and an update', async ({ page }) => {
  await pair(page, { state: 'none' })
  await expect(page.getByText('Your PC has not sent anything yet.', { exact: false })).toBeVisible()
  await shot(page, 'none')
})

test('a newer format', async ({ page }) => {
  await pair(page, { format: 2 })
  await expect(page.getByTestId('update')).toBeVisible()
  await shot(page, 'update')
})

test('a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await open(page)
  await shot(page, 'small-first-start')
  await page.getByRole('button', { name: 'Scan the code' }).click()
  await today(page)
  await shot(page, 'small-today')
})
