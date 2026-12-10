import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hub = vi.hoisted(() => {
  const state = {
    handlers: new Map<string, (...args: unknown[]) => void>(),
    reconnected: null as (() => void) | null,
    closed: null as (() => void) | null,
    options: null as { accessTokenFactory?: () => Promise<string> } | null,
    url: '',
    start: null as unknown as ReturnType<typeof import('vitest').vi.fn>,
    stop: null as unknown as ReturnType<typeof import('vitest').vi.fn>,
    built: 0,
  }
  return state
})

vi.mock('@microsoft/signalr', () => ({
  LogLevel: { None: 6 },
  HubConnectionBuilder: class {
    withUrl(url: string, options: { accessTokenFactory?: () => Promise<string> }) {
      hub.url = url
      hub.options = options
      return this
    }
    withAutomaticReconnect() {
      return this
    }
    configureLogging() {
      return this
    }
    build() {
      hub.built += 1
      return {
        on: (name: string, handler: (...args: unknown[]) => void) => hub.handlers.set(name, handler),
        onreconnected: (handler: () => void) => (hub.reconnected = handler),
        onclose: (handler: () => void) => (hub.closed = handler),
        start: hub.start,
        stop: hub.stop,
      }
    }
  },
}))

import { createNotificationLive, NOTIFICATION_RECEIVED } from './notificationLive'
import { pushedNotification } from './fixtures'

function make() {
  const onRefresh = vi.fn()
  const getAccessToken = vi.fn(() => Promise.resolve('fake-token'))
  const live = createNotificationLive({ url: 'https://api.example.org/hubs/notifications', getAccessToken, onRefresh, retryMs: 1000 })
  return { live, onRefresh, getAccessToken }
}

