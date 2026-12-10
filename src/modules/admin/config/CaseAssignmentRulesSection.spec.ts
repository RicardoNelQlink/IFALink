import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { createAppRouter } from '../../../router'
import { installFakeApi, problem } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import CaseAssignmentRulesSection from './CaseAssignmentRulesSection.vue'
import { CASE_ASSIGNMENT_RULES, giveDialogReason, HISTORY_ENTRY, unmountAll } from './fixtures'

const ROUTE = '/api/admin/case-assignment-rules'

async function open() {
  seedSession(sampleMe({ permissions: ['admin.roles', 'audit.view'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push('/admin/role-permissions')
  const wrapper = mount(CaseAssignmentRulesSection, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

function serve(onPut?: (body: unknown) => unknown) {
  return installFakeApi((path, body) => {
    if (path === ROUTE) {
      return body === undefined ? { items: CASE_ASSIGNMENT_RULES } : onPut?.(body)
    }
    if (path.startsWith(`${ROUTE}/history`)) {
      return { items: [{ ...HISTORY_ENTRY, entityType: 'CaseAssignmentRule', entityId: CASE_ASSIGNMENT_RULES[2]?.id ?? null, reason: 'Team leads take overflow' }], nextCursor: null }
    }
    throw problem(404, 'not-found', 'Not found.')
  })
}

function box(wrapper: Awaited<ReturnType<typeof open>>, label: string) {
  return wrapper.get(`input[aria-label="${label}"]`)
}

function confirmSave(): void {
  ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save assignment rules' && item.closest('dialog') !== null)?.click()
}

describe('CaseAssignmentRulesSection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('CaseAssignmentRules_Loading_ShowsTheLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    seedSession(sampleMe({ permissions: ['admin.roles'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/role-permissions')
    const wrapper = mount(CaseAssignmentRulesSection, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()

    expect(wrapper.find('[aria-busy="true"], [role="status"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('CaseAssignmentRules_Loaded_ShowsEachAssigningRoleWithTheRolesItAssignsToTicked', async () => {
    serve()
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('Case assignment')
    expect(wrapper.findAll('tbody th[scope="row"]').map((cell) => cell.text())).toEqual(['System Administrator', 'Executive Assistant', 'Operational Manager', 'Operational Administrator'])
    expect((box(wrapper, 'Operational Manager may assign to Operational Administrator').element as HTMLInputElement).checked).toBe(true)
    expect((box(wrapper, 'Operational Manager may assign to Executive Assistant').element as HTMLInputElement).checked).toBe(false)
    expect((box(wrapper, 'System Administrator may assign to Operational Manager').element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.text()).toContain('Be assigned cases')
    expect(wrapper.find('button[disabled]').text()).toBe('Save assignment rules')
  })

  it('CaseAssignmentRules_NoRules_ShowsTheEmptyState', async () => {
    installFakeApi((path) => (path === ROUTE ? { items: [] } : { items: [], nextCursor: null }))
    const wrapper = await open()

    expect(wrapper.text()).toContain('This tenant has no case assignment rules yet.')
  })

  it('CaseAssignmentRules_LoadFails_ShowsTheErrorWithCorrelationAndRetry', async () => {
    let calls = 0
    installFakeApi((path) => {
      if (path === ROUTE) {
        calls += 1
        if (calls === 1) {
          throw problem(500, 'server.error', 'The case assignment rules could not be read.')
        }
        return { items: CASE_ASSIGNMENT_RULES }
      }
      return { items: [], nextCursor: null }
    })
    const wrapper = await open()

    expect(wrapper.text()).toContain('The case assignment rules could not be read.')
    expect(wrapper.text()).toContain('corr-0001')
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody th[scope="row"]')).toHaveLength(4)
  })

  it('CaseAssignmentRules_Ticked_MarksTheRuleUnsaved_AndUntickingRestoresIt', async () => {
    serve()
    const wrapper = await open()
    const target = box(wrapper, 'Operational Manager may assign to Executive Assistant')

    await target.setValue(true)
    expect(target.element.closest('tr')?.classList.contains('rule__row--changed')).toBe(true)
    expect(hasUnsavedChanges()).toBe(true)
    await target.setValue(false)

    expect(target.element.closest('tr')?.classList.contains('rule__row--changed')).toBe(false)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('CaseAssignmentRules_SaveAfterConfirming_SendsOnlyTheChangedRuleInLandingOrderWithTheReason', async () => {
    const api = serve((body) => ({
      items: CASE_ASSIGNMENT_RULES.map((rule) => (rule.assigningRole === 'OperationalManager' ? { ...rule, assignableRoles: ['ExecutiveAssistant', 'OperationalAdministrator'], version: 8 } : rule)),
      received: body,
    }))
    const wrapper = await open()

    await box(wrapper, 'Operational Manager may assign to Executive Assistant').setValue(true)
    await wrapper.findAll('button').find((item) => item.text() === 'Save assignment rules')?.trigger('click')
    expect(document.body.textContent).toContain('1 rule changes, all or none.')
    await giveDialogReason('  Team leads take overflow  ')
    confirmSave()
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(ROUTE, {
      changes: [{ assigningRole: 'OperationalManager', assignableRoles: ['ExecutiveAssistant', 'OperationalAdministrator'], version: 7 }],
      reason: 'Team leads take overflow',
    })
    expect(wrapper.text()).toContain('The case assignment rules were saved.')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('CaseAssignmentRules_StaleSave_OffersToReloadTheLatest', async () => {
    const api = serve(() => {
      throw problem(409, 'concurrency.stale', 'The case assignment rules were changed since they were read.')
    })
    const wrapper = await open()

    await box(wrapper, 'Operational Administrator may assign to Operational Administrator').setValue(true)
    await wrapper.findAll('button').find((item) => item.text() === 'Save assignment rules')?.trigger('click')
    await giveDialogReason('Peers share work')
    confirmSave()
    await flushPromises()

    expect(document.querySelector('dialog')).toBeNull()
    expect(wrapper.text()).toContain('changed')
    const reload = wrapper.findAll('button').find((item) => item.text().toLowerCase().includes('reload'))
    expect(reload).toBeDefined()
    await reload?.trigger('click')
    await flushPromises()
    expect(api.get.mock.calls.filter(([path]) => path === ROUTE)).toHaveLength(2)
  })

  it('CaseAssignmentRules_SaveByANonSystemAdministrator_ShowsTheRefusalAndKeepsTheDraft', async () => {
    serve(() => {
      throw problem(403, 'rolepermission.system-administrator-only', 'Only a System Administrator may change the case assignment rules.')
    })
    const wrapper = await open()

    await box(wrapper, 'Operational Manager may assign to Executive Assistant').setValue(true)
    await wrapper.findAll('button').find((item) => item.text() === 'Save assignment rules')?.trigger('click')
    await giveDialogReason('Team leads take overflow')
    confirmSave()
    await flushPromises()

    expect(wrapper.text()).toContain('Only a System Administrator may change the case assignment rules.')
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('CaseAssignmentRules_ShowChangeHistory_NamesTheAssigningRole', async () => {
    const api = serve()
    const wrapper = await open()
    const section = wrapper.findAll('section').find((item) => item.find('h2').text() === 'Case assignment change history')

    await section?.findAll('button').find((item) => item.text() === 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain(`${ROUTE}/history?limit=50`)
    const table = wrapper.get('[role="region"][aria-label="Change history of the case assignment rules"]')
    expect(table.text()).toContain('Team leads take overflow')
    expect(table.text()).toContain('Operational Manager')
  })
})
