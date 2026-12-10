import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { useKeysetList, type KeysetList, type KeysetPage } from './useKeysetList'

function host(fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<KeysetPage<string>>, sources = [] as ReturnType<typeof ref<string>>[], options: { keepOnWatch?: boolean } = {}): KeysetList<string> {
  let list: KeysetList<string> | undefined
  mount(
    defineComponent({
      setup() {
        list = useKeysetList(fetchPage, sources, options)
        return () => null
      },
    }),
  )
  if (list === undefined) {
    throw new Error('The list was not created.')
  }
  return list
}

describe('useKeysetList', () => {
  it('UseKeysetList_FirstPage_LoadsItemsAndCursor', async () => {
    const list = host(() => Promise.resolve({ items: ['a', 'b'], nextCursor: 'c1' }))
    await flushPromises()

    expect(list.state.value).toBe('data')
    expect(list.items.value).toEqual(['a', 'b'])
    expect(list.hasMore.value).toBe(true)
  })

  it('UseKeysetList_NoItems_IsEmpty', async () => {
    const list = host(() => Promise.resolve({ items: [], nextCursor: null }))
    await flushPromises()

    expect(list.state.value).toBe('empty')
    expect(list.hasMore.value).toBe(false)
  })

  it('UseKeysetList_LoadMore_AppendsNextPageWithCursor', async () => {
    const fetchPage = vi.fn((cursor: string | null) =>
      Promise.resolve(cursor === null ? { items: ['a'], nextCursor: 'c1' } : { items: ['b'], nextCursor: null }),
    )
    const list = host(fetchPage)
    await flushPromises()

    await list.loadMore()

    expect(fetchPage).toHaveBeenLastCalledWith('c1', expect.any(AbortSignal))
    expect(list.items.value).toEqual(['a', 'b'])
    expect(list.hasMore.value).toBe(false)
  })

  it('UseKeysetList_LoadMoreFails_KeepsRowsAndReportsError', async () => {
    const failure = new ApiError({ status: 500, code: '', title: 'Next page failed.', correlationId: null })
    const fetchPage = vi.fn((cursor: string | null) => (cursor === null ? Promise.resolve({ items: ['a'], nextCursor: 'c1' }) : Promise.reject(failure)))
    const list = host(fetchPage)
    await flushPromises()

    await list.loadMore()

    expect(list.items.value).toEqual(['a'])
    expect(list.moreError.value).toBe(failure)
    expect(list.state.value).toBe('data')
    expect(list.hasMore.value).toBe(true)
  })

  it('UseKeysetList_WatchedFilterChanges_RestartsFromFirstPage', async () => {
    const status = ref('')
    const fetchPage = vi.fn((cursor: string | null) => Promise.resolve({ items: [`${status.value}-${String(cursor)}`], nextCursor: 'c1' }))
    const list = host(fetchPage, [status])
    await flushPromises()
    await list.loadMore()

    status.value = 'Active'
    await nextTick()
    await flushPromises()

    expect(list.items.value).toEqual(['Active-null'])
  })

  it('UseKeysetList_FirstPageFails_IsErrorState', async () => {
    const list = host(() => Promise.reject(new ApiError({ status: 500, code: '', title: 'Down.', correlationId: null })))
    await flushPromises()

    expect(list.state.value).toBe('error')
  })

  it('UseKeysetList_FilterChanges_KeepsTheRowsOnScreenUntilTheNewPageArrives', async () => {
    const filter = ref('a')
    let release: (page: KeysetPage<string>) => void = () => undefined
    let calls = 0
    const list = host(() => {
      calls += 1
      return calls === 1 ? Promise.resolve({ items: ['a1'], nextCursor: null }) : new Promise<KeysetPage<string>>((resolve) => { release = resolve })
    }, [filter], { keepOnWatch: true })
    await flushPromises()

    filter.value = 'b'
    await nextTick()

    expect(list.state.value).toBe('data')
    expect(list.refreshing.value).toBe(true)
    expect(list.items.value).toEqual(['a1'])
    release({ items: ['b1'], nextCursor: null })
    await flushPromises()
    expect(list.items.value).toEqual(['b1'])
  })

  it('UseKeysetList_WatchedIdentifierWithoutKeepOnWatch_ShowsTheLoadingStateAndNotThePreviousRows', async () => {
    const broker = ref('b1')
    let release: (page: KeysetPage<string>) => void = () => undefined
    let calls = 0
    const list = host(() => {
      calls += 1
      return calls === 1 ? Promise.resolve({ items: ['history of b1'], nextCursor: null }) : new Promise<KeysetPage<string>>((resolve) => { release = resolve })
    }, [broker])
    await flushPromises()

    broker.value = 'b2'
    await nextTick()

    expect(list.state.value).toBe('loading')
    release({ items: ['history of b2'], nextCursor: null })
    await flushPromises()
    expect(list.items.value).toEqual(['history of b2'])
  })

  it('UseKeysetList_LoadMoreInFlightWhenTheListRefreshes_DoesNotMixThePages', async () => {
    const filter = ref('a')
    let releaseMore: (page: KeysetPage<string>) => void = () => undefined
    const fetchPage = vi.fn((cursor: string | null) => {
      if (cursor === 'c1') {
        return new Promise<KeysetPage<string>>((resolve) => { releaseMore = resolve })
      }
      return Promise.resolve(filter.value === 'a' ? { items: ['a1'], nextCursor: 'c1' } : { items: ['b1'], nextCursor: null })
    })
    const list = host(fetchPage, [filter], { keepOnWatch: true })
    await flushPromises()

    const more = list.loadMore()
    filter.value = 'b'
    await flushPromises()
    releaseMore({ items: ['a2'], nextCursor: null })
    await more
    await flushPromises()

    expect(list.items.value).toEqual(['b1'])
    expect(list.hasMore.value).toBe(false)
    expect(list.loadingMore.value).toBe(false)
  })
})
