import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, giveDialogReason, HISTORY_ENTRY, openAt, SLA_AD_HOC, SLA_CASE, SLA_ID, SLA_RULE, unmountAll } from './fixtures'
import SlaRulesView from './SlaRulesView.vue'

const PERMISSIONS = ['config.sla.manage']

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === label)
}

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

describe('SlaRulesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('SlaRules_Loaded_ShowsRulesWithTheAdHocDefaultWithoutADeactivateButton', async () => {
    installFakeApi(() => ({ items: [SLA_AD_HOC, SLA_RULE] }))

    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Ad hoc tasks (default)')
    expect(wrapper.findAll('tbody tr')[0]?.get('td .status-pill').text()).toBe('Ad hoc default')
    expect(wrapper.findAll('tbody tr')[1]?.find('td .sla-default').exists()).toBe(false)
    expect(rows[1]).toContain('Task Template')
    expect(buttonNamed(wrapper, 'Deactivate Ad hoc default')).toBeUndefined()
    expect(buttonNamed(wrapper, 'Deactivate Standard')).toBeDefined()
  })

  it('SlaRules_EditTheAdHocDefault_SaysWhatItAppliesTo', async () => {
    installFakeApi(() => ({ items: [SLA_AD_HOC, SLA_RULE] }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, `Edit ${SLA_AD_HOC.name}`)?.trigger('click')

    expect(wrapper.text()).toContain('This rule is the ad hoc default (E02-R13)')
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    await buttonNamed(wrapper, `Edit ${SLA_RULE.name}`)?.trigger('click')
    expect(wrapper.text()).not.toContain('This rule is the ad hoc default')
    expect(wrapper.text()).toContain('A change applies to new cases only')
  })

  it('SlaRules_ServicingAndQuotesCaseRules_ShowCase_AndTheCreateFormOffersTheClassification', async () => {
    installFakeApi(() => ({ items: [SLA_AD_HOC, SLA_CASE, SLA_RULE] }))

    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    const row = wrapper.findAll('tbody tr').map((item) => item.text()).find((text) => text.includes('Servicing case'))
    expect(row).toContain('Case')
    expect(row).not.toContain('Task Template')
    expect(buttonNamed(wrapper, 'Deactivate Servicing case')).toBeDefined()
    await buttonNamed(wrapper, 'Add SLA rule')?.trigger('click')
    expect(field(wrapper, /Applies to/).findAll('option').map((option) => option.text())).toEqual(['Task templates', 'Whole case (Servicing and Quotes sets)'])
  })

  it('IFALink_kd7_SlaRules_UnsavedChange_IsReportedUntilSavedOrDiscarded', async () => {
    installFakeApi((_path, body) => (body === undefined ? { items: [SLA_RULE] } : { ...SLA_RULE, businessDays: 4, version: 6 }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Edit Standard')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /Business days/).setValue('4')
    expect(hasUnsavedChanges()).toBe(true)
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Edit Standard')?.trigger('click')
    await field(wrapper, /Business days/).setValue('4')
    await field(wrapper, /^Reason for the change/).setValue('Provider asked for four days')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('SlaRules_Create_PostsNameAndDaysThenReloads', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? { items: [SLA_RULE] } : { ...SLA_RULE, id: 'x' }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Add SLA rule')?.trigger('click')
    await field(wrapper, /^Name/).setValue('  Urgent ')
    await field(wrapper, /Business days/).setValue('1')
    await field(wrapper, /^Reason for the change/).setValue(' For urgent servicing ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/sla-rules', { name: 'Urgent', businessDays: 1, appliesTo: 'TaskTemplate', reason: 'For urgent servicing' })
    expect(wrapper.text()).toContain('The SLA rule was added.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('SlaRules_CreateACaseRule_PostsTheCaseClassification_AndNoClassificationFieldOnEdit', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? { items: [SLA_CASE] } : { ...SLA_CASE, id: 'y' }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Add SLA rule')?.trigger('click')
    await field(wrapper, /^Name/).setValue('Claims case')
    await field(wrapper, /Business days/).setValue('4')
    await field(wrapper, /Applies to/).setValue('Case')
    await field(wrapper, /^Reason for the change/).setValue('Claims turnaround')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/sla-rules', { name: 'Claims case', businessDays: 4, appliesTo: 'Case', reason: 'Claims turnaround' })
    await buttonNamed(wrapper, 'Edit Servicing case')?.trigger('click')
    expect(wrapper.get('form').findAll('label').some((label) => /applies to/i.test(label.text()))).toBe(false)
  })

  it('SlaRules_CreateWithFieldErrors_KeepsTheFormAndShowsThem', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return { items: [] }
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { name: ['Name is required.'], businessDays: ['Business days must be a whole number.'] })
    })
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Add SLA rule')?.trigger('click')
    await field(wrapper, /Business days/).setValue('abc')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Name is required.')
    expect(wrapper.text()).toContain('Business days must be a whole number.')
  })

  it('SlaRules_Edit_PutsTheVersionAndKeepsTheStatus', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? { items: [SLA_RULE] } : { ...SLA_RULE, businessDays: 4, version: 6 }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Edit Standard')?.trigger('click')
    await field(wrapper, /Business days/).setValue('4')
    await field(wrapper, /^Reason for the change/).setValue('Provider asked for four days')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/sla-rules/${SLA_ID}`, { version: 5, name: 'Standard', businessDays: 4, isActive: true, reason: 'Provider asked for four days' })
  })

  it('SlaRules_DeactivateRuleInUse_ShowsTheApiRefusalInsideTheDialog', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return { items: [SLA_RULE] }
      }
      throw problem(409, 'sla.in-use', 'An active task template or template set uses this rule; change or deactivate those first.')
    })
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Deactivate Standard')?.trigger('click')
    await giveDialogReason('No longer used')
    dialogButton('Deactivate')?.click()
    await flushPromises()

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('uses this rule')
  })

  it('SlaRules_DeactivateConfirmed_SendsIsActiveFalseAndCloses', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? { items: [SLA_RULE] } : { ...SLA_RULE, isActive: false }))
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Deactivate Standard')?.trigger('click')
    await giveDialogReason('No longer used')
    dialogButton('Deactivate')?.click()
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/sla-rules/${SLA_ID}`, { version: 5, name: 'Standard', businessDays: 3, isActive: false, reason: 'No longer used' })
    expect(document.querySelector('dialog')).toBeNull()
    expect(wrapper.text()).toContain('The SLA rule was deactivated.')
  })

  it('SlaRules_SaveWithoutAReason_ShowsTheApiFieldError', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return { items: [SLA_RULE] }
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
    })
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Edit Standard')?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(field(wrapper, /^Reason for the change/).attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('SlaRules_ShowChangeHistory_NamesTheRuleAndShowsTheReason', async () => {
    const api = installFakeApi((path) =>
      path.startsWith('/api/admin/sla-rules/history')
        ? { items: [{ ...HISTORY_ENTRY, entityType: 'SlaRule', entityId: SLA_ID, reason: 'Provider asked for four days' }], nextCursor: null }
        : { items: [SLA_RULE] },
    )
    const { wrapper } = await openAt(SlaRulesView, '/admin/sla-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/sla-rules/history?limit=50')
    const table = wrapper.get('[role="region"][aria-label="Change history of the SLA rules"]')
    expect(table.text()).toContain('Provider asked for four days')
    expect(table.text()).toContain('Standard')
    expect(table.text()).toContain('Nomsa Dlamini')
  })
})
