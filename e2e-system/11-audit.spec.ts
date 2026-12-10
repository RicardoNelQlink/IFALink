import { expect, test, type APIRequestContext } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, signIn, unique, who } from './support/system'

/** Plan section 6.11: the audit trail (FR05.8, FR07.5). */

interface CaseView {
  id: string
  version: number
  title: string
}

interface AuditEvent {
  occurredAt: string
  actorUserId: string | null
  actorName?: string | null
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
  correlationId: string | null
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

function userId(key: string): string {
  return (who(key) as { userId?: string }).userId ?? ''
}

async function providerId(api: APIRequestContext, name: string): Promise<string> {
  const page = await json<{ items: { id: string; name: string }[] }>(await api.get('/api/lookups/providers'), 'providers')
  return page.items.find((item) => item.name === name)?.id ?? ''
}

test.describe('6.11 Audit trail', () => {
  test('AUD-01 P: A-SA views the audit trail of a case changed in this run, each change with user, date and time, before and after', async ({ browser }, testInfo) => {
    // A-OA creates the case, which is assigned to them, and changes it (only the assignee edits a case, E04-R06; under BRS v1.7 the Operational Manager assigns to Operational Administrators only); A-SA reads the trail.
    const oa = await apiAs(who('A-OA'))
    const suffix = unique()
    const created = await json<CaseView>(
      await oa.post('/api/cases', {
        data: { caseType: 'Quotes', title: `Quotes: E2E Audit ${suffix}`, brokerId: record('broker.north.1'), productProviderId: await providerId(oa, 'Cornerstone'), assigneeUserId: userId('A-OA') },
      }),
      'quotes case',
    )
    const sa = await apiAs(who('A-SA'))
    const renamed = `Quotes: E2E Audit ${suffix} renamed`
    await json<CaseView>(await oa.put(`/api/cases/${created.id}`, { data: { version: created.version, title: renamed, priority: 'High' } }), 'edit case')
    await oa.dispose()

    const page = await signIn(browser, who('A-SA'), `/admin/audit?entityId=${created.id}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Audit viewer' })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: 'E2E A Operational Administrator' }).filter({ hasText: /Created/ })).toHaveCount(1)
    const updated = page.getByRole('row').filter({ hasText: 'E2E A Operational Administrator' }).filter({ hasText: /Updated/ }).filter({ hasText: 'renamed' })
    await expect(updated).toHaveCount(1)
    // The date and time of the change.
    await expect(updated.getByRole('cell').first()).toHaveText(/\d{1,2} \w{3} \d{4}.*\d{2}:\d{2}/)
    await scanAccessibility(page, testInfo, 'Audit viewer')
    await capture(page, testInfo, 'Audit events of the case')

    await updated.getByRole('button').click()
    const detail = page.getByRole('region', { name: 'Before and after values' })
    await expect(detail.getByText(`title: Quotes: E2E Audit ${suffix}`, { exact: true })).toBeVisible()
    await expect(detail.getByText(`title: ${renamed}`, { exact: true })).toBeVisible()
    await expect(detail.getByText('priority: Normal', { exact: true })).toBeVisible()
    await expect(detail.getByText('priority: High', { exact: true })).toBeVisible()
    await capture(page, testInfo, 'Before and after values of the change')

    const events = await json<{ items: AuditEvent[] }>(await sa.get(`/api/admin/audit?entityId=${created.id}&limit=50`), 'audit events')
    const edit = events.items.find((item) => item.action === 'Updated' && (item.afterValues ?? '').includes('renamed'))
    expect(edit, 'the edit is audited').toBeDefined()
    expect(edit?.actorUserId).toBe(userId('A-OA'))
    expect(edit?.actorName).toBe('E2E A Operational Administrator')
    expect(Date.now() - Date.parse(edit?.occurredAt ?? '')).toBeLessThan(10 * 60_000)
    expect(JSON.parse(edit?.beforeValues ?? '{}')).toMatchObject({ title: created.title, priority: 'Normal' })
    expect(JSON.parse(edit?.afterValues ?? '{}')).toMatchObject({ title: renamed, priority: 'High' })
    expect(events.items.some((item) => item.action === 'Created' && item.actorUserId === userId('A-OA'))).toBe(true)
    await sa.dispose()
    await page.context().close()
  })

  test('AUD-01 P: A-GU\'s refused call to the user administration API is in the audit trail as a refusal (ACC-04)', async ({ browser }, testInfo) => {
    const gu = await apiAs(who('A-GU'))
    const refused = await gu.get('/api/admin/users')
    expect(refused.status()).toBe(403)
    const problem = (await refused.json()) as { code: string; correlationId: string }
    expect(problem.code).toBe('permission.not-granted')
    await gu.dispose()

    const sa = await apiAs(who('A-SA'))
    const events = await json<{ items: AuditEvent[] }>(await sa.get(`/api/admin/audit?action=AccessRefused&actorUserId=${userId('A-GU')}&limit=50`), 'refusals')
    const entry = events.items.find((item) => item.correlationId === problem.correlationId)
    expect(entry, 'the refusal is audited with the request\'s correlation identifier').toBeDefined()
    expect(entry?.reason).toBe('permission.not-granted GET /api/admin/users')
    await sa.dispose()

    const page = await signIn(browser, who('A-SA'), `/admin/audit?action=AccessRefused&actor=${userId('A-GU')}&actorName=E2E%20A%20General%20User`)
    await expect(page.getByRole('heading', { level: 1, name: 'Audit viewer' })).toBeVisible()
    const row = page.getByRole('row').filter({ hasText: 'E2E A General User' }).filter({ hasText: /Access refused/i }).first()
    await expect(row).toBeVisible()
    await row.getByRole('button').click()
    await expect(page.getByText(problem.correlationId)).toBeVisible()
    await capture(page, testInfo, 'Refusal of A-GU in the audit trail')
    await page.context().close()
  })

  test('AUD-02 N: A-OM is not offered the audit trail, and the API refuses it (403)', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'))
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: /Audit viewer/ })).toHaveCount(0)
    await capture(page, testInfo, 'Administration of A-OM without the audit trail')
    await page.context().close()

    const byAddress = await signIn(browser, who('A-OM'), '/admin/audit')
    await expect(byAddress.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await expect(byAddress.getByRole('heading', { name: 'Audit viewer' })).toHaveCount(0)
    await capture(byAddress, testInfo, 'Audit viewer refused by address')
    await byAddress.context().close()

    const api = await apiAs(who('A-OM'))
    const response = await api.get('/api/admin/audit')
    expect(response.status()).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
  })
})
