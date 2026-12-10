import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import CaseAddTaskDialog from './CaseAddTaskDialog.vue'

function mountDialog(props: { busy?: boolean; caseNumber?: string; errorMessage?: string; fieldErrors?: Record<string, string[]> } = {}) {
  return mount(CaseAddTaskDialog, { props: { busy: false, ...props }, attachTo: document.body })
}

function field(wrapper: ReturnType<typeof mountDialog>, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

function confirmButton(wrapper: ReturnType<typeof mountDialog>) {
  return wrapper.findAll('dialog button').find((item) => item.text() === 'Add task')
}

describe('CaseAddTaskDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('AddTask_NoTitle_CannotConfirm', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    expect(confirmButton(wrapper)?.attributes('disabled')).toBeDefined()
    await field(wrapper, 'Title').setValue('   ')
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeDefined()
  })

  it('AddTask_TitleOnly_SendsNullDescription', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'Title').setValue(' Chase ')
    await confirmButton(wrapper)?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([['Chase', null]])
  })

  it('AddTask_TitleAndDescription_SendsBothTrimmed', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'Title').setValue('Chase')
    await field(wrapper, 'Description').setValue('  Call twice.  ')
    await confirmButton(wrapper)?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([['Chase', 'Call twice.']])
  })

  it('AddTask_FieldErrorsAndMessage_AreShown', async () => {
    const wrapper = mountDialog({ errorMessage: 'The case is Completed.', fieldErrors: { title: ['Title is required.'], description: ['Too long.'] } })
    await flushPromises()

    const text = wrapper.get('dialog').text()
    expect(text).toContain('Title is required.')
    expect(text).toContain('Too long.')
    expect(text).toContain('The case is Completed.')
  })

  it('AddTask_Cancel_Emits', async () => {
    const wrapper = mountDialog()
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel')?.trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('E05_R05_AddTask_NamesTheCaseAndShowsTheAssigneeAndAdHocSla', () => {
    const wrapper = mountDialog({ caseNumber: 'NB-26-00431' })

    expect(wrapper.get('dialog').text()).toContain('Add a task to NB-26-00431')
    expect(wrapper.text()).toContain("The case's assignee")
    expect(wrapper.text()).toContain('The ad hoc default SLA')
  })
})
