import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { caseView, DETAIL_CASE_ID, installDetailApi, taskView, TASK_ONE } from './detailFixtures'
import CaseDetailView from './CaseDetailView.vue'

const PERMISSIONS = ['content.view', 'case.update', 'case.complete.override', 'task.execute']
const mounted: VueWrapper[] = []

const SERVICING = { caseType: 'Servicing', servicingTypeId: 'st-1', servicingTypeName: 'Beneficiary change', caseSlaBusinessDays: 2, caseDueDate: '2026-10-30' } as const
const CHECK_TASK = taskView('00000000-0000-4000-8000-000000000f21', 'Are all required documents correct and complete?', {
  status: 'InProgress',
  isDocumentsCheck: true,
  slaBusinessDays: null,
  sequence: 3,
})

async function open() {
  seedSession(sampleMe({ permissions: PERMISSIONS }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/cases/${DETAIL_CASE_ID}`)
  const wrapper = mount(CaseDetailView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function dialogButton(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('dialog button').find((item) => item.text() === label)
}

function dialogField(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('dialog label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

async function openCompleteDialog(wrapper: VueWrapper): Promise<void> {
  await wrapper.findAll('button').find((item) => item.text() === 'Complete case')?.trigger('click')
  await flushPromises()
}

describe('CaseDetailView servicing', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('CaseDetail_Servicing_ShowsTheServicingTypeAndCaseSla', async () => {
    installDetailApi({ record: caseView(SERVICING) })
    const wrapper = await open()

    const info = wrapper.get('.info').text()
    expect(info).toContain('Servicing type')
    expect(info).toContain('Beneficiary change')
    expect(info).toContain('2 business days')
    expect(info).toContain('30 Oct 2026')
  })

  it('CaseDetail_NotServicing_ShowsNoServicingTypeOrCaseSla', async () => {
    installDetailApi()
    const wrapper = await open()

    const info = wrapper.get('.info').text()
    expect(info).not.toContain('Servicing type')
    expect(info).not.toContain('Case SLA')
    expect(info).not.toContain('Case due date')
  })

  it('CaseDetail_DecidedMembershipCase_ShowsItsOutcome', async () => {
    installDetailApi({ record: caseView({ caseType: 'Membership', policyId: null, membershipOutcome: 'Approved' }) })
    const wrapper = await open()

    const info = wrapper.get('.info').text()
    expect(info).toContain('Membership outcome')
    expect(info).toContain('Approved')
  })

  it('E08_R10_ApprovedMembershipCase_ShowsTheNumberWithACopyAction', async () => {
    installDetailApi({ record: caseView({ caseType: 'Membership', policyId: null, membershipOutcome: 'Approved', membershipNumber: 'MEM0007' }) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).toContain('MEM0007')
    expect(wrapper.get('.info').find('button').text()).toBe('Copy membership number')
  })

  it('CaseDetail_MigratedCaseWithALegacyHolder_ShowsTheHolder', async () => {
    installDetailApi({ record: caseView({ legacyHolder: 'J. Legacy' }) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).toContain('Legacy holder')
    expect(wrapper.get('.info').text()).toContain('J. Legacy')
  })

  it('CaseDetail_CaseWithoutALegacyHolder_ShowsNoLegacyHolder', async () => {
    installDetailApi({ record: caseView({}) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).not.toContain('Legacy holder')
  })

  it('CaseDetail_UndecidedMembershipCase_ShowsNoOutcome', async () => {
    installDetailApi({ record: caseView({ caseType: 'Membership', policyId: null }) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).not.toContain('Membership outcome')
  })

  it('E04_AC19_CaseComplete_Servicing_SendsPolicyStatusAndNtuReason', async () => {
    const api = installDetailApi({ record: caseView(SERVICING) }, () => caseView({ ...SERVICING, status: 'Completed', version: 5 }))
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    const confirm = dialogButton(wrapper, 'Complete case')
    await dialogField(wrapper, 'Policy status').setValue('NotTakenUp')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await dialogField(wrapper, 'NTU category').setValue('Other')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await dialogField(wrapper, 'Reason for NTU Other').setValue(' Moved away ')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, {
      version: 4,
      policyStatus: 'NotTakenUp',
      ntuReasonCategory: 'Other',
      ntuReasonText: 'Moved away',
    })
    expect(wrapper.get('.summary').text()).toContain('Completed')
  })

  it('CaseComplete_ServicingStatusOnly_SendsTheStatusWithoutNtuReason', async () => {
    const api = installDetailApi({ record: caseView(SERVICING) }, () => caseView({ ...SERVICING, status: 'Completed', version: 5 }))
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    expect(wrapper.find('dialog').text()).not.toContain('NTU category')
    await dialogField(wrapper, 'Policy status').setValue('Lapse')
    await dialogButton(wrapper, 'Complete case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4, policyStatus: 'Lapse' })
  })

  it('E03_AC18_CaseComplete_PolicyStatusList_OffersCancelledButNeverUpgrade', async () => {
    const api = installDetailApi({ record: caseView(SERVICING) }, () => caseView({ ...SERVICING, status: 'Completed', version: 5 }))
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    const values = dialogField(wrapper, 'Policy status').findAll('option').map((option) => option.attributes('value'))
    expect(values).not.toContain('Upgrade')
    expect(values).toContain('Cancelled')
    await dialogField(wrapper, 'Policy status').setValue('Cancelled')
    await dialogButton(wrapper, 'Complete case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4, policyStatus: 'Cancelled' })
  })

  it('CaseComplete_ServicingNoStatusChosen_LeavesThePolicyStatusOut', async () => {
    const api = installDetailApi({ record: caseView(SERVICING) }, () => caseView({ ...SERVICING, status: 'Completed', version: 5 }))
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    await dialogButton(wrapper, 'Complete case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4 })
  })

  it('CaseComplete_ServicingOverOpenTasks_KeepsTheChosenPolicyStatus', async () => {
    let attempts = 0
    const api = installDetailApi({ record: caseView(SERVICING) }, () => {
      attempts += 1
      if (attempts === 1) {
        throw problem(409, 'case.open-tasks', 'The case has open tasks.')
      }
      return caseView({ ...SERVICING, status: 'Completed', version: 5 })
    })
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    await dialogField(wrapper, 'Policy status').setValue('Accepted')
    await dialogButton(wrapper, 'Complete case')?.trigger('click')
    await flushPromises()
    await dialogField(wrapper, 'Reason for the override').setValue('Client withdrew')
    await dialogButton(wrapper, 'Complete and cancel 2 tasks')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenLastCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4, override: true, reason: 'Client withdrew', policyStatus: 'Accepted' })
  })

  it('ScreenAudit8_CaseComplete_ShowsThePolicy_ItsCurrentStatus_AndWhatTheOutcomeDoes', async () => {
    installDetailApi({ record: caseView(SERVICING), policyStatus: 'Accepted' })
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    const summary = wrapper.get('dialog dl').text()
    expect(summary).toContain('P-0001')
    expect(summary).toContain('A Example')
    expect(summary).toContain('Accepted')
    expect(wrapper.get('dialog').text()).toContain('The policy keeps its status, Accepted.')

    await dialogField(wrapper, 'Policy status').setValue('Cancelled')
    expect(wrapper.get('dialog').text()).toContain("The policy's status changes from Accepted to Cancelled. The change is audited.")
  })

  it('ScreenAudit8_CaseComplete_OffersCancelledOnlyForAnAcceptedPolicy', async () => {
    installDetailApi({ record: caseView(SERVICING), policyStatus: 'Outstanding' })
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    const options = dialogField(wrapper, 'Policy status').findAll('option').map((item) => item.attributes('value'))
    expect(options).not.toContain('Cancelled')
    expect(options).toContain('NotTakenUp')
  })

  it('ScreenAudit8_CaseComplete_APolicyThatCannotBeRead_IsSaid_AndEveryStatusIsOffered', async () => {
    installDetailApi({ record: caseView(SERVICING), policyStatus: null })
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    expect(wrapper.get('dialog [role="alert"]').text()).toContain("The policy's current status could not be read")
    expect(dialogField(wrapper, 'Policy status').findAll('option').map((item) => item.attributes('value'))).toContain('Cancelled')
  })

  it('CaseComplete_ServicingRefused_ShowsTheApiMessageInTheDialog', async () => {
    installDetailApi({ record: caseView(SERVICING) }, () => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { ntuReasonCategory: ['An NTU reason category is required when the policy status is Not Taken Up.'] })
    })
    const wrapper = await open()

    await openCompleteDialog(wrapper)
    await dialogField(wrapper, 'Policy status').setValue('Lapse')
    await dialogButton(wrapper, 'Complete case')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('NTU reason category is required')
  })

  it('CaseComplete_NotServicing_OffersNoPolicyStatus', async () => {
    installDetailApi()
    const wrapper = await open()

    await openCompleteDialog(wrapper)

    expect(wrapper.get('dialog').text()).not.toContain('Policy status')
  })

  it('E07_AC11_TaskComplete_DocumentsCheck_RequiresYesOrNoAndSendsIt', async () => {
    const api = installDetailApi({ record: caseView(SERVICING), tasks: [CHECK_TASK] }, () => ({}))
    const wrapper = await open()

    await wrapper.get(`[aria-label="Complete task ${CHECK_TASK.title}"]`).trigger('click')
    await flushPromises()
    const dialog = wrapper.get('dialog')
    expect(dialog.get('fieldset legend').text()).toContain('Are all required documents correct and complete?')
    expect(dialog.findAll('input[type="radio"]').map((radio) => radio.element.parentElement?.querySelector('.docs-check__label')?.textContent.trim())).toEqual(['Yes', 'No'])
    const confirm = dialogButton(wrapper, 'Complete task')
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(api.post).not.toHaveBeenCalled()

    await dialog.findAll('input[type="radio"]')[1]?.setValue(true)
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/tasks/${CHECK_TASK.id}/complete`, { version: 1, documentsComplete: false })
  })

  it('TaskComplete_DocumentsCheckYes_SendsTrue', async () => {
    const api = installDetailApi({ record: caseView(SERVICING), tasks: [CHECK_TASK] }, () => ({}))
    const wrapper = await open()

    await wrapper.get(`[aria-label="Complete task ${CHECK_TASK.title}"]`).trigger('click')
    await flushPromises()
    await wrapper.findAll('dialog input[type="radio"]')[0]?.setValue(true)
    await dialogButton(wrapper, 'Complete task')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/tasks/${CHECK_TASK.id}/complete`, { version: 1, documentsComplete: true })
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('E05_AC17_TaskComplete_DocumentsCheckNo_ReloadsTheTasksAndShowsTheRequestTask', async () => {
    const request = taskView('00000000-0000-4000-8000-000000000f22', 'Request corrected or missing documents from broker', { sequence: 8, slaBusinessDays: null, isMandatory: false })
    const tasks = [CHECK_TASK]
    const api = installDetailApi({ record: caseView(SERVICING), tasks }, (path) => {
      if (path.endsWith('/complete')) {
        tasks.splice(0, tasks.length, { ...CHECK_TASK, status: 'Completed', documentsComplete: false }, request)
      }
      return {}
    })
    const wrapper = await open()
    expect(wrapper.text()).not.toContain('Request corrected or missing documents from broker')

    await wrapper.get(`[aria-label="Complete task ${CHECK_TASK.title}"]`).trigger('click')
    await flushPromises()
    await wrapper.findAll('dialog input[type="radio"]')[1]?.setValue(true)
    await dialogButton(wrapper, 'Complete task')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalled()
    expect(wrapper.text()).toContain('Request corrected or missing documents from broker')
    expect(wrapper.text()).toContain('Documents correct and complete: No')
  })

  it('TaskComplete_DocumentsCheckCompleted_ShowsTheAnswer', async () => {
    installDetailApi({ record: caseView(SERVICING), tasks: [{ ...CHECK_TASK, status: 'Completed', documentsComplete: true }] })
    const wrapper = await open()

    expect(wrapper.get('tbody').text()).toContain('Documents correct and complete: Yes')
  })

  it('TaskComplete_DocumentsCheckRefused_ShowsTheApiMessageInTheDialog', async () => {
    installDetailApi({ record: caseView(SERVICING), tasks: [CHECK_TASK] }, () => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { documentsComplete: ['Answer whether all required documents are correct and complete (Yes or No).'] })
    })
    const wrapper = await open()

    await wrapper.get(`[aria-label="Complete task ${CHECK_TASK.title}"]`).trigger('click')
    await flushPromises()
    await wrapper.findAll('dialog input[type="radio"]')[0]?.setValue(true)
    await dialogButton(wrapper, 'Complete task')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('Answer whether all required documents')
  })

  it('E07_AC11_TaskComplete_OrdinaryTask_CompletesWithoutAQuestion', async () => {
    const api = installDetailApi({ tasks: [TASK_ONE] }, () => ({}))
    const wrapper = await open()

    await wrapper.get('[aria-label="Complete task Capture the application"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(api.post).toHaveBeenCalledWith(`/api/tasks/${TASK_ONE.id}/complete`, { version: 1 })
  })
})
