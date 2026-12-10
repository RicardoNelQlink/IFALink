import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, PLATFORM_SUPPORT, record, runScans, signIn, unique, who } from './support/system'

/**
 * Plan section 6.14: notification preferences (BRS v1.7, Configuration and Master Data, "Notifications"). The System
 * Administrator switches optional types on or off; mandatory types are always on. NTF-02 changes the tenant's preferences and
 * restores them in a finally block.
 */

const PROVIDER = 'Sanlam'
const PRODUCT = 'Sanlam Sky'
const UPLOAD_INFECTED = 'UploadInfected'
const OPTIONAL = ['ApplicationFormRead', 'UploadInfected', 'ReportExportReady']

interface Preference {
  type: string
  name: string
  description: string
  mandatory: boolean
  mandatoryReason: string | null
  enabled: boolean
  version: number | null
  id: string | null
}

interface HistoryItem {
  entityType: string
  entityId: string | null
  actorUserId: string | null
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

interface NotificationItem {
  type: string
  linkEntityId: string | null
}

interface Problem {
  code: string
}

function userId(key: string): string {
  const found = baseline().personas[key]
  if (found === undefined) {
    throw new Error(`No persona ${key} in the baseline.`)
  }
  return found.userId
}

async function body<T>(response: APIResponse, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

async function preferences(api: APIRequestContext): Promise<Preference[]> {
  return (await body<{ items: Preference[] }>(await api.get('/api/admin/notification-preferences'), 'notification preferences')).items
}

async function lookup(api: APIRequestContext, list: string, name: string, query = ''): Promise<string> {
  const page = await body<{ items: { id: string; name: string }[] }>(await api.get(`/api/lookups/${list}?limit=200${query}`), `lookup ${list}`)
  const found = page.items.find((item) => item.name === name)
  if (found === undefined) {
    throw new Error(`No ${name} in the ${list} list.`)
  }
  return found.id
}

/** A New Business case created by A-OM through the API and assigned to A-OA, who then holds it. */
async function caseHeldByOa(title: string): Promise<string> {
  const om = await apiAs(who('A-OM'))
  try {
    const provider = await lookup(om, 'providers', PROVIDER)
    const product = await lookup(om, 'products', PRODUCT, `&providerId=${provider}`)
    const made = await body<{ id: string; assigneeUserId: string | null }>(
      await om.post('/api/cases', { data: { caseType: 'NewBusiness', title, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, assigneeUserId: userId('A-OA') } }),
      'arrange a case',
    )
    expect(made.assigneeUserId).toBe(userId('A-OA'))
    return made.id
  } finally {
    await om.dispose()
  }
}

/** A minimal valid PDF document, built as bytes. */
function pdfBytes(): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>']
  let text = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(text))
    text += `${String(index + 1)} 0 obj\n${object}\nendobj\n`
  })
  const xref = Buffer.byteLength(text)
  text += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`
  for (const offset of offsets) {
    text += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  text += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`
  return Buffer.from(text, 'latin1')
}

/** A-OA uploads an infected PDF (the host's scan marks a file named e2e-infected... as Infected) and waits for the verdict. */
async function uploadInfected(caseId: string): Promise<void> {
  const oa = await apiAs(who('A-OA'))
  try {
    const types = await body<{ items: { id: string; code: string }[] }>(await oa.get('/api/lookups/document-types'), 'document types')
    const typeId = types.items.find((item) => item.code === 'SUPPORTING_DOCUMENT')?.id ?? ''
    expect(typeId).not.toBe('')
    const fileName = `e2e-infected-${unique().toLowerCase()}.pdf`
    await body(await oa.post(`/api/cases/${caseId}/documents`, { multipart: { file: { name: fileName, mimeType: 'application/pdf', buffer: pdfBytes() }, documentTypeId: typeId } }), 'upload')
    await runScans()
    await expect
      .poll(async () => (await body<{ items: { fileName: string; scanStatus: string }[] }>(await oa.get(`/api/cases/${caseId}/documents`), 'documents')).items.find((item) => item.fileName === fileName)?.scanStatus)
      .toBe('Infected')
  } finally {
    await oa.dispose()
  }
}

async function infectedNotifications(caseId: string): Promise<number> {
  const oa = await apiAs(who('A-OA'))
  try {
    const items = (await body<{ items: NotificationItem[] }>(await oa.get('/api/notifications?limit=100'), 'notifications')).items
    return items.filter((item) => item.type === UPLOAD_INFECTED && item.linkEntityId === caseId).length
  } finally {
    await oa.dispose()
  }
}

