import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { networkRefusal, sentJson } from '../../../test/realApi'
import { buttonNamed, giveDialogReason, openAt, openAtThroughClient, RULE_TWO_ID, unmountAll } from './fixtures'
import { PDF_CAPTURE_FIELDS, PDF_DETAIL, PDF_HISTORY, PDF_RULES, PDF_TEMPLATE, PDF_TEMPLATE_ID } from './pdfTemplateFixtures'
import PdfTemplateDetailView from './PdfTemplateDetailView.vue'

const PERMISSIONS = ['config.pdftemplate.manage', 'config.validation.manage']
const URL = `/admin/pdf-templates/${PDF_TEMPLATE_ID}`
const INACTIVE = { ...PDF_DETAIL, template: { ...PDF_TEMPLATE, isActive: false } }

function handler(detail = PDF_DETAIL, extra?: (path: string, body?: unknown) => unknown) {
  return (path: string, body?: unknown): unknown => {
    const custom = extra?.(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path.startsWith('/api/admin/pdf-templates/history')) {
      return { items: [PDF_HISTORY], nextCursor: null }
    }
    if (path.endsWith('/capture-fields')) {
      return PDF_CAPTURE_FIELDS
    }
    if (path.startsWith('/api/admin/validation-rules')) {
      return PDF_RULES
    }
    return detail
  }
}

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === label)
}

function select(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: string) {
  return wrapper.get(`select[aria-label="${label}"]`)
}

