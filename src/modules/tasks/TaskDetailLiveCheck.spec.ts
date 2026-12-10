import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { createIdleMonitor, type SessionChannel, type SessionMessage } from '../../session/idle'
import { useSessionStore } from '../../stores/session'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import { setTabVisibility } from '../../test/visibility'
import { caseView, DETAIL_CASE_ID, OTHER_USER_ID, taskView } from '../cases/detailFixtures'
import TaskDetailView from './TaskDetailView.vue'

/** How often an open record is read again (ADR-0065 decision 3). */
const CHECK_MS = 60_000

const TASK_ID = '00000000-0000-4000-8000-000000000f11'
const RECORD = `/api/tasks/${TASK_ID}`
const HISTORY = `/api/tasks/${TASK_ID}/history`

/** The task as the API sends it: with the last editor and the time of the last change, as a case carries them. */
function task(title: string, version: number, lastUpdatedByUserId: string): unknown {
  return {
    ...taskView(TASK_ID, title, { status: 'InProgress', dueDate: '2026-11-04', version }),
    lastUpdatedAt: '2026-11-04T08:00:00Z',
    lastUpdatedByUserId,
  }
}

const OPENED = task('Check the documents', 1, OTHER_USER_ID)
const CHANGED_BY_ANOTHER = task('Check the documents again', 2, OTHER_USER_ID)

const NEWEST_ENTRY = {
  id: '00000000-0000-4000-8000-000000000b19',
  occurredAt: '2026-11-04T08:00:00Z',
  actorUserId: OTHER_USER_ID,
  actorName: 'Bea Example',
  isCrossTenant: false,
  action: 'Updated',
  beforeValues: '{"Title":"Check the documents"}',
  afterValues: '{"Title":"Check the documents again"}',
  reason: null,
}

/** What the fake API answers: each function returns the answer or throws the refusal. */
interface World {
  record: () => unknown
  history: () => unknown
}

