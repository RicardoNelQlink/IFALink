import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, giveDialogReason, openAt, PROVIDER_ID, SERVICING_SET, SET_ID, SLA_AD_HOC, SLA_CASE, SLA_CASE_ID, SLA_ID, SLA_RULE, TEMPLATE, TEMPLATE_ID, TEMPLATE_TWO, unmountAll } from './fixtures'
import TaskTemplateSetDetailView from './TaskTemplateSetDetailView.vue'
import type { TaskTemplateSet } from './taskTemplates'

const PERMISSIONS = ['config.tasklibrary.manage']
const URL = `/admin/task-templates/${SET_ID}`

function handler(set: TaskTemplateSet, extra?: (path: string, body?: unknown) => unknown) {
  return (path: string, body?: unknown): unknown => {
    const custom = extra?.(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path.startsWith('/api/lookups/providers')) {
      return { items: [{ id: PROVIDER_ID, code: 'PRV1', name: 'Example Provider' }], nextCursor: null }
    }
    if (path.startsWith('/api/admin/sla-rules')) {
      return { items: [SLA_AD_HOC, SLA_RULE, SLA_CASE] }
    }
    if (path.startsWith('/api/admin/task-templates?')) {
      return { items: [TEMPLATE, TEMPLATE_TWO], nextCursor: null }
    }
    return set
  }
}

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

/** The reason field of one form: the set's form and a template's form each have their own. */
function reasonIn(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], form: string) {
  const scope = wrapper.get(`form[aria-label="${form}"]`)
  const found = scope.findAll('label').find((item) => item.text().startsWith('Reason for the change'))
  return scope.get(`#${found?.attributes('for') ?? 'missing'}`)
}

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === label)
}

