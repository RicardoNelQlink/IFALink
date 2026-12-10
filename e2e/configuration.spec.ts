import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

type Request = { method: string; path: string; search: string; body: unknown }
type Answer = { status: number; body?: unknown } | undefined
type Record = { [key: string]: unknown }

const CELL_ADMIN_USERS_SYSADMIN = '00000000-0000-4000-8000-000000000101'
const CELL_AUDIT_SYSADMIN = '00000000-0000-4000-8000-000000000102'
const CELL_ADMIN_USERS_MANAGER = '00000000-0000-4000-8000-000000000103'
const CELL_AUDIT_MANAGER = '00000000-0000-4000-8000-000000000104'
const RULE = '00000000-0000-4000-8000-000000000201'
const ASSIGNMENT_RULE_ADMINISTRATOR = '00000000-0000-4000-8000-000000000121'
const ASSIGNMENT_RULE_MANAGER = '00000000-0000-4000-8000-000000000122'
const MEMBERSHIP = '00000000-0000-4000-8000-000000000202'
const CALENDAR = '00000000-0000-4000-8000-000000000301'
const HOLIDAY = '00000000-0000-4000-8000-000000000302'
const SLA = '00000000-0000-4000-8000-000000000401'
const EVENT = '00000000-0000-4000-8000-000000000501'
const ENTITY = '00000000-0000-4000-8000-000000000502'
const ACTOR = '00000000-0000-4000-8000-000000000503'

const PERMISSIONS = [
  'system.access',
  'content.view',
  'admin.permissions',
  'admin.roles',
  'audit.view',
  'config.branding.manage',
  'config.numbering.manage',
  'config.calendar.manage',
  'config.sla.manage',
  'config.retention.manage',
]

const CARDINALITY_RULE = '00000000-0000-4000-8000-000000000111'

const YEAR = String(new Date().getFullYear())

function problem(status: number, code: string, title: string, errors?: Record): Answer {
  return { status, body: { status, code, title, ...(errors === undefined ? {} : { errors }) } }
}

/** One change of a configuration area's history, as the `/history` endpoints serve it. */
function history(entityType: string, entityId: string, reason: string): Record {
  return {
    id: '00000000-0000-4000-8000-000000000901',
    occurredAt: '2026-11-02T08:30:00Z',
    actorUserId: ACTOR,
    actorName: 'Thandi Nkosi',
    isCrossTenant: false,
    entityType,
    entityId,
    action: 'Updated',
    beforeValues: '{"granted":false}',
    afterValues: '{"granted":true}',
    reason,
  }
}

