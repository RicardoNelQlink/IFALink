import AxeBuilder from '@axe-core/playwright'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

/**
 * Every screen, at the narrowest and a wide width, scanned with axe (UX-03, UX-04: issues found on screens no test
 * scanned). The screens are every route without a parameter, read from the router's sources, so a new screen is scanned
 * without anyone adding it here. The signed-in user holds every permission the routes name; an API call no other mock
 * answers gets an empty page, so each screen shows its empty (or error) state, which is scanned like any other. A screen
 * the generic answers cannot fill (it stays loading, or does not render its heading) is scanned as it stands and named in
 * the test's annotations; its own spec scans it with data.
 * Screens with parameters are scanned by their own specs.
 */
const SOURCE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src')

function routeFiles(): string[] {
  const files = [join(SOURCE, 'router', 'index.ts')]
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder)) {
      const path = join(folder, entry)
      if (statSync(path).isDirectory()) {
        walk(path)
      } else if (entry === 'routes.ts') {
        files.push(path)
      }
    }
  }
  walk(join(SOURCE, 'modules'))
  return files
}

const sources = [...routeFiles(), join(SOURCE, 'router', 'navigation.ts')].map((file) => readFileSync(file, 'utf8'))
const NOT_SIGNED_IN = new Set(['/sign-in', '/activate'])
const SCREENS = [...new Set(sources.flatMap((text) => [...text.matchAll(/path: '([^']+)'/g)].map((match) => match[1] ?? '')))]
  .filter((path) => path.startsWith('/') && !path.includes(':') && !path.includes('*') && !NOT_SIGNED_IN.has(path))
  .sort()
const PERMISSIONS = [...new Set(['system.access', ...sources.flatMap((text) => [...text.matchAll(/'([a-z]+(?:\.[a-z]+)+)'/g)].map((match) => match[1] ?? ''))])]

const VIEWS = [
  { name: '320px light', width: 320, height: 640, theme: 'light' },
  { name: '1440px dark', width: 1440, height: 900, theme: 'dark' },
] as const

test.describe('every screen', () => {
  test('the screens are found', () => {
    expect(SCREENS).toContain('/')
    expect(SCREENS).toContain('/cases')
    expect(SCREENS.length).toBeGreaterThan(20)
  })

  for (const view of VIEWS) {
    test(`EveryScreen_${view.name}_HasNoAxeViolations`, async ({ page }) => {
      test.setTimeout(SCREENS.length * 15_000)
      await page.setViewportSize({ width: view.width, height: view.height })
      await page.addInitScript((theme) => {
        window.localStorage.setItem('ifalink.theme', theme)
      }, view.theme)
      await mockBackend(page, {
        me: { permissions: PERMISSIONS },
        api: ({ method }) => (method === 'GET' ? { status: 200, body: { items: [], nextCursor: null } } : undefined),
      })
      await signIn(page)

      const found: string[] = []
      const stillLoading: string[] = []
      const notRendered: string[] = []
      for (const screen of SCREENS) {
        await page.goto(screen)
        await expect(page.getByRole('main')).toBeVisible()
        // Every screen names itself with a level-1 heading; the screens are lazy-loaded, so it is waited for.
        const heading = await page
          .getByRole('heading', { level: 1 })
          .first()
          .waitFor({ timeout: 10_000 })
          .then(() => true)
          .catch(() => false)
        // A screen that needs an answer the generic mock does not give stays loading: its loading state is scanned.
        await expect(page.getByText('Loading', { exact: true }))
          .toHaveCount(0, { timeout: 5_000 })
          .catch(() => {
            stillLoading.push(screen)
          })
        if (!heading) {
          // Every screen renders a PageHeader; without one the screen did not render with the generic answers.
          notRendered.push(screen)
        }
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
        for (const violation of result.violations) {
          found.push(`${screen}: ${violation.id} (${String(violation.nodes.length)}) ${violation.nodes[0]?.target.join(' ') ?? ''}`)
        }
      }
      // Screens the generic answers cannot fill are still scanned as they stand; their own specs scan them with data.
      test.info().annotations.push({ type: 'scanned while loading', description: stillLoading.join(', ') || 'none' })
      test.info().annotations.push({ type: 'scanned without their heading', description: notRendered.join(', ') || 'none' })
      expect(found, `axe at ${view.name}`).toEqual([])
    })
  }
})
