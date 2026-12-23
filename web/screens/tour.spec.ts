/*
 * The first tour's pictures (`npm run screens:tour`), compared by eye with option A of its mockup: each step in the usual window,
 * 1,640 × 1,100, in Parchment, and some of them in Slate and Anastasya night.
 */
import path from 'node:path'
import { expect, test } from '../e2e/fixtures.ts'

const out = path.join(process.env.GB_SCREENS_DIR ?? 'screenshots', '2026-12-23-first-tour-screens')
const STEPS = ['welcome', 'board', 'edit', 'plate', 'characters', 'pulls', 'ledger', 'online', 'look', 'results', 'overlay', 'done']
test.use({ tour: true, still: true, viewport: { width: 1640, height: 1100 }, contextOptions: { reducedMotion: 'reduce' } })

for (const [theme, steps] of [['parchment', STEPS], ['slate', ['welcome', 'pulls', 'look']], ['anastasya-night', ['plate', 'results']]] as const) {
  test(`the tour in ${theme}`, { tag: '@tour' }, async ({ page, api }) => {
    await api.put('/api/settings', { theme })
    await page.reload()
    for (const step of STEPS) {
      await expect(page.getByTestId('tour')).toHaveAttribute('data-step', step)
      await page.waitForTimeout(500)
      if ((steps as readonly string[]).includes(step)) await page.screenshot({ path: path.join(out, `${theme}-${STEPS.indexOf(step) + 1}-${step}.png`) })
      if (step !== 'done') await page.getByRole('dialog').getByRole('button', { name: 'Next' }).click()
    }
  })
}
