import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FilterBar from './FilterBar.vue'

const filters = [
  {
    key: 'status',
    label: 'Status',
    value: '',
    options: [
      { value: '', label: 'All statuses' },
      { value: 'Active', label: 'Active' },
    ],
  },
]

describe('FilterBar', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('FilterBar_Typing_EmitsSearchOnceAfterPause', async () => {
    const wrapper = mount(FilterBar, { props: { searchLabel: 'Search users', search: '', filters } })

    await wrapper.get('input[type="search"]').setValue('ad')
    await wrapper.get('input[type="search"]').setValue('ada')
    expect(wrapper.emitted('update:search')).toBeUndefined()
    vi.advanceTimersByTime(300)

    expect(wrapper.emitted('update:search')).toEqual([['ada']])
  })

  it('FilterBar_Submitted_EmitsSearchAtOnce', async () => {
    const wrapper = mount(FilterBar, { props: { searchLabel: 'Search users', search: '', filters } })

    await wrapper.get('input[type="search"]').setValue('ada')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.emitted('update:search')).toEqual([['ada']])
  })

  it('FilterBar_SelectChanged_EmitsFilterKeyAndValue', async () => {
    const wrapper = mount(FilterBar, { props: { searchLabel: 'Search users', search: '', filters } })

    await wrapper.get('select').setValue('Active')

    expect(wrapper.emitted('update:filter')).toEqual([['status', 'Active']])
  })

  it('FilterBar_RouteSearchChanges_ReplacesTypedText', async () => {
    const wrapper = mount(FilterBar, { props: { searchLabel: 'Search users', search: 'ada', filters } })

    await wrapper.setProps({ search: '' })

    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('')
  })

  it('FilterBar_Controls_AreLabelled', () => {
    const wrapper = mount(FilterBar, { props: { searchLabel: 'Search users', search: '', filters } })

    expect(wrapper.get('form').attributes('role')).toBe('search')
    expect(wrapper.findAll('label').map((label) => label.text())).toEqual(['Search users', 'Status'])
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('')
  })
})
