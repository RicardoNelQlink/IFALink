import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../../test/api'
import ChangeHistoryList from './ChangeHistoryList.vue'
import { HISTORY_ENTRY, unmountAll } from './fixtures'

describe('ChangeHistoryList', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  async function open(items: unknown[]) {
    installFakeApi(() => ({ items, nextCursor: null }))
    const wrapper = mount(ChangeHistoryList, { props: { path: '/api/admin/example/history', label: 'Example changes' }, attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  it('IFALink_kf8_ChangeHistory_Loaded_ShowsTheReasonBesideTheUserAndTheTime', async () => {
    const wrapper = await open([HISTORY_ENTRY])

    const headings = wrapper.findAll('thead th').map((cell) => cell.text())
    expect(headings).toEqual(['When', 'By', 'Record', 'Action', 'Reason', 'Details'])
    const row = wrapper.findAll('tbody tr')[0]
    expect(row?.text()).toContain('Nomsa Dlamini')
    expect(row?.text()).toContain('Grant for audit support')
  })

  it('IFALink_kf8_ChangeHistory_ChangeWithoutAReason_ShowsADash', async () => {
    const wrapper = await open([{ ...HISTORY_ENTRY, reason: null }])

    const cells = wrapper.findAll('tbody tr')[0]?.findAll('td').map((cell) => cell.text())
    expect(cells?.[4]).toBe('–')
  })

  it('IFALink_kf8_ChangeHistory_View_ShowsThePreviousAndNewValuesAndTheReason', async () => {
    const wrapper = await open([HISTORY_ENTRY])

    await wrapper.get('tbody button').trigger('click')
    await flushPromises()

    const text = document.body.innerText || document.body.textContent
    expect(text).toContain('Grant for audit support')
    expect(text).toContain('granted')
  })
})
