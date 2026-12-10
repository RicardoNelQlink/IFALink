import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, signIn, unique, who } from './support/system'

/** Plan section 6.8: IFAnet membership (FR09). Client ruling 2 of 25 November 2026: the System Administrator captures too. */

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
)

interface Application {
  status: string
  version: number | null
  membershipNumber: string | null
  decisionReason: string | null
  correctionTaskId: string | null
  brokerId: string | null
  isEditable: boolean
}

interface CaseRecord {
  id: string
  caseNumber: string
  assigneeUserId: string | null
  status: string
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

/** A made-up South African identity number with a valid check digit, and the date of birth it encodes. */
function identityNumber(): { number: string; dateOfBirth: string } {
  const year = 60 + Math.floor(Math.random() * 40)
  const month = 1 + Math.floor(Math.random() * 12)
  const day = 1 + Math.floor(Math.random() * 28)
  const sequence = Math.floor(Math.random() * 10000)
  const pad = (value: number, length: number): string => String(value).padStart(length, '0')
  const base = `${pad(year, 2)}${pad(month, 2)}${pad(day, 2)}${pad(sequence, 4)}08`
  let sum = 0
  for (let index = 0; index < base.length; index += 1) {
    let digit = Number(base[base.length - 1 - index])
    if (index % 2 === 0) {
      digit *= 2
      if (digit > 9) {
        digit -= 9
      }
    }
    sum += digit
  }
  return { number: `${base}${String((10 - (sum % 10)) % 10)}`, dateOfBirth: `19${pad(year, 2)}-${pad(month, 2)}-${pad(day, 2)}` }
}

async function documentType(api: APIRequestContext, code: string): Promise<string> {
  const page = await json<{ items: { id: string; code: string }[] }>(await api.get('/api/lookups/document-types'), 'document types')
  const found = page.items.find((item) => item.code === code)
  expect(found, `document type ${code}`).toBeDefined()
  return found?.id ?? ''
}

async function upload(api: APIRequestContext, caseId: string, code: string): Promise<void> {
  const typeId = await documentType(api, code)
  await json(await api.post(`/api/cases/${caseId}/documents`, { multipart: { file: { name: `e2e-${code.toLowerCase()}.pdf`, mimeType: 'application/pdf', buffer: PDF }, documentTypeId: typeId } }), `upload ${code}`)
}

/** The membership number rule needs its starting value before an approval can allocate one (E08-R09). */
async function ensureMembershipNumbering(admin: APIRequestContext): Promise<void> {
  const rules = await json<{ items: { id: string; entityType: string; startingValue: number | null; version: number }[] }>(await admin.get('/api/admin/numbering-rules'), 'numbering rules')
  const rule = rules.items.find((item) => item.entityType === 'MembershipNumber')
  expect(rule, 'the membership number rule').toBeDefined()
  if (rule !== undefined && rule.startingValue === null) {
    await json(
      await admin.put(`/api/admin/numbering-rules/${rule.id}`, { data: { version: rule.version, prefix: 'MEM', padding: 4, startingValue: 1001, reason: 'E2E: membership number starting value' } }),
      'membership starting value',
    )
  }
}

/** A Membership case captured by A-EA with its required documents and submitted to A-SA, through the API. */
async function submittedApplication(name: string, withForm: boolean): Promise<{ caseId: string; surname: string }> {
  const ea = await apiAs(who('A-EA'))
  try {
    const made = await json<CaseRecord>(await ea.post('/api/cases', { data: { caseType: 'Membership', title: `Membership: ${name}` } }), 'membership case')
    const id = identityNumber()
    const surname = name
    const saved = await json<Application>(
      await ea.put(`/api/cases/${made.id}/membership`, {
        data: {
          version: null,
          branchId: record('branch.north'),
          brokerageName: `${name} Brokers`,
          fspRegistrationNo: `E2E${unique()}${String(Math.floor(Math.random() * 1000))}`,
          businessEntityType: 'RegisteredCompany',
          firstNames: 'E2E Applicant',
          surname,
          title: 'Ms',
          identityNumberType: 'SouthAfricanId',
          identityNumber: id.number,
          dateOfBirth: id.dateOfBirth,
          statusInFsp: 'KeyIndividualPrincipal',
          cellPhone: '0820000000',
          email: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.test`,
        },
      }),
      'save membership',
    )
    await upload(ea, made.id, 'FSP_CERTIFICATE')
    await upload(ea, made.id, 'ID_COPY')
    if (withForm) {
      await upload(ea, made.id, 'MEMBERSHIP_FORM')
    }
    const current = await json<Application>(await ea.get(`/api/cases/${made.id}/membership`), 'read membership')
    await json(
      await ea.post(`/api/cases/${made.id}/membership/submit`, { data: { version: current.version ?? saved.version, warningConfirmations: [], assigneeUserId: baselineUser('A-SA') } }),
      'submit membership',
    )
    return { caseId: made.id, surname }
  } finally {
    await ea.dispose()
  }
}

function baselineUser(key: string): string {
  const found = who(key) as { userId?: string }
  return found.userId ?? ''
}

async function application(api: APIRequestContext, caseId: string): Promise<Application> {
  return json<Application>(await api.get(`/api/cases/${caseId}/membership`), 'read membership')
}

async function openNewCase(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
  // The dashboard's counts are links named '<n> new cases, ...': wait for the Cases page and match the name exactly.
  await expect(page).toHaveURL(/\/cases(\?|$)/)
  await page.getByRole('link', { name: 'New case', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toBeVisible()
}

test.describe('6.8 IFAnet membership', () => {
  test('MEM-01 P: A-EA captures a membership application and it is routed to the System Administrator', async ({ browser }, testInfo) => {
    const name = `E2E Capture ${unique()}`
    const id = identityNumber()
    const page = await signIn(browser, who('A-EA'))
    await openNewCase(page)
    await page.getByRole('radio', { name: /^Membership/ }).check()
    await capture(page, testInfo, 'Membership chosen in the new case wizard')
    await scanAccessibility(page, testInfo, 'new case wizard')
    await page.getByRole('button', { name: 'Next: confirm' }).click()
    // The creator is assigned the case themselves (client ruling 4b): wait until the screen shows it before creating.
    await expect(page.getByRole('textbox', { name: 'Assignee' })).toHaveValue(/\(you\)$/)
    await page.getByLabel('Case title').fill(`Membership: ${name}`)
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Membership application' })).toBeVisible()
    const caseId = /\/cases\/([0-9a-f-]{36})\/membership/.exec(page.url())?.[1] ?? ''
    expect(caseId).not.toBe('')
    await scanAccessibility(page, testInfo, 'membership capture')

    // A-EA works in two branches, so the application's branch is chosen rather than pre-filled.
    await page.getByRole('combobox', { name: 'Branch' }).click()
    await page.getByRole('option', { name: 'E2E North' }).click()
    await page.getByLabel('Full brokerage name').fill(`${name} Brokers`)
    await page.getByLabel('FSP registration number').fill(`E2E${unique()}1`)
    await page.getByLabel('Business entity').selectOption('RegisteredCompany')
    await page.getByLabel('First names').fill('E2E Applicant')
    await page.getByLabel('Surname').fill(name)
    await page.getByRole('combobox', { name: /^Title/ }).selectOption('Ms')
    await page.getByRole('combobox', { name: /^Identity type/ }).selectOption('SouthAfricanId')
    await page.getByRole('textbox', { name: /^Identity number/ }).fill(id.number)
    await page.getByLabel('Date of birth').fill(id.dateOfBirth)
    await page.getByLabel('Status in FSP').selectOption('KeyIndividualPrincipal')
    await page.getByLabel('Cell phone').fill('0820000000')
    await page.getByRole('textbox', { name: /^Email address/ }).fill('e2e.capture@example.test')
    await page.getByRole('button', { name: 'Save draft' }).first().click()
    await expect(page.getByText('The draft is saved.')).toBeVisible()

    // Each required document in turn; the dialog preselects the type still missing.
    for (const [document, type] of [['FSP registration certificate', 'FSP Certificate'], ['Broker ID copy', 'ID Copy']] as const) {
      await page.getByRole('button', { name: 'Upload document' }).click()
      const dialog = page.getByRole('dialog', { name: 'Upload document' })
      await expect(dialog.getByRole('button', { name: `Remove ${type}` })).toBeVisible()
      await dialog.locator('input[type="file"]').setInputFiles({ name: 'e2e-document.pdf', mimeType: 'application/pdf', buffer: PDF })
      await dialog.getByRole('button', { name: 'Upload', exact: true }).click()
      await expect(page.getByText('The document is uploaded and is being scanned.')).toBeVisible()
      await expect(page.getByRole('listitem').filter({ hasText: document }).getByText('Uploaded')).toBeVisible()
    }

    // The Business Information Manager the application is routed to: the System Administrator.
    await page.getByRole('combobox', { name: /^Business Information Manager/ }).click()
    await capture(page, testInfo, 'Business Information Manager candidates')
    const administrator = page.getByRole('option', { name: /E2E A System Administrator/ })
    await expect(administrator).toBeVisible()
    await administrator.click()
    await page.getByRole('button', { name: 'Submit to BIM' }).first().click()
    await expect(page.getByText('The application is submitted to the Business Information Manager.')).toBeVisible()
    await expect(page.getByText('Submitted to BIM')).toBeVisible()
    await capture(page, testInfo, 'Application submitted to the Business Information Manager')

    const api = await apiAs(who('A-EA'))
    const made = await json<CaseRecord>(await api.get(`/api/cases/${caseId}`), 'read case')
    expect(made.assigneeUserId).toBe(baselineUser('A-SA'))
    expect((await application(api, caseId)).status).toBe('SubmittedToBim')
    await api.dispose()
    await page.context().close()
  })

  test('MEM-02 P: A-SA approves the application; a membership number is allocated and the broker created', async ({ browser }, testInfo) => {
    const admin = await apiAs(who('A-SA'))
    await ensureMembershipNumbering(admin)
    const { caseId, surname } = await submittedApplication(`E2E Approve ${unique()}`, true)

    const page = await signIn(browser, who('A-SA'), `/membership/review/${caseId}`)
    await expect(page.getByRole('heading', { level: 1, name: 'Membership review' })).toBeVisible()
    await expect(page.getByText('Allocated when the application is approved')).toBeVisible()
    await scanAccessibility(page, testInfo, 'membership review')
    await capture(page, testInfo, 'Application awaiting review')
    await page.getByRole('button', { name: 'Approve membership' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Approve membership' }).click()
    await expect(page.getByText('The membership is approved.')).toBeVisible()
    const number = page.locator('.number strong')
    await expect(number).toHaveText(/^MEM\d{4,}$/)
    await capture(page, testInfo, 'Membership number allocated')

    const approved = await application(admin, caseId)
    expect(approved.status).toBe('Approved')
    expect(approved.membershipNumber ?? '').toMatch(/^MEM\d{4,}$/)
    await expect(number).toHaveText(approved.membershipNumber ?? '')
    expect(approved.brokerId).not.toBeNull()
    const broker = await json<{ surname: string; membershipNumber?: string | null }>(await admin.get(`/api/admin/brokers/${approved.brokerId ?? ''}`), 'read broker')
    expect(broker.surname).toBe(surname)
    expect(broker.membershipNumber).toBe(approved.membershipNumber)
    await admin.dispose()
    await page.context().close()
  })

  test('MEM-03 P: A-SA requests a correction, which returns to A-EA, then rejects another application with a reason', async ({ browser }, testInfo) => {
    const corrected = await submittedApplication(`E2E Correct ${unique()}`, false)
    const rejected = await submittedApplication(`E2E Reject ${unique()}`, false)
    const reason = `E2E the FSP certificate is out of date ${unique()}`

    const page = await signIn(browser, who('A-SA'), `/membership/review/${corrected.caseId}`)
    await expect(page.getByRole('heading', { name: `${corrected.surname} Brokers`, level: 2 })).toBeVisible()
    await page.getByRole('button', { name: 'Request correction' }).click()
    const dialog = page.getByRole('dialog')
    // E08-R08: the original capturer, a General Assistant, is chosen by default.
    await expect(dialog.getByRole('button', { name: 'Remove E2E A Executive Assistant' })).toBeVisible()
    await dialog.getByLabel(/Reason/).fill(reason)
    await capture(page, testInfo, 'Correction requested with a reason')
    await dialog.getByRole('button', { name: 'Request correction' }).click()
    await expect(page.getByText('A correction is requested and a task is created on the case.')).toBeVisible()

    const ea = await apiAs(who('A-EA'))
    const returned = await application(ea, corrected.caseId)
    expect(returned.status).toBe('CorrectionRequested')
    expect(returned.isEditable).toBe(true)
    expect(returned.correctionTaskId).not.toBeNull()
    const task = await json<{ assigneeUserId: string | null; description: string | null }>(await ea.get(`/api/tasks/${returned.correctionTaskId ?? ''}`), 'correction task')
    expect(task.assigneeUserId).toBe(baselineUser('A-EA'))
    expect(task.description).toContain(reason)
    await ea.dispose()

    const capturer = await signIn(browser, who('A-EA'), `/cases/${corrected.caseId}/membership`)
    await expect(capturer.getByText('The Business Information Manager asked for a correction. Make the changes, then resubmit.')).toBeVisible()
    await expect(capturer.getByRole('button', { name: 'Resubmit to BIM' }).first()).toBeVisible()
    await capture(capturer, testInfo, 'Correction returned to A-EA')
    await capturer.context().close()

    const rejectReason = `E2E applicant is not an FSP ${unique()}`
    await page.context().close()
    const second = await signIn(browser, who('A-SA'), `/membership/review/${rejected.caseId}`)
    await second.getByRole('button', { name: 'Reject', exact: true }).click()
    const reject = second.getByRole('dialog')
    // The reason is required (E08-AC09): the rejection cannot be confirmed without one.
    await expect(reject.getByRole('button', { name: 'Reject application' })).toBeDisabled()
    await expect(reject.getByText('Write the reason to continue.')).toBeVisible()
    await reject.getByLabel(/Reason/).fill(rejectReason)
    await reject.getByRole('button', { name: 'Reject application' }).click()
    await expect(second.getByText('The application is rejected and the case is closed.')).toBeVisible()
    await capture(second, testInfo, 'Application rejected with its reason')

    const admin = await apiAs(who('A-SA'))
    const decided = await application(admin, rejected.caseId)
    expect(decided.status).toBe('Rejected')
    expect(decided.decisionReason).toBe(rejectReason)
    expect(decided.membershipNumber).toBeNull()
    await admin.dispose()
    await second.context().close()
  })

  test('MEM-04 N: A-OM is not offered membership capture, and the API refuses it (403)', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'))
    await openNewCase(page)
    await expect(page.getByRole('radio', { name: /^New Business/ })).toBeVisible()
    await expect(page.getByRole('radio', { name: /^Membership/ })).toHaveCount(0)
    await capture(page, testInfo, 'Case types offered to A-OM, without Membership')

    const api = await apiAs(who('A-OM'))
    const refused = await api.post('/api/cases', { data: { caseType: 'Membership', title: `Membership: E2E Refused ${unique()}`, assigneeUserId: baselineUser('A-OM') } })
    expect(refused.status()).toBe(403)
    expect(((await refused.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
    await page.context().close()
  })

  test('MEM-05 N: A-EA submits a capture with required fields missing and each problem is listed and linked', async ({ browser }, testInfo) => {
    const ea = await apiAs(who('A-EA'))
    const made = await json<CaseRecord>(await ea.post('/api/cases', { data: { caseType: 'Membership', title: `Membership: E2E Missing ${unique()}` } }), 'membership case')
    await ea.dispose()

    const page = await signIn(browser, who('A-EA'), `/cases/${made.id}/membership`)
    await expect(page.getByRole('heading', { level: 1, name: 'Membership application' })).toBeVisible()
    await page.getByLabel('Full brokerage name').fill('E2E Missing Fields Brokers')
    await page.getByRole('button', { name: 'Submit to BIM' }).first().click()

    const summary = page.locator('.error-summary')
    await expect(summary).toBeVisible()
    for (const message of [
      'FSP registration number is required.',
      'Business entity is required.',
      'First names are required.',
      'Surname is required.',
      'Title is required.',
      'Status in FSP is required.',
      'Cell phone number is required.',
      'Email address is required.',
      'Identity type is required.',
      'Identity number is required.',
      'Choose the Business Information Manager.',
    ]) {
      await expect(summary.getByRole('link', { name: message })).toBeVisible()
    }
    await expect(summary.getByRole('link', { name: /Upload FSP registration certificate and Broker ID copy before submitting/ })).toBeVisible()
    await expect(summary.getByRole('link', { name: 'Brokerage name is required.' })).toHaveCount(0)
    await capture(page, testInfo, 'Error summary listing each missing field')

    await summary.getByRole('link', { name: 'Surname is required.' }).click()
    await expect(page.getByLabel('Surname')).toBeFocused()

    const check = await apiAs(who('A-EA'))
    expect((await application(check, made.id)).status).not.toBe('SubmittedToBim')
    await check.dispose()
    await page.context().close()
  })

  test('MEM-06 N: A-SA is not offered membership capture, and the API refuses it (403); the Executive Assistant captures', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-SA'))
    await openNewCase(page)
    await expect(page.getByRole('radio', { name: /^New Business/ })).toBeVisible()
    await expect(page.getByRole('radio', { name: /^Membership/ })).toHaveCount(0)
    await capture(page, testInfo, 'Case types offered to A-SA, without Membership')

    const api = await apiAs(who('A-SA'))
    const me = (await (await api.get('/api/me')).json()) as { permissions: string[] }
    expect(me.permissions).not.toContain('membership.capture')
    const refused = await api.post('/api/cases', { data: { caseType: 'Membership', title: `Membership: E2E Refused ${unique()}`, assigneeUserId: baselineUser('A-SA') } })
    expect(refused.status()).toBe(403)
    expect(((await refused.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
    await page.context().close()
  })
})
