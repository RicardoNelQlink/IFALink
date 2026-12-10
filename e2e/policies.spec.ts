import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const POLICY_ID = '00000000-0000-4000-8000-000000000e01'
const CASE_ID = '00000000-0000-4000-8000-000000000c11'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'

const POLICY = {
  id: POLICY_ID,
  policyId: 1,
  policyIdDisplay: '000001',
  creationOrigin: 'NewBusinessCase',
  policyNumber: null,
  branchId: null,
  brokerageId: null,
  brokerId: null,
  brokerConsultantStaffId: null,
  marketingAssistantStaffId: null,
  productProviderId: null,
  productId: null,
  dateSubmitted: '2026-10-01',
  dateAccepted: null,
  dateOfCommencement: null,
  lifeAssuredDateOfBirth: null,
  isTrustOrCompanyOwned: false,
  policyOwnerInitials: 'A',
  policyOwnerSurname: 'Example',
  lifeAssuredInitials: null,
  lifeAssuredSurname: null,
  policyTermYears: null,
  policyTermLegacy: null,
  termNeedsCorrection: false,
  monthlyPremium: 1284.5,
  annualPremium: 15414,
  singleInvestmentAmount: null,
  isSubmitted: true,
  groupSchemeId: null,
  groupSchemeName: null,
  commissionSubtypeSanlamAd: null,
  commissionSubtypeSanlamAh: null,
  commissionSubtypeCadizAh: null,
  sumAssured: null,
  escalationPct: null,
  commissionPctTakenByBroker: null,
  status: 'Outstanding',
  ntuReasonCategory: null,
  ntuReasonText: null,
  applicationRoute: null,
  entryType: null,
  comments: null,
  outstandingRequirements: null,
  other: null,
  legacyReference: null,
  createdAt: '2026-10-01T08:00:00Z',
  lastUpdatedAt: '2026-10-02T08:00:00Z',
  version: 1,
  captureFields: [],
}

const LIST_ROW = {
  id: POLICY_ID,
  policyId: 1,
  policyIdDisplay: '000001',
  policyNumber: null,
  policyOwnerInitials: 'A',
  policyOwnerSurname: 'Example',
  lifeAssuredInitials: null,
  lifeAssuredSurname: null,
  legacyReference: null,
  branchId: null,
  brokerageId: null,
  brokerId: null,
  productProviderId: null,
  productId: null,
  status: 'Outstanding',
  dateSubmitted: '2026-10-01',
  dateAccepted: null,
  monthlyPremium: 1234.5,
  annualPremium: null,
}

const CALCULATOR = {
  id: POLICY_ID,
  policyId: 1,
  policyIdDisplay: '000001',
  policy: { providerName: 'Sanlam', providerAbbreviation: 'Sanl Risk', productName: 'Risk cover', productTypeCode: 'RI', dateOfBirth: '1980-08-08', dateSubmitted: '2023-03-12', dateAccepted: null, policyTermYears: 15, monthlyPremium: 1200, annualPremium: null, singleInvestmentAmount: 0, entryType: 'Normal', commissionPctTakenByBroker: 1 },
  inputs: { sanlamAdSubtype: null, sanlamAhSubtype: null, cadizAhSubtype: null, actualRevenuePaid: null, finalRevenuePaid: null, submittedActualRevenue: null, lapseRevenue: null, manualAcOverride: null, manualAdOverride: null, manualAhOverride: null, overrideReason: null },
  subtypeOptions: { sanlamAd: ['Risk A'], sanlamAh: [], cadizAh: [] },
  status: 'Calculated',
  rateSetVersionId: '00000000-0000-4000-8000-000000000b01',
  rateSetVersionNo: 1,
  outputs: { be: 42, bf: 33, ag: 0.011375, z: 15, aa: 0, ab: 0, ac: 0, ad: 6686.55, ah: 76.06, ai: 22.82, ax: 0, aj: 0, al: 0, am: 0, an: 0, ao: 0, ap: 0, manualCommissionRequired: false, manualRevenueRequired: true, manualFeeRequired: false },
  manualInputRequired: true,
  isStored: true,
  calculatedAt: '2026-10-26T09:20:00Z',
  calculatedByName: 'Ada Example',
  overrideRecordedAt: null,
  overrideRecordedByName: null,
  version: 3,
  historicalOutputs: { values: { AD: 1200, AH: 99.99, Z: 15 }, importedAt: '2026-11-20T08:00:00Z' },
}

const PAYMENT = {
  id: '00000000-0000-4000-8000-000000000f01',
  policyId: POLICY_ID,
  paymentAmount: 1200,
  paymentDate: null,
  paymentStatus: null,
  policyStatus: 'Accepted',
  ntuReasonCategory: null,
  ntuReasonText: null,
  comment: null,
  lapseAmount: null,
  lapseDate: null,
  originalAmount: 76.06,
  rateSetVersionId: null,
  createdAt: '2026-11-01T08:00:00Z',
  createdByUserId: USER_ID,
  lastUpdatedAt: '2026-11-01T08:00:00Z',
  version: 1,
}

