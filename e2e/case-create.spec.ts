import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const CASE_ID = '00000000-0000-4000-8000-000000000c31'
const PROVIDER_ID = '00000000-0000-4000-8000-000000000e01'
const POLICY_ID = '00000000-0000-4000-8000-000000000e02'
const USER_ID = '00000000-0000-4000-8000-000000000e03'
const INITIATOR_ID = '00000000-0000-4000-8000-000000000e07'
const DESK_ID = '00000000-0000-4000-8000-000000000e10'
const PRODUCT_ID = '00000000-0000-4000-8000-000000000e09'
const BROKER_ID = '00000000-0000-4000-8000-000000000e08'
const SERVICING_TYPE_ID = '00000000-0000-4000-8000-000000000e51'
const QUOTE_ID = '00000000-0000-4000-8000-000000000e61'

interface CreateState {
  posts: unknown[]
  starts?: unknown[]
  /**
   * Client ruling 4b of 25 November 2026: the creation picker answers an administrator with only themselves (`assignsCaller`);
   * without it the signed-in user is a manager who chooses the person.
   */
  selfAssigned?: boolean
}

/** A small in-memory API for the case creation wizard in the mocked browser session. */
function createApi(state: CreateState): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (path === '/api/cases' && method === 'POST') {
      state.posts.push(body)
      return { status: 201, body: { id: CASE_ID, caseNumber: 'SV-26-00031', caseType: 'Servicing', title: 'Servicing: Sample: Example Provider', initiatedByStaffId: INITIATOR_ID, initiatedByName: 'Cindy Example', status: 'NotYetStarted', version: 1 } }
    }
    // E07-R03: a Completed quote for new business, and the New Business case started from it.
    if (path === `/api/cases/${QUOTE_ID}` && method === 'GET') {
      return {
        status: 200,
        body: { id: QUOTE_ID, caseNumber: 'QT-26-00004', caseType: 'Quotes', title: 'Quotes: Example Broker: Example Provider', status: 'Completed', policyId: null, brokerId: BROKER_ID, productProviderId: PROVIDER_ID, productId: PRODUCT_ID, newBusinessCaseId: null, newBusinessCaseNumber: null, version: 3 },
      }
    }
    if (path === `/api/cases/${QUOTE_ID}/start-new-business` && method === 'POST') {
      state.starts?.push(body)
      return { status: 201, body: { id: CASE_ID, caseNumber: 'NB-26-00031', caseType: 'NewBusiness', title: 'New Business: Example Broker: Example Provider', quoteCaseId: QUOTE_ID, status: 'NotYetStarted', version: 1 } }
    }
    if (path === '/api/cases' && method === 'GET') {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    // E04-R11: the user's own staff record is the prefill; the Broker Sales Desk Consultants in scope are the alternatives.
    if (path === '/api/cases/initiator-candidates') {
      return {
        status: 200,
        body: { prefill: { staffRecordId: INITIATOR_ID, fullName: 'Cindy Example' }, items: [{ staffRecordId: DESK_ID, code: 'SF0010', fullName: 'Sipho Desk', branchId: null }], nextCursor: null },
      }
    }
    if (path === '/api/cases/assignee-candidates') {
      return state.selfAssigned === true
        ? { status: 200, body: { items: [{ userId: USER_ID, displayName: 'Ada Example', role: 'OperationalAdministrator' }], nextCursor: null, queues: [], assignsCaller: true } }
        : {
            status: 200,
            body: {
              items: [{ userId: USER_ID, displayName: 'Ada Example', role: 'OperationalAdministrator' }],
              nextCursor: null,
              queues: [],
            },
          }
    }
    if (path === '/api/lookups/providers') {
      return { status: 200, body: { items: [{ id: PROVIDER_ID, code: 'P1', name: 'Example Provider' }], nextCursor: null } }
    }
    if (path === '/api/lookups/products') {
      return { status: 200, body: { items: [{ id: PRODUCT_ID, code: 'PR1', name: 'Example Life Cover' }], nextCursor: null } }
    }
    if (path === '/api/lookups/brokers') {
      return { status: 200, body: { items: [{ id: BROKER_ID, code: 'B1', name: 'Example Broker' }], nextCursor: null } }
    }
    if (path === '/api/lookups/servicing-types') {
      return { status: 200, body: { items: [{ id: SERVICING_TYPE_ID, code: 'BC', name: 'Beneficiary change' }], nextCursor: null } }
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/policies') {
      return {
        status: 200,
        body: {
          items: [{ id: POLICY_ID, policyId: 10234, policyNumber: 'P-10234', policyOwnerInitials: 'A', policyOwnerSurname: 'Sample', lifeAssuredSurname: null, productProviderId: PROVIDER_ID, productId: null, status: 'Submitted' }],
          nextCursor: null,
        },
      }
    }
    return undefined
  }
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

