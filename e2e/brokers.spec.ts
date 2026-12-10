import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const BROKER_ID = '00000000-0000-4000-8000-000000000b01'
const OUTSIDE_ID = '00000000-0000-4000-8000-000000000b02'
const CASE_ID = '00000000-0000-4000-8000-000000000c11'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'

const PROFILE = {
  id: BROKER_ID,
  code: 'BRK000001',
  displayName: 'Sam Example',
  firstNames: 'Sam',
  surname: 'Example',
  knownAs: null,
  membershipNumber: 'MEM0001',
  brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
  branch: { id: 'b1', code: 'B1', name: 'Example Branch' },
  originalBranch: null,
  brokerConsultant: { id: 'bc1', code: 'S1', name: 'Consultant Example' },
  marketingAssistant: { id: 'ma1', code: 'S2', name: 'Assistant Example' },
  classification: 'A (+R1 000 000)',
  status: 'Active',
  isActive: true,
  statusInFsp: 'KeyIndividual',
  email: 'sam@example.test',
  cellPhone: '0820000000',
  telephone: null,
  legacyReference: null,
  contractSummary: { total: 0, byStatus: [] },
}

/** `GET /api/brokers/{id}`: the Broker Details tab, which the hub opens first (W082). */
const DETAILS = {
  id: BROKER_ID,
  code: 'BRK000001',
  version: 1,
  isActive: true,
  title: 'Mr',
  titleOther: null,
  firstNames: 'Sam',
  surname: 'Example',
  knownAs: null,
  brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
  principal: null,
  popiaCompliant: false,
  popiaConsentDate: null,
  dateOfBirth: null,
  identityNumber: '*********0185',
  fspNumber: null,
  membershipNumber: 'MEM0001',
  dateAccepted: null,
  classification: { id: '00000000-0000-4000-8000-0000000c1001', code: 'A', name: 'A' },
  status: { id: '00000000-0000-4000-8000-000000005701', code: 'Active', name: 'Active' },
  brokerRating: null,
  area: null,
  postalAddress: null,
  physicalAddress: null,
  postalCode: null,
  telephone: null,
  cellPhone: '0820000000',
  fax: null,
  email: 'sam@example.test',
  assistantFullNames: null,
  assistantIdNumber: null,
  emailAssistant: null,
  brokerConsultant: { id: 'bc1', code: 'S1', name: 'Consultant Example' },
  bcAsOf: null,
  marketingAssistant: { id: 'ma1', code: 'S2', name: 'Assistant Example' },
  sendSms: false,
  smsCom: false,
  smsCell: false,
  referredBy: null,
  comment: null,
  brokersPerBrokerage: 1,
}

function brokersApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path === `/api/brokers/${OUTSIDE_ID}/profile`) {
      return { status: 404, body: { type: 'urn:ifalink:error:broker.not-found', title: 'The broker was not found.', status: 404, code: 'broker.not-found' } }
    }
    if (path === `/api/brokers/${BROKER_ID}/profile`) {
      return { status: 200, body: PROFILE }
    }
    if (path === `/api/brokers/${BROKER_ID}`) {
      return { status: 200, body: DETAILS }
    }
    if (path === `/api/brokers/${BROKER_ID}/active-policies`) {
      return { status: 200, body: { activePolicies: 7 } }
    }
    if (path === `/api/brokers/${BROKER_ID}/commission-summary`) {
      return { status: 200, body: { since: '2026-03-01', estimatedIfanetRevenue: 15234.5, policiesCounted: 3 } }
    }
    if (path === `/api/brokers/${BROKER_ID}/cases`) {
      return {
        status: 200,
        body: {
          items: [{ id: CASE_ID, caseNumber: 'NB-26-00011', caseType: 'NewBusiness', status: 'InProgress', title: 'Example application', policyId: null, assigneeUserId: USER_ID, assigneeName: 'Ada Example', queueId: null, queueName: null, createdAt: '2026-10-20T08:00:00Z', completedAt: null }],
          nextCursor: null,
        },
      }
    }
    if (path === `/api/brokers/${BROKER_ID}/policies` || path === `/api/brokers/${BROKER_ID}/documents`) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === `/api/brokers/${BROKER_ID}/history`) {
      return {
        status: 200,
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000a01',
              occurredAt: '2026-10-22T08:00:00Z',
              actorUserId: USER_ID,
              actorName: 'Ada Example',
              isCrossTenant: false,
              entityType: 'BrokerContract',
              entityId: '00000000-0000-4000-8000-000000000a02',
              area: 'Contract',
              recordLabel: 'Example Life',
              action: 'StatusChanged',
              actionLabel: 'Status changed',
              reason: null,
              changes: [{ field: 'Status', before: 'Contract', after: 'Suspended', redacted: false }],
            },
          ],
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

