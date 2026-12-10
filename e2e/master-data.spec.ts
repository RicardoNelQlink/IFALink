import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

type Item = Record<string, string | number | boolean | null>
type Answer = { status: number; body?: unknown } | undefined
type Request = { method: string; path: string; search: string; body: unknown }

const REGION = '00000000-0000-4000-8000-000000000c01'
const BRANCH_1 = '00000000-0000-4000-8000-000000000b01'
const BRANCH_2 = '00000000-0000-4000-8000-000000000b02'
const BRANCH_3 = '00000000-0000-4000-8000-000000000b03'
const BROKERAGE = '00000000-0000-4000-8000-000000000d01'
const PROVIDER = '00000000-0000-4000-8000-000000000f01'
const PRODUCT = '00000000-0000-4000-8000-000000000f11'
const VALUE = '00000000-0000-4000-8000-000000000a11'
const BROKER = '00000000-0000-4000-8000-000000000d11'
const CONSULTANT = '00000000-0000-4000-8000-000000000a21'
const ASSISTANT = '00000000-0000-4000-8000-000000000a22'

const PERMISSIONS = ['system.access', 'content.view', 'config.masterdata.manage', 'brokerage.manage', 'broker.manage', 'groupscheme.manage']

/** The writes that carry a reason: branches, providers and their products and the reference lists. */
const CONFIGURATION_WRITES = /^\/api\/admin\/(regions|branches|staff|providers|reference-lists)(\/|$)/

const REQUIRED_LABELS: Record<string, string> = { name: 'Name', firstNames: 'First names', surname: 'Surname', brokerageId: 'Brokerage', branchId: 'Branch', productTypeCode: 'Product type' }

/** One in-memory collection the way the API serves a master data resource. */
class Collection {
  readonly items: Item[]
  private next = 100

  constructor(
    private readonly route: RegExp,
    private readonly codePrefix: string,
    private readonly required: string[],
    items: Item[],
  ) {
    this.items = items
  }

  bump(id: string): void {
    const found = this.items.find((item) => item['id'] === id)
    if (found !== undefined) {
      found['version'] = Number(found['version']) + 1
    }
  }

  handle({ method, path, search, body }: Request): Answer {
    const match = this.route.exec(path)
    if (match === null) {
      return undefined
    }
    const id = match[1]
    const verb = match[2]
    const found = this.items.find((item) => item['id'] === id)
    if (id === undefined) {
      if (method === 'GET') {
        return { status: 200, body: { items: this.filter(new URLSearchParams(search)), nextCursor: null } }
      }
      return this.save(body as Item, null)
    }
    if (found === undefined) {
      return { status: 404, body: { status: 404, code: 'not-found', title: 'The record was not found.' } }
    }
    if (verb === '/deactivate' || verb === '/reactivate') {
      found['isActive'] = verb === '/reactivate'
      found['version'] = Number(found['version']) + 1
      return { status: 200, body: found }
    }
    return method === 'GET' ? { status: 200, body: found } : this.save(body as Item, found)
  }

  private filter(params: URLSearchParams): Item[] {
    const search = params.get('search')?.toLowerCase()
    const active = params.get('isActive')
    const rows = this.items.filter((item) => {
      if (active !== null && String(item['isActive']) !== active) {
        return false
      }
      if (search !== undefined && !Object.values(item).some((value) => typeof value === 'string' && value.toLowerCase().includes(search))) {
        return false
      }
      return [...params.entries()].every(([key, value]) => !key.endsWith('Id') || item[key] === value)
    })
    return [...rows].sort((a, b) => String(a['name'] ?? a['surname']).localeCompare(String(b['name'] ?? b['surname'])))
  }