async function chooseServicingType(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: /^Servicing type/ }).click()
  await page.getByRole('option', { name: 'Beneficiary change' }).click()
}

/** Step 1 of a Servicing case: the type, the policy and the servicing type, all on one step (frame 21). */
async function servicingStepOne(page: Page): Promise<void> {
  await page.goto('/cases/new')
  await page.getByLabel('Servicing').check()
  await expect(page.getByRole('heading', { level: 3, name: 'Policy and servicing type' })).toBeVisible()
  await page.getByLabel('Policy number').fill('P-10234')
  await page.getByRole('button', { name: 'Search policies' }).click()
  await page.getByLabel(/P-10234/).check()
  await chooseServicingType(page)
}

async function chooseAssignee(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: /^Assignee/ }).click()
  await page.getByRole('option', { name: /Ada Example/ }).click()
}

test.describe('case creation wizard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('NewCase_FromTheCaseList_CreatesTheCaseAndOpensIt', async ({ page }) => {
    const state: CreateState = { posts: [] }
    await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
    await signIn(page)

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await page.getByRole('link', { name: 'New case' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toBeVisible()

    await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveText([/Case type and policy/, /Confirm/])
    await page.getByRole('button', { name: 'Next: confirm' }).click()
    await expect(page.getByText('Error: Choose a case type.')).toBeVisible()

    await servicingStepOne(page)
    await page.getByRole('button', { name: 'Next: confirm' }).click()

    await expect(page.getByLabel('Case title')).toHaveValue('Servicing: Sample: Example Provider')
    await expect(page.getByText('The application form and the optional tasks are added on the case.')).toBeVisible()
    await page.getByRole('button', { name: 'Create case' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'a case is never left unassigned' })).toBeVisible()
    // BRS v1.7 FR04.9: a creator holding case.assign assigns the case to a person; no queue is offered.
    await page.getByRole('combobox', { name: /^Assignee/ }).click()
    await expect(page.getByRole('option', { name: /Ada Example/ })).toBeVisible()
    await expect(page.getByRole('option', { name: /queue/i })).toHaveCount(0)
    await page.getByRole('option', { name: /Ada Example/ }).click()
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
    expect(state.posts).toEqual([
      { caseType: 'Servicing', title: 'Servicing: Sample: Example Provider', servicingTypeId: SERVICING_TYPE_ID, policyId: POLICY_ID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID },
    ])
  })

  test('IFALink_kd7_NewCase_AnEnteredWizard_AsksBeforeLeaving_AndKeepsTheChoicesWhenTheUserStays', async ({ page }) => {
    const state: CreateState = { posts: [] }
    await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
    await signIn(page)

    await page.goto('/cases/new')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await expect(page).toHaveURL(/\/cases$/)

    await servicingStepOne(page)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/cases\/new$/)
    await expect(page.getByRole('radio', { name: /^Servicing/ })).toBeChecked()
    await expect(page.getByLabel('Policy number')).toHaveValue('P-10234')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/\/cases$/)
  })

  test('E04_R11_NewCase_Servicing_TheInitiatorDefaultsToTheUser_AndCanBeChangedToABrokerSalesDeskConsultant', async ({ page }) => {
    const state: CreateState = { posts: [] }
    await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
    await signIn(page)

    await servicingStepOne(page)
    await page.getByRole('button', { name: 'Next: confirm' }).click()

    await expect(page.getByText('Initiated by (required)')).toBeVisible()
    await expect(page.locator('.picker__chip').filter({ hasText: 'Cindy Example' })).toBeVisible()
    await page.getByRole('button', { name: 'Remove Cindy Example' }).click()
    await chooseAssignee(page)
    await page.getByRole('button', { name: 'Create case' }).click()
    await expect(page.getByText('Error: Choose who initiated the case.')).toBeVisible()
    expect(state.posts).toEqual([])

    await page.getByRole('combobox', { name: /^Initiated by/ }).click()
    await expect(page.getByRole('option', { name: /Cindy Example/ })).toBeVisible()
    await page.getByRole('option', { name: /Sipho Desk/ }).click()
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
    expect(state.posts).toEqual([
      { caseType: 'Servicing', title: 'Servicing: Sample: Example Provider', servicingTypeId: SERVICING_TYPE_ID, policyId: POLICY_ID, initiatedByStaffId: DESK_ID, assigneeUserId: USER_ID },
    ])
  })

  test('NewCase_NewBusiness_SendsBrokerProviderProductAndInitiatorWithoutAPolicy', async ({ page }) => {
    const state: CreateState = { posts: [] }
    await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
    await signIn(page)
    await page.goto('/cases/new')

    await page.getByLabel('New Business').check()
    await page.getByRole('combobox', { name: /^Provider/ }).click()
    await page.getByRole('option', { name: 'Example Provider' }).click()
    await page.getByLabel(/Product type/).selectOption({ label: 'Example Life Cover' })
    await page.getByRole('combobox', { name: /^Broker/ }).click()
    await page.getByRole('option', { name: 'Example Broker' }).click()
    await page.getByRole('button', { name: 'Next: confirm' }).click()

    await expect(page.locator('.picker__chip').filter({ hasText: 'Cindy Example' })).toBeVisible()
    await chooseAssignee(page)
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
    expect(state.posts).toEqual([
      {
        caseType: 'NewBusiness',
        title: 'New Business: Example Broker: Example Provider',
        brokerId: BROKER_ID,
        productProviderId: PROVIDER_ID,
        productId: PRODUCT_ID,
        initiatedByStaffId: INITIATOR_ID,
        assigneeUserId: USER_ID,
      },
    ])
  })

  for (const theme of themes) {
    test(`Ruling4b_NewCase_${theme}_AnAdministrator_IsAssignedTheCaseThemselves_TheirNameNotEditable_AndHasNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      const state: CreateState = { posts: [], selfAssigned: true }
      await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
      await signIn(page)

      await servicingStepOne(page)
      await page.getByRole('button', { name: 'Next: confirm' }).click()

      const assignee = page.getByLabel('Assignee', { exact: true })
      await expect(assignee).toHaveValue('Ada Example (you)')
      await expect(assignee).toBeDisabled()
      await expect(page.getByText('You are assigned the cases you create. A manager assigns cases to others.')).toBeVisible()
      await expect(page.getByRole('combobox', { name: /^Assignee/ })).toHaveCount(0)
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Create case' }).click()

      await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
      expect(state.posts).toEqual([
        { caseType: 'Servicing', title: 'Servicing: Sample: Example Provider', servicingTypeId: SERVICING_TYPE_ID, policyId: POLICY_ID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID },
      ])
    })
  }

  test('E07_AC07_NewCase_Servicing_OffersNoPolicyNotOnTheSystemChoice_AndNeedsAPolicy', async ({ page }) => {
    const state: CreateState = { posts: [] }
    await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
    await signIn(page)
    await page.goto('/cases/new')

    await page.getByLabel('Servicing').check()

    await expect(page.getByRole('search')).toBeVisible()
    await expect(page.getByLabel('Policy not on the system')).toHaveCount(0)
    expect(await violations(page)).toEqual([])
    await page.getByRole('button', { name: 'Next' }).click()
    await expect(page.locator('.error-summary').getByText('Choose the policy this case is for.')).toBeVisible()
    expect(state.posts).toEqual([])
  })

  test('NewCase_WithoutCaseCreate_ShowsNoButtonAndRefusesTheRoute', async ({ page }) => {
    await mockBackend(page, { api: createApi({ posts: [] }), me: { permissions: ['system.access', 'content.view'] } })
    await signIn(page)

    await page.goto('/cases')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'New case' })).toHaveCount(0)

    await page.goto('/cases/new')
    await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toHaveCount(0)
  })

  for (const theme of themes) {
    test(`E07_AC06_NewBusinessFromQuote_${theme}_IsPrefilledFromTheQuote_HasNoAxeViolations_AndStartsTheCase`, async ({ page }) => {
      await chooseTheme(page, theme)
      const state: CreateState = { posts: [], starts: [] }
      await mockBackend(page, { api: createApi(state), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
      await signIn(page)
      await page.goto(`/cases/${QUOTE_ID}/new-business`)

      await expect(page.getByRole('heading', { level: 1, name: 'New Business from quote QT-26-00004' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 3, name: 'Provider and product' })).toBeVisible()
      await expect(page.getByText('Example Provider')).toBeVisible()
      await expect(page.getByLabel(/^Product type/)).toHaveValue(PRODUCT_ID)
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Next: confirm' }).click()

      await chooseAssignee(page)
      await expect(page.getByRole('definition').filter({ hasText: 'QT-26-00004' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Create case' }).click()

      await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
      expect(state.posts).toEqual([])
      expect(state.starts).toEqual([
        {
          title: 'New Business: Example Broker: Example Provider',
          productId: PRODUCT_ID,
          initiatedByStaffId: INITIATOR_ID,
          assigneeUserId: USER_ID,
        },
      ])
    })

    test(`Ruling4_NewCase_${theme}_HasNoAxeViolationsOnEachOfTheTwoSteps`, async ({ page }) => {
      await chooseTheme(page, theme)
      await mockBackend(page, { api: createApi({ posts: [] }), me: { permissions: ['system.access', 'content.view', 'case.create'] } })
      await signIn(page)
      await page.goto('/cases/new')
      await expect(page.getByText('Case type and policy', { exact: true })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await servicingStepOne(page)
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Next: confirm' }).click()
      await page.getByRole('button', { name: 'Create case' }).click()
      await expect(page.locator('.error-summary').getByText('Select an assignee to create the case.')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
