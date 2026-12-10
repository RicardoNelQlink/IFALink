import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, openAt, PROVIDER_ID, unmountAll } from './fixtures'
import { PDF_DETAIL, PDF_HISTORY, PDF_MEMBERSHIP, PDF_TEMPLATE, PDF_TEMPLATE_ID } from './pdfTemplateFixtures'
import PdfTemplatesView from './PdfTemplatesView.vue'
import { nextNavigation, preloadRoutes } from '../../../test/router'

const PERMISSIONS = ['config.pdftemplate.manage']

function answer(path: string, body?: unknown): unknown {
  if (path.startsWith('/api/lookups/providers')) {
    return { items: [{ id: PROVIDER_ID, code: 'PRV1', name: 'Example Provider' }], nextCursor: null }
  }
  if (path.startsWith('/api/lookups/products')) {
    return { items: [], nextCursor: null }
  }
  if (path.startsWith('/api/admin/pdf-templates/history')) {
    return { items: [PDF_HISTORY], nextCursor: null }
  }
  if (path.startsWith('/api/admin/pdf-templates') && body === undefined) {
    return { items: [PDF_TEMPLATE, PDF_MEMBERSHIP], nextCursor: null }
  }
  return PDF_DETAIL
}

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

async function chooseFile(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], file: File): Promise<void> {
  const input = field(wrapper, /^PDF file/)
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
}

