import { defineConfig, devices } from '@playwright/test'

const isCi = process.env['CI'] !== undefined

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: isCi,
  reporter: isCi ? [['list'], ['json', { outputFile: 'test-results/e2e-report.json' }]] : 'html',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !isCi,
  },
  // Motion off for the whole suite: steady geometry and axe colours, and the motion-free screenshots of ADR-0066.
  use: { baseURL: 'http://localhost:4173', reducedMotion: 'reduce' },
})
