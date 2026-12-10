import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

const TENANTS = [
  { id: '00000000-0000-4000-8000-0000000000c1', code: 'ALPHA', name: 'Alpha Brokers', hostname: 'alpha.example.org', status: 'Active', timeZone: 'Africa/Johannesburg', createdAt: '2026-10-01T08:00:00Z' },
  { id: '00000000-0000-4000-8000-0000000000c2', code: 'BETA', name: 'Beta Advisers', hostname: 'beta.example.org', status: 'Suspended', timeZone: 'Africa/Johannesburg', createdAt: '2026-10-02T08:00:00Z' },
]

const CATALOGUE_PATH = '/api/platform/tenants/00000000-0000-4000-8000-0000000000c1/catalogue'
const CATALOGUE = {
  tenantId: '00000000-0000-4000-8000-0000000000c1',
  code: 'ALPHA',
  status: 'Active',
  databasePlacement: 'primary',
  storageAccount: 'primary',
  dataKeyReference: 'tenant-keys-primary',
  region: 'south-africa-north',
  invitationExpiryDays: 7,
  rateLimitPerMinute: 600 as number | null,
  rateLimitBurst: 100 as number | null,
}

const themes = ['light', 'dark'] as const

async function chooseTheme(page: Page, theme: (typeof themes)[number]): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('Admin Portal', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  let puts: (typeof CATALOGUE)[]

  test.beforeEach(async ({ page }) => {
    puts = []
    await mockBackend(page, {
      me: { permissions: ['system.access', 'tenant.manage'] },
      api: ({ method, path, body }) => {
        if (path === '/api/platform/tenants' && method === 'GET') {
          return { status: 200, body: { items: TENANTS } }
        }
        if (path === CATALOGUE_PATH && method === 'GET') {
          return { status: 200, body: CATALOGUE }
        }
        if (path === CATALOGUE_PATH && method === 'PUT') {
          const change = body as typeof CATALOGUE
          puts.push(change)
          // ADR-0047 decision 5: the placement of a tenant that is not Suspended does not change.
          return change.databasePlacement === CATALOGUE.databasePlacement
            ? { status: 200, body: { ...CATALOGUE, ...change } }
            : {
                status: 409,
                body: {
                  type: 'urn:ifalink:error:tenant.placement-requires-suspension',
                  title: "A tenant's data placement can be changed only while it is suspended.",
                  status: 409,
                  code: 'tenant.placement-requires-suspension',
                },
              }
        }
        return undefined
      },
    })
    await signIn(page)
  })

  test('Tenants_CreateTenant_OpensItsPage_AFailedSaveListsTheProblemsAndLeadsToEach_AndCancelReturns', async ({ page }) => {
    await page.goto('/platform')
    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
    await expect(page.getByText('You are in the platform Admin Portal.')).toBeVisible()
    await expect(page.getByRole('row', { name: /Alpha Brokers Code ALPHA/ })).toBeVisible()

    await page.getByRole('link', { name: 'Create tenant' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
    await expect(page.getByLabel('Time zone')).toHaveValue('Africa/Johannesburg')

    await page.getByRole('button', { name: 'Create and invite' }).click()
    const summary = page.locator('.error-summary')
    await expect(summary).toBeFocused()
    await summary.getByRole('link', { name: 'Enter the sign-in host name.' }).click()
    await expect(page.getByLabel('Sign-in host name')).toBeFocused()

    await page.getByRole('link', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
  })

  test('Catalogue_OpenFromTheList_SaveALimit_ThenAPlacementChangeIsRefusedWithTheWayBack', async ({ page }) => {
    await page.goto('/platform')
    await page.getByRole('link', { name: 'Catalogue: Alpha Brokers' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Tenant catalogue: Alpha Brokers' })).toBeVisible()
    await expect(page.getByLabel('Database placement')).toHaveValue('primary')

    await page.getByLabel('Requests per minute').fill('900')
    await page.getByRole('button', { name: 'Save catalogue entry' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'The catalogue entry was saved.' })).toBeVisible()
    expect(puts[0]).toEqual({
      databasePlacement: 'primary',
      storageAccount: 'primary',
      dataKeyReference: 'tenant-keys-primary',
      region: 'south-africa-north',
      invitationExpiryDays: 7,
      rateLimitPerMinute: 900,
      rateLimitBurst: 100,
    })

    await page.getByLabel('Database placement').fill('secondary')
    await page.getByRole('button', { name: 'Save catalogue entry' }).click()
    const refusal = page.getByRole('alert').filter({ hasText: "A tenant's data placement can be changed only while it is suspended." })
    await expect(refusal).toBeVisible()
    await expect(page.getByLabel('Database placement')).toHaveAttribute('aria-invalid', 'true')
    await refusal.getByRole('button', { name: 'Reset placement' }).click()
    await expect(page.getByLabel('Database placement')).toHaveValue('primary')
    await expect(refusal).toHaveCount(0)
  })

  for (const theme of themes) {
    test(`Catalogue_${theme}_TheEntryItsErrorsAndTheRefusalHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto('/platform/tenants/00000000-0000-4000-8000-0000000000c1/catalogue')
      await expect(page.getByLabel('Database placement')).toHaveValue('primary')
      expect(await violations(page)).toEqual([])

      await page.getByLabel('Invitation expiry (days, 1 to 90)').fill('0')
      await page.getByRole('button', { name: 'Save catalogue entry' }).click()
      await expect(page.locator('.error-summary').getByText('Enter a whole number of days from 1 to 90.')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByLabel('Invitation expiry (days, 1 to 90)').fill('7')
      await page.getByLabel('Database placement').fill('secondary')
      await page.getByRole('button', { name: 'Save catalogue entry' }).click()
      await expect(page.getByRole('button', { name: 'Reset placement' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })

    test(`Tenants_${theme}_TheListAndTheCreatePageWithItsErrorSummaryHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto('/platform')
      await expect(page.getByRole('row', { name: /Alpha Brokers/ })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByRole('link', { name: 'Create tenant' }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByRole('button', { name: 'Create and invite' }).click()
      await expect(page.locator('.error-summary')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
