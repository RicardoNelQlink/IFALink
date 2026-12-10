import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiClientOptions } from '../../api/client'
import { createAppRouter } from '../../router'
import { createIdleMonitor, type SessionChannel, type SessionMessage } from '../../session/idle'
import { useSessionStore } from '../../stores/session'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { deferred, installCachedApi } from '../../test/cachedApi'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import { setTabVisibility } from '../../test/visibility'
import type { CaseView, HistoryEntry } from './caseDetailApi'
import { STALE_VERSION } from './caseDetailApi'
import { caseView, COMMENT, DETAIL_CASE_ID, HISTORY_ENTRY, OTHER_USER_ID, TASK_ONE, TASK_SET, TASK_TWO } from './detailFixtures'
import CaseDetailView from './CaseDetailView.vue'

/** How often an open record is read again (ADR-0065 decision 3). */
const CHECK_MS = 60_000

const ALL = ['content.view', 'case.update', 'case.reassign', 'case.complete.override', 'task.execute', 'task.manage', 'audit.view']
const RECORD = `/api/cases/${DETAIL_CASE_ID}`
const HISTORY = `/api/cases/${DETAIL_CASE_ID}/history`

/** The case as the user opened it, and as another user left it a moment later. */
const OPENED = caseView({ description: 'Old description' })
const CHANGED_BY_ANOTHER = caseView({ version: 5, description: 'New description', lastUpdatedAt: '2026-11-04T08:00:00Z', lastUpdatedByUserId: OTHER_USER_ID })
const NEWEST_ENTRY: HistoryEntry = { ...HISTORY_ENTRY, id: '00000000-0000-4000-8000-000000000b09', occurredAt: '2026-11-04T08:00:00Z', actorUserId: OTHER_USER_ID, actorName: 'Bea Example' }

/** What the fake API answers: each function returns the answer, returns a promise of it, or throws the refusal. */
interface World {
  record: () => unknown
  history: () => unknown
  post: (path: string, body: unknown) => unknown
}

function world(overrides: Partial<World> = {}): World {
  return {
    record: () => OPENED,
    history: () => ({ items: [NEWEST_ENTRY, HISTORY_ENTRY], nextCursor: null }),
    post: () => OPENED,
    ...overrides,
  }
}

function answer(state: World, path: string, body: unknown): unknown {
  if (body !== undefined) {
    return state.post(path, body)
  }
  const bare = path.split('?')[0] ?? ''
  if (bare === RECORD) {
    return state.record()
  }
  if (bare === HISTORY) {
    return state.history()
  }
  if (bare === `${RECORD}/tab-counts`) {
    return { documents: 0, comments: 1, history: 2 }
  }
  if (bare === `${RECORD}/tasks`) {
    return [TASK_ONE, TASK_TWO]
  }
  if (bare === `${RECORD}/comments`) {
    return { items: [COMMENT], nextCursor: null }
  }
  if (bare === `${RECORD}/task-set`) {
    return TASK_SET
  }
  if (bare === `${RECORD}/legal-hold`) {
    return { onHold: false }
  }
  if (bare.startsWith('/api/lookups/') || bare.includes('/sla-overrides') || bare.endsWith('/documents')) {
    return { items: [], nextCursor: null }
  }
  if (OPENED.policyId !== null && bare === `/api/policies/${OPENED.policyId}`) {
    return { id: OPENED.policyId, status: 'Accepted' }
  }
  throw problem(404, 'not-found', 'Not found.')
}

function install(state: World): FakeApi {
  return installFakeApi((path, body) => answer(state, path, body))
}

const mounted: VueWrapper[] = []

