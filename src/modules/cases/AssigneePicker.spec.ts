import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AssigneePicker from './AssigneePicker.vue'
import type { AssigneeCandidatePage, AssigneeTarget } from './casesApi'

// The API also sends `queues`, always empty since BRS v1.7 (28 November 2026); one it might list is never offered.
const FIRST: AssigneeCandidatePage = Object.assign(
  { items: [{ userId: 'u1', displayName: 'Ada Example', role: 'OperationalAdministrator' }], nextCursor: 'next-1' },
  { queues: [{ queueId: 'q1', code: 'Q1', name: 'Example Queue', branchId: null }] },
)
const SECOND: AssigneeCandidatePage = {
  items: [{ userId: 'u2', displayName: 'Sam Example', role: 'OperationalAdministrator' }],
  nextCursor: null,
}

function mountPicker(load = vi.fn((query: { search: string; cursor: string | null }) => Promise.resolve(query.cursor === null ? FIRST : SECOND)), modelValue: AssigneeTarget | null = null) {
  const wrapper = mount(AssigneePicker, { props: { label: 'Reassign to', load, modelValue, debounceMs: 10 }, attachTo: document.body })
  return { wrapper, load }
}

describe('AssigneePicker', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('AssigneePicker_Focused_ListsTheUsers_AndNoQueue', async () => {
    const { wrapper } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    const input = wrapper.get('input')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(wrapper.findAll('[role="group"]')).toHaveLength(1)
    expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toEqual(['Ada Example Operational Administrator'])
    expect(wrapper.text()).not.toContain('OperationalAdministrator')
    expect(wrapper.text()).toContain('Users')
    expect(wrapper.text()).not.toContain('Queue')
  })

  it('AssigneePicker_Typing_SearchesAfterPause', async () => {
    const { wrapper, load } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('input').setValue('sa')
    await wrapper.get('input').setValue('sam')
    expect(load).toHaveBeenCalledTimes(1)
    await new Promise((resolve) => setTimeout(resolve, 40))
    await flushPromises()

    expect(load).toHaveBeenCalledTimes(2)
    expect(load.mock.calls[1]?.[0]).toEqual({ search: 'sam', cursor: null })
  })

  it('AssigneePicker_LoadMore_AppendsUsers', async () => {
    const { wrapper, load } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.findAll('button').find((item) => item.text() === 'Load more users')?.trigger('click')
    await flushPromises()

    expect(load.mock.calls[1]?.[0]).toEqual({ search: '', cursor: 'next-1' })
    expect(wrapper.findAll('[role="option"]').map((option) => option.text().split(' ')[0])).toEqual(['Ada', 'Sam'])
    expect(wrapper.findAll('button').some((item) => item.text() === 'Load more users')).toBe(false)
  })

  it('AssigneePicker_KeyboardChoice_SelectsTheUserAndNamesIt', async () => {
    const { wrapper } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('input').trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get('input').attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[0]?.attributes('id'))
    await wrapper.get('input').trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('update:modelValue')).toEqual([[{ id: 'u1', name: 'Ada Example' }]])
  })

  it('AssigneePicker_ClickUser_SelectsTheUser', async () => {
    const { wrapper } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.findAll('[role="option"]')[0]?.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([[{ id: 'u1', name: 'Ada Example' }]])
  })

  it('AssigneePicker_Escape_ClosesTheListWithoutLeavingTheField', async () => {
    const { wrapper } = mountPicker()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('input').trigger('keydown', { key: 'Escape' })

    expect(wrapper.get('input').attributes('aria-expanded')).toBe('false')
  })

  it('AssigneePicker_LoadFails_OffersToTryAgain', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValue(FIRST)
    const { wrapper } = mountPicker(load)
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('could not be loaded')
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[role="option"]').map((item) => item.text())).toEqual([expect.stringContaining('Ada Example')])
  })

  it('AssigneePicker_NothingMatches_SaysSo', async () => {
    const { wrapper } = mountPicker(vi.fn(() => Promise.resolve({ items: [], nextCursor: null })))
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    expect(wrapper.text()).toContain('No matching users.')
  })

  it('AssigneePicker_Chosen_ShowsTheNameAndCanBeRemoved', async () => {
    const { wrapper } = mountPicker(undefined, { id: 'u1', name: 'Ada Example' })

    expect(wrapper.get('.picker__chip').text()).toContain('Ada Example')
    await wrapper.get('button[aria-label="Remove Ada Example"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
  })
})
