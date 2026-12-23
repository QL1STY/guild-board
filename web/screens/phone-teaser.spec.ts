/*
 * The phone's screen for the teaser of 3.0 (`npm run screens:teaser`): Today, of the recorded demo copy, in the themes the film shows,
 * sharp enough for its solid phone. They go into `img/` of the teaser's storyboard, the folder GB_TEASER_DIR names; without it none is
 * taken.
 */
import { expect, test } from '@playwright/test'
import path from 'node:path'
import { pair } from '../e2e-phone/phone.ts'

const out = path.join(path.resolve(process.env.GB_TEASER_DIR ?? '.'), 'img')
test.skip(process.env.GB_TEASER_DIR === undefined, 'GB_TEASER_DIR names no folder')
test.use({ deviceScaleFactor: 2.5 })

for (const theme of ['slate', 'anastasya-night', 'inazuma', 'fontaine', 'natlan', 'parchment'] as const) {
  test(`Today in ${theme}`, { tag: '@teaser' }, async ({ page }) => {
    await pair(page, { theme })
    await expect(page.getByTestId('resin')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await page.waitForTimeout(900)
    await page.screenshot({ path: path.join(out, `phone-${theme}.jpg`), type: 'jpeg', quality: 90 })
  })
}
