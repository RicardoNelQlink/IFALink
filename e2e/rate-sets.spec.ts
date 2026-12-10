import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

type Request = { method: string; path: string; search: string; body: unknown }
type Answer = { status: number; body?: unknown } | undefined
type Record = { [key: string]: unknown }

const DRAFT = '00000000-0000-4000-8000-000000001003'
const PUBLISHED = '00000000-0000-4000-8000-000000001002'
const LC = '00000000-0000-4000-8000-000000002001'
const PP = '00000000-0000-4000-8000-000000002002'
const SUBTYPE = '00000000-0000-4000-8000-000000002003'
const ASSIGNMENT = '00000000-0000-4000-8000-000000003001'
const USER = '00000000-0000-4000-8000-0000000000ab'

const PERMISSIONS = ['system.access', 'content.view', 'commission.reference.manage']

function problem(status: number, code: string, title: string, extra: Record = {}): Answer {
  return { status, body: { status, code, title, ...extra } }
}

function version(id: string, no: number, status: string, effectiveFrom: string | null): Record {
  return {
    id,
    versionNo: no,
    status,
    effectiveFrom,
    createdByUserId: USER,
    publishedByUserId: status === 'Published' ? USER : null,
    publishedAt: status === 'Published' ? '2026-06-20T08:00:00Z' : null,
    createdAt: '2026-06-01T08:00:00Z',
    version: no,
  }
}

function build() {
  let draft = version(DRAFT, 3, 'Draft', null)
  const published = version(PUBLISHED, 2, 'Published', '2026-07-01')
  const requests: Request[] = []
  const productTypes: Record[] = [{ id: LC, rateSetVersionId: DRAFT, code: 'LC', name: 'Life cover', isActive: true, version: 4 }]
  const assignments: Record[] = [
    {
      id: ASSIGNMENT,
      rateSetVersionId: DRAFT,
      productTypeId: LC,
      outputCode: 'AH',
      formulaType: 'PremiumFactorRate',
      parameters: { factor: 12.5, rate: 0.011375 },
      textParameters: { term: 'Z' },
      isActive: true,
      version: 2,
    },
  ]
  const lookup: Record[] = [
    { id: PP, rateSetVersionId: DRAFT, outputCode: 'AG', providerAbbreviation: 'SANL', productTypeCode: null, subtype: null, rate: 3.25, amount: null, effectiveFrom: '2026-01-01', effectiveTo: null, bandBasis: null, bandFrom: null, bandTo: null, label: 'Sanlam', rateException: null, comment: null, isUnmatchedHistory: false, isActive: true, version: 1 },
    { id: SUBTYPE, rateSetVersionId: DRAFT, outputCode: 'AD', providerAbbreviation: null, productTypeCode: 'Sanlam', subtype: 'Standard', rate: 0.0325, amount: null, effectiveFrom: null, effectiveTo: null, bandBasis: null, bandFrom: null, bandTo: null, label: null, rateException: null, comment: null, isUnmatchedHistory: false, isActive: true, version: 1 },
  ]
  let staleNext = false
  let refuseCreate = false

  function api(request: Request): Answer {
    requests.push(request)
    const { method, path, body } = request
    const sent = body as Record
    if (path === '/api/commissions/rate-sets' && method === 'GET') {
      return { status: 200, body: { items: [draft, published], nextCursor: null } }
    }
    if (path === '/api/commissions/rate-sets' && method === 'POST') {
      return problem(409, 'rateset.open-version-exists', 'A draft rate set version already exists; it is published before another draft is created.')
    }
    if (path === `/api/commissions/rate-sets/${DRAFT}` && method === 'GET') {
      return { status: 200, body: draft }
    }
    if (path === `/api/commissions/rate-sets/${PUBLISHED}` && method === 'GET') {
      return { status: 200, body: published }
    }
    if (path === `/api/commissions/rate-sets/${DRAFT}/publish` && method === 'POST') {
      draft = { ...draft, status: 'Published', effectiveFrom: sent['effectiveFrom'], publishedByUserId: USER, publishedAt: '2026-11-10T08:00:00Z', version: 4 }
      return { status: 200, body: draft }
    }
    const table = /^\/api\/commissions\/rate-sets\/([^/]+)\/tables\/([^/]+)(?:\/([^/]+))?$/.exec(path)
    if (table !== null) {
      const [, , name, entryId] = table
      const rows = name === 'product-type' ? productTypes : name === 'formula-assignment' ? assignments : name === 'rate-lookup-entry' ? lookup : []
      if (method === 'GET') {
        return { status: 200, body: { items: table[1] === PUBLISHED ? rows.map((row) => ({ ...row, rateSetVersionId: PUBLISHED })) : rows, nextCursor: null } }
      }
      if (method === 'POST' && entryId === undefined) {
        if (refuseCreate) {
          return problem(400, 'validation.failed', 'The request is not valid.', { errors: { parameters: ['Formula type PercentageOfPremium reads parameter rate for AD, which is missing or not a value it takes (E16-R10).'] } })
        }
        const created = { id: '00000000-0000-4000-8000-000000002099', rateSetVersionId: DRAFT, isActive: true, version: 1, ...sent }
        rows.push(created)
        return { status: 201, body: created }
      }
      if (method === 'PUT') {
        if (staleNext) {
          return problem(409, 'concurrency.stale', 'The product type entry was changed since it was read. Reload and try again.')
        }
        return { status: 200, body: { ...rows[0], ...sent, version: 5 } }
      }
    }
    return undefined
  }
  return {
    api,
    requests,
    makeStale: () => {
      staleNext = true
    },
    refuseCreate: () => {
      refuseCreate = true
    },
  }
}

