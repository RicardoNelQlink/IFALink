import { defineConfig, devices } from '@playwright/test'

/**
 * The deployed-environment smoke suite (IFA-004, e2e-deployed/README.md): opt-in, against a base URL and test accounts
 * supplied from the environment, never against production by default. It starts no server and mocks nothing. The mocked
 * suite (playwright.config.ts, e2e/) is unchanged and does not include these tests.
 */
export default defineConfig({
  testDir: 'e2e-deployed',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-deployed', open: 'never' }]],
  use: {
    baseURL: process.env['IFALINK_SMOKE_BASE_URL'],
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'deployed-login', testMatch: /login\.setup\.ts$/, use: { ...devices['Desktop Chrome'], headless: false } },
    { name: 'deployed-smoke', testMatch: /smoke\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
  ],
})
