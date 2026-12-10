import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApi, type ApiError } from '../api/client'
import { installFakeApi, problem } from '../test/api'
import { deferred, installCachedApi, TENANT_ALPHA_ID, TENANT_BETA_ID, viewingTenant } from '../test/cachedApi'
import { sampleMe, seedSession } from '../test/session'
import { useSessionStore, type MeView } from '../stores/session'
import { useKeysetList, type KeysetList, type KeysetPage } from './useKeysetList'

/** A first page with side data, as the policy list's total is. */
type CountedPage = KeysetPage<string, number>

interface OpenList {
  list: KeysetList<string>
  /** What each render showed, the first one first: the view state and the rows. */
  frames: string[]
  /** The side data restored from the cache, in order. */
  restored: number[]
  close: () => void
}

type FetchPage = (cursor: string | null, signal: AbortSignal) => Promise<CountedPage>

function page(items: string[], nextCursor: string | null = null): CountedPage {
  return { items, nextCursor, side: items.length }
}

const closers: (() => void)[] = []

/** Opens a screen with the list. `filter` is its one filter. */
function open(fetchPage: FetchPage, filter = ref(''), cached = true): OpenList {
  let list: KeysetList<string> | undefined
  const frames: string[] = []
  const restored: number[] = []
  const wrapper = mount(
    defineComponent({
      setup() {
        const opened = useKeysetList<string, number>(fetchPage, [filter], {
          keepOnWatch: true,
          ...(cached
            ? {
                cache: {
                  list: 'cases',
                  filters: () => ({ search: filter.value }),
                  restore: (count: number) => {
                    restored.push(count)
                  },
                },
              }
            : {}),
        })
        list = opened
        return () => {
          frames.push([opened.state.value, opened.items.value.join(', ')].join(': '))
          return null
        }
      },
    }),
  )
  if (list === undefined) {
    throw new Error('The list was not created.')
  }
  const close = (): void => {
    wrapper.unmount()
  }
  closers.push(close)
  return { list, frames, restored, close }
}

/** Opens the list, lets it load the rows and leaves it. */
async function visit(items: string[], filter = ''): Promise<void> {
  const opened = open(() => Promise.resolve(page(items)), ref(filter))
  await flushPromises()
  expect(opened.list.items.value).toEqual(items)
  opened.close()
}

const never: FetchPage = () => new Promise<CountedPage>(() => undefined)