describe('PdfTemplateDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('E06_R01_Detail_Loaded_ShowsSummaryFingerprintAndPdfFields', async () => {
    installFakeApi(handler())

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    const text = wrapper.text()
    expect(text).toContain('Version 2')
    expect(text).toContain('abcdef012345…')
    expect(text).not.toContain('abcdef0123456789abcdef0123456789…')
    expect(text).toContain('Mapped')
    expect(text).toContain('Not mapped (ignored)')
  })

  it('E06_R01_Detail_NotFound_ShowsTheNotFoundMessage', async () => {
    installFakeApi((path) => {
      if (path === `/api/admin/pdf-templates/${PDF_TEMPLATE_ID}`) {
        throw problem(404, 'pdf-template.not-found', 'Not found.')
      }
      return handler()(path)
    })

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('This PDF template does not exist.')
  })

  it('E06_R02_Designer_Loaded_ListsCaptureFieldsAndMarksUnmappedAsManual', async () => {
    installFakeApi(handler())

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect((select(wrapper, 'PDF field for Surname').element as HTMLSelectElement).value).toBe('Surname')
    expect(wrapper.text()).toContain('Manual')
    expect(wrapper.text()).toContain('1 of 2 capture fields will be captured manually.')
  })

  it('E06_R02_Designer_CaptureFieldsFail_ShowsTheErrorAndRetries', async () => {
    let fail = true
    installFakeApi(
      handler(PDF_DETAIL, (path) => {
        if (path.endsWith('/capture-fields') && fail) {
          throw problem(500, 'server.error', 'The capture fields could not be read.')
        }
        return undefined
      }),
    )
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('The capture fields could not be read.')
    fail = false
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.find('form[aria-label="Mapping designer"]').exists()).toBe(true)
  })

  it('E06_R02_Designer_Save_SendsEveryMappingTogetherWithTheReason', async () => {
    const api = installFakeApi(handler(PDF_DETAIL, (path, body) => (path.endsWith('/mappings') && body !== undefined ? PDF_DETAIL : undefined)))
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await select(wrapper, 'PDF field for Date of birth').setValue('BirthDate')
    await select(wrapper, 'Transform for Date of birth').setValue('Date')
    await select(wrapper, 'Validation rule for Surname').setValue(PDF_RULES.items[0]?.id ?? '')
    await wrapper.get('form[aria-label="Mapping designer"] textarea').setValue(' Align with the new form ')
    await wrapper.get('form[aria-label="Mapping designer"]').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/pdf-templates/${PDF_TEMPLATE_ID}/mappings`, {
      mappings: [
        { pdfFieldName: 'Surname', captureFieldCode: 'surname', transform: 'None', validationRuleId: PDF_RULES.items[0]?.id },
        { pdfFieldName: 'BirthDate', captureFieldCode: 'birthDate', transform: 'Date', validationRuleId: null },
      ],
      reason: 'Align with the new form',
    })
    expect(wrapper.text()).toContain('The mappings were saved.')
  })

  it('IFALink_kd22_Designer_UnsavedChange_IsReportedUntilRevertedOrSaved', async () => {
    installFakeApi(handler(PDF_DETAIL, (path, body) => (path.endsWith('/mappings') && body !== undefined ? PDF_DETAIL : undefined)))
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await select(wrapper, 'PDF field for Date of birth').setValue('BirthDate')
    expect(hasUnsavedChanges()).toBe(true)
    await select(wrapper, 'PDF field for Date of birth').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await select(wrapper, 'PDF field for Date of birth').setValue('BirthDate')
    await wrapper.get('form[aria-label="Mapping designer"] textarea').setValue('Align with the new form')
    await wrapper.get('form[aria-label="Mapping designer"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_Designer_OfAnInactiveTemplate_IsNeverUnsaved', async () => {
    installFakeApi(handler(INACTIVE))
    await openAt(PdfTemplateDetailView, URL, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E06_R02_Designer_OnlyRulesOfTheFieldAreOffered', async () => {
    installFakeApi(handler())
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await select(wrapper, 'PDF field for Date of birth').setValue('BirthDate')

    const birthRules = select(wrapper, 'Validation rule for Date of birth').findAll('option').map((option) => option.text())
    expect(birthRules).toEqual(['No validation rule'])
    const surnameRules = select(wrapper, 'Validation rule for Surname').findAll('option').map((option) => option.text())
    expect(surnameRules).toEqual(['No validation rule', 'Surname is required.'])
  })

  it('E06_R02_Designer_KeepsAnExistingRuleWhenRulesCannotBeRead', async () => {
    const mapped = { ...PDF_CAPTURE_FIELDS, items: PDF_CAPTURE_FIELDS.items.map((item) => (item.code === 'surname' ? { ...item, validationRuleId: RULE_TWO_ID } : item)) }
    const { wrapper, router, fetch } = await openAtThroughClient(PdfTemplateDetailView, URL, ['config.pdftemplate.manage'], (path, _method, body) => {
      if (path.startsWith('/api/admin/validation-rules')) {
        return networkRefusal('Refused.')
      }
      if (path.endsWith('/capture-fields')) {
        return mapped
      }
      return handler(PDF_DETAIL)(path, body)
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('The validation rules could not be read')
    })
    expect(router.currentRoute.value.name).not.toBe('not-permitted')
    expect(wrapper.text()).toContain('Version 2')
    await wrapper.get('form[aria-label="Mapping designer"] textarea').setValue('Reason')
    await wrapper.get('form[aria-label="Mapping designer"]').trigger('submit')
    await vi.waitFor(() => {
      expect(sentJson(fetch, 'PUT')).toBeDefined()
    })

    const sent = sentJson(fetch, 'PUT') as { mappings: { validationRuleId: string | null }[] }
    expect(sent.mappings[0]?.validationRuleId).toBe(RULE_TWO_ID)
  })

  it('E06_R02_Designer_Refused_ShowsTheMappingErrorsOnTheirRows', async () => {
    installFakeApi(
      handler(PDF_DETAIL, (path, body) => {
        if (path.endsWith('/mappings') && body !== undefined) {
          throw problem(400, 'validation.failed', 'The request is not valid.', {
            'mappings[0].pdfFieldName': ['The PDF field does not exist in the template.'],
            reason: ['A reason is required.'],
          })
        }
        return undefined
      }),
    )
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await wrapper.get('form[aria-label="Mapping designer"]').trigger('submit')
    await flushPromises()

    const surnameRow = wrapper.findAll('form[aria-label="Mapping designer"] tbody tr').find((row) => row.text().includes('Surname'))
    expect(surnameRow?.text()).toContain('The PDF field does not exist in the template.')
    expect(wrapper.get('form[aria-label="Mapping designer"]').text()).toContain('A reason is required.')
  })

  it('E06_R03_Detail_Inactive_DisablesTheDesignerAndOffersReactivation', async () => {
    installFakeApi(handler(INACTIVE))

    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('This template is inactive')
    expect(select(wrapper, 'PDF field for Surname').attributes('disabled')).toBeDefined()
    expect(buttonNamed(wrapper, 'Save mappings')?.attributes('disabled')).toBeDefined()
    expect(buttonNamed(wrapper, 'Reactivate template')).toBeDefined()
  })

  it('E06_R03_Deactivate_NeedsAReasonThenPostsIt', async () => {
    const api = installFakeApi(handler(PDF_DETAIL, (path, body) => (path.endsWith('/deactivate') && body !== undefined ? INACTIVE : undefined)))
    const { wrapper } = await openAt(PdfTemplateDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Deactivate template')?.trigger('click')
    expect(dialogButton('Deactivate')?.disabled).toBe(true)
    await giveDialogReason('Replaced by version 3')
    dialogButton('Deactivate')?.click()
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/pdf-templates/${PDF_TEMPLATE_ID}/deactivate`, { reason: 'Replaced by version 3' })
    expect(wrapper.text()).toContain('The template was deactivated.')
    expect(wrapper.text()).toContain('This template is inactive')
  })
})
