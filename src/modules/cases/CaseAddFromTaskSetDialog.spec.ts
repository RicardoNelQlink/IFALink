import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import CaseAddFromTaskSetDialog from './CaseAddFromTaskSetDialog.vue'
import type { CaseTaskSet } from './caseDetailApi'
import { DETAIL_CASE_ID, TASK_SET } from './detailFixtures'

const CHASE = TASK_SET.offered[0]?.taskTemplateId ?? ''
const VALUATION = TASK_SET.offered[1]?.taskTemplateId ?? ''

async function mountDialog(set: CaseTaskSet | Error = TASK_SET, props: { errorMessage?: string; fieldErrors?: Record<string, string[]> } = {}) {
  const fake = installFakeApi(() => {
    if (set instanceof Error) {
      throw set
    }
    return set
  })
  const wrapper = mount(CaseAddFromTaskSetDialog, { props: { caseId: DETAIL_CASE_ID, caseNumber: 'NB-26-00021', busy: false, ...props }, attachTo: document.body })
  await flushPromises()
  return { wrapper, fake }
}

type Wrapper = Awaited<ReturnType<typeof mountDialog>>['wrapper']

function confirmButton(wrapper: Wrapper) {
  return wrapper.findAll('dialog button').find((item) => item.text() === 'Add tasks')
}

function box(wrapper: Wrapper, title: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(title))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

describe('CaseAddFromTaskSetDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Ruling4_TheDialog_ReadsTheCasesTaskSet_AndListsItsOptionalTasksNotOnTheCase_WithTheirSla', async () => {
    const { wrapper, fake } = await mountDialog()

    expect(fake.get).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/task-set`, expect.anything())
    const dialog = wrapper.get('dialog')
    expect(dialog.text()).toContain('Add tasks from the task set to NB-26-00021')
    expect(dialog.text()).toContain('Choose the optional tasks of New Business: Example Provider to add.')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(2)
    expect(dialog.text()).toContain('Chase the provider')
    expect(dialog.text()).toContain('SLA 3 business days, from when the task starts')
    expect(dialog.text()).toContain('Only for property. No SLA.')
    expect(dialog.text()).toContain('1 optional task is on the case already and is not offered again.')
  })

  it('Ruling4_NothingChosen_CannotConfirm_AndTheChoiceIsSentInTheSetsOrder', async () => {
    const { wrapper } = await mountDialog()
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeDefined()

    await box(wrapper, 'Request a valuation').setValue(true)
    await box(wrapper, 'Chase the provider').setValue(true)
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeUndefined()
    await confirmButton(wrapper)?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([[[CHASE, VALUATION]]])
  })

  it('Ruling4_ATaskUnchosenAgain_IsNotSent', async () => {
    const { wrapper } = await mountDialog()
    await box(wrapper, 'Chase the provider').setValue(true)
    await box(wrapper, 'Request a valuation').setValue(true)
    await box(wrapper, 'Chase the provider').setValue(false)
    await confirmButton(wrapper)?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([[[VALUATION]]])
  })

  it('Ruling4_EveryOptionalTaskOnTheCase_IsTheEmptyState', async () => {
    const { wrapper } = await mountDialog({ ...TASK_SET, offered: [], optionalOnCase: 3 })

    expect(wrapper.get('dialog').text()).toContain('Every optional task of the task set is on the case already.')
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeDefined()
  })

  it('Ruling4_NoTaskSet_SaysSo', async () => {
    const { wrapper } = await mountDialog({ ...TASK_SET, taskTemplateSetId: null, taskTemplateSetName: null, offered: [], optionalOnCase: 0 })

    expect(wrapper.get('dialog').text()).toContain('No task set applies to this case, so it has no optional tasks to add.')
  })

  it('Ruling4_ASetWithoutOptionalTasks_SaysSo', async () => {
    const { wrapper } = await mountDialog({ ...TASK_SET, offered: [], optionalOnCase: 0 })

    expect(wrapper.get('dialog').text()).toContain('The task set of this case has no optional tasks.')
  })

  it('Ruling4_TheSetCannotBeRead_ShowsTheErrorAndRetries', async () => {
    const { wrapper, fake } = await mountDialog(problem(500, 'server.error', 'The task set could not be read.'))

    expect(wrapper.get('dialog').text()).toContain('The task set could not be read.')
    fake.get.mockImplementation(() => Promise.resolve(TASK_SET))
    await wrapper.findAll('button').find((item) => item.text().includes('Try again'))?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(2)
  })

  it('Ruling4_ARefusedChoice_IsShownInTheDialog', async () => {
    const { wrapper } = await mountDialog(TASK_SET, { fieldErrors: { taskTemplateIds: ['Every task chosen must be an optional task of the case\'s task set that is not on the case.'] } })

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('Every task chosen must be an optional task')
  })
})
