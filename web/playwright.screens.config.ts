import { defineConfig } from '@playwright/test'

/**
 * Not a test run: it takes pictures to be looked at, into the `screenshots` folder at the root of the repository (git
 * ignores it; GB_SCREENS_DIR names another), each group in a folder of its own. `npm run screens` takes the stage 2A
 * pictures. Every other group has its own tag and its own command, so that the commands never take each other's
 * pictures: @1b (`screens:1b`), @look, @overlay, @scaling, @pulls, @topbar, @ledger, @characters, @friends, @stats, @themes, @plan, @widgets, @winter, @readme and @site.
 * One test here takes no picture: @demoframe (`test:site-demo`) checks the site's built demo in the browser (screens/sitedemo.spec.ts).
 * @promo (`promo`) films the demo's scenes for Claude's design system, with the motion running (screens/promo.spec.ts).
 *
 * Every picture is of the still frame (`still`, e2e/fixtures.ts): the sky of Anastasya's themes and of the winter is drawn
 * once from a fixed seed and its endless motion is paused, so that each picture's wait for the motion to settle ends.
 */
export default defineConfig<{ still: boolean }>({
  testDir: 'screens',
  // Only the specs: screens/encode.test.mjs is node:test's (node --test), never loaded by a picture run.
  testMatch: '**/*.spec.ts',
  // The phone app's pictures have their own page and config (playwright.phone-screens.config.ts).
  testIgnore: '**/phone*.spec.ts',
  outputDir: 'test-results/screens',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: true,
  reporter: [['list']],
  use: {
    channel: 'msedge',
    viewport: { width: 1440, height: 900 },
    still: true,
  },
})