function install(state: World): FakeApi {
  return installFakeApi((path) => {
    const bare = path.split('?')[0] ?? ''
    if (bare === RECORD) {
      return state.record()
    }
    if (bare === HISTORY) {
      return state.history()
    }
    if (bare === `/api/cases/${DETAIL_CASE_ID}`) {
      return caseView({ caseNumber: 'SV-26-01169', caseType: 'Servicing' })
    }
    if (bare.startsWith(`/api/cases/${DETAIL_CASE_ID}/documents`) || bare.startsWith(`${RECORD}/comments`) || bare.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    throw new Error(`unexpected ${path}`)
  })
}

function world(overrides: Partial<World> = {}): World {
  return { record: () => OPENED, history: () => ({ items: [NEWEST_ENTRY], nextCursor: null }), ...overrides }
}

const mounted: VueWrapper[] = []

async function open(): Promise<VueWrapper> {
  seedSession(sampleMe({ permissions: ['content.view', 'task.execute', 'audit.view'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/tasks/${TASK_ID}`)
  const wrapper = mount(TaskDetailView, { global: { plugins: [router] }, attachTo: document.body })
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

describe('an open task checks its own version (IFALink-qe04)', () => {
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

  it('IFALink_qe04_TaskOpen_IsReadAgainEverySixtySeconds', async () => {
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

  it('IFALink_qe04_TaskOpen_TabHidden_ReadsNothing_AndReadsAtOnceWhenVisibleAgain', async () => {
    const fake = install(world())
    await open()

    setTabVisibility('hidden')
    await pass(CHECK_MS * 5)
    expect(reads(fake, RECORD)).toBe(1)

    setTabVisibility('visible')
    await pass(0)
    expect(reads(fake, RECORD)).toBe(2)
  })

  it('IFALink_qe04_TaskClosedOrSignedOut_ReadsNothingMore', async () => {
    const fake = install(world())
    const wrapper = await open()
    await pass(CHECK_MS)
    expect(reads(fake, RECORD)).toBe(2)

    useSessionStore().clear()
    await pass(CHECK_MS * 3)
    expect(reads(fake, RECORD)).toBe(2)

    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    setTabVisibility('hidden')
    setTabVisibility('visible')
    await pass(CHECK_MS * 3)
    expect(reads(fake, RECORD)).toBe(2)
  })

  it('IFALink_qe04_TaskChangedByAnotherUser_SaysWho_AndKeepsTheVersionOnScreen_UntilShowChanges', async () => {
    let current = OPENED
    const fake = install(world({ record: () => current }))
    const wrapper = await open()

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)

    expect(wrapper.text()).toContain('Updated by Bea Example just now')
    expect(reads(fake, HISTORY)).toBe(1)
    expect(wrapper.get('h1').text()).toBe('Check the documents')

    await button(wrapper, 'Show changes')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('h1').text()).toBe('Check the documents again')
    expect(wrapper.text()).not.toContain('just now')
  })

  it('IFALink_qe04_TaskChangedByTheUserThemself_ShowsNoNotice_AndReadsNoHistory', async () => {
    let current = OPENED
    const fake = install(world({ record: () => current }))
    const wrapper = await open()

    current = task('Check the documents again', 2, FAKE_USER_ID)
    await pass(CHECK_MS)

    expect(reads(fake, RECORD)).toBe(2)
    expect(wrapper.text()).not.toContain('just now')
    expect(button(wrapper, 'Show changes')).toBeUndefined()
    expect(reads(fake, HISTORY)).toBe(0)
  })

  it('IFALink_qe04_TaskChangedByAnotherUser_HistoryRefused_SaysUpdatedJustNow', async () => {
    let current = OPENED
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
  })

  it('IFALink_qe04_TaskChangedByAnotherUser_TypedCommentIsKept', async () => {
    let current = OPENED
    install(world({ record: () => current }))
    const wrapper = await open()
    await commentBox(wrapper).setValue('Waiting on the signed page')

    current = CHANGED_BY_ANOTHER
    await pass(CHECK_MS)
    expect(wrapper.text()).toContain('Updated by Bea Example just now')
    expect((commentBox(wrapper).element as HTMLTextAreaElement).value).toBe('Waiting on the signed page')

    await button(wrapper, 'Show changes')?.trigger('click')
    await flushPromises()

    expect((commentBox(wrapper).element as HTMLTextAreaElement).value).toBe('Waiting on the signed page')
  })

  it('IFALink_qe04_TaskBackgroundRead_ServerError_IsSilent', async () => {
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
    expect(wrapper.get('h1').text()).toBe('Check the documents')
    expect(wrapper.text()).not.toContain('The service is unavailable.')
  })

  it('IFALink_qe04_TaskBackgroundRead_NotFound_SaysSo_AsAnyReadOfTheTaskDoes', async () => {
    let calls = 0
    install(
      world({
        record: () => {
          calls += 1
          if (calls > 1) {
            throw problem(404, 'task.not-found', 'Not found')
          }
          return OPENED
        },
      }),
    )
    const wrapper = await open()

    await pass(CHECK_MS)

    expect(wrapper.text()).toContain('Task not found. It may be outside your scope.')
  })
})

describe('an open task checks its version without counting as activity (IFALink-qe04)', () => {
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

  it('IFALink_qe04_TaskBackgroundRead_IsNotUserActivity_AndDoesNotPostponeTheIdleWarning', async () => {
    const fake = install(world())
    await open()
    const post = vi.fn<(message: SessionMessage) => void>()
    const channel: SessionChannel = { post, subscribe: () => () => undefined, close: () => undefined }
    const onWarning = vi.fn<(endsAt: number) => void>()
    const startedAt = Date.now()
    const monitor = createIdleMonitor({ timeoutMs: 150_000, warningMs: 30_000, channel, onWarning, onActive: vi.fn(), onTimeout: vi.fn(), onRemoteSignOut: vi.fn() })
    monitor.start(window)
    post.mockClear()

    await pass(CHECK_MS * 2)

    expect(reads(fake, RECORD)).toBe(3)
    expect(onWarning).toHaveBeenCalledTimes(1)
    expect(onWarning).toHaveBeenCalledWith(startedAt + 150_000)
    expect(post.mock.calls.filter(([message]) => message.type === 'activity')).toEqual([])
    monitor.stop()
  })
})