async function open(url = `/cases/${DETAIL_CASE_ID}`): Promise<VueWrapper> {
  seedSession(sampleMe({ permissions: ALL }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(CaseDetailView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function reads(fake: FakeApi, path: string): number {
  return fake.get.mock.calls.filter(([called]) => (called.split('?')[0] ?? '') === path).length
}

async function pass(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function commentBox(wrapper: VueWrapper) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith('Add a comment'))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

describe('an open case checks its own version (IFALink-qe04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    setTabVisibility('visible')
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  // ---- B1: when the record is read again

  it('IFALink_qe04_CaseOpen_IsReadAgainEverySixtySeconds', async () => {
    const fake = install(world())
    await open()
    expect(reads(fake, RECORD)).toBe(1)

    await pass(CHECK_MS - 1000)
    expect(reads(fake, RECORD)).toBe(1)

    await pass(1000)
    expect(reads(fake, RECORD)).toBe(2)

    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(3)
  })

  it('IFALink_qe04_CaseOpen_TabHidden_ReadsNothing_AndReadsAtOnceWhenVisibleAgain', async () => {
    const fake = install(world())
    await open()

    await pass(CHECK_MS / 2)
    setTabVisibility('hidden')
    await pass(CHECK_MS * 5)
    expect(reads(fake, RECORD)).toBe(1)

    setTabVisibility('visible')
    await pass(0)
    expect(reads(fake, RECORD)).toBe(2)

    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(3)
  })

  it('IFALink_qe04_CaseClosed_ReadsNothingMore', async () => {
    const fake = install(world())
    const wrapper = await open()
    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(2)

    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    await pass(CHECK_MS * 3)
    setTabVisibility('hidden')
    setTabVisibility('visible')
    await pass(0)

    expect(reads(fake, RECORD)).toBe(2)
  })

  it('IFALink_qe04_CaseOpen_SignedOut_ReadsNothingMore', async () => {
    const fake = install(world())
    await open()
    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(2)

    useSessionStore().clear()
    await pass(CHECK_MS * 3)
    setTabVisibility('hidden')
    setTabVisibility('visible')
    await pass(0)

    expect(reads(fake, RECORD)).toBe(2)
  })

  it('IFALink_qe04_CaseOpen_ReadStillInFlight_NeverStartsASecond', async () => {
    const slow = deferred<unknown>()
    let calls = 0
    const fake = install(
      world({
        record: () => {
          calls += 1
          return calls === 2 ? slow.promise : OPENED
        },
      }),
    )
    await open()

    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(2)

    await pass(CHECK_MS * 2)
    setTabVisibility('hidden')
    setTabVisibility('visible')
    await pass(0)
    expect(reads(fake, RECORD)).toBe(2)

    slow.resolve(OPENED)
    await flushPromises()
    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(3)
  })

  // ---- B2: the notice

  it('IFALink_qe04_CaseChangedByAnotherUser_SaysWhoFromTheNewestHistoryEntry_AndOffersShowChanges', async () => {
    let current: CaseView = OPENED
    const fake = install(world({ record: () => current }))
    const wrapper = await open()
    expect(reads(fake, HISTORY)).toBe(0)

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)

    expect(wrapper.text()).toContain('Updated by Bea Example just now')
    expect(button(wrapper, 'Show changes')).toBeDefined()
    expect(reads(fake, HISTORY)).toBe(1)
  })

  it('IFALink_qe04_CaseChangedByTheUserThemself_ShowsNoNotice_AndReadsNoHistory', async () => {
    let current: CaseView = OPENED
    const fake = install(world({ record: () => current }))
    const wrapper = await open()

    current = caseView({ version: 5, description: 'New description', lastUpdatedByUserId: FAKE_USER_ID })
    await pass(CHECK_MS)

    expect(reads(fake, RECORD)).toBe(2)
    expect(wrapper.text()).not.toContain('just now')
    expect(button(wrapper, 'Show changes')).toBeUndefined()
    expect(reads(fake, HISTORY)).toBe(0)
  })

  it('IFALink_qe04_CaseUnchanged_ShowsNoNotice_AndReadsNoHistory', async () => {
    const fake = install(world())
    const wrapper = await open()

    await pass(CHECK_MS * 2)

    expect(reads(fake, RECORD)).toBe(3)
    expect(wrapper.text()).not.toContain('just now')
    expect(button(wrapper, 'Show changes')).toBeUndefined()
    expect(reads(fake, HISTORY)).toBe(0)
  })

  it('IFALink_qe04_CaseChangedByAnotherUser_HistoryRefused_SaysUpdatedJustNow', async () => {
    let current: CaseView = OPENED
    install(
      world({
        record: () => current,
        history: () => {
          throw problem(403, 'permission.not-granted', 'You are not permitted to do this.')
        },
      }),
    )
    const wrapper = await open()

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)

    expect(wrapper.text()).toContain('Updated just now')
    expect(wrapper.text()).not.toContain('Updated by')
    expect(wrapper.text()).not.toContain('You are not permitted to do this.')
    expect(button(wrapper, 'Show changes')).toBeDefined()
  })

  it('IFALink_qe04_CaseChangedByAnotherUser_NewestHistoryEntryHasNoName_SaysUpdatedJustNow', async () => {
    let current: CaseView = OPENED
    install(world({ record: () => current, history: () => ({ items: [{ ...NEWEST_ENTRY, actorName: null }], nextCursor: null }) }))
    const wrapper = await open()

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)

    expect(wrapper.text()).toContain('Updated just now')
    expect(wrapper.text()).not.toContain('Updated by')
  })

  // ---- B3: nothing changes until the user chooses

  it('IFALink_qe04_CaseChangedByAnotherUser_KeepsTheVersionOnScreen_UntilShowChanges', async () => {
    let current: CaseView = OPENED
    install(world({ record: () => current }))
    const wrapper = await open()

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)
    expect(wrapper.text()).toContain('Old description')
    expect(wrapper.text()).not.toContain('New description')
    await pass(CHECK_MS)
    expect(wrapper.text()).toContain('Old description')

    await button(wrapper, 'Show changes')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('New description')
    expect(wrapper.text()).not.toContain('Old description')
    expect(wrapper.text()).not.toContain('just now')
    expect(button(wrapper, 'Show changes')).toBeUndefined()
  })

  it('IFALink_qe04_CaseChangedByAnotherUser_TypedCommentIsKept_WhenTheNoticeShowsAndWhenShowChangesIsChosen', async () => {
    let current: CaseView = OPENED
    install(world({ record: () => current }))
    const wrapper = await open(`/cases/${DETAIL_CASE_ID}?tab=comments`)
    await commentBox(wrapper).setValue('Draft note for the client file')

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)
    expect(wrapper.text()).toContain('Updated by Bea Example just now')
    expect((commentBox(wrapper).element as HTMLTextAreaElement).value).toBe('Draft note for the client file')

    await button(wrapper, 'Show changes')?.trigger('click')
    await flushPromises()

    expect((commentBox(wrapper).element as HTMLTextAreaElement).value).toBe('Draft note for the client file')
  })

  it('IFALink_qe04_CaseChangedByAnotherUser_AnActionBeforeShowChanges_IsSentWithTheVersionOnScreen', async () => {
    const opened = caseView({ status: 'NotYetStarted' })
    let current: CaseView = opened
    const state = world({
      record: () => current,
      post: () => {
        throw problem(409, STALE_VERSION, 'Someone else changed this case. Show the latest version and try again.')
      },
    })
    const fake = install(state)
    const wrapper = await open()

    current = caseView({ status: 'InProgress', version: 5, lastUpdatedByUserId: OTHER_USER_ID })
    await pass(CHECK_MS)
    expect(wrapper.text()).toContain('Updated by Bea Example just now')

    await button(wrapper, 'Start case')?.trigger('click')
    await flushPromises()
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Start case')?.trigger('click')
    await flushPromises()

    // The API's version check refuses it, as it does today.
    expect(fake.post).toHaveBeenCalledWith(`${RECORD}/start`, { version: 4 })
  })

  // ---- B4: a failed background read

  it('IFALink_qe04_CaseBackgroundRead_ServerError_IsSilent_AndTheNextCheckStillRuns', async () => {
    let calls = 0
    const fake = install(
      world({
        record: () => {
          calls += 1
          if (calls === 2) {
            throw problem(500, 'server.error', 'The service is unavailable.')
          }
          return OPENED
        },
      }),
    )
    const wrapper = await open()

    await pass(CHECK_MS)

    expect(reads(fake, RECORD)).toBe(2)
    expect(wrapper.get('h1').text()).toContain('NB-26-00021')
    expect(wrapper.text()).toContain('Old description')
    expect(wrapper.text()).not.toContain('The service is unavailable.')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(3)
  })

  it('IFALink_qe04_CaseBackgroundRead_NotFound_ShowsCaseNotFound_AsAnyReadOfTheCaseDoes', async () => {
    let calls = 0
    install(
      world({
        record: () => {
          calls += 1
          if (calls > 1) {
            throw problem(404, 'case.not-found', 'The case was not found.')
          }
          return OPENED
        },
      }),
    )
    const wrapper = await open()

    await pass(CHECK_MS)

    expect(wrapper.get('[role="alert"]').text()).toContain('Case not found')
  })

  it('IFALink_qe04_CaseBackgroundRead_Refused_ShowsTheRefusal_AsAnyReadOfTheCaseDoes', async () => {
    let calls = 0
    install(
      world({
        record: () => {
          calls += 1
          if (calls > 1) {
            throw problem(403, 'permission.not-granted', 'You are not permitted to do this.')
          }
          return OPENED
        },
      }),
    )
    const wrapper = await open()

    await pass(CHECK_MS)

    expect(wrapper.get('[role="alert"]').text()).toContain('You are not permitted to do this.')
  })

  it.each([
    [401, 'authentication.required', 'Sign in to continue.'],
    [403, 'permission.not-granted', 'You are not permitted to do this.'],
  ])('IFALink_qe04_CaseBackgroundRead_%i_GoesToTheSessionsRefusalHandler_AsAnyReadDoes', async (status, code, title) => {
    let calls = 0
    const onRefusal = vi.fn<NonNullable<ApiClientOptions['onRefusal']>>()
    const state = world()
    installCachedApi((method, path) => {
      if ((path.split('?')[0] ?? '') === RECORD) {
        calls += 1
        if (calls > 1) {
          return { status, body: { status, code, title, correlationId: 'corr-0001' } }
        }
      }
      try {
        return { status: 200, body: answer(state, path, method === 'GET' ? undefined : {}) }
      } catch (caught) {
        const error = caught instanceof ApiError ? caught : problem(500, 'server.error', 'Something went wrong.')
        return { status: error.status, body: { status: error.status, code: error.code, title: error.title } }
      }
    }, onRefusal)
    await open()
    expect(onRefusal).not.toHaveBeenCalled()

    await pass(CHECK_MS)

    expect(onRefusal).toHaveBeenCalledWith(expect.objectContaining({ status, code }), expect.objectContaining({ method: 'GET', path: RECORD }))
  })
})

