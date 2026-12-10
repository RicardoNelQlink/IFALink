import { expect, test, type APIRequestContext } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, PLATFORM_SUPPORT, runNightlyReporting, signIn, unique, type Persona } from './support/system'

/** Plan section 6.2: Admin Portal, tenant onboarding (FR01.5). */

interface TenantRow {
  id: string
  code: string
  name: string
  status: string
}

interface AuditRow {
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
  isCrossTenant: boolean
  actorPlatformUserId: string | null
}

/** Broker company C, created by PLT-01 and suspended and reactivated by PLT-04. */
interface CompanyC {
  id: string
  name: string
  administrator: Persona
  activationLink: string
}

let companyC: CompanyC | null = null

function newCompany(): { code: string; name: string; hostname: string; administrator: Persona; surname: string } {
  const suffix = unique()
  const objectSuffix = `${Date.now().toString(16).slice(-8)}${Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0')}`
  return {
    code: `E2EC${suffix}`,
    name: `E2E Broker Company C ${suffix}`,
    hostname: `e2ec${suffix.toLowerCase()}.e2e.example.test`,
    surname: `C Administrator ${suffix}`,
    administrator: {
      key: `c-sa-${suffix.toLowerCase()}`,
      objectId: `e2e00000-0000-4000-8000-${objectSuffix.padStart(12, '0').slice(-12)}`,
      email: `c-sa.${suffix.toLowerCase()}.e2e@example.test`,
      displayName: `E2E C Administrator ${suffix}`,
    },
  }
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

async function tenants(): Promise<TenantRow[]> {
  const platform = await apiAs(PLATFORM_SUPPORT)
  try {
    return (await json<{ items: TenantRow[] }>(await platform.get('/api/platform/tenants'), 'list tenants')).items
  } finally {
    await platform.dispose()
  }
}

/** Activates the first System Administrator of company C with the link's token, so that C's audit trail can be read. */
async function activate(who: Persona, link: string): Promise<void> {
  const at = link.indexOf('#token=')
  expect(at, 'the activation link carries its token in the fragment').toBeGreaterThan(0)
  const api = await apiAs(who)
  try {
    const response = await api.post('/api/activation', { data: { token: link.slice(at + '#token='.length) } })
    expect(response.ok(), `activate ${who.key}: ${String(response.status())} ${await response.text()}`).toBe(true)
  } finally {
    await api.dispose()
  }
}

test.describe('6.2 Admin Portal: tenant onboarding', () => {
  test('PLT-01 P: Platform support creates broker company C with its first System Administrator and the activation link is shown once', async ({ browser }, testInfo) => {
    const company = newCompany()
    const page = await signIn(browser, PLATFORM_SUPPORT)
    await expect(page).toHaveURL(/\/platform/)
    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
    await expect(page.getByRole('link', { name: baseline().tenants['A']?.name ?? 'E2E Broker Company A', exact: true })).toBeVisible()

    await page.getByRole('link', { name: 'Create tenant' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Create tenant')
    await page.getByLabel('Tenant code').fill(company.code)
    await page.getByLabel('Tenant name').fill(company.name)
    await page.getByLabel('Sign-in host name').fill(company.hostname)
    await expect(page.getByLabel('Time zone')).toHaveValue('Africa/Johannesburg')
    await page.getByLabel('First name').fill('E2E')
    await page.getByLabel('Surname').fill(company.surname)
    await page.getByLabel('Display name').fill(company.administrator.displayName)
    await page.getByLabel('Email address').fill(company.administrator.email)
    await capture(page, testInfo, 'company C details entered')
    await page.getByRole('button', { name: 'Create and invite' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
    await expect(page.getByText(`First System Administrator of ${company.name}: ${company.administrator.email}`)).toBeVisible()
    const linkField = page.getByLabel('Activation link')
    await expect(linkField).toHaveValue(/#token=/)
    await expect(page.getByText('it is shown only once')).toBeVisible()
    const row = page.getByRole('row', { name: new RegExp(company.name) })
    await expect(row).toContainText(`Code ${company.code}`)
    await expect(row).toContainText('Active')
    await capture(page, testInfo, 'company C created with the activation link shown')
    const activationLink = await linkField.inputValue()

    // Shown once: dismissed, it is gone; the tenant list of the API never carries it; a new session does not show it.
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(page.getByLabel('Activation link')).toHaveCount(0)
    await page.context().close()

    const created = (await tenants()).find((tenant) => tenant.code === company.code)
    expect(created, 'company C is listed by the API').toBeDefined()
    expect(JSON.stringify(created)).not.toContain('token')
    const again = await signIn(browser, PLATFORM_SUPPORT)
    await expect(again.getByRole('row', { name: new RegExp(company.name) })).toBeVisible()
    await expect(again.getByLabel('Activation link')).toHaveCount(0)
    await capture(again, testInfo, 'the link is not shown again')
    companyC = { id: created?.id ?? '', name: company.name, administrator: company.administrator, activationLink }
    await scanAccessibility(again, testInfo, 'Admin Portal tenant list')
    await again.context().close()
  })

  test('PLT-02 N: Platform support creates a company with a code already in use and the error is listed and linked to the field', async ({ browser }, testInfo) => {
    const company = newCompany()
    const codeOfA = baseline().tenants['A']?.code ?? 'E2EA'
    const before = (await tenants()).length
    const page = await signIn(browser, PLATFORM_SUPPORT, '/platform/tenants/new')
    await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
    await page.getByLabel('Tenant code').fill(codeOfA)
    await page.getByLabel('Tenant name').fill(company.name)
    await page.getByLabel('Sign-in host name').fill(company.hostname)
    await page.getByLabel('First name').fill('E2E')
    await page.getByLabel('Surname').fill(company.surname)
    await page.getByLabel('Display name').fill(company.administrator.displayName)
    await page.getByLabel('Email address').fill(company.administrator.email)
    await page.getByRole('button', { name: 'Create and invite' }).click()

    const summary = page.locator('.error-summary')
    await expect(summary).toBeFocused()
    const link = summary.getByRole('link')
    await expect(link).toHaveCount(1)
    await expect(link).toContainText(/code/i)
    await expect(page.getByLabel('Tenant code')).toHaveAttribute('aria-invalid', 'true')
    await capture(page, testInfo, 'code in use listed in the error summary')
    await link.click()
    await expect(page.getByLabel('Tenant code')).toBeFocused()
    await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
    await page.context().close()

    expect((await tenants()).filter((tenant) => tenant.name === company.name)).toEqual([])
    expect((await tenants()).length).toBeGreaterThanOrEqual(before)

    const platform = await apiAs(PLATFORM_SUPPORT)
    const response = await platform.post('/api/platform/tenants', {
      data: {
        code: codeOfA,
        name: company.name,
        hostname: company.hostname,
        timeZone: 'Africa/Johannesburg',
        administrator: { email: company.administrator.email, firstName: 'E2E', surname: company.surname, displayName: company.administrator.displayName },
      },
    })
    expect(response.status()).toBe(409)
    expect(((await response.json()) as { code: string }).code).toBe('tenant.code-in-use')
    await platform.dispose()
  })

  test('PLT-03 N: Platform support submits the form empty and every required field is listed in the error summary', async ({ browser }, testInfo) => {
    const page = await signIn(browser, PLATFORM_SUPPORT, '/platform/tenants/new')
    await expect(page.getByRole('heading', { level: 1, name: 'Create tenant' })).toBeVisible()
    await page.getByRole('button', { name: 'Create and invite' }).click()

    const summary = page.locator('.error-summary')
    await expect(summary).toBeFocused()
    const expected: [string, string][] = [
      ['Enter the tenant code.', 'Tenant code'],
      ['Enter the tenant name.', 'Tenant name'],
      ['Enter the sign-in host name.', 'Sign-in host name'],
      ['Enter the first name.', 'First name'],
      ['Enter the surname.', 'Surname'],
      ['Enter the display name.', 'Display name'],
      ['Enter the email address.', 'Email address'],
    ]
    await expect(summary.getByRole('link')).toHaveCount(expected.length)
    await capture(page, testInfo, 'every required field listed')
    await scanAccessibility(page, testInfo, 'Create tenant with the error summary')
    for (const [message, label] of expected) {
      await summary.getByRole('link', { name: message }).click()
      await expect(page.getByLabel(label)).toBeFocused()
    }
    await page.context().close()
  })

  test('PLT-04 P: Platform support suspends company C, then reactivates it, and each change is audited', async ({ browser }, testInfo) => {
    if (companyC === null) {
      // PLT-01 did not leave company C: it is created here through the API so that this case still runs.
      const company = newCompany()
      const platform = await apiAs(PLATFORM_SUPPORT)
      const created = await json<{ tenant: TenantRow; administrator: { activationLink: string } }>(
        await platform.post('/api/platform/tenants', {
          data: {
            code: company.code,
            name: company.name,
            hostname: company.hostname,
            timeZone: 'Africa/Johannesburg',
            administrator: { email: company.administrator.email, firstName: 'E2E', surname: company.surname, displayName: company.administrator.displayName },
          },
        }),
        'create company C',
      )
      await platform.dispose()
      companyC = { id: created.tenant.id, name: company.name, administrator: company.administrator, activationLink: created.administrator.activationLink }
    }
    const c = companyC
    await activate(c.administrator, c.activationLink)
    const reason = `E2E reactivation after a test suspension ${unique()}`

    const page = await signIn(browser, PLATFORM_SUPPORT)
    await expect(page.getByRole('heading', { level: 1, name: 'Tenants' })).toBeVisible()
    const row = page.getByRole('row', { name: new RegExp(c.name) })
    await expect(row).toContainText('Active')

    await row.getByRole('button', { name: `Suspend ${c.name}`, exact: true }).click()
    const suspend = page.getByRole('dialog', { name: 'Suspend this tenant?' })
    await expect(suspend).toBeVisible()
    await scanAccessibility(page, testInfo, 'Suspend tenant dialog')
    await suspend.getByRole('button', { name: 'Suspend' }).click()
    await expect(suspend).toHaveCount(0)
    await expect(page.getByText(`${c.name} was suspended.`)).toBeVisible()
    await expect(row).toContainText('Suspended')
    await capture(page, testInfo, 'company C suspended')
    expect((await tenants()).find((tenant) => tenant.id === c.id)?.status).toBe('Suspended')

    await row.getByRole('button', { name: `Activate ${c.name}`, exact: true }).click()
    const activateDialog = page.getByRole('dialog', { name: 'Activate this tenant?' })
    await activateDialog.getByLabel('Reason (required)').fill(reason)
    await activateDialog.getByRole('button', { name: 'Activate' }).click()
    await expect(activateDialog).toHaveCount(0)
    await expect(page.getByText(`${c.name} was activated.`)).toBeVisible()
    await expect(row).toContainText('Active')
    await capture(page, testInfo, 'company C reactivated')
    await page.context().close()
    expect((await tenants()).find((tenant) => tenant.id === c.id)?.status).toBe('Active')

    // Each change is in company C's audit trail, as a cross-tenant change by the platform super user.
    const admin = await apiAs(c.administrator)
    const audit = await json<{ items: AuditRow[] }>(await admin.get(`/api/admin/audit?entityType=Tenant&entityId=${c.id}&limit=50`), 'company C audit')
    await admin.dispose()
    const changes = audit.items.filter((item) => item.action === 'StatusChanged')
    const suspended = changes.find((item) => (item.beforeValues ?? '').includes('Active') && (item.afterValues ?? '').includes('Suspended'))
    const reactivated = changes.find((item) => (item.beforeValues ?? '').includes('Suspended') && (item.afterValues ?? '').includes('Active'))
    expect(suspended, 'the suspension is audited').toBeDefined()
    expect(reactivated, 'the reactivation is audited').toBeDefined()
    expect(reactivated?.reason).toBe(reason)
    for (const item of [suspended, reactivated]) {
      expect(item?.isCrossTenant).toBe(true)
      expect(item?.actorPlatformUserId).not.toBeNull()
    }

    const viewer = await signIn(browser, c.administrator, `/admin/audit?entityType=Tenant&entityId=${c.id}`)
    await expect(viewer.getByRole('heading', { level: 1 })).toBeVisible()
    const events = viewer.getByRole('table', { name: 'Audit events' })
    await expect(events.getByRole('row', { name: /Status Changed .*Active → Suspended/ })).toBeVisible()
    const reactivation = events.getByRole('row', { name: /Status Changed .*Suspended → Active/ })
    await expect(reactivation).toBeVisible()
    await reactivation.getByRole('button').click()
    await expect(viewer.getByRole('region', { name: 'Event detail' }).getByText(reason)).toBeVisible()
    await capture(viewer, testInfo, 'the status changes in company C audit trail')
    await viewer.context().close()
  })

  test("PLT-05 P: Platform support opens company A's Reporting panel and sees the reporting state and the last reconciliation", async ({ browser }, testInfo) => {
    // The worker's nightly run (refresh, then reconciliation), run by the host now rather than at night.
    await runNightlyReporting()
    const a = baseline().tenants['A']
    const name = a?.name ?? 'E2E Broker Company A'
    const page = await signIn(browser, PLATFORM_SUPPORT)
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: `Tenant: ${name}` })).toBeVisible()
    const panel = page.getByRole('region', { name: 'Reporting' })
    await expect(panel).toBeVisible()
    await expect(panel.getByText('Data as at')).toBeVisible()
    await expect(panel.getByText('Not refreshed yet')).toHaveCount(0)
    await expect(panel.getByText('Last nightly reconciliation', { exact: true })).toBeVisible()
    await expect(panel.getByText('Not run yet')).toHaveCount(0)
    await expect(panel.getByText(/No differences|Differences found/).first()).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Rebuild reporting tables' })).toBeEnabled()
    await capture(page, testInfo, 'company A reporting panel')
    await scanAccessibility(page, testInfo, 'Tenant detail with the Reporting panel')
    await page.context().close()
  })
})
