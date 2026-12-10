import { expect, test } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, persona, signIn, unique, who } from './support/system'

/** Plan section 6.1: sign-in, landing and access (FR01). */
test.describe('6.1 Sign-in, landing and access', () => {
  const landing: [string, RegExp][] = [
    ['platform-support', /\/platform/],
    ['A-SA', /\/(admin|home|cases|$)/],
    ['A-EA', /./],
    ['A-OM', /./],
    ['A-OA', /./],
    ['A-OA2', /./],
    ['A-GM', /./],
    ['A-EV', /./],
    ['A-GU', /./],
    ['B-SA', /./],
  ]
  for (const [key, expected] of landing) {
    test(`ACC-01 P: ${key} signs in and lands on the role's landing screen`, async ({ browser }, testInfo) => {
      const page = await signIn(browser, who(key))
      await expect(page).toHaveURL(expected)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText(/not permitted|something went wrong/i)).toHaveCount(0)
      await capture(page, testInfo, `${key} landing screen`)
      await scanAccessibility(page, testInfo, `${key} landing screen`)
      await page.context().close()
    })
  }

  test('ACC-02 P: A-OM sees only the menu items the role may use', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'))
    const api = await apiAs(who('A-OM'))
    const me = (await (await api.get('/api/me')).json()) as { permissions: string[] }
    await api.dispose()
    // The main menu of src/router/index.ts, by the permissions that show each item.
    const menu: [string, string[]][] = [
      ['Dashboard', ['system.access']],
      ['Cases', ['content.view']],
      ['Tasks', ['content.view']],
      ['Policies', ['content.view']],
      ['Brokers', ['content.view']],
      ['Commissions', ['commission.reference.manage', 'commission.calculate']],
      ['Reports', ['reports.view']],
      ['Platform', ['tenant.manage']],
    ]
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav).toBeVisible()
    for (const [label, permissions] of menu) {
      const allowed = permissions.some((permission) => me.permissions.includes(permission))
      await expect(nav.getByRole('link', { name: label, exact: true }), `${label} ${allowed ? 'shown' : 'hidden'}`).toHaveCount(allowed ? 1 : 0)
    }
    await expect(nav.getByRole('link', { name: 'Platform', exact: true })).toHaveCount(0)
    await capture(page, testInfo, 'A-OM main menu')
    await page.context().close()
  })

  test('ACC-03 N: A-GU opens user administration by its address and is refused, with nothing shown', async ({ browser }, testInfo) => {
    // Opened by its address: the sign-in returns the user to the address asked for.
    const page = await signIn(browser, who('A-GU'), '/admin/users')
    await expect(page.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    // No user of the company is listed: no address appears in the page body (the account menu shows A-GU's own).
    await expect(page.getByRole('main').getByText('@example.test')).toHaveCount(0)
    await expect(page.getByRole('table')).toHaveCount(0)
    await capture(page, testInfo, 'A-GU refused user administration')
    await scanAccessibility(page, testInfo, 'Not permitted')
    await page.context().close()
  })

  test('ACC-05 N: an inactive user signs in and is refused with a message; no data is shown', async ({ browser }, testInfo) => {
    // A user of company A created for this case alone, activated, then deactivated by A-SA.
    const suffix = unique()
    const inactive = persona(`a-inactive-${suffix.toLowerCase()}`, 40, `E2E A Inactive ${suffix}`)
    const admin = await apiAs(who('A-SA'))
    const created = await admin.post('/api/admin/users', {
      data: { email: inactive.email, firstName: 'E2E', surname: `Inactive ${suffix}`, displayName: inactive.displayName, roles: ['ExecutiveViewer'], scopes: [], isNational: false, staffRecordId: null },
    })
    expect(created.status(), await created.text()).toBe(201)
    const user = (await created.json()) as { id: string; activationLink: string }
    const self = await apiAs(inactive)
    expect((await self.post('/api/activation', { data: { token: user.activationLink.split('#token=')[1] ?? '' } })).status()).toBe(204)
    expect((await self.get('/api/me')).status()).toBe(200)
    expect((await admin.post(`/api/admin/users/${user.id}/deactivate`, { data: { reason: 'E2E ACC-05' } })).status()).toBe(200)
    await admin.dispose()

    const refused = await self.get('/api/me')
    expect(refused.status()).toBe(403)
    expect(((await refused.json()) as { code: string }).code).toMatch(/inactive/)
    await self.dispose()

    const context = await (await import('./support/system')).contextFor(browser, inactive)
    const page = await context.newPage()
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByText(/inactive|deactivated|not active/i).first()).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
    await capture(page, testInfo, 'inactive user refused')
    await scanAccessibility(page, testInfo, 'Sign-in refused')
    await context.close()
  })

  test('ACC-04 N: A-GU calls the user administration API directly and is refused (403)', async () => {
    const api = await apiAs(who('A-GU'))
    const response = await api.get('/api/admin/users')
    expect(response.status()).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
  })

  test('ACC-08 N: a protected API endpoint without a token is refused (401)', async () => {
    const api = await apiAs(null)
    expect((await api.get('/api/me')).status()).toBe(401)
    expect((await api.get('/api/admin/users')).status()).toBe(401)
    await api.dispose()
  })

  test('ACC-08 N: tokens the identity provider did not issue are refused (401)', async () => {
    for (const variant of ['untrusted-key', 'unsigned', 'expired', 'wrong-audience', 'no-scope'] as const) {
      const api = await apiAs(who('A-SA'), variant)
      expect((await api.get('/api/me')).status(), variant).toBe(401)
      await api.dispose()
    }
  })

  test('ACC-07 N: B-SA cannot read company A records by their identifiers (404)', async () => {
    const api = await apiAs(who('B-SA'))
    const a = baseline().records
    for (const path of [`/api/admin/branches/${a['branch.north'] ?? ''}`, `/api/admin/brokers/${a['broker.north.1'] ?? ''}`, `/api/admin/users/${baseline().personas['A-OA']?.userId ?? ''}`]) {
      expect((await api.get(path)).status(), path).toBe(404)
    }
    await api.dispose()
  })
})
