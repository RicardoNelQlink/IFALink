import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { meView, mockBackend, signIn } from './support/backend'

const TENANT = {
  id: '00000000-0000-4000-8000-0000000000c1',
  code: 'ALPHA',
  name: 'Alpha Brokers',
  hostname: 'alpha.example.org',
  status: 'Active',
  timeZone: 'Africa/Johannesburg',
  createdAt: '2026-10-01T08:00:00Z',
}

test.use({ viewport: { width: 1440, height: 900 } })

const REFUSED = { status: 403, code: 'permission.not-granted', title: 'You do not have permission to do this.' }

interface Recorded {
  selections: unknown[]
  ends: unknown[]
}

/**
 * ADR-0037: a platform super user whose profile read is refused until they select a tenant with a reason, and then is
 * the tenant's Read codes with the view banner until the view ends.
 */
async function platformBackend(page: Page): Promise<Recorded> {
  let viewing = false
  const recorded: Recorded = { selections: [], ends: [] }
  await mockBackend(page, {
    meHandler: () =>
      viewing
        ? {
            status: 200,
            body: {
              ...meView({ displayName: '', email: '', permissions: ['audit.view', 'content.view', 'dashboard.executive.view', 'dashboard.progress.view', 'system.access'] }),
              roles: [],
              isCrossTenant: true,
              crossTenant: {
                selectionId: '00000000-0000-4000-8000-0000000000f1',
                tenantId: TENANT.id,
                tenantCode: TENANT.code,
                tenantName: TENANT.name,
                expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
              },
            },
          }
        : { status: 403, body: { ...REFUSED, correlationId: 'e2e-correlation' } },
    api: ({ method, path, body }) => {
      if (path === '/api/platform/me') {
        return { status: 200, body: { userId: '00000000-0000-4000-8000-0000000000e1', permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' } }
      }
      if (path === '/api/platform/tenants') {
        return { status: 200, body: { items: [TENANT] } }
      }
      if (method === 'POST' && path === `/api/platform/context/${TENANT.id}`) {
        recorded.selections.push(body)
        viewing = true
        return { status: 200, body: TENANT }
      }
      if (method === 'POST' && path === '/api/platform/tenant-selection/end') {
        recorded.ends.push(body)
        viewing = false
        return { status: 204 }
      }
      if (path === '/api/cases') {
        return { status: 200, body: { items: [], nextCursor: null } }
      }
      return undefined
    },
  })
  return recorded
}

async function viewTenant(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'View tenant: Alpha Brokers, read-only' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Support ticket SUP-1234')
  await page.getByRole('dialog').getByRole('button', { name: 'View tenant' }).click()
  await page.getByRole('region', { name: 'Tenant view' }).waitFor()
}

for (const theme of ['light', 'dark'] as const) {
  test(`SuperUser_ViewsATenantWithAReason_SeesTheBannerOnEveryScreen_AndEndsTheView_${theme}`, async ({ page }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem('ifalink.theme', value)
    }, theme)
    const recorded = await platformBackend(page)
    await signIn(page, '/platform')
    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Tenant view' })).toBeHidden()

    await viewTenant(page)

    expect(recorded.selections).toEqual([{ reason: 'Support ticket SUP-1234' }])
    const banner = page.getByRole('region', { name: 'Tenant view' })
    await expect(banner).toContainText('Alpha Brokers')
    await expect(banner).toContainText('read-only')
    await expect(banner).toContainText('recorded')
    await expect(banner.getByRole('timer')).toContainText(/Time remaining: (60:00|59:5\d)/)
    await expect(banner.getByRole('button', { name: 'Dismiss' })).toHaveCount(0)
    // The first screen the tenant's Read and Baseline codes allow: the home dashboard.
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu.getByRole('link', { name: 'Cases' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Commissions' })).toHaveCount(0)
    const violations = (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations
    expect(violations).toEqual([])

    await menu.getByRole('link', { name: 'Platform' }).click()
    await expect(page.getByRole('region', { name: 'Tenant view' })).toBeVisible()

    await banner.getByRole('button', { name: 'End view' }).click()

    await expect(page.getByRole('region', { name: 'Tenant view' })).toBeHidden()
    await expect(page).toHaveURL(/\/platform$/)
    expect(recorded.ends).toEqual([{ reason: 'Ended' }])
  })
}

test('SuperUser_ViewTenantWithAShortReason_IsNotSent', async ({ page }) => {
  const recorded = await platformBackend(page)
  await signIn(page, '/platform')

  await page.getByRole('button', { name: 'View tenant: Alpha Brokers, read-only' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill('Too short')
  await page.getByRole('dialog').getByRole('button', { name: 'View tenant' }).click()

  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('at least 10 characters')
  expect(recorded.selections).toEqual([])
})