function build() {
  const matrix: Record[] = [
    { id: CELL_ADMIN_USERS_SYSADMIN, systemRole: 'SystemAdministrator', permissionCode: 'admin.users', granted: true, qualifier: null, version: 2 },
    { id: CELL_AUDIT_SYSADMIN, systemRole: 'SystemAdministrator', permissionCode: 'audit.view', granted: true, qualifier: null, version: 3 },
    { id: CELL_ADMIN_USERS_MANAGER, systemRole: 'OperationalManager', permissionCode: 'admin.users', granted: false, qualifier: null, version: 4 },
    { id: CELL_AUDIT_MANAGER, systemRole: 'OperationalManager', permissionCode: 'audit.view', granted: false, qualifier: 'AdministrationManager', version: 5 },
  ]
  const events: Record[] = [
    {
      id: EVENT,
      occurredAt: '2026-10-26T08:30:15Z',
      actorUserId: '00000000-0000-4000-8000-000000000503',
      actorPlatformUserId: null,
      isCrossTenant: false,
      entityType: 'Branch',
      entityId: ENTITY,
      action: 'Updated',
      beforeValues: '{"name":"Example Branch","version":1}',
      afterValues: '{"name":"Example Branch North","version":2}',
      reason: null,
      correlationId: 'e2e-correlation',
    },
    {
      id: '00000000-0000-4000-8000-000000000504',
      occurredAt: '2026-10-25T08:00:00Z',
      actorUserId: null,
      actorPlatformUserId: null,
      isCrossTenant: false,
      entityType: 'User',
      entityId: null,
      action: 'LoginSucceeded',
      beforeValues: null,
      afterValues: null,
      reason: null,
      correlationId: null,
    },
  ]
  const rules: Record[] = [
    { id: RULE, entityType: 'Branch', prefix: 'BR', padding: 4, nextValue: 12, startingValue: null, isLocked: false, nextNumber: 'BR0012', version: 3 },
    { id: MEMBERSHIP, entityType: 'MembershipNumber', prefix: 'MEM', padding: 4, nextValue: 100, startingValue: 100, isLocked: false, nextNumber: 'MEM0100', version: 2 },
  ]
  const holidays: Record[] = [{ id: HOLIDAY, calendarId: CALENDAR, date: `${YEAR}-01-01`, name: 'New Year' }]
  const calendar: Record = { id: CALENDAR, name: 'Default', isDefault: true, workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], version: 1 }
  const sla: Record[] = [{ id: SLA, name: 'Standard', businessDays: 3, appliesTo: 'TaskTemplate', isActive: true, version: 1 }]
  const branding: Record = { productName: 'Example Link', primaryColour: '#1f3864', accentColour: '#2f5aa8', hasLogo: false, hasFavicon: false, version: 1 }
  const cardinality: Record[] = [{ id: CARDINALITY_RULE, systemRole: 'OperationalManager', scopeType: 'Branch', allowed: true, minimum: 0, maximum: 2, version: 1 }]
  const assignmentRules: Record[] = [
    { id: ASSIGNMENT_RULE_ADMINISTRATOR, assigningRole: 'SystemAdministrator', assignableRoles: ['SystemAdministrator', 'ExecutiveAssistant', 'OperationalManager', 'OperationalAdministrator'], version: 1 },
    { id: '00000000-0000-4000-8000-000000000124', assigningRole: 'ExecutiveAssistant', assignableRoles: [], version: 1 },
    { id: ASSIGNMENT_RULE_MANAGER, assigningRole: 'OperationalManager', assignableRoles: ['OperationalAdministrator'], version: 1 },
    { id: '00000000-0000-4000-8000-000000000123', assigningRole: 'OperationalAdministrator', assignableRoles: [], version: 1 },
  ]
  let retention: Record = { indefinite: false, periodYears: 7, isDefault: true, version: 1, defaultPeriodYears: 7, minimumPeriodYears: 1, maximumPeriodYears: 100, retention: null }
  const requests: Request[] = []

  function api(request: Request): Answer {
    requests.push(request)
    const { method, path, body } = request
    if (path === '/api/admin/role-permissions/history') {
      return { status: 200, body: { items: [history('RolePermissionEntry', CELL_ADMIN_USERS_MANAGER, 'Managers administer their branch users')], nextCursor: null } }
    }
    if (path === '/api/admin/sla-rules/history') {
      return { status: 200, body: { items: [history('SlaRule', SLA, 'Provider asked for three days')], nextCursor: null } }
    }
    if (path === '/api/admin/role-cardinality/history') {
      return { status: 200, body: { items: [history('RoleCardinality', CARDINALITY_RULE, 'Two branches during the merger')], nextCursor: null } }
    }
    if (path === '/api/admin/case-assignment-rules/history') {
      return { status: 200, body: { items: [history('CaseAssignmentRule', ASSIGNMENT_RULE_MANAGER, 'Managers assign to administrators only')], nextCursor: null } }
    }
    if (path === '/api/admin/branding/history') {
      return { status: 200, body: { items: [{ ...history('TenantBranding', '00000000-0000-4000-8000-000000000601', 'Rebrand approved by the board'), beforeValues: '{"product_name":"Old Link"}', afterValues: '{"product_name":"Example Link"}' }], nextCursor: null } }
    }
    if (path === '/api/admin/calendars/history') {
      const removed = { ...history('PublicHoliday', HOLIDAY, 'Captured in error'), action: 'Deleted', beforeValues: `{"date":"${YEAR}-01-02","name":"Bank holiday"}`, afterValues: null }
      return { status: 200, body: { items: [removed], nextCursor: null } }
    }
    if (path === '/api/admin/numbering-rules/history') {
      return { status: 200, body: { items: [{ ...history('NumberingRule', RULE, 'New branch number format'), beforeValues: '{"prefix":"B"}', afterValues: '{"prefix":"BR"}' }], nextCursor: null } }
    }
    if (path === '/api/admin/audit/actors') {
      const search = new URLSearchParams(request.search).get('search') ?? ''
      const actors = [{ userId: ACTOR, displayName: 'Thandi Nkosi', email: 'thandi@example.test', status: 'Active' }]
      return { status: 200, body: { items: actors.filter((item) => item.displayName.toLowerCase().startsWith(search.toLowerCase())), nextCursor: null } }
    }
    if (path === '/api/admin/role-permissions') {
      if (method === 'PUT') {
        for (const change of (body as { changes: Record[] }).changes) {
          const cell = matrix.find((item) => item['systemRole'] === change['systemRole'] && item['permissionCode'] === change['permissionCode'])
          if (cell !== undefined) {
            cell['granted'] = change['granted']
            cell['version'] = Number(cell['version']) + 1
          }
        }
      }
      return { status: 200, body: { items: matrix } }
    }
    if (path === '/api/admin/role-cardinality') {
      if (method === 'PUT') {
        for (const change of (body as { changes: Record[] }).changes) {
          const rule = cardinality.find((item) => item['systemRole'] === change['systemRole'] && item['scopeType'] === change['scopeType'])
          if (rule !== undefined) {
            Object.assign(rule, { allowed: change['allowed'], minimum: change['minimum'], maximum: change['maximum'], version: Number(rule['version']) + 1 })
          }
        }
      }
      return { status: 200, body: { items: cardinality } }
    }
    if (path === '/api/admin/case-assignment-rules') {
      if (method === 'PUT') {
        for (const change of (body as { changes: Record[] }).changes) {
          const rule = assignmentRules.find((item) => item['assigningRole'] === change['assigningRole'])
          if (rule !== undefined) {
            Object.assign(rule, { assignableRoles: change['assignableRoles'], version: Number(rule['version']) + 1 })
          }
        }
      }
      return { status: 200, body: { items: assignmentRules } }
    }
    if (path === '/api/admin/audit') {
      const params = new URLSearchParams(request.search)
      const type = params.get('entityType')
      const actor = params.get('actorUserId')
      const found = events.filter((item) => (type === null || item['entityType'] === type) && (actor === null || item['actorUserId'] === actor))
      return { status: 200, body: { items: found, nextCursor: null, totalCount: params.get('includeTotal') === 'true' ? found.length : null } }
    }
    if (path === '/api/admin/branding') {
      if (method === 'PUT') {
        const change = body as Record
        Object.assign(branding, { productName: change['productName'], primaryColour: change['primaryColour'], accentColour: change['accentColour'], version: Number(branding['version']) + 1 })
      }
      return { status: 200, body: branding }
    }
    if (path === '/api/admin/import-batches') {
      const batch = { id: '00000000-0000-4000-8000-000000000441', reference: 'UAT trial 1', operatorName: 'Deis operator', status: 'PartiallyLoaded', stagedAt: `${YEAR}-01-12T06:00:00Z`, validatedAt: `${YEAR}-01-12T06:05:00Z`, importedAt: `${YEAR}-01-12T07:30:00Z`, rowCount: 4, rejectedRowCount: 1, warningRowCount: 1, insertedCount: 3, updatedCount: 0, unchangedCount: 0, partialLoadAccepted: true }
      return { status: 200, body: { items: [batch, { ...batch, id: '00000000-0000-4000-8000-000000000442', reference: 'UAT trial 2', status: 'Staged', validatedAt: null, importedAt: null, insertedCount: 0, rejectedRowCount: 0, partialLoadAccepted: false }] } }
    }
    if (path === '/api/admin/numbering-rules') {
      return { status: 200, body: { items: rules } }
    }
    const numbering = /^\/api\/admin\/numbering-rules\/([^/]+)$/.exec(path)
    if (numbering !== null) {
      const found = rules.find((item) => item['id'] === numbering[1])
      if (found === undefined) {
        return problem(404, 'numbering.rule-not-found', 'The numbering rule was not found.')
      }
      if (method === 'PUT') {
        return problem(409, 'numbering.locked', 'Numbers have been issued from this rule, so it can no longer be changed.')
      }
      return { status: 200, body: found }
    }
    if (path === '/api/admin/calendars') {
      return { status: 200, body: { items: [calendar] } }
    }
    if (path === `/api/admin/calendars/${CALENDAR}`) {
      return { status: 200, body: calendar }
    }
    if (path === `/api/admin/calendars/${CALENDAR}/holidays`) {
      if (method === 'POST') {
        const created = { id: '00000000-0000-4000-8000-000000000399', calendarId: CALENDAR, ...(body as Record) }
        holidays.push(created)
        return { status: 201, body: created }
      }
      return { status: 200, body: { items: holidays } }
    }
    if (path === '/api/admin/sla-rules') {
      return { status: 200, body: { items: sla } }
    }
    if (path === '/api/admin/retention') {
      return { status: 200, body: { defaultPeriodYears: 7, minimumPeriodYears: 1, maximumPeriodYears: 30, anchors: [], documentTypes: [] } }
    }
    if (path === '/api/admin/retention/setting') {
      if (method === 'PUT') {
        const change = body as Record
        const periodYears = typeof change['periodYears'] === 'number' ? change['periodYears'] : null
        retention = { ...retention, indefinite: change['indefinite'] === true, periodYears, isDefault: false, version: 2, retention: change['indefinite'] === true ? 'Retained indefinitely' : null }
      }
      return { status: 200, body: retention }
    }
    if (path === '/api/admin/retention/automatic-deletion') {
      return { status: 200, body: { enabled: false, isDefault: true, version: null, retainedIndefinitely: true, retention: 'Retained indefinitely (automatic deletion is not enabled)' } }
    }
    if (path === '/api/admin/document-folder-pattern') {
      return { status: 200, body: { pattern: '{branch}', isDefault: true, version: null, tokens: ['{branch}'] } }
    }
    if (path === '/api/admin/retention/record-types') {
      const anchor = 'PolicyTerminatedOrCaseClosedWithoutPolicy'
      const types = [
        { recordType: 'Client', endAction: 'Anonymise', anchor, isDefault: true, version: null },
        { recordType: 'Policy', endAction: 'Anonymise', anchor, isDefault: true, version: null },
        { recordType: 'Case', endAction: 'Anonymise', anchor: 'CaseClosed', isDefault: true, version: null },
        { recordType: 'BrokerRelationship', endAction: 'Anonymise', anchor: 'LastActiveContractTerminated', isDefault: true, version: null },
      ]
      return { status: 200, body: { periodYears: 7, endActions: ['Anonymise', 'Delete'], recordTypes: types } }
    }
    return undefined
  }
  return { api, requests, holidays }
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