test.describe('6.14 Notification preferences', () => {
  test('NTF-01 P: A-SA opens the notification preferences; mandatory types are on and locked, optional types can be switched', async ({ browser }, testInfo) => {
    const admin = await apiAs(who('A-SA'))
    const items = await preferences(admin)
    await admin.dispose()
    expect(items.filter((item) => !item.mandatory).map((item) => item.type).sort()).toEqual([...OPTIONAL].sort())
    expect(items.filter((item) => item.mandatory).length).toBeGreaterThan(0)

    const page = await signIn(browser, who('A-SA'), '/admin')
    await page.getByRole('main').getByRole('link', { name: 'Notifications', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Notification preferences' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Notification preferences')
    for (const item of items) {
      const control = page.getByRole('switch', { name: item.name, exact: true })
      if (item.mandatory) {
        await expect(control, `${item.name} on`).toBeChecked()
        await expect(control, `${item.name} locked`).toBeDisabled()
        await expect(page.getByText(`Mandatory: ${item.mandatoryReason ?? ''}`).first()).toBeVisible()
      } else {
        await expect(control, `${item.name} can be switched`).toBeEnabled()
        await expect(control).toBeChecked({ checked: item.enabled })
      }
    }
    await capture(page, testInfo, 'Mandatory types on and locked, optional types switchable')

    const optional = items.find((item) => item.type === 'ReportExportReady')
    expect(optional).toBeDefined()
    const control = page.getByRole('switch', { name: optional?.name ?? '', exact: true })
    await control.click()
    await expect(control).toBeChecked({ checked: !(optional?.enabled ?? true) })
    await expect(page.getByText('One notification type is changed. Save to apply.')).toBeVisible()
    await capture(page, testInfo, 'An optional type switched, not yet saved')
    await page.getByRole('button', { name: 'Discard changes' }).click()
    await expect(control).toBeChecked({ checked: optional?.enabled ?? true })
    await page.context().close()
  })

  test('NTF-02 P: A-SA switches off "Upload infected" with a reason; no notification for an infected upload by A-OA; switched on, the next one notifies A-OA', async ({ browser }, testInfo) => {
    const reasonOff = `E2E NTF-02 switched off ${unique()}`
    const reasonOn = `E2E NTF-02 switched on ${unique()}`
    const admin = await apiAs(who('A-SA'))
    const before = (await preferences(admin)).find((item) => item.type === UPLOAD_INFECTED)
    expect(before?.enabled).toBe(true)
    const name = before?.name ?? ''
    try {
      const page = await signIn(browser, who('A-SA'), '/admin/notifications')
      const control = page.getByRole('switch', { name, exact: true })
      await expect(control).toBeChecked()
      await control.click()
      await expect(control).not.toBeChecked()
      await page.getByLabel('Reason for the change (required)').fill(reasonOff)
      await capture(page, testInfo, 'Upload infected switched off, with a reason')
      await page.getByRole('button', { name: 'Save notification preferences' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'The notification preferences were saved.' })).toBeVisible()
      await expect(control).not.toBeChecked()
      expect((await preferences(admin)).find((item) => item.type === UPLOAD_INFECTED)?.enabled).toBe(false)

      // Audited with the values before and after and the reason.
      const history = (await body<{ items: HistoryItem[] }>(await admin.get('/api/admin/notification-preferences/history?limit=20'), 'history')).items
      const event = history.find((item) => item.reason === reasonOff)
      expect(event, 'the change is in the history with its reason').toBeDefined()
      expect(event?.actorUserId).toBe(userId('A-SA'))
      expect(event?.afterValues ?? '').toMatch(/"enabled":\s*false/)
      expect(event?.beforeValues, 'the values before the change are recorded').not.toBeNull()
      expect(event?.beforeValues ?? '').toMatch(/"enabled":\s*true/)
      await page.getByRole('button', { name: 'Show change history' }).click()
      const shown = page.getByRole('region', { name: 'Change history of the notification preferences' })
      await expect(shown.getByRole('row').filter({ hasText: reasonOff })).toBeVisible()
      await capture(page, testInfo, 'The change listed in the history')

      // Switched off: A-OA's infected upload notifies no one.
      const first = await caseHeldByOa(`E2E NTF-02 off ${unique()}`)
      await uploadInfected(first)
      expect(await infectedNotifications(first), 'no notification while switched off').toBe(0)

      // Switched on again: the next infected upload notifies A-OA.
      await control.click()
      await expect(control).toBeChecked()
      await page.getByLabel('Reason for the change (required)').fill(reasonOn)
      await page.getByRole('button', { name: 'Save notification preferences' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'The notification preferences were saved.' })).toBeVisible()
      await capture(page, testInfo, 'Upload infected switched on again')
      expect((await preferences(admin)).find((item) => item.type === UPLOAD_INFECTED)?.enabled).toBe(true)
      const second = await caseHeldByOa(`E2E NTF-02 on ${unique()}`)
      await uploadInfected(second)
      await expect.poll(() => infectedNotifications(second), { message: 'one notification once switched on' }).toBe(1)
      await page.context().close()

      const oa = await signIn(browser, who('A-OA'), '/notifications')
      await expect(oa.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(oa.getByText('Uploaded file is infected').first()).toBeVisible()
      await capture(oa, testInfo, 'A-OA notified of the infected upload')
      await oa.context().close()
    } finally {
      const current = (await preferences(admin)).find((item) => item.type === UPLOAD_INFECTED)
      if (current !== undefined && !current.enabled) {
        const restored = await admin.put('/api/admin/notification-preferences', { data: { preferences: [{ type: UPLOAD_INFECTED, enabled: true, version: current.version }], reason: 'E2E restore' } })
        expect(restored.status(), await restored.text()).toBe(200)
      }
      expect((await preferences(admin)).find((item) => item.type === UPLOAD_INFECTED)?.enabled, 'the preference is restored').toBe(true)
      await admin.dispose()
    }
  })

  test('NTF-03 N: A-OM is not offered the notification preferences, and the API refuses to show or change them (403)', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'), '/admin')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toHaveCount(0)
    await expect(page.locator('a[href="/admin/notifications"]')).toHaveCount(0)
    await capture(page, testInfo, 'Administration for A-OM, without Notifications')
    await page.context().close()

    const direct = await signIn(browser, who('A-OM'), '/admin/notifications')
    await expect(direct.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await expect(direct.getByRole('switch')).toHaveCount(0)
    await capture(direct, testInfo, 'A-OM refused the notification preferences')
    await direct.context().close()

    const om = await apiAs(who('A-OM'))
    const read = await om.get('/api/admin/notification-preferences')
    expect(read.status()).toBe(403)
    expect(((await read.json()) as Problem).code).toBe('permission.not-granted')
    const change = await om.put('/api/admin/notification-preferences', { data: { preferences: [{ type: 'ReportExportReady', enabled: false, version: null }], reason: `E2E NTF-03 ${unique()}` } })
    expect(change.status()).toBe(403)
    expect(((await change.json()) as Problem).code).toBe('permission.not-granted')
    await om.dispose()
    const admin = await apiAs(who('A-SA'))
    expect((await preferences(admin)).find((item) => item.type === 'ReportExportReady')?.enabled).toBe(true)
    await admin.dispose()
  })

  test('NTF-04 P: Platform support opens company A in the Admin Portal and the notification preferences are shown read only', async ({ browser }, testInfo) => {
    const tenant = baseline().tenants['A']
    expect(tenant).toBeDefined()
    const tenantId = tenant?.id ?? ''
    const platform = await apiAs(PLATFORM_SUPPORT)
    const items = (await body<{ items: Preference[] }>(await platform.get(`/api/platform/tenants/${tenantId}/notification-preferences`), 'tenant preferences')).items
    await platform.dispose()
    expect(items.length).toBeGreaterThan(0)

    const page = await signIn(browser, PLATFORM_SUPPORT, `/platform/tenants/${tenantId}`)
    await expect(page.getByRole('heading', { level: 1, name: `Tenant: ${tenant?.name ?? ''}` })).toBeVisible()
    const panel = page.getByRole('region', { name: 'Notification preferences' })
    await expect(panel).toBeVisible()
    await expect(panel.getByText('Read only. The tenant\'s System Administrator chooses which optional notifications are sent')).toBeVisible()
    await scanAccessibility(page, testInfo, 'Admin Portal tenant')
    for (const item of items) {
      const row = panel.getByRole('listitem').filter({ has: page.getByText(item.name, { exact: true }) })
      await expect(row, item.name).toHaveCount(1)
      await expect(row).toContainText(item.mandatory ? 'Always on' : item.enabled ? 'On' : 'Off')
    }
    await expect(panel.getByRole('switch')).toHaveCount(0)
    await expect(panel.getByRole('button')).toHaveCount(0)
    await expect(panel.getByRole('textbox')).toHaveCount(0)
    await panel.scrollIntoViewIfNeeded()
    await capture(page, testInfo, 'Company A notification preferences, read only')
    await page.context().close()
  })
})