async function loadProfile(me: MeView): Promise<void> {
  installFakeApi((path) => (path === '/api/platform/me' ? { userId: me.userId, permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' } : me))
  await useSessionStore().load()
}

describe('useKeysetList with the list cache (IFALink-qe01)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession()
  })

  afterEach(() => {
    for (const close of closers.splice(0)) {
      close()
    }
    vi.unstubAllGlobals()
  })

  it('Reopened_ShowsTheRowsInTheFirstFrameWhileTheFirstPageIsRead_ThenTheAnswerReplacesThem', async () => {
    await visit(['old'])
    const answer = deferred<CountedPage>()
    const fetchPage = vi.fn<FetchPage>(() => answer.promise)

    const { list, frames, restored } = open(fetchPage)

    expect(frames).toEqual(['data: old'])
    expect(list.refreshing.value).toBe(true)
    expect(restored).toEqual([1])
    expect(fetchPage).toHaveBeenCalledTimes(1)
    expect(fetchPage).toHaveBeenCalledWith(null, expect.any(AbortSignal))

    answer.resolve(page(['new 1', 'new 2'], 'c1'))
    await flushPromises()

    expect(list.items.value).toEqual(['new 1', 'new 2'])
    expect(list.refreshing.value).toBe(false)
    expect(list.hasMore.value).toBe(true)
    expect(frames.filter((frame) => frame.startsWith('loading'))).toEqual([])
    expect(open(never).frames).toEqual(['data: new 1, new 2'])
  })

  it('WithoutTheOption_ReopenedList_ShowsTheLoadingState', async () => {
    await visit(['old'])
    const first = open(() => Promise.resolve(page(['old'])), ref(''), false)
    await flushPromises()
    first.close()

    expect(open(never, ref(''), false).frames).toEqual(['loading: '])
  })

  it('LoadMore_IsNotKept_ReopenedListShowsTheFirstPageOnly', async () => {
    const { list, close } = open((cursor) => Promise.resolve(cursor === null ? page(['a'], 'c1') : page(['b'])))
    await flushPromises()
    await list.loadMore()
    expect(list.items.value).toEqual(['a', 'b'])
    close()

    expect(open(never).frames).toEqual(['data: a'])
  })

  it('LoadMore_AskedWhileTheKeptRowsRefresh_NeverMixesOldAndNewPages', async () => {
    const first = open(() => Promise.resolve(page(['old 1'], 'old cursor')))
    await flushPromises()
    first.close()
    const refresh = deferred<CountedPage>()
    const more = deferred<CountedPage>()
    const { list } = open((cursor) => (cursor === null ? refresh.promise : more.promise))

    const asked = list.loadMore()
    refresh.resolve(page(['new 1']))
    await flushPromises()
    more.resolve(page(['old 2']))
    await asked
    await flushPromises()

    expect(list.items.value).toEqual(['new 1'])
  })

  it('FilterChanged_EachFilterKeepsItsOwnRows', async () => {
    const filter = ref('a')
    const { close } = open(() => Promise.resolve(page([`row of ${filter.value}`])), filter)
    await flushPromises()
    filter.value = 'b'
    await flushPromises()
    close()

    expect(open(never, ref('a')).frames).toEqual(['data: row of a'])
    expect(open(never, ref('b')).frames).toEqual(['data: row of b'])
    expect(open(never, ref('c')).frames).toEqual(['loading: '])
  })

  it('FilterChangedAsTheAnswerArrives_TheRowsAreNeverKeptUnderTheNewFilter', async () => {
    const answer = deferred<CountedPage>()
    const filter = ref('a')
    const { close } = open(() => (filter.value === 'a' ? answer.promise : never(null, new AbortController().signal)), filter)

    answer.resolve(page(['row of a']))
    filter.value = 'b'
    await flushPromises()
    close()

    expect(open(never, ref('b')).frames).toEqual(['loading: '])
  })

  describe('a read that fails', () => {
    it.each<[string, ApiError]>([
      ['ServerError', problem(500, '', 'Failed.')],
      ['Unreachable', problem(0, 'network.unreachable', 'Not reached.')],
      ['NotSignedIn', problem(401, 'authentication.required', 'Sign in.')],
      ['Refused', problem(403, 'permission.not-granted', 'Not permitted.')],
    ])('Refresh_%s_ShowsTheErrorAndForgetsTheListsRows', async (_name, failure) => {
      await visit(['old'])
      await visit(['filtered'], 'smit')

      const { list, close } = open(() => Promise.reject(failure))
      await flushPromises()

      expect(list.state.value).toBe('error')
      expect(list.error.value).toBe(failure)
      close()
      expect(open(never).frames).toEqual(['loading: '])
      // ADR-0064, 6: a refusal or failure clears the list's entries, whatever their filters.
      expect(open(never, ref('smit')).frames).toEqual(['loading: '])
    })

    it('Refresh_RefusalReplacesTheScreenBeforeTheErrorArrives_TheRowsAreForgotten', async () => {
      await visit(['old'])
      // The client's refusal handler opens the not-permitted view, which unmounts the list before its read has failed.
      let leave: () => void = () => undefined
      installCachedApi(
        () => ({ status: 403, body: { title: 'Not permitted.', code: 'permission.not-granted' } }),
        async () => {
          leave()
          await nextTick()
        },
      )
      const opened = open((_cursor, signal) => useApi().get<CountedPage>('/api/cases', { signal }))
      leave = opened.close
      await flushPromises()

      expect(open(never).frames).toEqual(['loading: '])
    })

    it('LoadMore_Refused_TheRowsAreForgotten', async () => {
      const { list, close } = open((cursor) => (cursor === null ? Promise.resolve(page(['a'], 'c1')) : Promise.reject(problem(403, 'permission.not-granted', 'Not permitted.'))))
      await flushPromises()
      await list.loadMore()
      close()

      expect(open(never).frames).toEqual(['loading: '])
    })
  })

  describe('one tenant or user never sees the rows of another', () => {
    it('TwoTenantsViewedOneAfterTheOther_NoFrameHoldsTheOthersRows', async () => {
      await loadProfile(viewingTenant(TENANT_ALPHA_ID))
      await visit(['row of alpha'])

      await loadProfile(viewingTenant(TENANT_BETA_ID))
      const beta = open(() => Promise.resolve(page(['row of beta'])))
      await flushPromises()
      beta.close()
      expect(beta.frames[0]).toBe('loading: ')
      expect(beta.restored).toEqual([])
      expect(beta.frames.join()).not.toContain('alpha')

      await loadProfile(viewingTenant(TENANT_ALPHA_ID))
      const alpha = open(never)
      expect(alpha.frames).toEqual(['loading: '])
    })

    it('AnswerRequestedInOneTenantArrivesInAnother_NeitherShowsIt', async () => {
      await loadProfile(viewingTenant(TENANT_ALPHA_ID))
      const answer = deferred<CountedPage>()
      open(() => answer.promise)

      await loadProfile(viewingTenant(TENANT_BETA_ID))
      answer.resolve(page(['row of alpha']))
      await flushPromises()

      expect(open(never).frames).toEqual(['loading: '])
      await loadProfile(viewingTenant(TENANT_ALPHA_ID))
      expect(open(never).frames).toEqual(['loading: '])
    })

    it.each([
      ['TheSameUser', sampleMe()],
      ['AnotherUser', sampleMe({ userId: '00000000-0000-4000-8000-000000000002' })],
    ])('AnswerRequestedBeforeASignOutArrivesAfter%sSignsIn_IsNotShown', async (_name, next) => {
      const answer = deferred<CountedPage>()
      open(() => answer.promise)

      useSessionStore().clear()
      seedSession(next)
      answer.resolve(page(['row from before']))
      await flushPromises()

      expect(open(never).frames).toEqual(['loading: '])
    })
  })

  it('AnswerRequestedBeforeAWriteArrivesAfterIt_IsNotShownAsCurrent', async () => {
    const answer = deferred<{ status: number; body: CountedPage }>()
    installCachedApi((method) => (method === 'GET' ? answer.promise : { status: 200, body: {} }))
    const { list, close } = open((_cursor, signal) => useApi().get<CountedPage>('/api/cases', { signal }))

    await useApi().post('/api/cases/00000000-0000-4000-8000-000000000c11/cancel', {})
    answer.resolve({ status: 200, body: page(['row before the change']) })
    await flushPromises()
    expect(list.items.value).toEqual(['row before the change'])
    close()

    expect(open(never).frames).toEqual(['loading: '])
  })

  it.each<[string, ApiError]>([
    ['ServerError', problem(500, '', 'Failed.')],
    ['Unreachable', problem(0, 'network.unreachable', 'Not reached.')],
  ])('Reopened_RefreshFails_%s_TheKeptRowsLeaveTheListAsWellAsTheScreen', async (_name, failure) => {
    const first = open(() => Promise.resolve(page(['old 1'], 'old cursor')))
    await flushPromises()
    first.close()

    const { list, frames } = open(() => Promise.reject(failure))
    expect(frames).toEqual(['data: old 1'])
    await flushPromises()

    expect(list.state.value).toBe('error')
    expect(list.items.value).toEqual([])
    expect(list.hasMore.value).toBe(false)
  })

  it('SuperUserViewingATenant_ReopenedList_ShowsTheLoadingState', async () => {
    // The API answers for the one selection open on the server, which another tab can change: nothing is kept.
    await loadProfile(viewingTenant(TENANT_ALPHA_ID))
    await visit(['row of the viewed tenant'])

    const again = open(never)

    expect(again.frames).toEqual(['loading: '])
    expect(again.restored).toEqual([])
  })

  it('OpenedAndReopened_NothingIsWrittenToBrowserStorage', async () => {
    const opened = vi.fn()
    vi.stubGlobal('indexedDB', { open: opened })
    vi.stubGlobal('caches', { open: opened })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')

    await visit(['Smit'])
    expect(open(never).frames).toEqual(['data: Smit'])
    await flushPromises()

    expect(setItem).not.toHaveBeenCalled()
    expect(window.localStorage).toHaveLength(0)
    expect(window.sessionStorage).toHaveLength(0)
    expect(document.cookie).toBe('')
    expect(opened).not.toHaveBeenCalled()
    setItem.mockRestore()
  })
})
