import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

type Request = { method: string; path: string; search: string; body: unknown }
type Answer = { status: number; body?: unknown } | undefined
type Record = { [key: string]: unknown }

const SET = '00000000-0000-4000-8000-000000000601'
const TEMPLATE = '00000000-0000-4000-8000-000000000602'
const TEMPLATE_2 = '00000000-0000-4000-8000-000000000603'
const SLA = '00000000-0000-4000-8000-000000000401'
const PROVIDER = '00000000-0000-4000-8000-000000000701'
const PRODUCT = '00000000-0000-4000-8000-000000000702'
const CONFIG = '00000000-0000-4000-8000-000000000703'
const RULE = '00000000-0000-4000-8000-000000000801'
const RULE_2 = '00000000-0000-4000-8000-000000000802'
const PDF = '00000000-0000-4000-8000-000000000a01'

const PERMISSIONS = ['system.access', 'content.view', 'config.tasklibrary.manage', 'config.masterdata.manage', 'config.validation.manage', 'config.sla.manage', 'config.pdftemplate.manage']

function problem(status: number, code: string, title: string, errors?: Record): Answer {
  return { status, body: { status, code, title, ...(errors === undefined ? {} : { errors }) } }
}

function build() {
  const set: Record = { id: SET, name: 'New Business', caseType: 'NewBusiness', productProviderId: PROVIDER, caseSlaRuleId: null, isActive: true, version: 3 }
  const templates: Record[] = [
    { id: TEMPLATE, taskTemplateSetId: SET, sequence: 1, title: 'Check the application', description: null, slaRuleId: SLA, defaultPriority: 'Medium', isMandatory: true, pausesCaseSla: false, isActive: true, revision: 2, version: 4 },
    { id: TEMPLATE_2, taskTemplateSetId: SET, sequence: 2, title: 'Request missing details', description: 'Ask the broker.', slaRuleId: null, defaultPriority: 'High', isMandatory: false, pausesCaseSla: false, isActive: false, revision: 1, version: 1 },
  ]
  const config: Record = {
    id: CONFIG,
    productProviderId: PROVIDER,
    productId: null,
    caseType: 'NewBusiness',
    captureScreenCode: 'NB-STD',
    taskTemplateSetId: SET,
    pdfTemplateId: null,
    policyNumberRequiredRoutes: ['Hand'],
    isActive: true,
    version: 6,
  }
  const rules: Record[] = [
    { id: RULE, screenCode: 'NB-STD', fieldCode: 'surname', ruleType: 'Mandatory', severity: 'Blocking', message: 'Surname is required.', requiresConfirmation: false, parameters: {}, isActive: true, version: 2 },
    { id: RULE_2, screenCode: 'NB-STD', fieldCode: 'dateAccepted', ruleType: 'Range', severity: 'Warning', message: 'Date accepted looks wrong.', requiresConfirmation: true, parameters: { valueType: 'Date', min: '2020-01-01', max: 'today' }, isActive: true, version: 5 },
  ]
  const pdfTemplate: Record = {
    id: PDF,
    productProviderId: PROVIDER,
    productProviderName: 'Example Provider',
    productId: null,
    caseType: 'NewBusiness',
    name: 'Example application form',
    versionNumber: 2,
    isActive: true,
    screenCode: 'NB-STD',
    fingerprintHash: 'abcdef0123456789abcdef0123456789',
    pageCount: 4,
    fieldCount: 3,
    formCodeField: 'FormCode',
    formCode: 'APP-01',
    mappedFieldCount: 1,
    createdAt: '2026-10-20T08:00:00Z',
    version: 5,
    discoveryStatus: 'Discovered',
    discoveryMessage: null,
  }
  const pdfDetail: Record = {
    template: pdfTemplate,
    fields: [
      { name: 'Surname', type: 'Text', isMapped: true },
      { name: 'BirthDate', type: 'Text', isMapped: false },
      { name: 'FormCode', type: 'Text', isMapped: false },
    ],
    mappings: [{ id: '00000000-0000-4000-8000-000000000a11', pdfFieldName: 'Surname', captureFieldCode: 'surname', transform: 'None', validationRuleId: null }],
  }
  const pdfCaptureFields: Record = {
    screenCode: 'NB-STD',
    items: [
      { code: 'surname', label: 'Surname', kind: 'Text', isMapped: true, pdfFieldName: 'Surname', transform: 'None', validationRuleId: null },
      { code: 'birthDate', label: 'Date of birth', kind: 'Date', isMapped: false, pdfFieldName: null, transform: null, validationRuleId: null },
    ],
  }
  const requests: Request[] = []

  function api(request: Request): Answer {
    requests.push(request)
    const { method, path, body } = request
    if (path === '/api/lookups/providers') {
      return { status: 200, body: { items: [{ id: PROVIDER, code: 'PRV1', name: 'Example Provider' }], nextCursor: null } }
    }
    if (path === '/api/lookups/products') {
      return { status: 200, body: { items: [{ id: PRODUCT, code: 'PRD1', name: 'Example Product' }], nextCursor: null } }
    }
    if (path === '/api/admin/sla-rules') {
      return { status: 200, body: { items: [{ id: SLA, name: 'Standard', businessDays: 3, appliesTo: 'TaskTemplate', isActive: true, version: 1 }] } }
    }
    if (path === '/api/admin/validation-rules/history') {
      return {
        status: 200,
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000902',
              occurredAt: '2026-11-02T09:00:00Z',
              actorUserId: '00000000-0000-4000-8000-000000000503',
              actorName: 'Thandi Nkosi',
              isCrossTenant: false,
              entityType: 'ValidationRule',
              entityId: '00000000-0000-4000-8000-000000000898',
              action: 'Created',
              beforeValues: null,
              afterValues: '{"screen_code":"SV-STD","field_code":"reference","rule_type":"Mandatory"}',
              reason: 'Servicing needs a reference',
            },
          ],
          nextCursor: null,
        },
      }
    }
    if (path === '/api/admin/task-library/history') {
      return {
        status: 200,
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000901',
              occurredAt: '2026-11-02T08:30:00Z',
              actorUserId: '00000000-0000-4000-8000-000000000503',
              actorName: 'Thandi Nkosi',
              isCrossTenant: false,
              entityType: 'TaskTemplateSet',
              entityId: SET,
              action: 'Created',
              beforeValues: null,
              afterValues: '{"name":"New Business"}',
              reason: 'New Business workflow',
            },
          ],
          nextCursor: null,
        },
      }
    }
    if (path === '/api/admin/pdf-templates/history') {
      return {
        status: 200,
        body: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000903',
              occurredAt: '2026-11-02T09:30:00Z',
              actorUserId: '00000000-0000-4000-8000-000000000503',
              actorName: 'Thandi Nkosi',
              isCrossTenant: false,
              entityType: 'PdfTemplate',
              entityId: PDF,
              action: 'Created',
              beforeValues: null,
              afterValues: '{"name":"Example application form"}',
              reason: 'New application form',
            },
          ],
          nextCursor: null,
        },
      }
    }
    if (path === '/api/admin/pdf-templates') {
      return { status: 200, body: { items: [pdfTemplate], nextCursor: null } }
    }
    if (path === `/api/admin/pdf-templates/${PDF}`) {
      return { status: 200, body: pdfDetail }
    }
    if (path === `/api/admin/pdf-templates/${PDF}/capture-fields`) {
      return { status: 200, body: pdfCaptureFields }
    }
    if (path === '/api/admin/task-template-sets') {
      return { status: 200, body: { items: [set], nextCursor: null } }
    }
    if (path === `/api/admin/task-template-sets/${SET}`) {
      return { status: 200, body: set }
    }
    if (path === '/api/admin/task-templates') {
      if (method === 'POST') {
        const created = { id: '00000000-0000-4000-8000-000000000699', revision: 1, version: 1, isActive: true, ...(body as Record) }
        templates.push(created)
        return { status: 201, body: created }
      }
      return { status: 200, body: { items: templates, nextCursor: null } }
    }
    if (path === `/api/admin/task-templates/${TEMPLATE}` && method === 'PUT') {
      return problem(409, 'task-template.sequence-exists', 'Another active template of the set already has this sequence.')
    }
    if (path === '/api/admin/provider-product-configurations') {
      return { status: 200, body: { items: [config], nextCursor: null } }
    }
    if (path === `/api/admin/provider-product-configurations/${CONFIG}`) {
      if (method === 'PUT') {
        Object.assign(config, body, { version: 7 })
      }
      return { status: 200, body: config }
    }
    if (path === '/api/provider-configuration/resolve') {
      const params = new URLSearchParams(request.search)
      return params.get('caseType') === 'NewBusiness' ? { status: 200, body: { ...config, caseType: 0, policyNumberRequiredRoutes: [0] } } : problem(404, 'provider-configuration.not-found', 'There is no active configuration.')
    }
    if (path === '/api/admin/validation-rules') {
      if (method === 'POST') {
        const parameters = (body as { parameters: Record }).parameters
        if (parameters['pattern'] === '(') {
          return problem(400, 'validation.failed', 'The request is not valid.', { 'parameters.pattern': ['Pattern is not a valid regular expression.'] })
        }
        const created = { id: '00000000-0000-4000-8000-000000000899', isActive: true, version: 1, ...(body as Record) }
        rules.push(created)
        return { status: 201, body: created }
      }
      return { status: 200, body: { items: rules } }
    }
    const rule = /^\/api\/admin\/validation-rules\/([^/]+)$/.exec(path)
    if (rule !== null) {
      const found = rules.find((item) => item['id'] === rule[1])
      return found === undefined ? problem(404, 'validation-rule.not-found', 'The validation rule was not found.') : { status: 200, body: found }
    }
    return undefined
  }
  return { api, requests, templates }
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

