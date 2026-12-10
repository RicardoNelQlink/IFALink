import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_IDLE_WARNING_SECONDS, MAXIMUM_IDLE_TIMEOUT_SECONDS } from '../auth/config'
import { createIdleMonitor, createSessionChannel, type IdleMonitorOptions, type SessionChannel, type SessionMessage } from './idle'

/** Tabs of one browser: a message posted by one reaches every other (as BroadcastChannel does). */
function createHub() {
  const listeners = new Map<SessionChannel, Set<(message: SessionMessage) => void>>()
  return function channel(): SessionChannel {
    const self: SessionChannel = {
      post: (message) => {
        for (const [owner, set] of listeners) {
          if (owner !== self) {
            set.forEach((listener) => {
              listener(message)
            })
          }
        }
      },
      subscribe: (listener) => {
        const set = listeners.get(self) ?? new Set()
        set.add(listener)
        listeners.set(self, set)
        return () => set.delete(listener)
      },
      close: () => listeners.delete(self),
    }
    return self
  }
}

const MINUTE = 60_000

function monitorOn(channel: SessionChannel, overrides: Partial<IdleMonitorOptions> = {}) {
  const callbacks = {
    onWarning: vi.fn(),
    onActive: vi.fn(),
    onTimeout: vi.fn(),
    onRemoteSignOut: vi.fn(),
  }
  const monitor = createIdleMonitor({ timeoutMs: 30 * MINUTE, warningMs: 2 * MINUTE, channel, ...callbacks, ...overrides })
  return { monitor, ...callbacks }
}

