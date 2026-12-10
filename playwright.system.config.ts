import { defineConfig, devices } from '@playwright/test'

/**
 * The end-to-end system tests (e2e-system/README.md; the plan is docs/testing/e2e-test-plan.md in the meta repository): the
 * production build against the real API in its test host, with synthetic data created by the setup project and by the cases
 * themselves. Run by scripts/e2e-system.sh, which starts the host, runs this suite and writes the evidence pack. Neither the
 * gate nor GitHub runs it. The mocked suite (playwright.config.ts, e2e/) is unchanged and does not include these tests.
 */
const output = process.env['E2E_OUTPUT'] ?? 'test-evidence/latest'
const chromium = process.env['E2E_CHROMIUM']

export default defineConfig({
  testDir: 'e2e-system',
  // One worker: the cases share the baseline and some change it (suspension, deactivation), in the order of the plan.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  outputDir: `${output}/artifacts`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `${output}/report`, open: 'never' }],
    ['json', { outputFile: `${output}/results.json` }],
    ['junit', { outputFile: `${output}/junit.xml` }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    ...(chromium === undefined ? {} : { launchOptions: { executablePath: chromium } }),
  },
  webServer: {
    command: 'npx vite preview --config e2e-system/vite.preview.config.ts',
    url: 'http://localhost:4174',
    // Set E2E_REUSE_SERVER to run a file against a web server already started (while writing cases).
    reuseExistingServer: process.env['E2E_REUSE_SERVER'] !== undefined,
  },
  projects: [
    { name: 'setup', testMatch: /baseline\.setup\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'system', testMatch: /\.spec\.ts$/, dependencies: ['setup'], use: { ...devices['Desktop Chrome'] } },
  ],
})