test.describe('configuration and governance', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  let fake: ReturnType<typeof build>

  test.beforeEach(async ({ page }) => {
    fake = build()
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: fake.api })
    await signIn(page)
  })

  test('RolePermissions_ToggleCellsSaveWithConfirmation_SendsBothChangesWithVersions', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('main').getByRole('link', { name: 'Role permissions' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Role permissions' })).toBeVisible()

    await page.getByLabel('admin.users for Operational Manager').check()
    await page.getByLabel('admin.users for System Administrator').uncheck()
    await expect(page.getByText('● 2 unsaved changes')).toBeVisible()
    await expect(page.getByText('Operational Manager: admin.users switched on.')).toBeVisible()
    await page.getByRole('button', { name: 'Save 2 changes' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    await dialog.getByLabel('Reason for the change (required)').fill('Managers administer their branch users')
    await dialog.getByRole('button', { name: 'Save changes' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The role permissions were saved.' })).toBeVisible()
    await expect(page.getByLabel('admin.users for Operational Manager')).toBeChecked()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/role-permissions')
    expect(put?.body).toEqual({
      changes: [
        { systemRole: 'OperationalManager', permissionCode: 'admin.users', granted: true, version: 4 },
        { systemRole: 'SystemAdministrator', permissionCode: 'admin.users', granted: false, version: 2 },
      ],
      reason: 'Managers administer their branch users',
    })
  })

  test('IFALink_kd22_RolePermissions_SwitchedCells_AskBeforeLeaving_AndKeepTheChangeWhenTheUserStays', async ({ page }) => {
    await page.goto('/admin/role-permissions')
    await expect(page.getByRole('heading', { level: 1, name: 'Role permissions' })).toBeVisible()
    await page.getByLabel('admin.users for Operational Manager').check()
    await expect(page.getByText('● 1 unsaved change')).toBeVisible()

    const main = page.getByRole('navigation', { name: 'Main' })
    await main.getByRole('link', { name: 'Administration' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByLabel('admin.users for Operational Manager')).toBeChecked()

    await main.getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/\/admin$/)
  })

  test('RolePermissions_ShowChangeHistory_ListsWhoChangedWhichCellAndWhy', async ({ page }) => {
    await page.goto('/admin/role-permissions')
    await page.getByRole('region', { name: 'Permission matrix change history' }).getByRole('button', { name: 'Show change history' }).click()

    const history = page.getByRole('region', { name: 'Change history of the role permission matrix' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi admin\.users for Operational Manager Updated Managers administer their branch users/ })).toBeVisible()
    await history.getByRole('button', { name: /View the change to admin\.users for Operational Manager/ }).click()
    await expect(page.getByRole('region', { name: 'Before and after values' }).getByRole('row', { name: /granted Changed false true/ })).toBeVisible()
  })

  test('RoleCardinality_SaveWithAReason_SendsItAndTheHistoryNamesTheRule', async ({ page }) => {
    await page.goto('/admin/role-permissions')
    await page.getByLabel('Maximum for Operational Manager in Branch').fill('4')
    await page.getByRole('button', { name: 'Save rules' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Save rules' })).toBeDisabled()
    await dialog.getByLabel('Reason for the change (required)').fill('Four branches during the merger')
    await dialog.getByRole('button', { name: 'Save rules' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The role cardinality rules were saved.' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/role-cardinality')
    expect(put?.body).toEqual({ changes: [{ systemRole: 'OperationalManager', scopeType: 'Branch', allowed: true, minimum: 0, maximum: 4, version: 1 }], reason: 'Four branches during the merger' })

    await page.getByRole('region', { name: 'Role cardinality change history' }).getByRole('button', { name: 'Show change history' }).click()
    const history = page.getByRole('region', { name: 'Change history of the role cardinality' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi Operational Manager in Branch Updated Two branches during the merger/ })).toBeVisible()
  })

  test('CaseAssignmentRules_TickARoleAndSaveWithAReason_SendsTheRuleAndTheHistoryNamesIt', async ({ page }) => {
    await page.goto('/admin/role-permissions')
    await expect(page.getByLabel('Operational Manager may assign to Operational Administrator')).toBeChecked()
    await page.getByLabel('Operational Manager may assign to Executive Assistant').check()
    await page.getByRole('button', { name: 'Save assignment rules' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Save assignment rules' })).toBeDisabled()
    await dialog.getByLabel('Reason for the change (required)').fill('Team leads take overflow')
    await dialog.getByRole('button', { name: 'Save assignment rules' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The case assignment rules were saved.' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/case-assignment-rules')
    expect(put?.body).toEqual({ changes: [{ assigningRole: 'OperationalManager', assignableRoles: ['ExecutiveAssistant', 'OperationalAdministrator'], version: 1 }], reason: 'Team leads take overflow' })

    await page.getByRole('region', { name: 'Case assignment change history' }).getByRole('button', { name: 'Show change history' }).click()
    const history = page.getByRole('region', { name: 'Change history of the case assignment rules' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi Operational Manager Updated Managers assign to administrators only/ })).toBeVisible()
  })

  test('Branding_SaveWithAReason_SendsItAndTheHistoryListsTheChange', async ({ page }) => {
    await page.goto('/admin/branding')
    await page.getByLabel('Product name', { exact: false }).fill('Example Link Two')
    await page.getByLabel('Reason for the change (required)').fill('Rebrand approved by the board')
    await page.getByRole('button', { name: 'Save branding' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The branding was saved' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/branding')
    expect(put?.body).toMatchObject({ version: 1, productName: 'Example Link Two', reason: 'Rebrand approved by the board' })

    await page.getByRole('button', { name: 'Show change history' }).click()
    const history = page.getByRole('region', { name: 'Change history of the branding' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi .* Updated Rebrand approved by the board/ })).toBeVisible()
  })

  test('Audit_ChooseActorByName_FiltersByTheUserAndOffersTheExport', async ({ page }) => {
    await page.goto('/admin/audit')
    await expect(page.getByRole('row')).toHaveCount(3)

    await page.getByRole('button', { name: 'User: All' }).click()
    await page.getByRole('combobox', { name: 'User' }).fill('tha')
    await page.getByRole('option', { name: /Thandi Nkosi/ }).click()

    await expect(page).toHaveURL(new RegExp(`actor=${ACTOR}`))
    await expect(page.getByRole('row')).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'User: Thandi Nkosi' })).toBeFocused()
    await expect(page.getByText('1 event', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export to CSV' })).toBeVisible()
  })

  test('Audit_FilterByEntityThenViewEvent_ShowsTheDifferenceBetweenBeforeAndAfter', async ({ page }) => {
    await page.goto('/admin/audit')
    await expect(page.getByRole('heading', { level: 1, name: 'Audit viewer' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(3)

    await page.getByLabel('Entity type').fill('Branch')
    await page.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(page.getByRole('row')).toHaveCount(2)
    await expect(page).toHaveURL(/entityType=Branch/)

    await page.getByRole('button', { name: 'Branch Example Branch North: name Example Branch → Example Branch North' }).click()
    const detail = page.getByRole('region', { name: 'Before and after values' })
    await expect(detail.getByText('name: Example Branch', { exact: true })).toBeVisible()
    await expect(detail.getByText('name: Example Branch North', { exact: true })).toBeVisible()
    await expect(page.getByText('e2e-correlation')).toBeVisible()
  })

  test('ConfigurationMenu_BesideTheScreen_OpensAnotherAndMarksIt', async ({ page }) => {
    await page.goto('/admin/sla-rules')
    const menu = page.getByRole('navigation', { name: 'Configuration' })
    await expect(menu.getByRole('link')).toHaveText(['Business calendars', 'SLA rules', 'Numbering rules', 'Retention configuration'])
    await expect(menu.getByRole('link', { name: 'SLA rules' })).toHaveAttribute('aria-current', 'page')

    await menu.getByRole('link', { name: 'Numbering rules' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Numbering rules' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Numbering rules' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { level: 2, name: 'Membership number starting value' })).toBeVisible()
  })

  test('Numbering_EditRuleTheApiRefuses_ShowsTheLockedMessage', async ({ page }) => {
    await page.goto('/admin/numbering')
    await page.getByRole('link', { name: 'Branch' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Branch' })).toBeVisible()

    await page.getByLabel('Prefix').fill('BX')
    await page.getByLabel('Reason for the change (required)').fill('New branch number format')
    await page.getByRole('button', { name: 'Save changes' }).click()

    await expect(page.getByRole('alert').filter({ hasText: 'Numbers have been issued from this rule' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === `/api/admin/numbering-rules/${RULE}`)
    expect(put?.body).toMatchObject({ prefix: 'BX', reason: 'New branch number format' })
  })

  test('IFALink_kd7_Numbering_AnEditedRule_AsksBeforeLeaving_AndKeepsTheChangeWhenTheUserStays', async ({ page }) => {
    await page.goto('/admin/numbering')
    await page.getByRole('link', { name: 'Branch' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Branch' })).toBeVisible()
    await page.getByLabel('Prefix').fill('BX')

    const menu = page.getByRole('navigation', { name: 'Configuration' })
    await menu.getByRole('link', { name: 'SLA rules' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByLabel('Prefix')).toHaveValue('BX')

    await menu.getByRole('link', { name: 'SLA rules' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'SLA rules' })).toBeVisible()
  })

  test('Numbering_MembershipRule_ShowsTheFormatIssuedAndTheNextNumber', async ({ page }) => {
    await page.goto('/admin/numbering')
    await expect(page.getByRole('row', { name: /Membership Number MEM 4 MEM0100/ })).toBeVisible()
    await page.getByRole('link', { name: 'Membership Number' }).click()

    await expect(page.getByText('MEM followed by at least 4 digits (fixed)')).toBeVisible()
    await expect(page.getByText('The next number issued will be MEM0100.')).toBeVisible()
  })

  test('Numbering_ShowChangeHistory_NamesTheRuleAndTheReason', async ({ page }) => {
    await page.goto('/admin/numbering')
    await page.getByRole('button', { name: 'Show change history' }).click()

    const history = page.getByRole('region', { name: 'Change history of the numbering rules' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi Branch Updated New branch number format/ })).toBeVisible()
  })

  test('Calendar_AddHolidayWithConfirmation_AppearsInTheList', async ({ page }) => {
    await page.goto(`/admin/calendars/${CALENDAR}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Default' })).toBeVisible()
    await expect(page.getByRole('row', { name: /New Year/ })).toBeVisible()

    await page.getByLabel('Date', { exact: false }).fill(`${YEAR}-12-25`)
    await page.getByLabel('Holiday name').fill('Christmas Day')
    await page.getByRole('button', { name: 'Add holiday' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('button', { name: 'Add holiday' })).toBeDisabled()
    await dialog.getByLabel('Reason for the change (required)').fill('Gazetted public holiday')
    await dialog.getByRole('button', { name: 'Add holiday' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'Christmas Day was added' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Christmas Day/ })).toBeVisible()
    const post = fake.requests.find((item) => item.method === 'POST' && item.path === `/api/admin/calendars/${CALENDAR}/holidays`)
    expect(post?.body).toEqual({ date: `${YEAR}-12-25`, name: 'Christmas Day', reason: 'Gazetted public holiday' })
  })

  test('Calendars_ShowChangeHistory_NamesARemovedHolidayByItsRecordedName', async ({ page }) => {
    await page.goto('/admin/calendars')
    await page.getByRole('button', { name: 'Show change history' }).click()

    const history = page.getByRole('region', { name: 'Change history of the business calendars and their public holidays' })
    await expect(history.getByRole('row', { name: /Holiday: Bank holiday .* Deleted Captured in error/ })).toBeVisible()
  })

  test('Retention_SetIndefiniteWithAReason_SendsTheVersionAndShowsRetainedIndefinitely', async ({ page }) => {
    await page.goto('/admin/retention')
    const card = page.getByRole('region', { name: 'Retention period', exact: true })
    await expect(card.getByText('Default: 7 years')).toBeVisible()
    await expect(card.getByLabel('Period (years)')).toHaveValue('7')

    await card.getByRole('radio', { name: /^Indefinite/ }).check()
    await expect(card.getByLabel('Period (years)')).toBeDisabled()
    await card.getByRole('button', { name: 'Save retention setting' }).click()
    await expect(card.getByText('Not saved. Check the period and the reason.')).toBeVisible()
    await expect(card.getByText('A reason for the change is required.')).toBeVisible()

    await card.getByLabel('Reason for the change (required)').fill('Client instruction of 19 November')
    await card.getByRole('button', { name: 'Save retention setting' }).click()

    await expect(card.getByRole('status').filter({ hasText: 'The retention setting is Indefinite.' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === '/api/admin/retention/setting')
    expect(put?.body).toEqual({ indefinite: true, periodYears: null, version: 1, reason: 'Client instruction of 19 November' })
    await expect(page.getByText('no end action is taken while the retention setting is Indefinite')).toBeVisible()
  })

  for (const theme of themes) {
    test(`Retention_${theme}_TheSettingAndItsValidationErrorHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto('/admin/retention')
      const card = page.getByRole('region', { name: 'Retention period', exact: true })
      await expect(card.getByLabel('Period (years)')).toHaveValue('7')
      await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
      expect(await violations(page)).toEqual([])

      await card.getByLabel('Period (years)').fill('0')
      await card.getByRole('button', { name: 'Save retention setting' }).click()
      await expect(card.getByText('Enter a whole number of years from 1 to 100.')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await card.getByRole('radio', { name: /^Indefinite/ }).check()
      expect(await violations(page)).toEqual([])
    })

    test(`Configuration_${theme}_PagesHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      const paths = [
        '/admin',
        '/admin/role-permissions',
        '/admin/audit',
        '/admin/branding',
        '/admin/numbering',
        `/admin/numbering/${RULE}`,
        `/admin/numbering/${MEMBERSHIP}`,
        '/admin/calendars',
        `/admin/calendars/${CALENDAR}`,
        '/admin/sla-rules',
        '/admin/retention',
        '/admin/data-subject-export',
        '/admin/import-batches',
      ]
      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
        expect(await violations(page), path).toEqual([])
      }
    })

    test(`Configuration_${theme}_AuditDetailAndDialogsHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto('/admin/audit')
      await page.getByRole('button', { name: /^Branch Example Branch North: name/ }).click()
      await expect(page.getByRole('region', { name: 'Before and after values' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/role-permissions')
      await page.getByLabel('admin.users for Operational Manager').check()
      await expect(page.getByText(/^Changed from not granted/)).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Save 1 change' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('region', { name: 'Permission matrix change history' }).getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the role permission matrix' })).toBeVisible()
      await page.getByLabel('Maximum for Operational Manager in Branch').fill('3')
      await page.getByRole('button', { name: 'Save rules' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('region', { name: 'Role cardinality change history' }).getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the role cardinality' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      for (const [path, table] of [
        ['/admin/branding', 'Change history of the branding'],
        ['/admin/calendars', 'Change history of the business calendars and their public holidays'],
        ['/admin/numbering', 'Change history of the numbering rules'],
      ] as const) {
        await page.goto(path)
        await page.getByRole('button', { name: 'Show change history' }).click()
        await expect(page.getByRole('region', { name: table })).toBeVisible()
        expect(await violations(page), path).toEqual([])
      }

      await page.goto(`/admin/calendars/${CALENDAR}`)
      await page.getByRole('button', { name: 'Remove New Year' }).click()
      await expect(page.getByRole('dialog').getByLabel('Reason for the change (required)')).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

      await page.goto('/admin/sla-rules')
      await page.getByRole('button', { name: 'Edit Standard' }).click()
      await expect(page.getByLabel('Reason for the change (required)')).toBeVisible()
      await page.getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the SLA rules' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/audit')
      await page.getByRole('button', { name: 'User: All' }).click()
      await page.getByRole('combobox', { name: 'User' }).click()
      await expect(page.getByRole('option', { name: /Thandi Nkosi/ })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