test.describe('broker profile hub', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: brokersApi() })
    await signIn(page)
  })

  test('E09_R01_TheProfile_ShowsTheHeader_AndTheLinkedCasesTabOpensACase', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Sam Example' })).toBeVisible()
    await expect(page.getByText('MEM0001').first()).toBeVisible()
    await expect(page.getByText('Example Brokers').first()).toBeVisible()

    // Contracts shows only with contract.manage (E09 section 7).
    await expect(page.getByRole('tab', { name: 'Contracts' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Linked cases' }).click()
    await expect(page).toHaveURL(/tab=cases/)
    await expect(page.getByRole('link', { name: 'NB-26-00011' })).toBeVisible()
  })

  test('E09_AC06_ABrokerOutsideTheUsersScope_IsShownAsNotFound', async ({ page }) => {
    await page.goto(`/brokers/${OUTSIDE_ID}`)
    await expect(page.getByText('Broker not found')).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
  })

  for (const theme of themes) {
    test(`Brokers_${theme}_HaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}`)
      await expect(page.getByRole('heading', { level: 1, name: 'Sam Example' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      for (const [tab, ready] of [
        ['cases', page.getByRole('link', { name: 'NB-26-00011' })],
        ['policies', page.getByText('This broker has no policies yet.')],
        ['documents', page.getByText('There are no documents on this broker or its cases yet.')],
        ['history', page.getByRole('tabpanel').getByText('Status: Contract → Suspended')],
      ] as const) {
        await page.goto(`/brokers/${BROKER_ID}?tab=${tab}`)
        await expect(ready).toBeVisible()
        expect(await violations(page), tab).toEqual([])
      }
    })
  }
})

test.describe('broker hub figures', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: brokersApi(), me: { permissions: ['system.access', 'content.view', 'commission.calculate'] } })
    await signIn(page)
  })

  test('IFALink_k2b_TheHub_ShowsTheFigures_AndRecentActivity_AndViewAllHistoryOpensTheHistoryTab', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}`)
    const figures = page.getByRole('list', { name: 'Key figures' })
    await expect(figures.getByText('Active policies')).toBeVisible()
    await expect(figures.getByText('7', { exact: true })).toBeVisible()
    await expect(figures.getByText('R 15 234.50')).toBeVisible()
    await expect(figures.getByText('Not recorded')).toHaveCount(2)
    const activity = page.getByRole('region', { name: 'Recent activity' })
    await expect(activity.getByText('Contract: Example Life')).toBeVisible()

    await activity.getByRole('button', { name: 'View all history' }).click()
    await expect(page).toHaveURL(/tab=history/)
  })

  for (const theme of themes) {
    test(`BrokerFigures_${theme}_HaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}`)
      await expect(page.getByRole('list', { name: 'Key figures' }).getByText('R 15 234.50')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

const CHILD_ID = '00000000-0000-4000-8000-0000000000c1'
const ASSISTANT_ID = '00000000-0000-4000-8000-0000000000d1'
const SPLIT_ID = '00000000-0000-4000-8000-0000000000e9'

/**
 * The hub plus the Additional Details endpoints (W078, W083): every scalar section, one child, one assistant and one product
 * split; an added child is echoed back.
 */
function additionalDetailsApi(): NonNullable<BackendOptions['api']> {
  const hub = brokersApi()
  const children: unknown[] = [{ id: CHILD_ID, brokerId: BROKER_ID, name: 'Kim Example', dateOfBirth: '2012-04-01', gender: 'Female', homeAddress: '1 Example Road', version: 7 }]
  return (request) => {
    const { method, path, body } = request
    if (path === `/api/brokers/${BROKER_ID}/demographics`) {
      return {
        status: 200,
        body: {
          brokerId: BROKER_ID,
          preferredLanguage: 'Afrikaans',
          dietaryRequirements: null,
          drinksPreference: null,
          isSmoker: false,
          qualifications: 'CFP',
          maritalStatus: 'Married',
          spousePartnerName: 'Pat Example',
          partnerDateOfBirth: '1981-02-03',
          partnerOccupation: null,
          weddingAnniversary: null,
          previousOccupations: 'Teacher',
          whyFinancialAdviser: null,
          whatKeepsMotivated: null,
          challenges: null,
          yearsInFinancialServices: null,
          sportsHobbiesInterests: null,
          targetMarketProfessional: true,
          targetMarketSelfEmployed: false,
          targetMarketExecutiveManagement: false,
          targetMarketFarming: false,
          targetMarketPensionerRetiree: false,
          targetMarketArtisan: false,
          targetMarketSales: false,
          targetMarketProSportsman: false,
          targetMarketAdministration: false,
          targetMarketIsOther: false,
          targetMarketOther: null,
          marketProfileBusinessAssurance: false,
          marketProfilePersonalLife: true,
          marketProfilePreRetirement: false,
          marketProfileEstatePlanning: false,
          marketProfileInvestments: false,
          marketProfilePostRetirement: false,
          marketProfileGepf: false,
          marketProfileNonUnderwritten: false,
          marketProfileEb: false,
          marketLanguageEnglish: true,
          marketLanguageAfrikaans: false,
          marketLanguageAfrican: false,
          marketLanguageIsOther: false,
          marketLanguageOther: null,
          ageBracket: 'Age36To50',
          totalPremiumsLast12Months: null,
          totalAssetsUnderAdvice: null,
          totalClients: 420,
          totalFamilies: null,
          potentialShortTerm: null,
          potentialGapCover: null,
          potentialAstute: null,
          additionalComments: null,
          version: 41,
          lastUpdatedAt: '2026-10-21T08:00:00Z',
          consent: 'Given',
          warnings: [],
          ...(method === 'PUT' && typeof body === 'object' && body !== null ? body : {}),
        },
      }
    }
    if (path === `/api/brokers/${BROKER_ID}/children`) {
      if (method === 'POST' && typeof body === 'object' && body !== null) {
        const added = { id: '00000000-0000-4000-8000-0000000000c2', brokerId: BROKER_ID, version: 1, ...body }
        children.push(added)
        return { status: 201, body: added }
      }
      return { status: 200, body: { items: children, nextCursor: null } }
    }
    if (path === `/api/brokers/${BROKER_ID}/personal-assistants`) {
      return {
        status: 200,
        body: { items: [{ id: ASSISTANT_ID, brokerId: BROKER_ID, name: 'Lee Example', contactNumber: '0820000000', email: 'lee@example.test', dateOfBirth: null, role: 'Diary', version: 9 }], nextCursor: null },
      }
    }
    if (path === `/api/brokers/${BROKER_ID}/product-splits`) {
      const categories = { criticalIllness: null, incomeProtection: null, funeral: null, singlePremium: null, endowmentsSingle: null, endowmentsRecurring: null, raSingle: null, raRecurring: null, other: null, otherText: null }
      return {
        status: 200,
        body: { items: [{ id: SPLIT_ID, brokerId: BROKER_ID, splitType: 'RecurringPremium', productProviderId: PROVIDER_ID, productProviderName: 'Example Life', lifeCover: 0.6, disabilityCover: 0.4, ...categories, version: 5 }], nextCursor: null },
      }
    }
    return hub(request)
  }
}

test.describe('broker additional details', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: additionalDetailsApi(), me: { permissions: ['system.access', 'content.view', 'relationship.manage'] } })
    await signIn(page)
  })

  test('E09_R04_TheAdditionalDetailsTab_ShowsTheSections_AndAddsAChild', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}`)
    await page.getByRole('tab', { name: 'Additional Details' }).click()
    await expect(page).toHaveURL(/tab=additional/)
    await expect(page.getByLabel('Spouse or partner name')).toHaveValue('Pat Example')
    await expect(page.getByText('for a child, that the broker is the competent person').first()).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Lee Example', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Add child' }).click()
    await page.getByRole('form', { name: 'Add a child' }).getByLabel('Name').fill('Sam Example')
    await page.getByRole('form', { name: 'Add a child' }).getByRole('button', { name: 'Add child' }).click()
    await expect(page.getByText('The child was added.')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Sam Example', exact: true })).toBeVisible()

    // W083: the remaining sections and the product split.
    await expect(page.getByLabel('Age bracket')).toHaveValue('Age36To50')
    await expect(page.getByLabel('Professional')).toBeChecked()
    await expect(page.getByRole('cell', { name: 'Life cover 60.00%, Disability cover 40.00%' })).toBeVisible()
  })

  test('IFALink_w8c_AnUnsavedChange_AsksBeforeTheTabIsLeft_AndKeepsTheChangeWhenTheUserStays', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}?tab=additional`)
    await page.getByLabel('Preferred language').fill('isiZulu')

    await page.getByRole('tab', { name: 'Linked cases' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/tab=additional/)
    await expect(page.getByLabel('Preferred language')).toHaveValue('isiZulu')

    await page.getByRole('tab', { name: 'Linked cases' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/tab=cases/)
  })

  for (const theme of themes) {
    test(`AdditionalDetails_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}?tab=additional`)
      await expect(page.getByRole('cell', { name: 'Kim Example', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Add child' }).click()
      expect(await violations(page)).toEqual([])
    })

    test(`AdditionalDetails_${theme}_UnsavedChangesDialog_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}?tab=additional`)
      await page.getByLabel('Preferred language').fill('isiZulu')
      await page.getByRole('tab', { name: 'Linked cases' }).click()
      await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

const OWN_NOTE_ID = '00000000-0000-4000-8000-0000000000a2'
const OLD_NOTE_ID = '00000000-0000-4000-8000-0000000000a1'
const ACADEMY_ID = '00000000-0000-4000-8000-0000000000f1'
const PROVIDER_ID = '00000000-0000-4000-8000-0000000000f2'
const PRODUCT_ID = '00000000-0000-4000-8000-0000000000f3'

/**
 * The hub plus the Meeting Notes and Training endpoints (W079) and the lookups the training form reads: the caller's own note
 * is still editable, an older one is read-only; an added note or training entry is echoed back first.
 */
function relationshipRecordsApi(): NonNullable<BackendOptions['api']> {
  const hub = brokersApi()
  const notes: Record<string, unknown>[] = [
    { id: OWN_NOTE_ID, brokerId: BROKER_ID, meetingDate: '2026-11-01', attendees: 'Jo Broker', notes: 'Followed up on the quotes.', createdByUserId: USER_ID, createdByName: 'Ada Example', createdAt: '2026-11-01T09:00:00Z', lastUpdatedAt: '2026-11-01T09:00:00Z', editableUntil: '2026-11-02T09:00:00Z', canEdit: true, version: 3 },
    { id: OLD_NOTE_ID, brokerId: BROKER_ID, meetingDate: '2026-10-20', attendees: 'Jo Broker, Sam Consultant', notes: 'Introduced the new range.', createdByUserId: USER_ID, createdByName: 'Ada Example', createdAt: '2026-10-20T08:00:00Z', lastUpdatedAt: '2026-10-20T08:00:00Z', editableUntil: '2026-10-21T08:00:00Z', canEdit: false, version: 2 },
  ]
  const training: Record<string, unknown>[] = [
    { id: '00000000-0000-4000-8000-0000000000e1', brokerId: BROKER_ID, trainingDate: '2026-09-15', trainingProviderId: ACADEMY_ID, trainingProviderName: 'Example Academy', productProviderId: PROVIDER_ID, productProviderName: 'Example Life', productId: PRODUCT_ID, productName: 'Example Cover', notes: 'Product launch.', createdByUserId: USER_ID, createdByName: 'Ada Example', createdAt: '2026-09-15T08:00:00Z' },
  ]
  return (request) => {
    const { method, path, body, search } = request
    const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
    if (path === `/api/brokers/${BROKER_ID}/meeting-notes`) {
      if (method === 'POST') {
        const added = { id: '00000000-0000-4000-8000-0000000000a3', brokerId: BROKER_ID, createdAt: '2026-11-02T08:00:00Z', lastUpdatedAt: '2026-11-02T08:00:00Z', editableUntil: '2026-11-03T08:00:00Z', canEdit: true, version: 1, ...fields }
        notes.unshift(added)
        return { status: 201, body: added }
      }
      return { status: 200, body: { items: notes, nextCursor: null } }
    }
    if (path === `/api/brokers/${BROKER_ID}/meeting-notes/${OWN_NOTE_ID}` && method === 'PUT') {
      Object.assign(notes[0] ?? {}, fields, { version: 4 })
      return { status: 200, body: notes[0] }
    }
    if (path === `/api/brokers/${BROKER_ID}/training`) {
      if (method === 'POST') {
        const added = { id: '00000000-0000-4000-8000-0000000000e2', brokerId: BROKER_ID, trainingProviderName: null, productProviderName: 'Example Life', productName: 'Example Cover', createdAt: '2026-11-02T08:00:00Z', ...fields }
        training.unshift(added)
        return { status: 201, body: added }
      }
      return { status: 200, body: { items: training, nextCursor: null } }
    }
    if (path === '/api/lookups/training-providers') {
      return { status: 200, body: { items: [{ id: ACADEMY_ID, code: 'ACADEMY', name: 'Example Academy' }], nextCursor: null } }
    }
    if (path === '/api/lookups/providers') {
      return { status: 200, body: { items: [{ id: PROVIDER_ID, code: 'LIFE', name: 'Example Life' }], nextCursor: null } }
    }
    if (path === '/api/lookups/products') {
      return { status: 200, body: { items: search.includes(PROVIDER_ID) ? [{ id: PRODUCT_ID, code: 'COVER', name: 'Example Cover' }] : [], nextCursor: null } }
    }
    return hub(request)
  }
}

test.describe('broker meeting notes and training', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: relationshipRecordsApi(), me: { permissions: ['system.access', 'content.view', 'relationship.manage'] } })
    await signIn(page)
  })

  test('E09_AC02_TheMeetingNotesTab_ListsNewestFirst_AddsANote_AndEditsTheCallersOwnNote', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}`)
    await page.getByRole('tab', { name: 'Meeting Notes' }).click()
    await expect(page).toHaveURL(/tab=meeting-notes/)
    const rows = page.getByRole('tabpanel').locator('tbody tr')
    await expect(rows.first()).toContainText('Followed up on the quotes.')
    await expect(rows.first()).toContainText('Ada Example')
    await expect(rows.nth(1)).toContainText('Read-only')
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(1)

    await page.getByRole('button', { name: 'Add meeting note' }).click()
    const add = page.getByRole('form', { name: 'Add a meeting note' })
    await add.getByLabel('Meeting date').fill('2026-11-02')
    await add.getByLabel('Attendees').fill('Jo Broker, Lee Assistant')
    await add.getByLabel('Notes').fill('Agreed the training dates.')
    await add.getByRole('button', { name: 'Add meeting note' }).click()
    await expect(page.getByText('The meeting note was added.')).toBeVisible()
    await expect(rows.first()).toContainText('Agreed the training dates.')

    await page.getByRole('row', { name: /Followed up on the quotes/ }).getByRole('button', { name: /Edit/ }).click()
    const edit = page.getByRole('form', { name: 'Edit the meeting note' })
    await edit.getByLabel('Notes').fill('Followed up on the quotes and the splits.')
    await edit.getByRole('button', { name: 'Save meeting note' }).click()
    await expect(page.getByText('The meeting note was saved.')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Followed up on the quotes and the splits.' })).toBeVisible()
  })

  test('E09_R07_TheTrainingTab_ListsTheRegister_AndAddsAnEntryWithAProductOfTheChosenProvider', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}?tab=training`)
    await expect(page.getByRole('cell', { name: 'Example Academy', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Ada Example', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Add training' }).click()
    const form = page.getByRole('form', { name: 'Add training' })
    await form.getByLabel('Training date').fill('2026-11-01')
    await form.getByLabel('Product provider').selectOption({ label: 'Example Life' })
    await form.getByLabel('Product', { exact: true }).selectOption({ label: 'Example Cover' })
    await form.getByLabel('Notes').fill('Range refresher.')
    await form.getByRole('button', { name: 'Add training' }).click()
    await expect(page.getByText('The training was added.')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Range refresher.' })).toBeVisible()
  })

  for (const theme of themes) {
    test(`MeetingNotesAndTraining_${theme}_HaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}?tab=meeting-notes`)
      await expect(page.getByRole('cell', { name: 'Introduced the new range.' })).toBeVisible()
      await page.getByRole('button', { name: 'Add meeting note' }).click()
      expect(await violations(page), 'meeting-notes').toEqual([])

      await page.goto(`/brokers/${BROKER_ID}?tab=training`)
      await expect(page.getByRole('cell', { name: 'Example Academy', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Add training' }).click()
      await expect(page.getByLabel('Product provider')).toBeEnabled()
      expect(await violations(page), 'training').toEqual([])
    })
  }
})

const LIFE_CONTRACT_ID = '00000000-0000-4000-8000-0000000000b5'
const LIFE_ID = '00000000-0000-4000-8000-0000000000b6'
const INVEST_ID = '00000000-0000-4000-8000-0000000000b7'
const FLAGGED_ID = '00000000-0000-4000-8000-0000000000b8'

/**
 * The hub plus the Contracts endpoints (W084): a contract with Example Life; the providers without a contract are Example
 * Invest and Example Flagged, the latter allowing PMCM. An added contract is echoed back and leaves the offered providers; an
 * edit is echoed back with a new version.
 */
function contractsApi(): NonNullable<BackendOptions['api']> {
  const hub = brokersApi()
  const names: Record<string, string> = { [LIFE_ID]: 'Example Life', [INVEST_ID]: 'Example Invest', [FLAGGED_ID]: 'Example Flagged' }
  const contracts: Record<string, unknown>[] = [
    { id: LIFE_CONTRACT_ID, brokerId: BROKER_ID, productProviderId: LIFE_ID, productProviderName: 'Example Life', providerAllowsPmcmContracts: false, accreditedWithProvider: true, code: 'EX-0001', dateCodeAwarded: '2026-10-01', status: 'Contract', caseCountPerYear: 24, statusChangedOn: '2026-10-01', version: 21 },
  ]
  return (request) => {
    const { method, path, body } = request
    const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
    if (path === `/api/brokers/${BROKER_ID}/contracts/available-providers`) {
      const taken = new Set(contracts.map((contract) => contract['productProviderId']))
      const offered = [
        { id: FLAGGED_ID, code: 'FLAG', name: 'Example Flagged', allowsPmcmContracts: true },
        { id: INVEST_ID, code: 'INVEST', name: 'Example Invest', allowsPmcmContracts: false },
      ].filter((provider) => !taken.has(provider.id))
      return { status: 200, body: { items: offered, nextCursor: null } }
    }
    if (path === `/api/brokers/${BROKER_ID}/contracts`) {
      if (method === 'POST') {
        const provider = String(fields['productProviderId'])
        const added = { id: '00000000-0000-4000-8000-0000000000b9', brokerId: BROKER_ID, productProviderName: names[provider] ?? '', providerAllowsPmcmContracts: provider === FLAGGED_ID, statusChangedOn: '2026-11-02', version: 1, ...fields }
        contracts.push(added)
        return { status: 201, body: added }
      }
      return { status: 200, body: { items: contracts, nextCursor: null } }
    }
    if (path === `/api/brokers/${BROKER_ID}/contracts/${LIFE_CONTRACT_ID}` && method === 'PUT') {
      Object.assign(contracts[0] ?? {}, fields, { statusChangedOn: '2026-11-02', version: 22 })
      return { status: 200, body: contracts[0] }
    }
    return hub(request)
  }
}

test.describe('broker contracts', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: contractsApi(), me: { permissions: ['system.access', 'content.view', 'contract.manage'] } })
    await signIn(page)
  })

  test('E09_AC01_TheContractsTab_OffersOnlyProvidersWithoutAContract_AddsOne_AndEditsTheStatus', async ({ page }) => {
    await page.goto(`/brokers/${BROKER_ID}`)
    await page.getByRole('tab', { name: 'Contracts' }).click()
    await expect(page).toHaveURL(/tab=contracts/)
    await expect(page.getByRole('cell', { name: 'Example Life', exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Add contract' }).click()
    const add = page.getByRole('form', { name: 'Add a contract' })
    await expect(add.getByText('If a Product Provider is not in this list, a Contract value is already loaded against it, which can be updated by means of the Edit function')).toBeVisible()
    const provider = add.getByLabel('Product provider (required)', { exact: true })
    await expect(provider.locator('option')).toHaveText(['Choose a product provider', 'Example Flagged', 'Example Invest'])
    await provider.selectOption({ label: 'Example Invest' })
    await expect(add.getByLabel('Status (required)', { exact: true }).locator('option', { hasText: 'PMCM' })).toHaveCount(0)
    await add.getByLabel('Status (required)', { exact: true }).selectOption({ label: 'Sub-Code' })
    await add.getByLabel('Code (required)', { exact: true }).fill('INV-7')
    await add.getByLabel('Date code awarded (required)', { exact: true }).fill('2026-11-02')
    await add.getByLabel('Case count per year').fill('12')
    await add.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('The contract was added.')).toBeVisible()
    await expect(page.getByRole('row', { name: /Example Invest/ })).toContainText('Sub-Code')

    await page.getByRole('button', { name: 'Edit the contract with Example Life' }).click()
    const edit = page.getByRole('form', { name: 'Edit the contract' })
    await expect(edit.getByText('MEM0001')).toBeVisible()
    await edit.getByLabel('Status (required)', { exact: true }).selectOption({ label: 'Transfer to IFANET' })
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('The contract was saved.')).toBeVisible()
    await expect(page.getByRole('row', { name: /Example Life/ })).toContainText('Transfer to IFANET')
  })

  for (const theme of themes) {
    test(`Contracts_${theme}_HaveNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/brokers/${BROKER_ID}?tab=contracts`)
      await expect(page.getByRole('cell', { name: 'Example Life', exact: true })).toBeVisible()
      expect(await violations(page), 'list').toEqual([])
      await page.getByRole('button', { name: 'Add contract' }).click()
      await expect(page.getByLabel('Product provider (required)', { exact: true })).toBeEnabled()
      expect(await violations(page), 'add').toEqual([])
    })
  }
})
