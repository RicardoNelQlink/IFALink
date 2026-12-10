/**
 * Idle sign-out (E01-R30, E14-R16): a session ends after 30 minutes without activity. Activity is pointer,
 * keyboard, wheel, scroll and focus in the page, and route navigation (reported by the router).
 * A warning comes first; once it shows, only an explicit "Stay signed in" (or activity in another
 * tab) keeps the session, so a stray mouse movement cannot dismiss it unseen.
 *
 * Tabs of the same browser coordinate over a BroadcastChannel: activity in one keeps the others
 * alive, and a sign-out in one signs out all. Only timestamps and the sign-out reason are sent,
 * never a token or user data.
 */

export type SignOutReason = 'idle' | 'signed-out'

export type SessionMessage = { type: 'activity'; at: number } | { type: 'signed-out'; reason: SignOutReason }

export interface SessionChannel {
  post(message: SessionMessage): void
  subscribe(listener: (message: SessionMessage) => void): () => void
  close(): void
}

export const SESSION_CHANNEL_NAME = 'ifalink.session'

function isSessionMessage(value: unknown): value is SessionMessage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const message = value as Record<string, unknown>
  if (message['type'] === 'activity') {
    return typeof message['at'] === 'number' && Number.isFinite(message['at'])
  }
  return message['type'] === 'signed-out' && (message['reason'] === 'idle' || message['reason'] === 'signed-out')
}

/** The cross-tab channel; a single-tab stand-in where the browser has no BroadcastChannel. */
export function createSessionChannel(name: string = SESSION_CHANNEL_NAME): SessionChannel {
  if (typeof BroadcastChannel === 'undefined') {
    return { post: () => undefined, subscribe: () => () => undefined, close: () => undefined }
  }
  const channel = new BroadcastChannel(name)
  return {
    post: (message) => {
      channel.postMessage(message)
    },
    subscribe: (listener) => {
      const handler = (event: MessageEvent<unknown>): void => {
        if (isSessionMessage(event.data)) {
          listener(event.data)
        }
      }
      channel.addEventListener('message', handler)
      return () => {
        channel.removeEventListener('message', handler)
      }
    },
    close: () => {
      channel.close()
    },
  }
}

export interface IdleMonitorOptions {
  /** Inactivity after which the session ends. */
  timeoutMs: number
  /** How long before the end the warning shows. */
  warningMs: number
  channel: SessionChannel
  /** Called when the warning should show, with the time the session will end. */
  onWarning: (endsAt: number) => void
  /** Called when the warning is withdrawn because the user is active again. */
  onActive: () => void
  /** Called once when this tab's inactivity reaches the timeout. */
  onTimeout: () => void
  /** Called when another tab has signed out. */
  onRemoteSignOut: (reason: SignOutReason) => void
  now?: () => number
  /** Least time between two activity messages to other tabs. */
  broadcastIntervalMs?: number
}

export interface IdleMonitor {
  /** Starts watching; listens for activity on the given window when one is passed. */
  start(target?: Window): void
  stop(): void
  /** Passive activity (input, navigation): ignored while the warning shows. */
  recordActivity(): void
  /** The explicit "Stay signed in": withdraws the warning and restarts the clock everywhere. */
  stayActive(): void
  /** Tells the other tabs that this tab signed out. */
  announceSignOut(reason: SignOutReason): void
  isWarning(): boolean
}

const WINDOW_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focus'] as const

export function createIdleMonitor(options: IdleMonitorOptions): IdleMonitor {
  const now = options.now ?? (() => Date.now())
  const broadcastIntervalMs = options.broadcastIntervalMs ?? Math.min(5000, Math.max(250, Math.floor(options.timeoutMs / 10)))

  let running = false
  let warning = false
  let lastActivity = 0
  let lastBroadcast = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | null = null
  let trailing: ReturnType<typeof setTimeout> | null = null
  let unsubscribe: (() => void) | null = null
  let detach: (() => void) | null = null

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function broadcastActivity(force: boolean): void {
    const at = now()
    if (force || at - lastBroadcast >= broadcastIntervalMs) {
      if (trailing !== null) {
        clearTimeout(trailing)
        trailing = null
      }
      lastBroadcast = at
      options.channel.post({ type: 'activity', at: lastActivity })
    } else {
      // Throttled: the latest activity still reaches the other tabs once the interval has passed.
      trailing ??= setTimeout(() => {
        trailing = null
        if (running) {
          broadcastActivity(true)
        }
      }, broadcastIntervalMs - (at - lastBroadcast))
    }
  }

  /** Works out the state from the time since the last activity and sets the next timer. */
  function check(): void {
    if (!running) {
      return
    }
    clearTimer()
    const elapsed = now() - lastActivity
    if (elapsed >= options.timeoutMs) {
      running = false
      warning = false
      cleanUp()
      options.channel.post({ type: 'signed-out', reason: 'idle' })
      options.onTimeout()
      return
    }
    const warnAfter = options.timeoutMs - options.warningMs
    if (elapsed >= warnAfter) {
      if (!warning) {
        warning = true
        options.onWarning(lastActivity + options.timeoutMs)
      }
      timer = setTimeout(check, options.timeoutMs - elapsed)
    } else {
      timer = setTimeout(check, warnAfter - elapsed)
    }
  }

  function withdrawWarning(): void {
    if (warning) {
      warning = false
      options.onActive()
    }
  }

  function onMessage(message: SessionMessage): void {
    if (!running) {
      return
    }
    if (message.type === 'signed-out') {
      running = false
      warning = false
      cleanUp()
      options.onRemoteSignOut(message.reason)
      return
    }
    if (message.at > lastActivity && message.at <= now() + 1000) {
      lastActivity = message.at
      withdrawWarning()
      check()
    }
  }

  function recordActivity(): void {
    if (!running || warning) {
      return
    }
    lastActivity = now()
    broadcastActivity(false)
  }

  function onVisibility(): void {
    // Timers are slowed in a hidden tab; check as soon as it is seen again.
    if (document.visibilityState === 'visible') {
      check()
    }
  }

  function cleanUp(): void {
    clearTimer()
    if (trailing !== null) {
      clearTimeout(trailing)
      trailing = null
    }
    unsubscribe?.()
    unsubscribe = null
    detach?.()
    detach = null
  }

  return {
    start(target?: Window) {
      if (running) {
        return
      }
      running = true
      warning = false
      lastActivity = now()
      unsubscribe = options.channel.subscribe(onMessage)
      if (target !== undefined) {
        const listener = (): void => {
          recordActivity()
        }
        const listenerOptions = { capture: true, passive: true }
        for (const name of WINDOW_EVENTS) {
          target.addEventListener(name, listener, listenerOptions)
        }
        target.document.addEventListener('scroll', listener, listenerOptions)
        target.document.addEventListener('visibilitychange', onVisibility)
        detach = () => {
          for (const name of WINDOW_EVENTS) {
            target.removeEventListener(name, listener, listenerOptions)
          }
          target.document.removeEventListener('scroll', listener, listenerOptions)
          target.document.removeEventListener('visibilitychange', onVisibility)
        }
      }
      broadcastActivity(true)
      check()
    },
    stop() {
      running = false
      warning = false
      cleanUp()
    },
    recordActivity,
    stayActive() {
      if (!running) {
        return
      }
      lastActivity = now()
      withdrawWarning()
      broadcastActivity(true)
      check()
    },
    announceSignOut(reason: SignOutReason) {
      options.channel.post({ type: 'signed-out', reason })
    },
    isWarning: () => warning,
  }
}
