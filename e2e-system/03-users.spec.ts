import { expect, test, type APIRequestContext } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, record, signIn, unique, who } from './support/system'

/** Plan section 6.3: user administration (FR01.1). */

interface CreatedUser {
  id: string
  email: string
  displayName: string
  status: string
}

interface AuditRow {
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
  actorUserId: string | null
}

function newUser(): { firstName: string; surname: string; displayName: string; email: string } {
  const suffix = unique()
  return {
    firstName: 'E2E',
    surname: `User ${suffix}`,
    displayName: `E2E User ${suffix}`,
    email: `user.${suffix.toLowerCase()}.${Math.floor(Math.random() * 1000).toString()}.e2e@example.test`,
  }
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

/** Invites an Executive Assistant scoped to branch E2E North, through the API, as A-SA. */
async function arrangeUser(details: ReturnType<typeof newUser>): Promise<CreatedUser> {
  const admin = await apiAs(who('A-SA'))
  try {
    return await json<CreatedUser>(
      await admin.post('/api/admin/users', {
        data: {
          ...details,
          roles: ['ExecutiveAssistant'],
          scopes: [{ scopeType: 'Branch', scopeTargetId: record('branch.north') }],
          isNational: false,
          staffRecordId: null,
        },
      }),
      'invite user',
    )
  } finally {
    await admin.dispose()
  }
}

test.describe('6.3 User administration', () => {
  test('USR-01 P: A-SA creates and invites a user with a role and branch scope and the user is shown as Invited', async ({ browser }, testInfo) => {
    const details = newUser()
    const page = await signIn(browser, who('A-SA'))
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Administration hub')
    await page.getByRole('main').getByRole('link', { name: 'Users', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'User list')

    await page.getByRole('link', { name: 'Invite user' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Invite user' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Invite user')
    await page.getByLabel('First name').fill(details.firstName)
    await page.getByLabel('Surname').fill(details.surname)
    await page.getByLabel('Display name').fill(details.displayName)
    await page.getByLabel('E-mail address').fill(details.email)
    await page.getByLabel('Executive Assistant').check()
    await page.getByRole('combobox', { name: 'Branches' }).fill('E2E North')
    await page.getByRole('option', { name: 'E2E North', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Remove E2E North' })).toBeVisible()
    await capture(page, testInfo, 'user details, role and branch scope entered')
    await page.getByRole('button', { name: 'Invite user' }).click()

    await expect(page.getByRole('heading', { level: 1, name: details.displayName })).toBeVisible()
    await expect(page.getByText('Invited', { exact: true }).first()).toBeVisible()
    await expect(page.getByLabel('Activation link')).toHaveValue(/#token=/)
    await expect(page.getByText('E2E North').first()).toBeVisible()
    await capture(page, testInfo, 'user invited with the activation link')
    await scanAccessibility(page, testInfo, 'User detail')

    await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Users' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible()
    const row = page.getByRole('row', { name: new RegExp(details.displayName) })
    await expect(row).toContainText('Invited')
    await capture(page, testInfo, 'user listed as Invited')
    await page.context().close()

    const admin = await apiAs(who('A-SA'))
    const found = (await json<{ items: (CreatedUser & { roles: string[]; scopes: { scopeType: string; scopeTargetId: string }[] })[] }>(
      await admin.get(`/api/admin/users?search=${encodeURIComponent(details.email)}`),
      'search users',
    )).items.find((item) => item.email === details.email)
    await admin.dispose()
    expect(found?.status).toBe('Invited')
    expect(found?.roles).toEqual(['ExecutiveAssistant'])
    expect(found?.scopes).toEqual([{ scopeType: 'Branch', scopeTargetId: record('branch.north') }])
  })

  test('USR-02 N: A-SA invites a second user with the same email address and is refused with the reason', async ({ browser }, testInfo) => {
    const details = newUser()
    await arrangeUser(details)
    const page = await signIn(browser, who('A-SA'), '/admin/users/new')
    await expect(page.getByRole('heading', { level: 1, name: 'Invite user' })).toBeVisible()
    await page.getByLabel('First name').fill('E2E')
    await page.getByLabel('Surname').fill(`${details.surname} Again`)
    await page.getByLabel('Display name').fill(`${details.displayName} Again`)
    await page.getByLabel('E-mail address').fill(details.email)
    await page.getByLabel('Executive Assistant').check()
    await page.getByRole('combobox', { name: 'Branches' }).fill('E2E North')
    await page.getByRole('option', { name: 'E2E North', exact: true }).click()
    await page.getByRole('button', { name: 'Invite user' }).click()

    const summary = page.locator('.error-summary')
    await expect(summary).toBeFocused()
    const link = summary.getByRole('link')
    await expect(link).toHaveCount(1)
    // The reason the API gives: "Another invited or active user already has this email address."
    await expect(link).toContainText('already has this email address')
    await expect(page.getByLabel('E-mail address')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('heading', { level: 1, name: 'Invite user' })).toBeVisible()
    await capture(page, testInfo, 'the same email address refused with the reason')
    await link.click()
    await expect(page.getByLabel('E-mail address')).toBeFocused()
    await page.context().close()

    const admin = await apiAs(who('A-SA'))
    const response = await admin.post('/api/admin/users', {
      data: { ...details, displayName: `${details.displayName} Again`, roles: ['ExecutiveAssistant'], scopes: [{ scopeType: 'Branch', scopeTargetId: record('branch.north') }], isNational: false, staffRecordId: null },
    })
    expect(response.status()).toBe(400)
    const problem = (await response.json()) as { code: string; errors: Record<string, string[]> }
    expect(problem.code).toBe('user.email-in-use')
    expect(problem.errors['email']).toEqual(['Another invited or active user already has this email address.'])
    const same = (await json<{ items: CreatedUser[] }>(await admin.get(`/api/admin/users?search=${encodeURIComponent(details.email)}`), 'search users')).items
    expect(same.filter((item) => item.email === details.email)).toHaveLength(1)
    await admin.dispose()
  })

  test('USR-03 P: A-SA deactivates a user it created and the user is shown as Inactive with the change audited', async ({ browser }, testInfo) => {
    const details = newUser()
    const user = await arrangeUser(details)
    const reason = `E2E left the firm ${unique()}`
    const page = await signIn(browser, who('A-SA'), `/admin/users/${user.id}`)
    await expect(page.getByRole('heading', { level: 1, name: details.displayName })).toBeVisible()
    await page.getByRole('button', { name: 'Deactivate' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Deactivate this user?' })
    await expect(dialog).toBeVisible()
    await scanAccessibility(page, testInfo, 'Deactivate user dialog')
    await dialog.getByLabel('Reason for deactivating (required)').fill(reason)
    await dialog.getByRole('button', { name: 'Deactivate' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'The user was deactivated' })).toBeVisible()
    await expect(page.getByText('Inactive', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reactivate' }).first()).toBeVisible()
    await capture(page, testInfo, 'user shown as Inactive')
    await page.context().close()

    const admin = await apiAs(who('A-SA'))
    expect((await json<CreatedUser>(await admin.get(`/api/admin/users/${user.id}`), 'read user')).status).toBe('Inactive')
    const audit = await json<{ items: AuditRow[] }>(await admin.get(`/api/admin/audit?entityType=User&entityId=${user.id}&limit=50`), 'user audit')
    await admin.dispose()
    const change = audit.items.find((item) => item.action === 'StatusChanged' && (item.afterValues ?? '').includes('Inactive'))
    expect(change, 'the deactivation is audited').toBeDefined()
    expect(change?.reason).toBe(reason)
    expect(change?.actorUserId).toBe(baseline().personas['A-SA']?.userId)

    const viewer = await signIn(browser, who('A-SA'), `/admin/audit?entityType=User&entityId=${user.id}`)
    const row = viewer.getByRole('table', { name: 'Audit events' }).getByRole('row', { name: /Status Changed/ }).first()
    await expect(row).toBeVisible()
    await row.getByRole('button').click()
    await expect(viewer.getByRole('region', { name: 'Event detail' }).getByText(reason)).toBeVisible()
    await capture(viewer, testInfo, 'the deactivation in the audit trail')
    await scanAccessibility(viewer, testInfo, 'Audit viewer')
    await viewer.context().close()
  })

  test('USR-04 N: A-OM is not offered user administration and is refused by its address', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'))
    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu).toBeVisible()
    const administration = menu.getByRole('link', { name: 'Administration' })
    if ((await administration.count()) > 0) {
      await administration.click()
      await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
    }
    await expect(page.getByRole('main').getByRole('link', { name: 'Users', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Invite user' })).toHaveCount(0)
    await capture(page, testInfo, 'user administration not offered to A-OM')
    await page.context().close()

    for (const path of ['/admin/users', '/admin/users/new']) {
      const refused = await signIn(browser, who('A-OM'), path)
      await expect(refused.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
      await expect(refused.getByRole('table', { name: 'Users' })).toHaveCount(0)
      await capture(refused, testInfo, `A-OM refused at ${path}`)
      await refused.context().close()
    }

    const api = await apiAs(who('A-OM'))
    for (const response of [await api.get('/api/admin/users'), await api.post('/api/admin/users', { data: { ...newUser(), roles: ['GeneralUser'], scopes: [], isNational: false, staffRecordId: null } })]) {
      expect(response.status()).toBe(403)
      expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    }
    await api.dispose()
  })
})
