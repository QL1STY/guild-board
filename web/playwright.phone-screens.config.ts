import { defineConfig } from '@playwright/test'
import phone from './playwright.phone.config.ts'

/** Not a test run: the phone app's pictures (screens/phone.spec.ts). */
export default defineConfig({
  ...phone,
  testDir: 'screens',
  testMatch: '**/phone*.spec.ts',
  outputDir: 'test-results/phone-screens',
  workers: 1,
  use: { ...phone.use, contextOptions: { reducedMotion: 'reduce' } },
})
