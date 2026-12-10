import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const CASE_ID = '00000000-0000-4000-8000-000000000c11'

const APPLICATION = {
  exists: true,
  id: '00000000-0000-4000-8000-000000000e01',
  caseId: CASE_ID,
  status: 'SubmittedToBim',
  version: 4,
  branchId: null,
  branchName: 'Durban',
  brokerageName: 'Tau Mahlangu Financial',
  fspRegistrationNo: '51904',
  statusInFsp: 'KeyIndividualPrincipal',
  firstNames: 'Tau',
  surname: 'Mahlangu',
  email: 'tau.example@example.org',
  cellPhone: '0820000000',
  membershipNumber: null,
  decisionReason: null,
  decidedByUserId: null,
  decidedAt: null,
  correctionTaskId: null,
  isEditable: false,
  existingBrokerage: null,
  existingBroker: null,
  documents: [
    { code: 'FspCertificate', name: 'FSP registration certificate', documentTypeId: null, required: true, uploaded: true, fileName: 'FSP_certificate.pdf' },
    { code: 'BrokerIdCopy', name: 'Broker ID copy', documentTypeId: null, required: true, uploaded: false, fileName: null },
  ],
}

const QUEUE_ROWS = [
  {
    caseId: CASE_ID,
    caseNumber: 'MB-26-00027',
    title: 'Membership: Tau Mahlangu Financial',
    receivedAt: '2026-10-20T08:00:00Z',
    caseStatus: 'NotYetStarted',
    applicationId: '00000000-0000-4000-8000-000000000e01',
    applicantName: 'Tau Mahlangu',
    brokerageName: 'Tau Mahlangu Financial',
    status: 'SubmittedToBim',
    reviewState: 'New',
    version: 4,
  },
  {
    caseId: '00000000-0000-4000-8000-000000000c12',
    caseNumber: 'MB-26-00028',
    title: 'Membership: Van Wyk Brokers',
    receivedAt: '2026-10-21T08:00:00Z',
    caseStatus: 'InProgress',
    applicationId: '00000000-0000-4000-8000-000000000e02',
    applicantName: 'Pieter van Wyk',
    brokerageName: 'Van Wyk Brokers',
    status: 'CorrectionRequested',
    reviewState: 'CorrectionSent',
    version: 2,
  },
]

const CAPTURER = { userId: '00000000-0000-4000-8000-000000000a01', displayName: 'Gugu Assistant', role: 'ExecutiveAssistant' }

const CANDIDATES = {
  items: [CAPTURER, { userId: '00000000-0000-4000-8000-000000000a02', displayName: 'Lerato Other', role: 'ExecutiveAssistant' }],
  nextCursor: null,
  capturer: CAPTURER,
}

const posted: { path: string; body: unknown }[] = []

function membershipApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (method === 'POST' && path === `/api/cases/${CASE_ID}/membership/request-correction`) {
      posted.push({ path, body })
      return { status: 200, body: { ...APPLICATION, status: 'CorrectionRequested', version: 5 } }
    }
    if (method !== 'GET') {
      return undefined
    }
    if (path === '/api/membership/review-queue') {
      return { status: 200, body: { items: QUEUE_ROWS, nextCursor: null, total: QUEUE_ROWS.length } }
    }
    if (path === `/api/cases/${CASE_ID}/membership`) {
      return { status: 200, body: APPLICATION }
    }
    if (path === `/api/cases/${CASE_ID}/membership/correction-candidates`) {
      return { status: 200, body: CANDIDATES }
    }
    return undefined
  }
}

