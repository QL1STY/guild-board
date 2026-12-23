import { defineConfig } from '@playwright/test'

/** The phone app's browser tests (`npm run e2e:phone`): the built page, with no window, against a stand-in server. */
export default defineConfig({
  testDir: 'e2e-phone',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results/phone',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list']],
  webServer: { command: 'npx vite preview --mode phone --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: false },
  use: {
    channel: 'msedge',
    baseURL: 'http://localhost:4174',
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    timezoneId: 'Europe/Warsaw',
    screenshot: 'only-on-failure',
  },
})
