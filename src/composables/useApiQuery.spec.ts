import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient } from '../api/client'
import { useApiQuery, type ApiQuery, type ApiQueryOptions } from './useApiQuery'

function host<T>(load: (signal: AbortSignal) => Promise<T>, options?: ApiQueryOptions<T>): { query: ApiQuery<T>; unmount: () => void } {
  let query: ApiQuery<T> | undefined
  const wrapper = mount(
    defineComponent({
      setup() {
        query = useApiQuery(load, options)
        return () => null
      },
    }),
  )
  if (query === undefined) {
    throw new Error('The query was not created.')
  }
  return { query, unmount: () => {
      wrapper.unmount()
    },
  }
}

describe('useApiQuery', () => {
  it('UseApiQuery_Started_IsLoadingThenData', async () => {
    const { query } = host(() => Promise.resolve({ name: 'Ada' }))
    expect(query.state.value).toBe('loading')

    await flushPromises()

    expect(query.state.value).toBe('data')
    expect(query.data.value).toEqual({ name: 'Ada' })
  })

  it('UseApiQuery_EmptyResult_IsEmptyState', async () => {
    const { query } = host(() => Promise.resolve([] as string[]), { isEmpty: (items) => items.length === 0 })

    await flushPromises()

    expect(query.state.value).toBe('empty')
  })

  it('UseApiQuery_ApiError_IsErrorStateAndReloadRecovers', async () => {
    const failure = new ApiError({ status: 500, code: '', title: 'Down.', correlationId: 'corr-0001' })
    const load = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce('ok')
    const { query } = host<string>(load)
    await flushPromises()
    expect(query.state.value).toBe('error')
    expect(query.error.value).toBe(failure)

    await query.reload()

    expect(query.state.value).toBe('data')
    expect(query.error.value).toBeNull()
  })

  it('UseApiQuery_UnknownFailure_BecomesGenericApiError', async () => {
    const { query } = host(() => Promise.reject(new Error('boom')))

    await flushPromises()

    expect(query.error.value).toBeInstanceOf(ApiError)
    expect(query.error.value?.title).toContain('Something went wrong')
  })

  it('UseApiQuery_WatchedSourceChanges_LoadsAgain', async () => {
    const filter = ref('a')
    const load = vi.fn(() => Promise.resolve(filter.value))
    const { query } = host<string>(load, { watch: [filter] })
    await flushPromises()

    filter.value = 'b'
    await nextTick()
    await flushPromises()

    expect(load).toHaveBeenCalledTimes(2)
    expect(query.data.value).toBe('b')
  })

  it('UseApiQuery_OlderResponseArrivesLate_IsIgnored', async () => {
    const resolvers: ((value: string) => void)[] = []
    const { query } = host<string>(() => new Promise((resolve) => resolvers.push(resolve)))

    const second = query.reload()
    resolvers[1]?.('new')
    await second
    resolvers[0]?.('old')
    await flushPromises()

    expect(query.data.value).toBe('new')
  })

  it('UseApiQuery_Unmounted_AbortsRequestAndIgnoresResult', async () => {
    let signal: AbortSignal | undefined
    let resolve: (value: string) => void = () => undefined
    const { query, unmount } = host<string>((given) => {
      signal = given
      return new Promise((done) => {
        resolve = done
      })
    })

    unmount()
    resolve('late')
    await flushPromises()

    expect(signal?.aborted).toBe(true)
    expect(query.data.value).toBeNull()
  })

  it('UseApiQuery_InlineRefusal_TheRefusedReadIsLeftToThePanel', async () => {
    const onRefusal = vi.fn()
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(new Response('{}', { status: 403 })))
    const client = createApiClient({ baseUrl: '', getAccessToken: () => Promise.resolve('fake'), onRefusal, fetch })
    const { query } = host((signal) => client.get('/api/cases/1/comments', { signal }), { refusal: 'inline' })
    await flushPromises()

    expect(query.state.value).toBe('error')
    expect(onRefusal).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ refusal: 'inline' }))
  })

  it('UseApiQuery_ReloadWithDataOnScreen_KeepsTheDataStateWhileLoading', async () => {
    let calls = 0
    let release: (value: { n: number }) => void = () => undefined
    const { query } = host(() => {
      calls += 1
      return calls === 1 ? Promise.resolve({ n: 1 }) : new Promise<{ n: number }>((resolve) => { release = resolve })
    })
    await flushPromises()

    const reloading = query.reload()
    await nextTick()

    expect(query.loading.value).toBe(true)
    expect(query.state.value).toBe('data')
    release({ n: 2 })
    await reloading
    expect(query.data.value).toEqual({ n: 2 })
    expect(query.state.value).toBe('data')
  })

  it('UseApiQuery_WatchedSourceChanges_ShowsTheLoadingStateSoThePanelIsRebuilt', async () => {
    const id = ref('a')
    const { query } = host(() => new Promise<string>((resolve) => setTimeout(() => { resolve(id.value); }, 5)), { watch: [id] })
    await vi.waitFor(() => { expect(query.state.value).toBe('data'); })

    id.value = 'b'
    await nextTick()

    expect(query.state.value).toBe('loading')
  })

  it('UseApiQuery_WatchedSourceWithKeepOnWatch_UpdatesInPlace', async () => {
    const id = ref('a')
    const { query } = host(() => new Promise<string>((resolve) => setTimeout(() => { resolve(id.value); }, 5)), { watch: [id], keepOnWatch: true })
    await vi.waitFor(() => { expect(query.state.value).toBe('data'); })

    id.value = 'b'
    await nextTick()

    expect(query.state.value).toBe('data')
    await vi.waitFor(() => { expect(query.data.value).toBe('b'); })
  })
})