const themes = ['light', 'dark'] as const

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('rate sets', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  let fake: ReturnType<typeof build>

  test.beforeEach(async ({ page }) => {
    fake = build()
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: fake.api })
    await signIn(page)
  })

  test('RateSets_ListAndCreateDraftWhileOneExists_ShowsVersionsAndTheRefusalWithALinkToTheDraft', async ({ page }) => {
    await page.goto('/admin/rate-sets')
    await expect(page.getByRole('heading', { level: 1, name: 'Rate sets' })).toBeVisible()
    const rows = page.getByRole('row')
    await expect(rows.filter({ hasText: 'Version 3' })).toContainText('Draft')
    await expect(rows.filter({ hasText: 'Version 2' })).toContainText('Published')
    await expect(rows.filter({ hasText: 'Version 2' })).toContainText('01 Jul 2026')

    await page.getByRole('button', { name: 'Create draft' }).click()

    await expect(page.getByRole('alert').filter({ hasText: 'A draft rate set version already exists' })).toBeVisible()
    await page.getByRole('link', { name: 'Open draft version 3' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Rate set version 3' })).toBeVisible()
  })

  test('RateSet_PublishedVersion_ShowsTheFormulaAssignmentsAndTheRateLookupReadOnly', async ({ page }) => {
    await page.goto(`/admin/rate-sets/${PUBLISHED}`)

    await expect(page.getByText('This version is published and read-only.')).toBeVisible()
    await expect(page.getByRole('tab').allTextContents()).resolves.toEqual(['Formula assignments', 'Rate lookup', 'Product types', 'Entry types', 'BC commission rate'])
    const row = page.getByRole('row', { name: /LC \(Life cover\)/ })
    await expect(row).toContainText('AH')
    await expect(row).toContainText('Premium × factor × rate')
    await expect(row).toContainText('Factor 12.5 · Rate (%) 1.1375 · Term: Z, effective policy term')
    await expect(row).toContainText('Complete')
    await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Edit / })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Rate lookup' }).click()
    await expect(page.getByRole('row', { name: /SANL/ })).toContainText('3.25')
    await expect(page.getByRole('row', { name: /Standard/ })).toContainText('3.25')
    await page.getByLabel('Output').selectOption('AD')
    await expect(page.getByRole('row', { name: /SANL/ })).toHaveCount(0)
    await expect(page.getByRole('row', { name: /Standard/ })).toBeVisible()
  })

  test('RateSet_DraftAddFormulaAssignment_OffersTheTypesOfTheOutput_SendsItsParameters_AndShowsTheApisRefusal', async ({ page }) => {
    await page.goto(`/admin/rate-sets/${DRAFT}`)
    await page.getByRole('button', { name: 'Add formula assignment' }).click()

    await page.getByLabel('Product type (required)').selectOption(LC)
    await page.getByLabel('Output (required)').selectOption('AA')
    // AA takes three of the six formula types.
    await expect(page.getByRole('radio')).toHaveCount(3)
    await page.getByLabel('Output (required)').selectOption('AD')
    await expect(page.getByRole('radio')).toHaveCount(6)
    await page.getByRole('radio', { name: /Percentage of premium/ }).check()
    await page.getByRole('button', { name: 'Save assignment' }).click()
    await expect(page.locator('.error-summary').getByText('Rate (%) is required.')).toBeVisible()
    expect(fake.requests.some((item) => item.method === 'POST' && item.path.endsWith('/tables/formula-assignment'))).toBe(false)

    await page.getByLabel('Rate (%) (required)').fill('2')
    await page.getByRole('button', { name: 'Save assignment' }).click()

    await expect(page.getByText('The formula assignment was added.')).toBeVisible()
    const post = fake.requests.find((item) => item.method === 'POST' && item.path.endsWith('/tables/formula-assignment'))
    expect(post?.body).toEqual({ productTypeId: LC, outputCode: 'AD', formulaType: 'PercentageOfPremium', parameters: { rate: 0.02 }, textParameters: {} })

    fake.refuseCreate()
    await page.getByRole('button', { name: 'Add formula assignment' }).click()
    await page.getByLabel('Product type (required)').selectOption(LC)
    await page.getByLabel('Output (required)').selectOption('AC')
    await page.getByRole('radio', { name: /Manual value/ }).check()
    await page.getByRole('button', { name: 'Save assignment' }).click()
    await expect(page.getByText('Formula type PercentageOfPremium reads parameter rate for AD')).toBeVisible()
  })

  test('RateSet_DraftBadRateText_IsRefusedInTheBrowserBeforeAnythingIsSent', async ({ page }) => {
    await page.goto(`/admin/rate-sets/${DRAFT}`)
    await page.getByRole('tab', { name: 'Rate lookup' }).click()
    await page.getByRole('button', { name: 'Add rate lookup entry' }).click()
    const form = page.getByRole('form', { name: 'Add rate lookup entry' })
    await form.getByLabel('Output (required)').selectOption('AG')
    await form.getByRole('textbox', { name: 'Provider abbreviation' }).fill('SANL')
    await form.getByLabel('Rate (%)').fill('100.5')
    await form.getByRole('button', { name: 'Add rate lookup entry' }).click()

    await expect(page.locator('.error-summary').getByText('Rate (%) must be a percentage from 0 to 100 with at most 6 decimal places.')).toBeVisible()
    expect(fake.requests.some((item) => item.method === 'POST' && item.path.endsWith('/tables/rate-lookup-entry'))).toBe(false)

    // A subtype rate is typed as a percentage and sent as the fraction the API holds.
    await form.getByLabel('Output (required)').selectOption('AD')
    await form.getByRole('textbox', { name: 'Provider abbreviation' }).fill('')
    await form.getByRole('textbox', { name: 'Product type code' }).fill('Sanlam')
    await form.getByRole('textbox', { name: 'Subtype' }).fill('Reduced A')
    await form.getByLabel('Rate (%)').fill('3')
    await form.getByRole('button', { name: 'Add rate lookup entry' }).click()
    await expect(page.getByText('The rate lookup entry was added.')).toBeVisible()
    const post = fake.requests.find((item) => item.method === 'POST' && item.path.endsWith('/tables/rate-lookup-entry'))
    expect(post?.body).toMatchObject({ outputCode: 'AD', providerAbbreviation: null, productTypeCode: 'Sanlam', subtype: 'Reduced A', rate: 0.03 })
  })

  test('RateSet_EditWhenSomeoneElseChangedIt_OffersToReloadTheLatest', async ({ page }) => {
    await page.goto(`/admin/rate-sets/${DRAFT}?table=product-type`)
    await page.getByRole('button', { name: 'Edit LC' }).click()
    await expect(page.getByLabel('Code (required)')).toBeDisabled()
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Life cover plus')
    fake.makeStale()
    await page.getByRole('button', { name: 'Save changes' }).click()

    await expect(page.getByText('This entry was changed by someone else since you opened it.').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reload latest details' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT')
    expect(put?.body).toMatchObject({ code: 'LC', name: 'Life cover plus', version: 4 })
  })

  test('RateSet_PublishDraft_StatesItCannotBeEditedAndSendsTheDateWithTheVersion', async ({ page }) => {
    await page.goto(`/admin/rate-sets/${DRAFT}`)
    await page.getByRole('button', { name: 'Publish' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Once published it cannot be edited')
    await expect(dialog.getByRole('button', { name: 'Publish version' })).toBeDisabled()
    await dialog.getByLabel('Effective from (required)').fill('2026-12-01')
    await dialog.getByRole('button', { name: 'Publish version' }).click()

    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('This version is published and read-only.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0)
    const post = fake.requests.find((item) => item.method === 'POST' && item.path.endsWith('/publish'))
    expect(post?.body).toEqual({ effectiveFrom: '2026-12-01', version: 3 })
  })

  for (const theme of themes) {
    test(`RateSets_${theme}_ScreensAndDialogsHaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      for (const path of ['/admin/rate-sets', `/admin/rate-sets/${PUBLISHED}`, `/admin/rate-sets/${DRAFT}`]) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
        expect(await violations(page), path).toEqual([])
      }
      await page.getByRole('button', { name: 'Edit LC (Life cover), AH' }).click()
      await expect(page.getByRole('form', { name: 'Edit formula assignment' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('tab', { name: 'Rate lookup' }).click()
      await page.getByRole('button', { name: 'Add rate lookup entry' }).click()
      await expect(page.getByRole('form', { name: 'Add rate lookup entry' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('button', { name: 'Publish' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