describe('createNotificationLive', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    hub.handlers.clear()
    hub.reconnected = null
    hub.closed = null
    hub.built = 0
    hub.start = vi.fn(() => Promise.resolve())
    hub.stop = vi.fn(() => Promise.resolve())
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('Start_Called_ConnectsToTheHubWithAFreshTokenEachTimeAndReadsTheList', async () => {
    const { live, onRefresh, getAccessToken } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(hub.url).toBe('https://api.example.org/hubs/notifications')
    expect(hub.start).toHaveBeenCalledTimes(1)
    expect(onRefresh).toHaveBeenCalledTimes(2)
    await expect(hub.options?.accessTokenFactory?.()).resolves.toBe('fake-token')
    await hub.options?.accessTokenFactory?.()
    expect(getAccessToken).toHaveBeenCalledTimes(2)
  })

  it('Start_CalledTwice_KeepsOneConnection', async () => {
    const { live } = make()
    live.start()
    live.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(hub.built).toBe(1)
  })

  it('NotificationPushed_AfterConnect_ReadsTheListAgain', async () => {
    const { live, onRefresh } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    onRefresh.mockClear()

    hub.handlers.get(NOTIFICATION_RECEIVED)?.()

    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('Reconnected_AfterDrop_ReadsTheListAgain', async () => {
    const { live, onRefresh } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    onRefresh.mockClear()

    hub.reconnected?.()

    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('Stop_Called_ClosesTheConnectionAndIgnoresLaterPushes', async () => {
    const { live, onRefresh } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    onRefresh.mockClear()

    live.stop()
    hub.handlers.get(NOTIFICATION_RECEIVED)?.()

    expect(hub.stop).toHaveBeenCalledTimes(1)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('Start_ConnectionFails_KeepsTheListAndTriesAgainLater', async () => {
    hub.start = vi.fn().mockRejectedValueOnce(new Error('unreachable')).mockResolvedValue(undefined)
    const { live, onRefresh } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(hub.built).toBe(1)

    await vi.advanceTimersByTimeAsync(1000)

    expect(hub.built).toBe(2)
    expect(onRefresh).toHaveBeenCalledTimes(2)
  })

  it('Stop_BeforeRetry_CancelsTheRetry', async () => {
    hub.start = vi.fn(() => Promise.reject(new Error('unreachable')))
    const { live } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    live.stop()
    await vi.advanceTimersByTimeAsync(5000)

    expect(hub.built).toBe(1)
  })

  it('Closed_AfterReconnectAttemptsFail_ConnectsAgainLater', async () => {
    const { live } = make()
    live.start()
    await vi.advanceTimersByTimeAsync(0)

    hub.closed?.()
    await vi.advanceTimersByTimeAsync(1000)

    expect(hub.built).toBe(2)
  })

  it('Stop_WhileTheClientIsLoading_LeavesNoConnectionAndNoRetry', async () => {
    let release: (module: typeof import('@microsoft/signalr')) => void = () => undefined
    const loadSignalR = vi.fn(
      () => new Promise<typeof import('@microsoft/signalr')>((resolve) => (release = resolve)),
    )
    const live = createNotificationLive({
      url: 'https://api.example.org/hubs/notifications',
      getAccessToken: () => Promise.resolve('fake-token'),
      onRefresh: vi.fn(),
      retryMs: 1000,
      loadSignalR,
    })
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    live.stop()
    release(await import('@microsoft/signalr'))
    await vi.advanceTimersByTimeAsync(5000)

    expect(hub.built).toBe(0)
    expect(hub.start).not.toHaveBeenCalled()
    expect(loadSignalR).toHaveBeenCalledTimes(1)
  })

  it('Start_ClientFailsToLoad_KeepsTheListAndTriesAgainLater', async () => {
    const onRefresh = vi.fn()
    const loadSignalR = vi
      .fn<() => Promise<typeof import('@microsoft/signalr')>>()
      .mockRejectedValueOnce(new Error('chunk unreachable'))
      .mockImplementation(() => import('@microsoft/signalr'))
    const live = createNotificationLive({
      url: 'https://api.example.org/hubs/notifications',
      getAccessToken: () => Promise.resolve('fake-token'),
      onRefresh,
      retryMs: 1000,
      loadSignalR,
    })
    live.start()
    await vi.advanceTimersByTimeAsync(0)

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(hub.built).toBe(0)

    await vi.advanceTimersByTimeAsync(1000)

    expect(loadSignalR).toHaveBeenCalledTimes(2)
    expect(hub.built).toBe(1)
    expect(onRefresh).toHaveBeenCalledTimes(2)
  })

  it('Start_CalledTwiceWhileTheClientIsLoading_BuildsOneHub', async () => {
    let release: (module: typeof import('@microsoft/signalr')) => void = () => undefined
    const loadSignalR = vi.fn(
      () => new Promise<typeof import('@microsoft/signalr')>((resolve) => (release = resolve)),
    )
    const onRefresh = vi.fn()
    const live = createNotificationLive({
      url: 'https://api.example.org/hubs/notifications',
      getAccessToken: () => Promise.resolve('fake-token'),
      onRefresh,
      retryMs: 1000,
      loadSignalR,
    })
    live.start()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    release(await import('@microsoft/signalr'))
    await vi.advanceTimersByTimeAsync(0)

    expect(loadSignalR).toHaveBeenCalledTimes(1)
    expect(hub.built).toBe(1)
    expect(onRefresh).toHaveBeenCalledTimes(2)
  })

  it('Start_AfterStopWhileTheClientIsLoading_ConnectsOnceForTheNewRun', async () => {
    const releases: Array<(module: typeof import('@microsoft/signalr')) => void> = []
    const loadSignalR = vi.fn(
      () => new Promise<typeof import('@microsoft/signalr')>((resolve) => releases.push(resolve)),
    )
    const live = createNotificationLive({
      url: 'https://api.example.org/hubs/notifications',
      getAccessToken: () => Promise.resolve('fake-token'),
      onRefresh: vi.fn(),
      retryMs: 1000,
      loadSignalR,
    })
    live.start()
    live.stop()
    live.start()
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    const loaded = await import('@microsoft/signalr')
    releases.forEach((release) => {
      release(loaded)
    })
    await vi.advanceTimersByTimeAsync(0)

    expect(loadSignalR).toHaveBeenCalledTimes(2)
    expect(hub.built).toBe(1)
    expect(hub.start).toHaveBeenCalledTimes(1)
  })
})

describe('createNotificationLive passes pushed notifications on (IFALink-qe04)', () => {
  const CASE_ID = '00000000-0000-4000-8000-000000000c11'

  beforeEach(() => {
    vi.useFakeTimers()
    hub.handlers.clear()
    hub.reconnected = null
    hub.closed = null
    hub.built = 0
    hub.start = vi.fn(() => Promise.resolve())
    hub.stop = vi.fn(() => Promise.resolve())
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  async function connected() {
    const onRefresh = vi.fn()
    const onNotification = vi.fn()
    const live = createNotificationLive({
      url: 'https://api.example.org/hubs/notifications',
      getAccessToken: () => Promise.resolve('fake-token'),
      onRefresh,
      onNotification,
      retryMs: 1000,
    })
    live.start()
    await vi.advanceTimersByTimeAsync(0)
    onRefresh.mockClear()
    return { live, onRefresh, onNotification }
  }

  it('IFALink_qe04_NotificationPushed_WithTheStoredNotification_PassesItOnAndReadsTheListAgain', async () => {
    const { onRefresh, onNotification } = await connected()
    const pushed = pushedNotification('CaseAssigned', 'Case', CASE_ID)

    hub.handlers.get(NOTIFICATION_RECEIVED)?.(pushed)

    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(onNotification).toHaveBeenCalledTimes(1)
    expect(onNotification).toHaveBeenCalledWith(pushed)
  })

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['text', 'CaseAssigned'],
    ['an array', [pushedNotification('CaseAssigned', 'Case', CASE_ID)]],
    ['no link identifier', { ...pushedNotification('CaseAssigned', 'Case', CASE_ID), linkEntityId: undefined }],
    ['a numeric link identifier', { ...pushedNotification('CaseAssigned', 'Case', CASE_ID), linkEntityId: 42 }],
    ['no link type', { ...pushedNotification('CaseAssigned', 'Case', CASE_ID), linkEntityType: null }],
    ['no type', { ...pushedNotification('CaseAssigned', 'Case', CASE_ID), type: undefined }],
  ])('IFALink_qe04_NotificationPushed_WithAnUnexpectedPayload_%s_OnlyReadsTheListAgain', async (_name, payload) => {
    const { onRefresh, onNotification } = await connected()

    const valid = pushedNotification('CaseAssigned', 'Case', CASE_ID)

    hub.handlers.get(NOTIFICATION_RECEIVED)?.(payload)
    hub.handlers.get(NOTIFICATION_RECEIVED)?.(valid)

    expect(onRefresh).toHaveBeenCalledTimes(2)
    expect(onNotification).toHaveBeenCalledTimes(1)
    expect(onNotification).toHaveBeenCalledWith(valid)
  })

  it('IFALink_qe04_Reconnected_ReadsTheListAgainButPassesNoNotificationOn', async () => {
    const { onRefresh, onNotification } = await connected()
    hub.handlers.get(NOTIFICATION_RECEIVED)?.(pushedNotification('TaskAssigned', 'Task', CASE_ID))

    hub.reconnected?.()

    expect(onRefresh).toHaveBeenCalledTimes(2)
    expect(onNotification).toHaveBeenCalledTimes(1)
  })

  it('IFALink_qe04_NotificationPushed_AfterStop_IsNotPassedOn', async () => {
    const { live, onNotification } = await connected()
    hub.handlers.get(NOTIFICATION_RECEIVED)?.(pushedNotification('TaskAssigned', 'Task', CASE_ID))

    live.stop()
    hub.handlers.get(NOTIFICATION_RECEIVED)?.(pushedNotification('TaskAssigned', 'Task', CASE_ID))

    expect(onNotification).toHaveBeenCalledTimes(1)
  })
})