const requested: string[] = []

function policiesApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path, search }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/policies/capture-fields') {
      return { status: 200, body: [] }
    }
    requested.push(path + search)
    if (path === '/api/policies') {
      return { status: 200, body: { items: search.includes('client=Nobody') ? [] : [LIST_ROW], nextCursor: null, totalCount: search.includes('client=Nobody') ? 0 : 1 } }
    }
    if (path === `/api/policies/${POLICY_ID}`) {
      return { status: 200, body: POLICY }
    }
    if (path === `/api/policies/${POLICY_ID}/cases`) {
      return {
        status: 200,
        body: {
          items: [{ id: CASE_ID, caseNumber: 'NB-26-00011', caseType: 'NewBusiness', status: 'InProgress', title: 'Example application', assigneeUserId: USER_ID, assigneeName: 'Ada Example', queueId: null, queueName: null, createdAt: '2026-10-20T08:00:00Z', completedAt: null }],
          nextCursor: null,
        },
      }
    }
    if (path === `/api/policies/${POLICY_ID}/commission-calculator`) {
      return { status: 200, body: CALCULATOR }
    }
    if (path === `/api/policies/${POLICY_ID}/tasks`) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === `/api/policies/${POLICY_ID}/history`) {
      return {
        status: 200,
        body: {
          items: [{ id: '00000000-0000-4000-8000-000000000b01', occurredAt: '2026-10-22T08:00:00Z', actorUserId: USER_ID, actorName: 'Ada Example', isCrossTenant: false, entityType: 'Policy', entityId: POLICY_ID, action: 'Created', beforeValues: null, afterValues: JSON.stringify({ Status: 'Outstanding' }), reason: null }],
          nextCursor: null,
        },
      }
    }
    return undefined
  }
}