test.describe('task templates, provider configuration and validation rules', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  let fake: ReturnType<typeof build>

  test.beforeEach(async ({ page }) => {
    fake = build()
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: fake.api })
    await signIn(page)
  })

  test('TaskTemplates_OpenSetAddTemplate_PostsTheNextSequence', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('main').getByRole('link', { name: 'Task template library' }).click()
    await page.getByRole('link', { name: 'New Business' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'New Business' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Check the application/ })).toBeVisible()

    await page.getByRole('button', { name: 'Add task template' }).click()
    await expect(page.getByLabel('Sequence', { exact: false })).toHaveValue('3')
    await page.getByLabel('Title', { exact: false }).fill('Send the welcome pack')
    await page.getByLabel('Task SLA').selectOption(SLA)
    await page.getByRole('form', { name: 'Add a task template' }).getByLabel('Reason for the change (required)').fill('Welcome packs are sent by the office')
    await page.getByRole('button', { name: 'Save task template' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'The task template was added.' })).toBeVisible()
    await expect(page.getByRole('row', { name: /Send the welcome pack/ })).toBeVisible()
    const post = fake.requests.find((item) => item.method === 'POST' && item.path === '/api/admin/task-templates')
    expect(post?.body).toMatchObject({ taskTemplateSetId: SET, sequence: 3, title: 'Send the welcome pack', slaRuleId: SLA, defaultPriority: 'Medium', isMandatory: false, reason: 'Welcome packs are sent by the office' })
  })

  test('TaskTemplates_LibraryChangeHistory_ListsTheChangesWithTheirReasons', async ({ page }) => {
    await page.goto('/admin/task-templates')
    await page.getByRole('button', { name: 'Show change history' }).click()

    const history = page.getByRole('region', { name: 'Change history of the task template library' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi .*Created New Business workflow/ })).toBeVisible()
  })

  test('TaskTemplates_EditSequenceTaken_ShowsTheApiRefusal', async ({ page }) => {
    await page.goto(`/admin/task-templates/${SET}`)
    await page.getByRole('button', { name: 'Edit Check the application' }).click()
    await page.getByLabel('Sequence', { exact: false }).fill('2')
    await page.getByRole('form', { name: 'Edit the task template' }).getByLabel('Reason for the change (required)').fill('Moved earlier')
    await page.getByRole('button', { name: 'Save task template' }).click()

    await expect(page.getByRole('alert').filter({ hasText: 'already has this sequence' })).toBeVisible()
  })

  test('ProviderConfiguration_ResolveThenEdit_ShowsTheConfigurationAndSavesTheChange', async ({ page }) => {
    await page.goto('/admin/provider-configurations')
    await expect(page.getByRole('row', { name: /NB-STD/ })).toBeVisible()

    const resolver = page.getByRole('form', { name: 'Resolve a configuration' })
    await resolver.getByLabel('Provider').fill('Exam')
    await resolver.getByRole('option', { name: 'Example Provider' }).click()
    await resolver.getByRole('button', { name: 'Show configuration' }).click()
    await expect(resolver.getByText('NB-STD', { exact: true })).toBeVisible()
    await expect(resolver.getByText('By hand')).toBeVisible()

    await resolver.getByLabel('Case type').selectOption('Quotes')
    await resolver.getByRole('button', { name: 'Show configuration' }).click()
    await expect(resolver.getByText('There is no active configuration')).toBeVisible()

    await page.getByRole('link', { name: 'NB-STD' }).click()
    await page.getByRole('textbox', { name: /^Capture screen code/ }).fill('NB-NEW')
    await page.getByLabel('Reason for the change (required)').fill('New screen version')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'The configuration was saved.' })).toBeVisible()
    const put = fake.requests.find((item) => item.method === 'PUT' && item.path === `/api/admin/provider-product-configurations/${CONFIG}`)
    expect(put?.body).toMatchObject({ captureScreenCode: 'NB-NEW', productProviderId: PROVIDER, taskTemplateSetId: SET, policyNumberRequiredRoutes: ['Hand'], version: 6, reason: 'New screen version' })
  })

  test('IFALink_kd22_ProviderConfiguration_AnEditedConfiguration_AsksBeforeLeaving_AndKeepsTheChangeWhenTheUserStays', async ({ page }) => {
    await page.goto('/admin/provider-configurations')
    await page.getByRole('link', { name: 'NB-STD' }).click()
    const code = page.getByRole('textbox', { name: /^Capture screen code/ })
    await code.fill('NB-NEW')

    const main = page.getByRole('navigation', { name: 'Main' })
    await main.getByRole('link', { name: 'Administration' }).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without saving?' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Stay on this page' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(code).toHaveValue('NB-NEW')

    await main.getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('dialog', { name: 'Leave without saving?' }).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(page).toHaveURL(/\/admin$/)
  })

  test('ValidationRules_AddFormatRule_ShowsTheParameterErrorThenSaves', async ({ page }) => {
    await page.goto('/admin/validation-rules')
    await expect(page.getByRole('row', { name: /surname/ })).toBeVisible()
    await page.getByRole('link', { name: 'Add rule' }).click()

    await page.getByLabel('Screen code', { exact: false }).fill('NB-STD')
    await page.getByLabel('Field code', { exact: false }).fill('policyReference')
    await page.getByLabel('Rule', { exact: true }).selectOption('Format')
    await page.getByLabel('Message', { exact: false }).fill('Policy reference is not valid.')
    await page.getByLabel('Format kind').selectOption('pattern')
    await page.getByLabel('Pattern', { exact: true }).fill('(')
    await page.getByLabel('Reason for the change (required)').fill('Provider policy reference format')
    await page.getByRole('button', { name: 'Add rule' }).click()
    // Listed in the summary, linking to the field, and shown beside the field.
    await expect(page.locator('.error-summary').getByRole('link', { name: 'Pattern is not a valid regular expression.' })).toBeVisible()
    await expect(page.locator('.form-field__error').filter({ hasText: 'Pattern is not a valid regular expression.' })).toBeVisible()

    await page.getByLabel('Pattern', { exact: true }).fill('[A-Z]{2}[0-9]{6}')
    await page.getByRole('button', { name: 'Add rule' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'policyReference: Format' })).toBeVisible()
    const posts = fake.requests.filter((item) => item.method === 'POST' && item.path === '/api/admin/validation-rules')
    expect(posts[1]?.body).toMatchObject({ ruleType: 'Format', parameters: { pattern: '[A-Z]{2}[0-9]{6}' }, severity: 'Blocking', requiresConfirmation: false, reason: 'Provider policy reference format' })
  })

  test('ValidationRules_ShowChangeHistory_NamesTheRuleByWhatTheChangeRecorded', async ({ page }) => {
    await page.goto('/admin/validation-rules')
    await page.getByRole('button', { name: 'Show change history' }).click()

    const history = page.getByRole('region', { name: 'Change history of the validation rules' })
    await expect(history.getByRole('row', { name: /Thandi Nkosi SV-STD reference: Mandatory Created Servicing needs a reference/ })).toBeVisible()
  })

  for (const theme of themes) {
    test(`LibraryScreens_${theme}_PagesHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      const paths = [
        '/admin',
        '/admin/task-templates',
        `/admin/task-templates/${SET}`,
        '/admin/provider-configurations',
        '/admin/provider-configurations/new',
        `/admin/provider-configurations/${CONFIG}`,
        '/admin/validation-rules',
        '/admin/validation-rules/new',
        `/admin/validation-rules/${RULE_2}`,
        '/admin/pdf-templates',
        `/admin/pdf-templates/${PDF}`,
      ]
      for (const path of paths) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
        expect(await violations(page), path).toEqual([])
      }
    })

    test(`LibraryScreens_${theme}_FormsAndDialogsHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto(`/admin/task-templates/${SET}`)
      await page.getByRole('button', { name: 'Add task template' }).click()
      await expect(page.getByRole('form', { name: 'Add a task template' })).toBeVisible()
      expect(await violations(page)).toEqual([])
      await page.getByRole('button', { name: 'Deactivate set' }).click()
      await expect(page.getByRole('dialog').getByLabel('Reason for the change (required)')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/task-templates')
      await page.getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the task template library' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/validation-rules')
      await page.getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('region', { name: 'Change history of the validation rules' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/pdf-templates')
      await page.getByRole('button', { name: 'Show change history' }).click()
      await expect(page.getByRole('row', { name: /Thandi Nkosi .*New application form/ })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto(`/admin/validation-rules/${RULE_2}`)
      await page.getByRole('button', { name: /^(Deactivate|Reactivate)$/ }).click()
      await expect(page.getByRole('dialog').getByLabel('Reason for the change (required)')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.goto('/admin/provider-configurations')
      const resolver = page.getByRole('form', { name: 'Resolve a configuration' })
      await resolver.getByRole('button', { name: 'Show configuration' }).click()
      await expect(resolver.getByText('Choose a provider first.')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})
