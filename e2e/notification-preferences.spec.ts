import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

type Request = { method: string; path: string; search: string; body: unknown }
type Answer = { status: number; body?: unknown } | undefined
type Preference = { type: string; name: string; description: string; mandatory: boolean; mandatoryReason: string | null; enabled: boolean; version: number | null; id: string | null }

const PREFERENCE_ID = '00000000-0000-4000-8000-000000000a01'
const ACTOR = '00000000-0000-4000-8000-000000000503'

/** The System Administrator's screen: the one permission that manages the preferences (BRS v1.7, "Notifications"). */
const PERMISSIONS = ['system.access', 'content.view', 'config.notifications.manage']

function build() {
  let items: Preference[] = [
    { type: 'CaseAssigned', name: 'Case assigned', description: 'A case is assigned to the recipient.', mandatory: true, mandatoryReason: 'the user a case or task is assigned or reassigned to is always notified.', enabled: true, version: null, id: null },
    { type: 'SlaBreached', name: 'SLA breached', description: 'A task, or a Servicing or Quotes case, breaches its SLA.', mandatory: true, mandatoryReason: 'an SLA breach always notifies the assigned user and escalates to the Operational Manager.', enabled: true, version: null, id: null },
    { type: 'ApplicationFormRead', name: 'Application form read', description: 'The application form the recipient uploaded has been read.', mandatory: false, mandatoryReason: null, enabled: true, version: 4, id: PREFERENCE_ID },
    { type: 'ReportExportReady', name: 'Report export ready', description: 'A report export the recipient asked for is ready to download.', mandatory: false, mandatoryReason: null, enabled: true, version: 4, id: '00000000-0000-4000-8000-000000000a02' },
  ]
  const requests: Request[] = []

  function api(request: Request): Answer {
    requests.push(request)
    const { method, path, body } = request
    if (path === '/api/admin/notification-preferences/history') {
      const change = {
        id: '00000000-0000-4000-8000-000000000901',
        occurredAt: '2026-11-28T08:30:00Z',
        actorUserId: ACTOR,
        actorName: 'Thandi Nkosi',
        isCrossTenant: false,
        entityType: 'NotificationPreference',
        entityId: PREFERENCE_ID,
        // Every change is an update of the type's row, recorded at onboarding, with its values before and after (NTF-02).
        action: 'Updated',
        beforeValues: '{"enabled":true}',
        afterValues: '{"enabled":false}',
        reason: 'Capture team prefers the case list',
      }
      return { status: 200, body: { items: [change], nextCursor: null } }
    }
    if (path === '/api/admin/notification-preferences' && method === 'GET') {
      return { status: 200, body: { items } }
    }
    if (path === '/api/admin/notification-preferences' && method === 'PUT') {
      const changes = (body as { preferences: { type: string; enabled: boolean }[] }).preferences
      items = items.map((item) => {
        const change = changes.find((candidate) => candidate.type === item.type)
        return change === undefined ? item : { ...item, enabled: change.enabled, version: 7 }
      })
      return { status: 200, body: { items } }
    }
    return undefined
  }
  return { api, requests }
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('notification preferences', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  let fake: ReturnType<typeof build>

  test.beforeEach(async ({ page }) => {
    fake = build()
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: fake.api })
    await signIn(page)
  })

  test('BRS17_Notifications_TheAdministrationMenuOpensTheScreen_MandatoryTypesAreLocked', async ({ page }) => {
    await page.goto('/admin')
    await page.getByRole('main').getByRole('link', { name: 'Notifications', exact: true }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Case assigned' })).toBeChecked()
    await expect(page.getByRole('switch', { name: 'Case assigned' })).toBeDisabled()
    await expect(page.getByRole('switch', { name: 'SLA breached' })).toBeDisabled()
    await expect(page.getByText('Mandatory: an SLA breach always notifies the assigned user and escalates to the Operational Manager.')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Application form read' })).toBeEnabled()
  })

  test('BRS17_Notifications_SwitchAnOptionalTypeOffWithAReason_SendsItWithItsVersion_AndTheHistoryNamesTheType', async ({ page }) => {
    await page.goto('/admin/notifications')
    await page.getByRole('switch', { name: 'Application form read' }).click()
    await expect(page.getByRole('switch', { name: 'Application form read' })).not.toBeChecked()
    await page.getByLabel('Reason for the change (required)').fill('Capture team prefers the case list')
    await page.getByRole('button', { name: 'Save notification preferences' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The notification preferences were saved.' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/notification-preferences')
    expect(put?.body).toEqual({ preferences: [{ type: 'ApplicationFormRead', enabled: false, version: 4 }], reason: 'Capture team prefers the case list' })

    await page.getByRole('button', { name: 'Show change history' }).click()
    const history = page.getByRole('region', { name: 'Change history of the notification preferences' })
    await expect(history.getByText('Capture team prefers the case list')).toBeVisible()
    await expect(history.getByText('Application form read')).toBeVisible()
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`BRS17_Notifications_${theme}_TheScreenHasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto('/admin/notifications')
      await expect(page.getByRole('switch', { name: 'Report export ready' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('switch', { name: 'Report export ready' }).click()
      await page.getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the notification preferences' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