describe('an open case checks its version without counting as activity (IFALink-qe04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_qe04_CaseBackgroundRead_IsNotUserActivity_AndDoesNotPostponeTheIdleWarningOrSignOut', async () => {
    const fake = install(world())
    await open()
    const post = vi.fn<(message: SessionMessage) => void>()
    const channel: SessionChannel = { post, subscribe: () => () => undefined, close: () => undefined }
    const onWarning = vi.fn<(endsAt: number) => void>()
    const onTimeout = vi.fn<() => void>()
    const startedAt = Date.now()
    const monitor = createIdleMonitor({ timeoutMs: 150_000, warningMs: 30_000, channel, onWarning, onActive: vi.fn(), onTimeout, onRemoteSignOut: vi.fn() })
    monitor.start(window)
    post.mockClear()

    await pass(CHECK_MS * 2)

    expect(reads(fake, RECORD)).toBe(3)
    // Two background reads, and the warning still comes 120 seconds after the user's last activity.
    expect(onWarning).toHaveBeenCalledTimes(1)
    expect(onWarning).toHaveBeenCalledWith(startedAt + 150_000)

    await pass(30_000)

    expect(onTimeout).toHaveBeenCalledTimes(1)
    expect(post.mock.calls.filter(([message]) => message.type === 'activity')).toEqual([])
    monitor.stop()
  })
})
