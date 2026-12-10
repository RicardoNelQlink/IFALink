import { expect, test } from '@playwright/test'
import { capture } from './support/evidence'
import { apiAs, baseline, contextFor, PLATFORM_SUPPORT, who } from './support/system'

/**
 * ACC-06 suspends broker company A, so it runs last (files run in name order on one worker) and reactivates the company
 * afterwards, whatever the result.
 */
test.describe('6.1 Sign-in, landing and access (suspension)', () => {
  test('ACC-06 N: A-SA signs in while company A is suspended and is refused', async ({ browser }, testInfo) => {
    const tenant = baseline().tenants['A']?.id ?? ''
    const platform = await apiAs(PLATFORM_SUPPORT)
    const suspended = await platform.post(`/api/platform/tenants/${tenant}/suspend`)
    expect(suspended.status(), await suspended.text()).toBe(200)
    try {
      const api = await apiAs(who('A-SA'))
      const refused = await api.get('/api/me')
      expect(refused.status()).toBe(403)
      expect(((await refused.json()) as { code: string }).code).toMatch(/suspended/)
      await api.dispose()

      const context = await contextFor(browser, who('A-SA'))
      const page = await context.newPage()
      await page.goto('/')
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      await expect(page.getByText(/suspended/i).first()).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
      await capture(page, testInfo, 'A-SA refused while company A is suspended')
      await context.close()
    } finally {
      const reactivated = await platform.post(`/api/platform/tenants/${tenant}/activate`, { data: { reason: 'E2E ACC-06: reactivated after the suspension test' } })
      expect(reactivated.status(), await reactivated.text()).toBe(200)
      await platform.dispose()
    }
  })
})
