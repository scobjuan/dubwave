import { defineConfig } from '@playwright/test'

// The extension is loaded unpacked into Chromium by the fixture in e2e/support/extension.ts.
// Build it first: `pnpm build:e2e` (make e2e does it). The fixture site is served locally.
export default defineConfig({
  testDir: 'e2e/specs',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chromium' }],
  webServer: {
    command: 'node e2e/support/serve-site.mjs',
    url: 'http://127.0.0.1:4310/',
    reuseExistingServer: !process.env.CI
  }
})