const themes = ['light', 'dark'] as const

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('membership review', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    posted.length = 0
    await mockBackend(page, { api: membershipApi(), me: { permissions: ['system.access', 'content.view', 'membership.review'] } })
    await signIn(page)
  })

  test('MembershipReview_OpenFromTheQueue_ShowsTheApplication_AndRequestsACorrection', async ({ page }) => {
    await page.goto('/membership/review')
    await expect(page.getByRole('heading', { level: 1, name: 'Membership review' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Membership cases assigned to me (2)' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Van Wyk Brokers/ })).toContainText('Correction requested')
    await page.getByRole('button', { name: /Tau Mahlangu Financial/ }).click()
    await expect(page).toHaveURL(new RegExp(`/membership/review/${CASE_ID}$`))
    await expect(page.getByRole('heading', { name: 'Tau Mahlangu Financial', level: 2 })).toBeVisible()
    await expect(page.getByText('Allocated when the application is approved')).toBeVisible()

    await page.getByRole('button', { name: 'Request correction' }).click()
    const dialog = page.getByRole('dialog')
    // E08-R08: the original capturer, a General Assistant, is chosen by default.
    await expect(dialog.getByRole('button', { name: 'Remove Gugu Assistant' })).toBeVisible()
    await dialog.getByLabel(/What to correct/).fill('Bank letter is out of date')
    await dialog.getByRole('button', { name: 'Request correction' }).click()
    await expect(page.getByText('A correction is requested and a task is created on the case.')).toBeVisible()
    expect(posted).toEqual([{ path: `/api/cases/${CASE_ID}/membership/request-correction`, body: { version: 4, reason: 'Bank letter is out of date', assigneeUserId: CAPTURER.userId } }])
  })

  for (const theme of themes) {
    test(`MembershipReview_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/membership/review/${CASE_ID}`)
      await expect(page.getByRole('heading', { name: 'Tau Mahlangu Financial', level: 2 })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByRole('button', { name: 'Reject' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()

      await page.getByRole('button', { name: 'Request correction' }).click()
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Remove Gugu Assistant' })).toBeVisible()
      await page.getByRole('dialog').getByRole('combobox').click()
      await expect(page.getByRole('option', { name: /Lerato Other/ })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

const BRANCH_ID = '00000000-0000-4000-8000-000000000b01'
const ID_COPY_TYPE = '00000000-0000-4000-8000-000000000d02'
const FSP_TYPE = '00000000-0000-4000-8000-000000000d01'

const CAPTURE = {
  ...APPLICATION,
  status: 'Draft',
  version: 2,
  branchId: BRANCH_ID,
  branchName: 'Durban',
  isEditable: true,
  extraction: null,
  fieldExtractions: [],
  documents: [
    { code: 'FspCertificate', name: 'FSP registration certificate', documentTypeId: FSP_TYPE, required: true, uploaded: true, fileName: 'FSP_certificate.pdf' },
    { code: 'BrokerIdCopy', name: 'Broker ID copy', documentTypeId: ID_COPY_TYPE, required: true, uploaded: false, fileName: null },
  ],
}

function captureApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path === `/api/cases/${CASE_ID}/membership`) {
      return { status: 200, body: CAPTURE }
    }
    if (path === `/api/cases/${CASE_ID}/tasks`) {
      return { status: 200, body: [] }
    }
    if (path === '/api/lookups/branches') {
      return { status: 200, body: { items: [{ id: BRANCH_ID, code: 'DBN', name: 'Durban' }], nextCursor: null } }
    }
    if (path === '/api/lookups/document-types') {
      return {
        status: 200,
        body: {
          items: [
            { id: FSP_TYPE, code: 'FSP', name: 'FSP registration certificate' },
            { id: ID_COPY_TYPE, code: 'IDC', name: 'Broker ID copy' },
          ],
          nextCursor: null,
        },
      }
    }
    return undefined
  }
}

test.describe('membership application capture', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: captureApi(), me: { permissions: ['system.access', 'content.view', 'membership.capture', 'document.upload', 'case.update'] } })
    await signIn(page)
  })

  test('IFALink_kd7_MembershipCapture_TypedDetails_AskBeforeLeaving_AndAreKeptWhenTheUserStays', async ({ page }) => {
    await page.goto(`/cases/${CASE_ID}/membership`)
    await expect(page.getByRole('heading', { level: 1, name: 'Membership application' })).toBeVisible()
    await page.getByLabel('Full brokerage name').fill('Example Brokers')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}/membership$`))
    await expect(page.getByLabel('Full brokerage name')).toHaveValue('Example Brokers')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/\/cases$/)
  })

  test('MembershipCapture_UploadDocument_PreselectsTheMissingRequiredDocumentType', async ({ page }) => {
    await page.goto(`/cases/${CASE_ID}/membership`)
    await expect(page.getByRole('heading', { level: 1, name: 'Membership application' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Supporting documents' })).toBeVisible()

    await page.getByRole('button', { name: 'Upload document' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Upload document' })).toBeVisible()
    await expect(dialog.getByText('Broker ID copy')).toBeVisible()
    await expect(dialog.getByText('FSP registration certificate')).toHaveCount(0)
  })

  for (const theme of themes) {
    test(`MembershipCapture_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/cases/${CASE_ID}/membership`)
      await expect(page.getByRole('heading', { level: 2, name: 'Supporting documents' })).toBeVisible()
      await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
      expect(await violations(page)).toEqual([])

      await page.getByRole('button', { name: 'Upload document' }).click()
      await expect(page.getByRole('dialog').getByText('Broker ID copy')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

const DECIDED = {
  ...APPLICATION,
  status: 'Approved',
  isEditable: false,
  membershipNumber: 'M-10027',
  identityNumberType: 'SouthAfricanId',
  identityNumber: '*********9087',
  dateOfBirth: '1990-05-05',
  assistantFullNames: 'Gugu Assistant',
  assistantIdentityNumberType: 'SouthAfricanId',
  assistantIdentityNumber: '*********1234',
  extraction: null,
  fieldExtractions: [],
}

test.describe('membership application, decided', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, {
      api: ({ method, path }) =>
        method === 'GET' && path === `/api/cases/${CASE_ID}/membership` ? { status: 200, body: DECIDED } : undefined,
      me: { permissions: ['system.access', 'content.view', 'membership.review'] },
    })
    await signIn(page)
  })

  test('MembershipCapture_DecidedApplication_ShowsMaskedIdentityNumbers_WithNoValidationMessage', async ({ page }) => {
    await page.goto(`/cases/${CASE_ID}/membership`)
    await expect(page.getByRole('heading', { level: 1, name: 'Membership application' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Identity number (required)' })).toHaveValue('*********9087')
    await expect(page.getByLabel('Assistant identity number')).toHaveValue('*********1234')
    await expect(page.getByText(/not a valid South African ID/)).toHaveCount(0)
    await expect(page.getByText(/does not match the date of birth/)).toHaveCount(0)
  })
})