const themes = ['light', 'dark'] as const

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('policies', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    requested.length = 0
    await mockBackend(page, { api: policiesApi() })
    await signIn(page)
  })

  test('Policies_SearchOpenPolicyAndViewCasesAndAuditTrail_ShowsLinkedRecords', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Policies' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Policy search' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(2)
    await expect(page.getByText('1 policy found')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'R 1 234.50' })).toBeVisible()

    await page.getByLabel('Policy ID, number, legacy reference or surname').fill('Example')
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(page).toHaveURL(/client=Example/)
    await expect.poll(() => requested.at(-1) ?? '').toContain('client=Example')

    await page.getByRole('link', { name: '000001', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/policies/${POLICY_ID}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Policy 000001' })).toBeVisible()
    await expect(page.getByText('Not yet issued').first()).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(8)
    await expect(page.getByRole('tab', { name: 'Increase history' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Payments' })).toBeVisible()

    await page.getByRole('tab', { name: 'Cases' }).click()
    await expect(page.getByRole('link', { name: 'NB-26-00011' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Ada Example' })).toBeVisible()

    await page.getByRole('tab', { name: 'Audit trail' }).click()
    await expect(page.getByText('Created policy')).toBeVisible()
  })

  test('Policies_CaseRowChosen_OpensTheCase', async ({ page }) => {
    await page.goto(`/policies/${POLICY_ID}?tab=cases`)
    await page.getByRole('link', { name: 'NB-26-00011' }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
  })

  for (const theme of themes) {
    test(`Policies_${theme}_HaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto('/policies')
      await expect(page.getByRole('row')).toHaveCount(2)
      expect(await violations(page)).toEqual([])

      await page.goto('/policies?client=Nobody')
      await expect(page.getByText('No policies match "Nobody".')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto(`/policies/${POLICY_ID}`)
      await expect(page.getByRole('heading', { level: 1, name: 'Policy 000001' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto(`/policies/${POLICY_ID}?tab=cases`)
      await expect(page.getByRole('link', { name: 'NB-26-00011' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })

  }
})

test.describe('policy edit and creation', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    requested.length = 0
    await mockBackend(page, { api: policiesApi(), me: { permissions: ['system.access', 'content.view', 'policy.update', 'config.masterdata.manage'] } })
    await signIn(page)
  })

  test('IFALink_kd7_PolicyEdit_AChange_AsksBeforeLeaving_AndKeepsTheChangeWhenTheUserStays', async ({ page }) => {
    await page.goto(`/policies/${POLICY_ID}/edit`)
    await expect(page.getByLabel('Monthly premium (R)')).toHaveValue('1284.5')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Policies' }).click()
    await expect(page).toHaveURL(/\/policies$/)

    await page.goto(`/policies/${POLICY_ID}/edit`)
    await expect(page.getByLabel('Monthly premium (R)')).toHaveValue('1284.5')
    await page.getByLabel('Monthly premium (R)').fill('1500')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Policies' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/policies/${POLICY_ID}/edit$`))
    await expect(page.getByLabel('Monthly premium (R)')).toHaveValue('1500')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Policies' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/\/policies$/)
  })

  test('ScreenAudit6_PolicyEdit_TheHeaderSave_SubmitsTheForm_AndCancelComesFirst', async ({ page }) => {
    await page.goto(`/policies/${POLICY_ID}/edit`)
    await expect(page.getByLabel('Monthly premium (R)')).toHaveValue('1284.5')
    const header = page.locator('.page-header__actions .form-actions')
    await expect(header.locator('a, button')).toHaveText(['Cancel', 'Save policy'])

    const put = page.waitForRequest((request) => request.method() === 'PUT' && new URL(request.url()).pathname === `/api/policies/${POLICY_ID}`)
    await header.getByRole('button', { name: 'Save policy' }).click()
    expect((await put).postDataJSON()).toMatchObject({ monthlyPremium: 1284.5 })
  })

  for (const theme of themes) {
    test(`Policies_${theme}_EditAndCreateHaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/policies/${POLICY_ID}/edit`)
      await expect(page.getByRole('heading', { level: 1, name: 'Edit policy 000001' })).toBeVisible()
      await expect(page.getByLabel('Monthly premium (R)')).toHaveValue('1284.5')
      expect(await violations(page)).toEqual([])

      await page.goto('/policies/new')
      await expect(page.getByRole('heading', { level: 1, name: 'Create policy' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

test.describe('commissions calculator', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    requested.length = 0
    await mockBackend(page, { api: policiesApi(), me: { permissions: ['system.access', 'content.view', 'commission.calculate'] } })
    await signIn(page)
  })

  test('E16_R14_ThePolicyOpensItsCalculator_WithItsValuesAndFigures', async ({ page }) => {
    await page.goto(`/policies/${POLICY_ID}`)
    await page.getByRole('link', { name: 'Commissions calculator' }).click()
    await expect(page).toHaveURL(new RegExp(`/policies/${POLICY_ID}/commission-calculator$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Commissions Calculator' })).toBeVisible()
    await expect(page.getByText('Sanlam (Sanl Risk)')).toBeVisible()
    await expect(page.getByText('R 76.06')).toBeVisible()
    await expect(page.getByText('Manual input required: there is no formula for AH (IFAnet revenue)')).toBeVisible()
    // ADR-0059 decision 4: the imported historical values beside the current ones, labelled as imported.
    const imported = page.getByRole('region', { name: 'Imported historical values (read-only)' })
    await expect(imported).toBeVisible()
    await expect(imported.getByText('R 99.99')).toBeVisible()
  })

  for (const theme of themes) {
    test(`CommissionsCalculator_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/policies/${POLICY_ID}/commission-calculator`)
      await expect(page.getByRole('heading', { level: 1, name: 'Commissions Calculator' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

test.describe('payment update', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const posted: string[] = []
  const created = new Map<string, unknown>()

  test.beforeEach(async ({ page }) => {
    requested.length = 0
    posted.length = 0
    created.clear()
    const reads = policiesApi()
    // The API as ADR-0040 has it: the first create with a request identifier answers 201, a repeat answers 200 with the same body.
    const api: NonNullable<BackendOptions['api']> = (request) => {
      if (request.method === 'POST' && request.path === `/api/policies/${POLICY_ID}/payments`) {
        const requestId = (request.body as { requestId: string }).requestId
        posted.push(requestId)
        const earlier = created.get(requestId)
        if (earlier !== undefined) {
          return { status: 200, body: earlier }
        }
        const record = { ...PAYMENT, id: `00000000-0000-4000-8000-0000000000${String(created.size + 10)}` }
        created.set(requestId, record)
        return { status: 201, body: record }
      }
      if (request.method === 'GET' && request.path === `/api/policies/${POLICY_ID}/payments`) {
        return { status: 200, body: { items: [...created.values()], nextCursor: null } }
      }
      if (request.method === 'GET' && request.path === `/api/policies/${POLICY_ID}/payments/original-amount`) {
        return { status: 200, body: { status: 'Calculated', amount: 108.55, manualRevenueRequired: false, rateSetVersionNo: 7, submissionDate: '2026-11-01' } }
      }
      return reads(request)
    }
    await mockBackend(page, { api, me: { permissions: ['system.access', 'content.view', 'payment.update'] } })
    await signIn(page)
  })

  test('ADR0040_ADoubleClickOnSave_CreatesOnePaymentUpdate', async ({ page }) => {
    await page.goto(`/policies/${POLICY_ID}/payments/new`)
    await expect(page.getByRole('heading', { level: 1, name: 'Add a payment update to the policy' })).toBeVisible()
    await expect(page.getByLabel('Original Amount (estimated IFAnet revenue)')).toHaveValue('R 108.55')
    await page.getByLabel('Payment amount (R)').fill('1200')

    await page.getByRole('button', { name: 'Save payment update' }).dblclick()

    await expect(page).toHaveURL(new RegExp(`/policies/${POLICY_ID}\\?tab=payments$`))
    expect(created.size).toBe(1)
    expect(posted.length).toBeGreaterThan(0)
    expect(new Set(posted).size).toBe(1)
  })
})