const PDF = new File(['%PDF-1.7'], 'application.pdf', { type: 'application/pdf' })

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/admin/pdf-templates/${PDF_TEMPLATE_ID}`))

describe('PdfTemplatesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('E06_R01_Templates_Loaded_ShowsCaseTypeProviderVersionAndMappedFields', async () => {
    installFakeApi(answer)

    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Example application form')
    expect(rows[0]).toContain('Example Provider')
    expect(rows[0]).toContain('Version 2')
    expect(rows[0]).toContain('1 of 3')
    expect(rows[1]).toContain('Not applicable')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/pdf-templates/${PDF_TEMPLATE_ID}`)
  })

  it('E06_R01_Templates_None_ShowsTheEmptyState', async () => {
    installFakeApi((path) => (path.startsWith('/api/admin/pdf-templates?') ? { items: [], nextCursor: null } : answer(path)))

    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no PDF templates yet.')
  })

  it('E06_R01_Templates_LoadFails_ShowsTheErrorAndRetries', async () => {
    let fail = true
    installFakeApi((path) => {
      if (path.startsWith('/api/admin/pdf-templates?') && fail) {
        throw problem(500, 'server.error', 'The list could not be read.')
      }
      return answer(path)
    })
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('The list could not be read.')
    fail = false
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('E06_R03_Templates_FilterByStatusCaseTypeAndProvider_SendsThemToTheApi', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await wrapper.get('#filter-bar-status').setValue('Inactive')
    await flushPromises()
    await wrapper.get('#filter-bar-caseType').setValue('Increase')
    await flushPromises()
    await wrapper.get('#filter-bar-provider').setValue(PROVIDER_ID)
    await flushPromises()

    const last = api.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/admin/pdf-templates?')).at(-1) ?? ''
    expect(last).toContain('isActive=false')
    expect(last).toContain('caseType=Increase')
    expect(last).toContain(`productProviderId=${PROVIDER_ID}`)
  })

  it('E06_R01_Register_SendsMultipartWithEveryFieldThenOpensTheTemplate', async () => {
    const api = installFakeApi(answer)
    const { wrapper, router } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await chooseFile(wrapper, PDF)
    await field(wrapper, /^Name/).setValue(' Example application form ')
    await field(wrapper, /Case type/).setValue('Increase')
    const providerBox = wrapper.get('form[aria-label="Register a PDF template"] input[role="combobox"]')
    await providerBox.trigger('focus')
    await flushPromises()
    await wrapper.get('form[aria-label="Register a PDF template"] [role="option"]').trigger('click')
    await flushPromises()
    await field(wrapper, /Form code field/).setValue('FormCode')
    await field(wrapper, /^Reason for the change/).setValue('The provider issued a new form')
    const navigated = nextNavigation(router)
    await wrapper.get('form[aria-label="Register a PDF template"]').trigger('submit')
    await flushPromises()

    expect(api.postForm).toHaveBeenCalledTimes(1)
    const [path, form] = api.postForm.mock.calls[0] ?? ['', new FormData()]
    expect(path).toBe('/api/admin/pdf-templates')
    expect((form.get('file') as File).name).toBe('application.pdf')
    expect(form.get('name')).toBe('Example application form')
    expect(form.get('caseType')).toBe('Increase')
    expect(form.get('productProviderId')).toBe(PROVIDER_ID)
    expect(form.get('formCodeField')).toBe('FormCode')
    expect(form.get('reason')).toBe('The provider issued a new form')
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/pdf-templates/${PDF_TEMPLATE_ID}`)
  })

  it('IFALink_kd22_Register_UnsavedChange_IsReportedUntilCancelledOrRegistered', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /^Name/).setValue('Example application form')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /^Name/).setValue('')
    expect(hasUnsavedChanges()).toBe(false)
    await chooseFile(wrapper, PDF)
    expect(hasUnsavedChanges()).toBe(true)
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await chooseFile(wrapper, PDF)
    await field(wrapper, /^Name/).setValue('Example application form')
    await field(wrapper, /^Reason for the change/).setValue('The provider issued a new form')
    await wrapper.get('form[aria-label="Register a PDF template"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E06_R04_Register_NotAFillableForm_ShowsTheFieldErrorAndKeepsTheForm', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { file: ['The PDF has no fillable form fields.'], reason: ['A reason is required.'] })
      }
      return answer(path)
    })
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await chooseFile(wrapper, PDF)
    await wrapper.get('form[aria-label="Register a PDF template"]').trigger('submit')
    await flushPromises()

    const text = wrapper.get('form[aria-label="Register a PDF template"]').text()
    expect(text).toContain('The PDF has no fillable form fields.')
    expect(text).toContain('A reason is required.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-file"]').text()).toBe('The PDF has no fillable form fields.')
    const reason = wrapper.get('[data-field="reason"]').attributes('id') ?? 'missing'
    expect(summary.get(`a[href="#${reason}"]`).text()).toBe('A reason is required.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E06_R01_Register_FileTooLarge_ShowsTheSizeMessage', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(413, 'document.too-large', 'Payload too large.')
      }
      return answer(path)
    })
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await chooseFile(wrapper, PDF)
    await wrapper.get('form[aria-label="Register a PDF template"]').trigger('submit')
    await flushPromises()

    expect(wrapper.get('form [role="alert"]').text()).toContain('larger than 25 MB')
  })

  it('E06_R01_Register_FileOverTheLimit_IsRefusedBeforeSending', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 })

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await chooseFile(wrapper, big)

    expect(wrapper.get('form').text()).toContain('larger than 25 MB')
  })

  it('E06_R01_Register_Membership_HidesProviderAndProductAndSendsNone', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Register template')?.trigger('click')
    await field(wrapper, /Case type/).setValue('Membership')
    await flushPromises()

    const labels = wrapper.findAll('form[aria-label="Register a PDF template"] label').map((item) => item.text())
    expect(labels.some((label) => /^Provider/.test(label))).toBe(false)
    expect(labels.some((label) => /^Product/.test(label))).toBe(false)
    await chooseFile(wrapper, PDF)
    await field(wrapper, /^Name/).setValue('Membership form')
    await field(wrapper, /^Reason for the change/).setValue('The form changed')
    await wrapper.get('form[aria-label="Register a PDF template"]').trigger('submit')
    await flushPromises()
    const form = api.postForm.mock.calls[0]?.[1]
    expect(form?.has('productProviderId')).toBe(false)
    expect(form?.has('productId')).toBe(false)
  })

  it('E06_R03_History_Opened_ListsTheChangeWithItsReason', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(PdfTemplatesView, '/admin/pdf-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('New application form')
  })
})