  private save(body: Item, existing: Item | null): Answer {
    const errors: Record<string, string[]> = {}
    for (const key of this.required) {
      const value = body[key]
      if (value === null || value === undefined || value === '') {
        errors[key] = [`${REQUIRED_LABELS[key] ?? key} is required.`]
      }
    }
    if (Object.keys(errors).length > 0) {
      return { status: 400, body: { status: 400, code: 'validation.failed', title: 'The request is not valid.', errors } }
    }
    if (existing === null) {
      this.next += 1
      const created: Item = { ...body, id: `00000000-0000-4000-8000-${String(this.next).padStart(12, '0')}`, code: `${this.codePrefix}${String(this.next).padStart(4, '0')}`, isActive: true, version: 1 }
      this.items.push(created)
      return { status: 201, body: created }
    }
    if (body['version'] !== existing['version']) {
      return { status: 409, body: { status: 409, code: 'concurrency.stale', title: 'The record was changed since it was read. Reload and try again.' } }
    }
    Object.assign(existing, body, { version: Number(existing['version']) + 1 })
    return { status: 200, body: existing }
  }
}

function build() {
  const lookups: Record<string, { id: string; code: string; name: string; roleType?: string }[]> = {
    regions: [{ id: REGION, code: 'RG0001', name: 'Example Region' }],
    branches: [
      { id: BRANCH_1, code: 'BR0001', name: 'Example Branch' },
      { id: BRANCH_3, code: 'BR0003', name: 'Sample Office' },
    ],
    brokerages: [{ id: BROKERAGE, code: 'BK0001', name: 'Example Brokerage' }],
    'broker-classifications': [{ id: '00000000-0000-4000-8000-000000000e01', code: 'GOLD', name: 'Gold' }],
    staff: [
      { id: CONSULTANT, code: 'SF0001', name: 'Sam Example', roleType: 'BrokerConsultant' },
      { id: ASSISTANT, code: 'SF0002', name: 'Max Example', roleType: 'MarketingAssistant' },
    ],
    'broker-statuses': [{ id: '00000000-0000-4000-8000-000000000e11', code: 'ACTIVE', name: 'Active' }],
  }
  const branches = new Collection(/^\/api\/admin\/branches(?:\/([^/]+)(\/deactivate|\/reactivate)?)?$/, 'BR', ['name'], [
    { id: BRANCH_1, code: 'BR0001', name: 'Example Branch', regionId: REGION, isActive: true, legacyReference: 'CPT01', version: 1 },
    { id: BRANCH_2, code: 'BR0002', name: 'Closed Branch', regionId: null, isActive: false, legacyReference: null, version: 1 },
  ])
  const brokers = new Collection(/^\/api\/admin\/brokers(?:\/([^/]+)(\/deactivate|\/reactivate)?)?$/, 'BK', ['firstNames', 'surname', 'brokerageId', 'branchId'], [
    {
      id: BROKER,
      code: 'BK0001',
      brokerageId: BROKERAGE,
      branchId: BRANCH_1,
      firstNames: 'Ada',
      surname: 'Example',
      knownAs: null,
      statusInFsp: null,
      email: 'ada.example@example.org',
      cellPhone: null,
      telephone: null,
      classificationId: null,
      statusId: null,
      brokerConsultantStaffId: CONSULTANT,
      marketingAssistantStaffId: ASSISTANT,
      isActive: true,
      legacyReference: null,
      version: 1,
    },
  ])
  const providers = new Collection(/^\/api\/admin\/providers(?:\/([^/]+)(\/deactivate|\/reactivate)?)?$/, 'PP', ['name'], [
    { id: PROVIDER, code: 'PP0001', name: 'Example Provider', ppAbbr: 'EXP', submissionMode: 'Manual', isActive: true, legacyReference: null, version: 1 },
  ])
  const products = new Collection(/^\/api\/admin\/providers\/[^/]+\/products(?:\/([^/]+)(\/deactivate|\/reactivate)?)?$/, 'PD', ['name', 'productTypeCode'], [
    { id: PRODUCT, providerId: PROVIDER, code: 'PD0001', name: 'Example Cover', productTypeCode: 'L', isActive: true, legacyReference: null, version: 1 },
  ])
  const values = new Collection(/^\/api\/admin\/reference-lists\/priorities(?:\/([^/]+)(\/deactivate|\/reactivate)?)?$/, 'P', ['name'], [
    { id: VALUE, code: 'NORMAL', name: 'Normal', sortOrder: 2, isActive: true, version: 1 },
  ])

  const reasons: string[] = []
  const history = [
    {
      id: '00000000-0000-4000-8000-000000000e01',
      occurredAt: '2026-11-03T08:00:00Z',
      actorUserId: null,
      actorName: 'Thandi Nkosi',
      isCrossTenant: false,
      entityType: 'Branch',
      entityId: BRANCH_1,
      action: 'Updated',
      beforeValues: '{"name":"Old Branch"}',
      afterValues: '{"name":"Example Branch"}',
      reason: 'Office renamed',
    },
  ]
  const api: NonNullable<BackendOptions['api']> = (request) => {
    if (request.path.startsWith('/api/lookups/') && request.method === 'GET') {
      const list = request.path.slice('/api/lookups/'.length)
      const query = new URLSearchParams(request.search)
      const term = query.get('search')?.toLowerCase() ?? ''
      const roleType = query.get('roleType')
      const items = (lookups[list] ?? []).filter((item) => item.name.toLowerCase().includes(term) && (roleType === null || item['roleType'] === roleType))
      return { status: 200, body: { items, nextCursor: null } }
    }
    if (request.path === '/api/admin/branches/history' && request.method === 'GET') {
      return { status: 200, body: { items: history, nextCursor: null } }
    }
    // BA ruling 2 November 2026 (IFALink-k8a): every write of the master data kept under config.masterdata.manage carries a reason.
    let reason: string | undefined
    if (request.method !== 'GET' && CONFIGURATION_WRITES.test(request.path)) {
      const given = (request.body as { reason?: unknown } | null)?.reason
      if (typeof given !== 'string' || given.trim() === '') {
        return { status: 400, body: { status: 400, code: 'validation.failed', title: 'The request is not valid.', errors: { reason: ['A reason for the change is required.'] } } }
      }
      reason = given
    }
    for (const collection of [branches, brokers, products, providers, values]) {
      const answer = collection.handle(request)
      if (answer !== undefined) {
        if (reason !== undefined && answer.status < 300) {
          reasons.push(reason)
        }
        return answer
      }
    }
    return undefined
  }
  return { api, branches, brokers, providers, products, values, reasons }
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

function nameInput(page: Page) {
  return page.getByRole('textbox', { name: /^Name( \(required\))?$/ })
}

async function chooseLookup(page: Page, label: string, name: string): Promise<void> {
  await page.getByRole('combobox', { name: label, exact: true }).click()
  await page.getByRole('option', { name }).click()
}

test.describe('master data administration', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  let fake: ReturnType<typeof build>

  test.beforeEach(async ({ page }) => {
    fake = build()
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: fake.api })
    await signIn(page)
  })

  test('Branches_FullFlow_ListFilterAddEditConflictDeactivateReactivate', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('main').getByRole('link', { name: 'Branches', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Branches' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Master data' }).getByRole('link', { name: 'Branches' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('row')).toHaveCount(3)
    await expect(page.getByRole('row', { name: /Example Branch/ })).toContainText('Example Region')

    await page.getByLabel('Status').selectOption('Inactive')
    await expect(page).toHaveURL(/status=Inactive/)
    await expect(page.getByRole('row')).toHaveCount(2)
    await page.getByRole('link', { name: 'Closed Branch' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Closed Branch' })).toBeVisible()
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/status=Inactive/)
    await expect(page.getByLabel('Status')).toHaveValue('Inactive')
    await page.getByLabel('Status').selectOption('')

    await page.getByRole('link', { name: 'Add branch' }).click()
    await expect(page.getByText('The code is generated when the branch is saved.')).toBeVisible()
    await page.getByRole('button', { name: 'Add branch' }).click()
    await expect(page.locator('.error-summary').getByText('A reason for the change is required.')).toBeVisible()
    await page.getByLabel('Reason for the change (required)').fill('New office opened')
    await page.getByRole('button', { name: 'Add branch' }).click()
    await expect(page.locator('.error-summary').getByText('Name is required.')).toBeVisible()
    await nameInput(page).fill('Sample Office')
    await chooseLookup(page, 'Region', 'Example Region')
    await page.getByRole('button', { name: 'Add branch' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Sample Office' })).toBeVisible()
    await expect(page.getByText('BR0101')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Example Region' })).toBeVisible()

    await nameInput(page).fill('Sample Office North')
    await page.getByLabel('Reason for the change (required)').fill('Office moved north')
    // The header's Save submits the form from outside it (audit step 7); the bottom one is used below.
    await page.getByRole('button', { name: 'Save changes' }).first().click()
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Sample Office North' })).toBeVisible()

    fake.branches.bump(fake.branches.items[2]?.['id'] as string)
    await nameInput(page).fill('Sample Office South')
    await page.getByLabel('Reason for the change (required)').fill('Office moved south')
    await page.getByRole('button', { name: 'Save changes' }).last().click()
    await expect(page.getByRole('alert').filter({ hasText: 'changed by someone else' })).toBeVisible()
    await page.getByRole('button', { name: 'Reload latest details' }).click()
    await expect(nameInput(page)).toHaveValue('Sample Office North')

    await page.getByRole('button', { name: 'Deactivate' }).click()
    const dialog = page.getByRole('dialog', { name: 'Deactivate this branch?' })
    await expect(dialog.getByRole('button', { name: 'Deactivate' })).toBeDisabled()
    await dialog.getByLabel('Reason for the change (required)').fill('Office closed')
    await dialog.getByRole('button', { name: 'Deactivate' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'was deactivated' })).toBeVisible()
    await page.getByRole('button', { name: 'Reactivate' }).click()
    await page.getByRole('dialog').getByLabel('Reason for the change (required)').fill('Office reopened')
    await page.getByRole('dialog').getByRole('button', { name: 'Reactivate' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'was reactivated' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Deactivate' })).toBeVisible()
    expect(fake.reasons).toEqual(['New office opened', 'Office moved north', 'Office closed', 'Office reopened'])

    await page.getByRole('button', { name: 'Show change history' }).click()
    const history = page.getByRole('region', { name: 'Change history of the branches in your scope' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi .*Office renamed/ })).toBeVisible()
  })

  test('Brokers_LookupsForBrokerageAndBranch_CreateThenShowNamesInListAndDetail', async ({ page }) => {
    await page.goto('/admin/brokers')
    await expect(page.getByRole('link', { name: 'Ada Example' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Ada Example/ })).toContainText('Example Brokerage')

    await page.getByRole('link', { name: 'Add broker' }).click()
    await page.getByRole('button', { name: 'Add broker' }).click()
    await expect(page.locator('.error-summary').getByText('Surname is required.')).toBeVisible()
    await expect(page.locator('.error-summary').getByText('Brokerage is required.')).toBeVisible()

    await page.getByLabel('First names').fill('Ben')
    await page.getByLabel('Surname').fill('Sample')
    await chooseLookup(page, 'Brokerage', 'Example Brokerage')
    await chooseLookup(page, 'Branch', 'Sample Office')
    await chooseLookup(page, 'Classification', 'Gold')
    await page.getByRole('button', { name: 'Add broker' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Ben Sample' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Example Brokerage' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Sample Office' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Gold' })).toBeVisible()

    await page.getByRole('button', { name: 'Back' }).click()
    await page.goto('/admin/brokers')
    await page.getByLabel('Branch', { exact: true }).selectOption({ label: 'Sample Office' })
    await expect(page).toHaveURL(new RegExp(`branchId=${BRANCH_3}`))
    await expect(page.getByRole('row')).toHaveCount(2)
    await expect(page.getByRole('link', { name: 'Ben Sample' })).toBeVisible()
  })

  test('Brokers_BrokerConsultantAndMarketingAssistant_ShownByNameKeptOnSaveAndClearedWhenRemoved', async ({ page }) => {
    await page.goto(`/admin/brokers/${BROKER}`)
    await expect(page.getByRole('button', { name: 'Remove Sam Example' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove Max Example' })).toBeVisible()
    await page.getByRole('combobox', { name: 'Marketing Assistant', exact: true }).click()
    await expect(page.getByRole('option', { name: 'Max Example' })).toBeVisible()
    await expect(page.getByRole('option', { name: 'Sam Example' })).toHaveCount(0)
    await page.keyboard.press('Escape')

    await page.getByLabel('Known as').fill('Addie')
    await page.getByRole('button', { name: 'Save changes' }).last().click()
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible()
    expect(fake.brokers.items[0]?.['brokerConsultantStaffId']).toBe(CONSULTANT)
    expect(fake.brokers.items[0]?.['marketingAssistantStaffId']).toBe(ASSISTANT)

    await page.getByRole('button', { name: 'Remove Max Example' }).click()
    await page.getByRole('button', { name: 'Save changes' }).last().click()
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible()
    expect(fake.brokers.items[0]?.['marketingAssistantStaffId']).toBeNull()
    expect(fake.brokers.items[0]?.['brokerConsultantStaffId']).toBe(CONSULTANT)
  })

  test('Providers_OpenProviderListsProductsAddProductAndBackReturnsToProvider', async ({ page }) => {
    await page.goto('/admin/providers')
    await page.getByRole('link', { name: 'Example Provider' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Example Provider' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Example Cover' })).toBeVisible()

    await page.getByRole('link', { name: 'Add product' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Add product' })).toBeVisible()
    await page.getByLabel('Reason for the change (required)').fill('New funeral product')
    await page.getByRole('button', { name: 'Add product' }).click()
    await expect(page.locator('.error-summary').getByText('Name is required.')).toBeVisible()
    await expect(page.locator('.error-summary').getByText('Product type is required.')).toBeVisible()
    await nameInput(page).fill('Sample Funeral Cover')
    await page.getByLabel('Product type').selectOption('DL')
    await page.getByRole('button', { name: 'Add product' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Sample Funeral Cover' })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/admin/providers/${PROVIDER}/products/`))
    await page.getByRole('button', { name: 'Back' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Example Provider' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Sample Funeral Cover' })).toBeVisible()
  })

  test('ReferenceLists_PickAListAddEditAndDeactivateAValue', async ({ page }) => {
    await page.goto('/admin/reference-lists')
    await expect(page.getByRole('heading', { level: 1, name: 'Reference lists' })).toBeVisible()
    await page.getByRole('link', { name: 'Priorities' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Priorities' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Normal/ })).toContainText('NORMAL')

    await page.getByRole('link', { name: 'Add value' }).first().click()
    await nameInput(page).fill('Urgent')
    await page.getByLabel('Sort order').fill('4')
    await page.getByLabel('Reason for the change (required)').fill('A higher priority')
    await page.getByRole('button', { name: 'Add value' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Urgent' })).toBeVisible()
    await expect(page.getByText('P0101')).toBeVisible()

    await page.getByLabel('Sort order').fill('5')
    await page.getByLabel('Reason for the change (required)').fill('Shown after High')
    await page.getByRole('button', { name: 'Save changes' }).last().click()
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible()

    await page.getByRole('button', { name: 'Deactivate' }).click()
    await page.getByRole('dialog').getByLabel('Reason for the change (required)').fill('Not used any more')
    await page.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click()
    await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible()
    expect(fake.reasons).toEqual(['A higher priority', 'Shown after High', 'Not used any more'])
  })

  for (const theme of themes) {
    test(`MasterData_${theme}_PagesHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      const paths = [
        '/admin',
        '/admin/branches',
        `/admin/branches/${BRANCH_1}`,
        '/admin/branches/new',
        '/admin/brokers',
        `/admin/brokers/${BROKER}`,
        '/admin/brokerages/new',
        '/admin/providers',
        `/admin/providers/${PROVIDER}`,
        `/admin/providers/${PROVIDER}/products/${PRODUCT}`,
        '/admin/reference-lists',
        '/admin/reference-lists/priorities',
        `/admin/reference-lists/priorities/${VALUE}`,
      ]
      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
        expect(await violations(page), path).toEqual([])
      }
    })

    test(`MasterData_${theme}_OpenLookupAndDeactivateDialogHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto(`/admin/brokers/${BROKER}`)
      await expect(page.getByRole('heading', { level: 1, name: 'Ada Example' })).toBeVisible()
      await page.getByRole('combobox', { name: 'Brokerage', exact: true }).click()
      await expect(page.getByRole('option', { name: 'Example Brokerage' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Deactivate' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }

  test('MasterData_NarrowViewport_ListScrollsInsideContainerNotPage', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/admin/brokers')
    await expect(page.getByRole('link', { name: 'Ada Example' })).toBeVisible()

    const pageScrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(pageScrolls).toBe(false)
  })
})