describe('TaskTemplateSetDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('SetDetail_Loaded_ShowsTheSetAndItsTemplatesInOrder', async () => {
    const api = installFakeApi(handler({ id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: PROVIDER_ID, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }))

    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    expect(wrapper.get('h1').text()).toBe('New Business')
    expect(wrapper.text()).toContain('New Business · Example Provider')
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Check the application')
    expect(rows[0]).toContain('Mandatory')
    expect(rows[1]).toContain('Optional')
    expect(rows[1]).toContain('Inactive')
    expect(api.get.mock.calls.some(([path]) => path.includes(`taskTemplateSetId=${SET_ID}`))).toBe(true)
  })

  it('SetDetail_NotFound_ShowsTheError', async () => {
    installFakeApi(() => {
      throw problem(404, 'task-template-set.not-found', 'The task template set was not found.')
    })

    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('This template set does not exist.')
  })

  it('SetDetail_Save_PutsTheNameWithTheFixedCaseTypeAndProvider', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: PROVIDER_ID, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    const api = installFakeApi(handler(set, (path, body) => (path === `/api/admin/task-template-sets/${SET_ID}` && body !== undefined ? { ...set, name: 'Renamed', version: 4 } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await field(wrapper, /^Name/).setValue('Renamed')
    await reasonIn(wrapper, 'Edit the template set').setValue('Clearer name')
    await wrapper.get('form[aria-label="Edit the template set"]').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/task-template-sets/${SET_ID}`, {
      name: 'Renamed',
      caseType: 'NewBusiness',
      productProviderId: PROVIDER_ID,
      caseSlaRuleId: null,
      servicingTypeId: null,
      version: 3,
      reason: 'Clearer name',
    })
    expect(wrapper.text()).toContain('The template set was saved.')
  })

  it('IFALink_kd22_SetDetail_UnsavedChange_IsReportedUntilRevertedOrSaved', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: PROVIDER_ID, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    installFakeApi(handler(set, (path, body) => (path === `/api/admin/task-template-sets/${SET_ID}` && body !== undefined ? { ...set, name: 'Renamed', version: 4 } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /^Name/).setValue('Renamed')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /^Name/).setValue('New Business')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /^Name/).setValue('Renamed')
    await reasonIn(wrapper, 'Edit the template set').setValue('Clearer name')
    await wrapper.get('form[aria-label="Edit the template set"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('SetDetail_ServicingSet_OffersTheCaseSlaAndThePauseOption', async () => {
    installFakeApi(handler({ ...SERVICING_SET, id: SET_ID }))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    expect(wrapper.text()).toContain('Case SLA')
    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect(wrapper.text()).toContain('Pauses the case SLA')
  })

  it('SetDetail_ServicingSet_TheCaseSlaOffersCaseRulesOnly_AndATemplateOffersTaskTemplateRulesOnly', async () => {
    installFakeApi(handler({ ...SERVICING_SET, id: SET_ID }))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    const values = (label: RegExp) => field(wrapper, label).findAll('option').map((option) => option.attributes('value'))
    expect(values(/^Case SLA/)).toEqual(['', SLA_CASE_ID])
    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect(values(/Task SLA/)).toEqual(['', SLA_ID])
  })

  it('SetDetail_ServicingSet_SendsTheDocumentsCheckFlag', async () => {
    const api = installFakeApi(handler({ ...SERVICING_SET, id: SET_ID }, (path, body) => (path === '/api/admin/task-templates' && body !== undefined ? { ...TEMPLATE, id: 'x' } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect(wrapper.text()).toContain('Documents check (Yes/No on completion)')
    await field(wrapper, /^Title/).setValue('Are all required documents correct and complete?')
    await field(wrapper, /^Documents check/).setValue(true)
    await wrapper.get('form[aria-label="Add a task template"]').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/task-templates', expect.objectContaining({ isDocumentsCheck: true, pausesCaseSla: false }))
  })

  it('SetDetail_NewBusinessSet_OffersNoDocumentsCheckAndNeverSendsIt', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    const api = installFakeApi(handler(set, (path, body) => (path === '/api/admin/task-templates' && body !== undefined ? { ...TEMPLATE, id: 'x' } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect(wrapper.text()).not.toContain('Documents check (Yes/No on completion)')
    await field(wrapper, /^Title/).setValue('Check')
    await wrapper.get('form[aria-label="Add a task template"]').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/task-templates', expect.objectContaining({ isDocumentsCheck: false }))
  })

  it('SetDetail_DocumentsCheckTaken_ShowsTheApiMessageOnTheCheckbox', async () => {
    installFakeApi(
      handler({ ...SERVICING_SET, id: SET_ID }, (path, body) => {
        if (path === `/api/admin/task-templates/${TEMPLATE_ID}` && body !== undefined) {
          throw problem(400, 'validation.failed', 'The request is not valid.', { isDocumentsCheck: ['Another active template of the set is already the documents check.'] })
        }
        return undefined
      }),
    )
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit Check the application')?.trigger('click')
    await field(wrapper, /^Documents check/).setValue(true)
    await wrapper.get('form[aria-label="Edit the task template"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Another active template of the set is already the documents check.')
  })

  it('SetDetail_DocumentsCheckTemplate_IsMarkedInTheList', async () => {
    installFakeApi(
      handler({ ...SERVICING_SET, id: SET_ID }, (path) => (path.startsWith('/api/admin/task-templates?') ? { items: [{ ...TEMPLATE, isDocumentsCheck: true }], nextCursor: null } : undefined)),
    )
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    expect(wrapper.get('tbody').text()).toContain('Documents check (Yes/No)')
  })

  it('SetDetail_DeactivateInUse_ShowsTheRefusalInTheDialog', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    installFakeApi(
      handler(set, (path, body) => {
        if (path.endsWith('/deactivate') && body !== undefined) {
          throw problem(409, 'task-template-set.in-use', 'An active provider configuration uses this set. Change the configuration first.')
        }
        return undefined
      }),
    )
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Deactivate set')?.trigger('click')
    await giveDialogReason('Replaced by the provider set')
    dialogButton('Deactivate')?.click()
    await flushPromises()

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('uses this set')
  })

  it('SetDetail_AddTemplate_PostsTheNextSequenceAndFields', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    const api = installFakeApi(handler(set, (path, body) => (path === '/api/admin/task-templates' && body !== undefined ? { ...TEMPLATE, id: 'x' } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect((field(wrapper, /^Sequence/).element as HTMLInputElement).value).toBe('3')
    await field(wrapper, /^Title/).setValue(' Send the welcome pack ')
    await field(wrapper, /Task SLA/).setValue(SLA_ID)
    await field(wrapper, /Default priority/).setValue('High')
    await reasonIn(wrapper, 'Add a task template').setValue(' Welcome packs are sent by the office ')
    await wrapper.get('form[aria-label="Add a task template"]').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/task-templates', {
      taskTemplateSetId: SET_ID,
      sequence: 3,
      title: 'Send the welcome pack',
      description: null,
      slaRuleId: SLA_ID,
      defaultPriority: 'High',
      isMandatory: false,
      pausesCaseSla: false,
      isDocumentsCheck: false,
      reason: 'Welcome packs are sent by the office',
    })
    expect(wrapper.text()).toContain('The task template was added.')
  })

  it('IFALink_kd22_SetDetail_TemplateForm_IsUnsavedOnlyAfterAChange_AndCleanOnceCancelledOrSaved', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    installFakeApi(handler(set, (path, body) => (path === '/api/admin/task-templates' && body !== undefined ? { ...TEMPLATE, id: 'x' } : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /^Title/).setValue('Send the welcome pack')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /^Title/).setValue('')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /^Title/).setValue('Send the welcome pack')
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Add task template')?.trigger('click')
    await field(wrapper, /^Title/).setValue('Send the welcome pack')
    await reasonIn(wrapper, 'Add a task template').setValue('Welcome packs are sent by the office')
    await wrapper.get('form[aria-label="Add a task template"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('SetDetail_EditTemplateSequenceTaken_ShowsTheApiRefusal', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    installFakeApi(
      handler(set, (path, body) => {
        if (path === `/api/admin/task-templates/${TEMPLATE_ID}` && body !== undefined) {
          throw problem(409, 'task-template.sequence-exists', 'Another active template of the set already has this sequence.')
        }
        return undefined
      }),
    )
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit Check the application')?.trigger('click')
    await field(wrapper, /^Sequence/).setValue('2')
    await wrapper.get('form[aria-label="Edit the task template"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Another active template of the set already has this sequence.')
  })

  it('SetDetail_ReactivateTemplate_PostsTheVerbAndReloads', async () => {
    const set: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: null, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
    const api = installFakeApi(handler(set, (path, body) => (path.endsWith('/reactivate') && body !== undefined ? TEMPLATE_TWO : undefined)))
    const { wrapper } = await openAt(TaskTemplateSetDetailView, URL, PERMISSIONS)

    await buttonNamed(wrapper, 'Reactivate Request missing details')?.trigger('click')
    await giveDialogReason('Needed again')
    dialogButton('Reactivate')?.click()
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/admin\/task-templates\/.+\/reactivate$/), { reason: 'Needed again' })
    expect(wrapper.text()).toContain('The task template was reactivated.')
  })
})
