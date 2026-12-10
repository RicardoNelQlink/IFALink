import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import CaseReassignDialog from './CaseReassignDialog.vue'

const CANDIDATES = {
  items: [{ userId: 'u1', displayName: 'Ada Example', role: 'OperationalAdministrator' }],
  nextCursor: null,
  queues: [],
}

function mountDialog(props: Partial<InstanceType<typeof CaseReassignDialog>['$props']> = {}) {
  return mount(CaseReassignDialog, {
    props: { caseId: 'c1', busy: false, debounceMs: 10, ...props },
    attachTo: document.body,
  })
}

function field(wrapper: ReturnType<typeof mountDialog>, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

describe('CaseReassignDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Reassign_Opened_RequiresTargetAndReasonAndTicksTheTaskOptionByDefault', async () => {
    const api = installFakeApi(() => CANDIDATES)
    const wrapper = mountDialog()
    await field(wrapper, 'Reassign to').trigger('focus')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith('/api/cases/c1/assignee-candidates?limit=25', { refusal: 'inline', signal: expect.any(AbortSignal) })
    expect((wrapper.get('input[type="checkbox"]').element as HTMLInputElement).checked).toBe(true)
    const confirm = wrapper.findAll('button').find((item) => item.text() === 'Reassign')
    expect(confirm?.attributes('disabled')).toBeDefined()

    await field(wrapper, 'Reason for reassigning').setValue('Covering leave')
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('[role="option"]')).toHaveLength(1)
    await wrapper.findAll('[role="option"]')[0]?.trigger('click')
    expect(confirm?.attributes('disabled')).toBeUndefined()

    await confirm?.trigger('click')
    expect(wrapper.emitted('confirm')).toEqual([[{ assigneeUserId: 'u1', reason: 'Covering leave', alsoReassignOpenTasks: true }]])
  })

  it('Reassign_ToAListedUser_SendsTheUserAndNoQueue', async () => {
    installFakeApi(() => CANDIDATES)
    const wrapper = mountDialog()
    await field(wrapper, 'Reassign to').trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="option"]')[0]?.trigger('click')
    await field(wrapper, 'Reason for reassigning').setValue('Taking it on')
    await wrapper.get('input[type="checkbox"]').setValue(false)
    await wrapper.findAll('button').find((item) => item.text() === 'Reassign')?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([[{ assigneeUserId: 'u1', reason: 'Taking it on', alsoReassignOpenTasks: false }]])
  })

  it('Reassign_Escape_Cancels', async () => {
    installFakeApi(() => CANDIDATES)
    const wrapper = mountDialog()
    await wrapper.get('dialog').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('Reassign_Refused_ShowsTheReasonInTheDialog', () => {
    installFakeApi(() => CANDIDATES)
    const wrapper = mountDialog({ errorMessage: 'The queue is outside your scope.' })

    expect(wrapper.get('[role="alert"]').text()).toBe('The queue is outside your scope.')
  })
})
