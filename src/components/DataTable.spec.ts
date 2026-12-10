import { mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { createAppRouter } from '../router'
import DataTable from './DataTable.vue'

interface Row {
  id: string
  name: string
  email: string
}

const columns = [
  { key: 'name', label: 'Name', sortable: true },
  { key: 'email', label: 'E-mail' },
]
const rows: Row[] = [
  { id: 'user-0001', name: 'Ada Example', email: 'ada@example.org' },
  { id: 'user-0002', name: 'Ben Example', email: 'ben@example.org' },
]

function mountTable(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
  return mount(DataTable, {
    props: { label: 'Users', columns, rows, rowKey: (row: object) => (row as Row).id, state: 'data', ...props },
    slots,
    global: { plugins: [createAppRouter(createMemoryHistory())] },
  })
}

describe('DataTable', () => {
  it('DataTable_Data_ShowsRowsInLabelledRegion', () => {
    const wrapper = mountTable()

    expect(wrapper.get('[role="region"]').attributes('aria-label')).toBe('Users')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(wrapper.text()).toContain('ben@example.org')
  })

  it('KH5_DataTable_List_ScrollsInsideTheWindowWithBothScrollBarsInView', () => {
    const wrapper = mountTable()

    expect(wrapper.get('[role="region"]').classes()).toContain('wide-table--fit')
  })

  it('DataTable_Busy_MarksTheTableBusyAndKeepsTheRows', () => {
    const wrapper = mountTable({ busy: true })

    expect(wrapper.get('table').attributes('aria-busy')).toBe('true')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(mountTable().get('table').attributes('aria-busy')).toBeUndefined()
  })

  it('DataTable_Loading_ShowsLoadingState', () => {
    const wrapper = mountTable({ state: 'loading' })

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
    expect(wrapper.get('table').attributes('aria-hidden')).toBe('true')
  })

  it('DataTable_Error_ShowsMessageReferenceAndRetries', async () => {
    const error = new ApiError({ status: 500, code: '', title: 'The users could not be read.', correlationId: 'corr-0001' })
    const wrapper = mountTable({ state: 'error', error })

    expect(wrapper.get('[role="alert"]').text()).toContain('The users could not be read.')
    expect(wrapper.text()).toContain('corr-0001')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('DataTable_Empty_ShowsMessageAndAction', () => {
    const wrapper = mountTable({ state: 'empty', rows: [], emptyMessage: 'No users match.' }, { 'empty-action': '<button>Clear filters</button>' })

    expect(wrapper.text()).toContain('No users match.')
    expect(wrapper.text()).toContain('Clear filters')
  })

  it('DataTable_SortableHeader_ShowsAriaSortAndEmitsSort', async () => {
    const wrapper = mountTable({ sort: { key: 'name', direction: 'desc' } })

    const headers = wrapper.findAll('th')
    expect(headers[0]?.attributes('aria-sort')).toBe('descending')
    expect(headers[1]?.attributes('aria-sort')).toBeUndefined()
    await headers[0]?.get('button').trigger('click')
    expect(wrapper.emitted('sort')).toEqual([['name']])
  })

  it('DataTable_SortableHeaderNotSorted_IsNone_AndAscendingWhenAsc', async () => {
    const wrapper = mountTable({ sort: { key: 'other', direction: 'asc' } })
    expect(wrapper.findAll('th')[0]?.attributes('aria-sort')).toBe('none')

    await wrapper.setProps({ sort: { key: 'name', direction: 'asc' } })
    expect(wrapper.findAll('th')[0]?.attributes('aria-sort')).toBe('ascending')
  })

  it('DataTable_RowTo_LinksFirstCell', () => {
    const wrapper = mountTable({ rowTo: (row: Row) => `/admin/users/${row.id}` })

    const link = wrapper.get('tbody tr a')
    expect(link.attributes('href')).toBe('/admin/users/user-0001')
    expect(link.text()).toBe('Ada Example')
  })

  it('DataTable_CellSlot_RendersCustomCell', () => {
    const wrapper = mountTable({}, { 'cell-email': '<template #cell-email="{ row }">Mail: {{ row.email }}</template>' })

    expect(wrapper.text()).toContain('Mail: ada@example.org')
  })

  it('DataTable_HasMore_ShowsLoadMoreAndEmits', async () => {
    const wrapper = mountTable({ hasMore: true })

    await wrapper.get('.data-table__more button').trigger('click')

    expect(wrapper.emitted('loadMore')).toHaveLength(1)
  })

  it('DataTable_LoadingMore_DisablesButton_AndMoreErrorShown', () => {
    const wrapper = mountTable({ hasMore: true, loadingMore: true, moreError: 'The next page failed.' })

    expect(wrapper.get('.data-table__more button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('.data-table__more [role="alert"]').text()).toBe('The next page failed.')
  })

  it('DataTable_NoMore_HidesLoadMore', () => {
    const wrapper = mountTable({ hasMore: false })

    expect(wrapper.find('.data-table__more').exists()).toBe(false)
  })

  it('DataTable_RowSelected_TintsOnlyThatRow', () => {
    const wrapper = mountTable({ rowSelected: (row: object) => (row as Row).id === 'user-0002' })

    expect(wrapper.findAll('tbody tr').map((row) => row.classes().includes('data-table__row--selected'))).toEqual([false, true])
  })
})

describe('IFALink-qe02 DataTable loading placeholder', () => {
  it('DataTable_Loading_ShowsTheRealColumnLabelsAsPlainTextInTheHeader', () => {
    const wrapper = mountTable({ state: 'loading', rows: [] })

    const headers = wrapper.findAll('thead th')
    expect(headers.map((header) => header.text())).toEqual(['Name', 'E-mail'])
    expect(headers.every((header) => header.attributes('aria-sort') === undefined)).toBe(true)
  })

  it('DataTable_Loading_ShowsEightPlaceholderRowsOfOneBarPerCellByDefault', () => {
    const wrapper = mountTable({ state: 'loading', rows: [] })

    const bodyRows = wrapper.findAll('tbody tr')
    expect(bodyRows).toHaveLength(8)
    for (const bodyRow of bodyRows) {
      const cells = bodyRow.findAll('td')
      expect(cells).toHaveLength(columns.length)
      expect(cells.every((cell) => cell.element.children.length === 1 && cell.text() === '')).toBe(true)
    }
  })

  it('DataTable_LoadingWithPlaceholderRows_ShowsThatManyRows', () => {
    const wrapper = mountTable({ state: 'loading', rows: [], placeholderRows: 3 })

    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
  })

  it('DataTable_Loading_RendersNothingFocusableInTheTable', () => {
    const wrapper = mountTable({ state: 'loading', rows: [], hasMore: true })

    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('table').findAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0)
  })

  it('DataTable_Loading_HidesThePlaceholderTableAndKeepsTheBusyStatus', () => {
    const wrapper = mountTable({ state: 'loading', rows: [] })

    const status = wrapper.get('[role="status"]')
    expect(status.attributes('aria-busy')).toBe('true')
    expect(status.text()).toContain('Loading')
    expect(status.get('table').attributes('aria-hidden')).toBe('true')
    expect(status.classes()).not.toContain('view-state')
  })

  it('DataTable_Loading_KeepsTheFittedLabelledContainer', () => {
    const wrapper = mountTable({ state: 'loading', rows: [] })

    const region = wrapper.get('[role="status"] .wide-table')
    expect(region.classes()).toContain('wide-table--fit')
    expect(region.attributes('aria-label')).toBe('Users')
  })
})