describe('idle monitor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('E01_AC16_DefaultTimings_WarnAt28Minutes_ThenSignOutAfter2MoreMinutesWithoutActivity', () => {
    const { monitor, onWarning, onTimeout } = monitorOn(createHub()(), {
      timeoutMs: MAXIMUM_IDLE_TIMEOUT_SECONDS * 1000,
      warningMs: DEFAULT_IDLE_WARNING_SECONDS * 1000,
    })
    monitor.start()

    vi.advanceTimersByTime(28 * MINUTE)
    expect(onWarning).toHaveBeenCalledTimes(1)
    expect(onTimeout).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2 * MINUTE)

    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('Idle_28Minutes_ShowsWarningWithEndTime', () => {
    const { monitor, onWarning, onTimeout } = monitorOn(createHub()())
    const started = Date.now()
    monitor.start()

    vi.advanceTimersByTime(28 * MINUTE - 1)
    expect(onWarning).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)

    expect(onWarning).toHaveBeenCalledWith(started + 30 * MINUTE)
    expect(monitor.isWarning()).toBe(true)
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('Idle_30Minutes_TimesOutOnceAndTellsOtherTabs', () => {
    const hub = createHub()
    const other = monitorOn(hub())
    const tab = monitorOn(hub())
    tab.monitor.start()
    other.monitor.start()

    vi.advanceTimersByTime(30 * MINUTE)

    expect(tab.onTimeout).toHaveBeenCalledTimes(1)
    expect(other.onRemoteSignOut).toHaveBeenCalledWith('idle')
    expect(other.onTimeout).not.toHaveBeenCalled()
    vi.advanceTimersByTime(30 * MINUTE)
    expect(tab.onTimeout).toHaveBeenCalledTimes(1)
  })

  it('Activity_RestartsTheClock', () => {
    const { monitor, onWarning } = monitorOn(createHub()())
    monitor.start()

    vi.advanceTimersByTime(20 * MINUTE)
    monitor.recordActivity()
    vi.advanceTimersByTime(20 * MINUTE)

    expect(onWarning).not.toHaveBeenCalled()
    vi.advanceTimersByTime(8 * MINUTE)
    expect(onWarning).toHaveBeenCalledTimes(1)
  })

  it.each(['pointerdown', 'keydown', 'wheel', 'focus'])('Activity_%sOnWindow_RestartsTheClock', (type) => {
    const { monitor, onWarning } = monitorOn(createHub()())
    monitor.start(window)

    vi.advanceTimersByTime(27 * MINUTE)
    window.dispatchEvent(new Event(type))
    vi.advanceTimersByTime(27 * MINUTE)

    expect(onWarning).not.toHaveBeenCalled()
    monitor.stop()
  })

  it('Activity_ScrollOnDocument_RestartsTheClock', () => {
    const { monitor, onWarning } = monitorOn(createHub()())
    monitor.start(window)

    vi.advanceTimersByTime(27 * MINUTE)
    document.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(27 * MINUTE)

    expect(onWarning).not.toHaveBeenCalled()
    monitor.stop()
  })

  it('Activity_WhileWarningShows_DoesNotDismissIt', () => {
    const { monitor, onActive, onTimeout } = monitorOn(createHub()())
    monitor.start()
    vi.advanceTimersByTime(29 * MINUTE)

    monitor.recordActivity()
    vi.advanceTimersByTime(MINUTE)

    expect(onActive).not.toHaveBeenCalled()
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('StayActive_WithdrawsWarningAndRestartsTheClock', () => {
    const { monitor, onActive, onTimeout } = monitorOn(createHub()())
    monitor.start()
    vi.advanceTimersByTime(29 * MINUTE)

    monitor.stayActive()
    vi.advanceTimersByTime(27 * MINUTE)

    expect(onActive).toHaveBeenCalledTimes(1)
    expect(monitor.isWarning()).toBe(false)
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('CrossTab_ActivityInOneTab_KeepsTheOtherAlive', () => {
    const hub = createHub()
    const busy = monitorOn(hub())
    const quiet = monitorOn(hub())
    busy.monitor.start()
    quiet.monitor.start()

    for (let minute = 0; minute < 50; minute += 10) {
      vi.advanceTimersByTime(10 * MINUTE)
      busy.monitor.recordActivity()
    }
    vi.advanceTimersByTime(10_000)

    expect(quiet.onWarning).not.toHaveBeenCalled()
    expect(quiet.onTimeout).not.toHaveBeenCalled()
  })

  it('CrossTab_StayActiveInOneTab_WithdrawsWarningInTheOther', () => {
    const hub = createHub()
    const first = monitorOn(hub())
    const second = monitorOn(hub())
    first.monitor.start()
    second.monitor.start()
    vi.advanceTimersByTime(29 * MINUTE)
    expect(second.onWarning).toHaveBeenCalled()

    first.monitor.stayActive()

    expect(second.onActive).toHaveBeenCalledTimes(1)
    expect(second.monitor.isWarning()).toBe(false)
  })

  it('CrossTab_ThrottledActivity_StillReachesOtherTabs', () => {
    const hub = createHub()
    const busy = monitorOn(hub(), { broadcastIntervalMs: 5000 })
    const quiet = monitorOn(hub(), { broadcastIntervalMs: 5000 })
    busy.monitor.start()
    quiet.monitor.start()

    vi.advanceTimersByTime(1000)
    busy.monitor.recordActivity()
    vi.advanceTimersByTime(30 * MINUTE - 1000)

    // The last activity was one second after the start; the quiet tab has not yet reached 30 minutes from it.
    expect(quiet.onTimeout).not.toHaveBeenCalled()
  })

  it('CrossTab_SignOutAnnounced_EndsOtherTabs', () => {
    const hub = createHub()
    const first = monitorOn(hub())
    const second = monitorOn(hub())
    first.monitor.start()
    second.monitor.start()

    first.monitor.announceSignOut('signed-out')

    expect(second.onRemoteSignOut).toHaveBeenCalledWith('signed-out')
    vi.advanceTimersByTime(60 * MINUTE)
    expect(second.onTimeout).not.toHaveBeenCalled()
  })

  it('Stop_NoMoreCallbacks', () => {
    const { monitor, onWarning, onTimeout } = monitorOn(createHub()())
    monitor.start()

    monitor.stop()
    vi.advanceTimersByTime(60 * MINUTE)

    expect(onWarning).not.toHaveBeenCalled()
    expect(onTimeout).not.toHaveBeenCalled()
  })

  it('Channel_BroadcastChannel_IgnoresForeignMessages', async () => {
    vi.useRealTimers()
    const sender = new BroadcastChannel('ifalink.session.test')
    const channel = createSessionChannel('ifalink.session.test')
    const listener = vi.fn()
    channel.subscribe(listener)

    sender.postMessage({ type: 'activity', at: 'soon' })
    sender.postMessage({ type: 'signed-out', reason: 'idle' })
    await vi.waitFor(() => {
      expect(listener).toHaveBeenCalledTimes(1)
    })

    expect(listener).toHaveBeenCalledWith({ type: 'signed-out', reason: 'idle' })
    sender.close()
    channel.close()
  })
})
