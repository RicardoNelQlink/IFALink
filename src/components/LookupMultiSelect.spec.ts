import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../test/api'
import LookupMultiSelect from './LookupMultiSelect.vue'
import LookupSelect from './LookupSelect.vue'

const B1 = '00000000-0000-4000-8000-000000000b01'
const B2 = '00000000-0000-4000-8000-000000000b02'
const B3 = '00000000-0000-4000-8000-000000000b03'
const items = [
  { id: B1, code: 'B1', name: 'Example Branch One' },
  { id: B2, code: 'B2', name: 'Example Branch Two' },
]

function mountSelect(modelValue: string[] = [], props: Record<string, unknown> = {}) {
  return mount(LookupMultiSelect, { props: { list: 'branches', label: 'Branches', modelValue, ...props }, attachTo: document.body })
}

describe('LookupMultiSelect', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('LookupMultiSelect_Focused_LoadsListAndShowsNamesInListbox', async () => {
    const api = installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect()

    await wrapper.get('input').trigger('focus')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith('/api/lookups/branches?limit=50', { signal: expect.any(AbortSignal) })
    const input = wrapper.get('input')
    expect(input.attributes('role')).toBe('combobox')
    expect(input.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[role="listbox"]').attributes('id')).toBe(input.attributes('aria-controls'))
    expect(wrapper.findAll('[role="option"]').map((option) => option.text())).toEqual(['Example Branch One', 'Example Branch Two'])
    expect(wrapper.text()).not.toContain(B1)
  })

  it('LookupMultiSelect_Narrowing_IsSentWithTheSearch_AndAChangeReadsTheNarrowedListAgain', async () => {
    const api = installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect([], { list: 'products', narrowing: { providerId: 'provider-1', branchId: '' } })
    await wrapper.get('input').trigger('focus')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith('/api/lookups/products?limit=50&providerId=provider-1', { signal: expect.any(AbortSignal) })

    await wrapper.setProps({ narrowing: { providerId: 'provider-2' } })
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/lookups/products?limit=50&providerId=provider-2', { signal: expect.any(AbortSignal) })
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('LookupMultiSelect_NarrowingChangedWhileClosed_EmptiesTheOptions_SoTheNextOpeningReadsAgain', async () => {
    const api = installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect([], { list: 'brokers', narrowing: { branchId: B1 } })
    await wrapper.get('input').trigger('focus')
    await flushPromises()
    await wrapper.get('input').trigger('keydown', { key: 'Escape' })

    await wrapper.setProps({ narrowing: { brokerageId: B2 } })
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(1)

    await wrapper.get('input').trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith(`/api/lookups/brokers?limit=50&brokerageId=${B2}`, { signal: expect.any(AbortSignal) })
  })

  it('LookupMultiSelect_Typing_SearchesAfterPause', async () => {
    const api = installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect([], { debounceMs: 20 })
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('input').setValue('two')
    await wrapper.get('input').setValue('two b')
    expect(api.get).toHaveBeenCalledTimes(1)
    await new Promise((resolve) => setTimeout(resolve, 60))
    await flushPromises()

    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.get).toHaveBeenLastCalledWith('/api/lookups/branches?limit=50&search=two+b', { signal: expect.any(AbortSignal) })
  })

  it('LookupMultiSelect_OptionClicked_AddsIdAsChipWithRemoveButton', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.findAll('[role="option"]')[1]?.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([[[B2]]])
    await wrapper.setProps({ modelValue: [B2] })
    expect(wrapper.get('.lookup__chip').text()).toContain('Example Branch Two')
    expect(wrapper.find('[aria-label="Remove Example Branch Two"]').exists()).toBe(true)
    expect(wrapper.findAll('[role="option"]')[1]?.attributes('aria-selected')).toBe('true')
  })

  it('LookupMultiSelect_RemoveClicked_DropsId', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect([B1, B2])
    await flushPromises()

    await wrapper.get('[aria-label="Remove Example Branch One"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([[[B2]]])
  })

  it('LookupMultiSelect_KeyboardArrowsAndEnter_ChooseActiveOption', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect()
    const input = wrapper.get('input')
    await input.trigger('focus')
    await flushPromises()

    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'ArrowDown' })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[1]?.attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('update:modelValue')).toEqual([[[B2]]])
  })

  it('LookupMultiSelect_Escape_ClosesList', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('input').trigger('keydown', { key: 'Escape' })

    expect(wrapper.get('input').attributes('aria-expanded')).toBe('false')
  })

  it('LookupMultiSelect_MorePages_LoadMoreAppendsWithCursor', async () => {
    const api = installFakeApi((path) =>
      path.includes('cursor=c1') ? { items: [{ id: B3, code: 'B3', name: 'Example Branch Three' }], nextCursor: null } : { items, nextCursor: 'c1' },
    )
    const wrapper = mountSelect()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    await wrapper.get('.lookup__more').trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/lookups/branches?limit=50&cursor=c1', { signal: expect.any(AbortSignal) })
    expect(wrapper.findAll('[role="option"]')).toHaveLength(3)
    expect(wrapper.find('.lookup__more').exists()).toBe(false)
  })

  it('LookupMultiSelect_AlreadySelectedIds_AreResolvedToNamesNeverShownAsIds', async () => {
    const api = installFakeApi(() => ({ items, nextCursor: null }))

    const wrapper = mountSelect([B1])
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith('/api/lookups/branches?limit=200', undefined)
    expect(wrapper.get('.lookup__chip').text()).toContain('Example Branch One')
    expect(wrapper.text()).not.toContain(B1)
  })

  it('LookupMultiSelect_SelectedIdNotInList_ShowsUnavailableRecord', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))

    const wrapper = mountSelect([B3])
    await flushPromises()

    expect(wrapper.get('.lookup__chip').text()).toContain('Unavailable record')
    expect(wrapper.text()).not.toContain(B3)
  })

  it('LookupMultiSelect_ListFails_ShowsRetryableAlert', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, '', 'Down.')
      }
      return { items, nextCursor: null }
    })
    const wrapper = mountSelect()
    await wrapper.get('input').trigger('focus')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('could not be loaded')

    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[role="option"]')).toHaveLength(2)
  })

  it('LookupMultiSelect_EmptyResult_SaysNoMatchingRecords', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const wrapper = mountSelect()
    await wrapper.get('input').trigger('focus')
    await flushPromises()

    expect(wrapper.text()).toContain('No matching records.')
  })

  it('LookupMultiSelect_ErrorsAndHint_AreDescribedAndDisabledBlocksInput', () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mountSelect([], { hint: 'Pick branches.', errors: ['Required.'], disabled: true })

    const input = wrapper.get('input')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect((input.attributes('aria-describedby') ?? '').split(' ')).toHaveLength(2)
    expect(input.attributes('disabled')).toBeDefined()
    expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
  })
})

describe('LookupSelect', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('LookupSelect_OptionChosen_ReplacesSingleId', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mount(LookupSelect, { props: { list: 'branches', label: 'Branch', modelValue: B1 }, attachTo: document.body })
    await flushPromises()

    await wrapper.get('input').trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="option"]')[1]?.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([[B2]])
  })

  it('LookupSelect_Removed_EmitsEmptyString', async () => {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mount(LookupSelect, { props: { list: 'branches', label: 'Branch', modelValue: B1 }, attachTo: document.body })
    await flushPromises()

    await wrapper.get('[aria-label="Remove Example Branch One"]').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
  })
})
