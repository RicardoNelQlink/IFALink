import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

/** IFALink-qe10: short transitions that stop under reduced motion, and empty states that offer the next action. */
function emptyCases(): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (path.startsWith('/api/lookups/') && method === 'GET') {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/cases' && method === 'GET') {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    return undefined
  }
}

/** The first duration of a computed list ("0.2s, 0.2s" or ".2s") in seconds. */
function seconds(value: string): number {
  const first = value.split(',')[0]?.trim() ?? ''
  return first.endsWith('ms') ? Number.parseFloat(first) / 1000 : Number.parseFloat(first)
}

async function dialogTransitionSeconds(page: Page): Promise<number> {
  const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' })
  await expect(dialog).toBeVisible({ timeout: 5000 })
  return seconds(await dialog.evaluate((element) => getComputedStyle(element).transitionDuration))
}

test.describe('motion', () => {
  test('Motion_DialogOpens_TransitionDurationIsTheTokenValue', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await mockBackend(page, { idleTimeoutSeconds: 30, idleWarningSeconds: 28 })
    await signIn(page)

    const token = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--motion-duration-medium').trim())
    expect(seconds(token)).toBe(0.2)
    expect(await dialogTransitionSeconds(page)).toBe(seconds(token))
  })

  test.describe('with reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })

    test('Motion_DialogOpens_TransitionDurationIsZero', async ({ page }) => {
      await mockBackend(page, { idleTimeoutSeconds: 30, idleWarningSeconds: 28 })
      await signIn(page)

      expect(await dialogTransitionSeconds(page)).toBe(0)
    })
  })
})

test.describe('empty case list', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`EmptyCases_${theme}_ShowsTheNextActionAndHasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await mockBackend(page, { api: emptyCases(), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
      await signIn(page)
      await page.goto('/cases')

      await expect(page.getByText('There are no cases in your scope yet.')).toBeVisible()
      await expect(page.getByRole('main').getByRole('link', { name: 'Create a case' })).toBeVisible()

      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(result.violations).toEqual([])
    })
  }

  test('EmptyCases_WithoutCreatePermission_ShowsNoAction', async ({ page }) => {
    await mockBackend(page, { api: emptyCases(), me: { permissions: ['system.access', 'content.view'] } })
    await signIn(page)
    await page.goto('/cases')

    await expect(page.getByText('There are no cases in your scope yet.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Create a case' })).toHaveCount(0)
  })
})
