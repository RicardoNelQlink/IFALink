import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, openAt, unmountAll } from './fixtures'
import {
  PDF_CAPTURE_FIELDS,
  PDF_DETAIL,
  PDF_FAILED_DETAIL,
  PDF_HISTORY,
  PDF_PENDING_DETAIL,
  PDF_RULES,
  PDF_TEMPLATE,
  PDF_TEMPLATE_ID,
  PDF_TEST_EXTRACTED,
  PDF_TEST_ID,
  PDF_TEST_PENDING,
} from './pdfTemplateFixtures'
import PdfTemplateDetailView from './PdfTemplateDetailView.vue'

const PERMISSIONS = ['config.pdftemplate.manage', 'config.validation.manage']
const URL = `/admin/pdf-templates/${PDF_TEMPLATE_ID}`
const TEMPLATE_PATH = `/api/admin/pdf-templates/${PDF_TEMPLATE_ID}`

/** Only the intervals and the clock are faked, so promises and rendering still settle normally. */
async function tick(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

function base(path: string): unknown {
  if (path.startsWith('/api/admin/pdf-templates/history')) {
    return { items: [PDF_HISTORY], nextCursor: null }
  }
  if (path.endsWith('/capture-fields')) {
    return PDF_CAPTURE_FIELDS
  }
  if (path.startsWith('/api/admin/validation-rules')) {
    return PDF_RULES
  }
  return undefined
}

async function chooseSample(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper']): Promise<void> {
  const input = wrapper.get('input[type="file"]')
  const file = new File(['%PDF-1.7 sample'], 'sample.pdf', { type: 'application/pdf' })
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  await input.trigger('change')
  await wrapper.get('form[novalidate]:not([aria-label])').trigger('submit')
  await flushPromises()
}

describe('PDF template field discovery and test extraction', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  })
  afterEach(() => {
    unmountAll()
    vi.useRealTimers()
  })

  it('E06_R01_Detail_Pending_ShowsTheNoteAndPollsUntilDiscovered', async () => {
    let reads = 0
    const api = installFakeApi((path) => {
      if (path === TEMPLATE_PATH) {
        reads += 1
        return reads >= 3 ? PDF_DETAIL : PDF_PENDING_DETAIL
      }
      return base(path)
    })

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    expect(wrapper.text()).toContain('Reading the form')
    expect(wrapper.text()).not.toContain('PDF fields')

    await tick(3000)
    expect(wrapper.text()).toContain('Reading the form')
    await tick(3000)

    expect(wrapper.text()).not.toContain('Reading the form.')
    expect(wrapper.text()).toContain('Not mapped (ignored)')
    expect(wrapper.find('form[aria-label="Mapping designer"]').exists()).toBe(true)
    const readsAfter = api.get.mock.calls.filter(([path]) => path === TEMPLATE_PATH).length
    await tick(9000)
    expect(api.get.mock.calls.filter(([path]) => path === TEMPLATE_PATH).length).toBe(readsAfter)
  })

  it('E06_R01_Detail_Pending_StopsPollingWhenTheViewIsLeft', async () => {
    const api = installFakeApi((path) => (path === TEMPLATE_PATH ? PDF_PENDING_DETAIL : base(path)))
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    await tick(3000)
    const before = api.get.mock.calls.length

    wrapper.unmount()
    await tick(12000)

    expect(api.get.mock.calls.length).toBe(before)
  })

  it('E06_R01_Detail_Pending_GivesUpAfterAFewMinutes', async () => {
    const api = installFakeApi((path) => (path === TEMPLATE_PATH ? PDF_PENDING_DETAIL : base(path)))
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await tick(5 * 60 * 1000 + 6000)

    expect(wrapper.text()).toContain('still being read')
    const before = api.get.mock.calls.length
    await tick(9000)
    expect(api.get.mock.calls.length).toBe(before)
  })

  it('E06_R01_Detail_Failed_ShowsTheMessage', async () => {
    installFakeApi((path) => (path === TEMPLATE_PATH ? PDF_FAILED_DETAIL : base(path)))

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('The PDF has no fillable form fields.')
    expect(wrapper.find('form[aria-label="Mapping designer"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Test with a sample')
  })

  it('E06_R02_Designer_Pending_IsDisabledWithAnExplanation', async () => {
    const api = installFakeApi((path) => (path === TEMPLATE_PATH ? PDF_PENDING_DETAIL : base(path)))

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('The mapping designer is disabled until the form fields have been read')
    expect(wrapper.find('form[aria-label="Mapping designer"]').exists()).toBe(false)
    expect(api.get.mock.calls.some(([path]) => path.endsWith('/capture-fields'))).toBe(false)
  })

  it('E06_R02_Designer_FieldsPending409_ShowsTheMessage', async () => {
    installFakeApi((path, body) => {
      if (path.endsWith('/mappings') && body !== undefined) {
        throw problem(409, 'pdf-template.fields-pending', 'Fields pending.')
      }
      return base(path) ?? PDF_DETAIL
    })
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await wrapper.get('form[aria-label="Mapping designer"] textarea').setValue('Reason')
    await wrapper.get('form[aria-label="Mapping designer"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('The form fields are still being read from the PDF.')
  })

  it('E06_R05_Test_Upload_PollsToExtractedAndShowsEachFieldStatus', async () => {
    let reads = 0
    const api = installFakeApi((path, body) => {
      if (path === `${TEMPLATE_PATH}/test` && body !== undefined) {
        return PDF_TEST_PENDING
      }
      if (path === `${TEMPLATE_PATH}/tests/${PDF_TEST_ID}`) {
        reads += 1
        return reads >= 2 ? PDF_TEST_EXTRACTED : PDF_TEST_PENDING
      }
      return base(path) ?? PDF_DETAIL
    })
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    expect(wrapper.text()).toContain('No sample has been tested yet.')

    await chooseSample(wrapper)
    expect(api.postForm).toHaveBeenCalledTimes(1)
    expect((api.postForm.mock.calls[0]?.[1] as FormData).get('file')).toBeInstanceOf(File)
    expect(wrapper.text()).toContain('Reading the sample.')
    await tick(2000)
    await tick(2000)

    const text = wrapper.text()
    expect(text).toContain('The sample was read.')
    expect(text).toContain('Example')
    expect(text).toContain('Extracted')
    expect(text).toContain('Not found: The field is empty in the sample.')
    expect(text).toContain('Invalid: Not a valid identity number.')
    const readsAfter = reads
    await tick(8000)
    expect(reads).toBe(readsAfter)
  })

  it('E06_R05_Test_TemplateNotMatched_ShowsTheMessage', async () => {
    installFakeApi((path, body) => {
      if (path === `${TEMPLATE_PATH}/test` && body !== undefined) {
        return { ...PDF_TEST_PENDING, status: 'TemplateNotMatched', message: 'The sample is a different form.' }
      }
      return base(path) ?? PDF_DETAIL
    })
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await chooseSample(wrapper)

    expect(wrapper.text()).toContain('The sample does not match this template.')
    expect(wrapper.text()).toContain('The sample is a different form.')
  })

  it('E06_R05_Test_Refused_ShowsTheErrorAndKeepsTheSectionUsable', async () => {
    installFakeApi((path, body) => {
      if (path === `${TEMPLATE_PATH}/test` && body !== undefined) {
        throw problem(409, 'pdf-template.fields-pending', 'Fields pending.')
      }
      return base(path) ?? PDF_DETAIL
    })
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await chooseSample(wrapper)

    expect(wrapper.text()).toContain('The form fields are still being read from the PDF.')
    expect(buttonNamed(wrapper, 'Try again')).toBeDefined()
  })

  it('E06_R05_Test_StopsPollingWhenTheViewIsLeft', async () => {
    const api = installFakeApi((path, body) => {
      if (path === `${TEMPLATE_PATH}/test` && body !== undefined) {
        return PDF_TEST_PENDING
      }
      if (path === `${TEMPLATE_PATH}/tests/${PDF_TEST_ID}`) {
        return PDF_TEST_PENDING
      }
      return base(path) ?? PDF_DETAIL
    })
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    await chooseSample(wrapper)
    await tick(2000)
    const before = api.get.mock.calls.length

    wrapper.unmount()
    await tick(10000)

    expect(api.get.mock.calls.length).toBe(before)
  })

  it('E06_R05_Test_InactiveTemplate_OffersNoTest', async () => {
    installFakeApi((path) => base(path) ?? { ...PDF_DETAIL, template: { ...PDF_TEMPLATE, isActive: false } })

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).not.toContain('Test with a sample')
  })
})
