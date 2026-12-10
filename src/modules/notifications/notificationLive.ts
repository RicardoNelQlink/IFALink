import type { HubConnection } from '@microsoft/signalr'
import { inject, type InjectionKey } from 'vue'
import type { NotificationView } from './notificationsApi'

/** The hub's client method (`INotificationClient.NotificationReceived`). */
export const NOTIFICATION_RECEIVED = 'NotificationReceived'

const RETRY_MS = 30_000

export interface NotificationLive {
  /** Reads the notifications now and opens the connection; call once the profile is loaded. */
  start(): void
  /** Closes the connection (sign-out, idle timeout). */
  stop(): void
}

export interface NotificationLiveOptions {
  /** The hub address, for example `${apiBaseUrl}/hubs/notifications`. */
  url: string
  /** A fresh access token for each connection and reconnection; never stored here. */
  getAccessToken: () => Promise<string>
  /** Reads the notification list again. A push is only a hint to do this (ADR-0022). */
  onRefresh: () => void
  /**
   * Called with a pushed notification that has the shape of a stored one (ADR-0065), after `onRefresh`. Never called on a
   * reconnect, and never for a payload of any other shape; those only read the list again.
   */
  onNotification?: (notification: NotificationView) => void
  retryMs?: number
  /** Loads the SignalR client on first connect, keeping it out of the entry chunk. Defaults to a dynamic import. */
  loadSignalR?: () => Promise<typeof import('@microsoft/signalr')>
}

function isPushedNotification(value: unknown): value is NotificationView {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const candidate = value as Record<string, unknown>
  return ['id', 'type', 'linkEntityType', 'linkEntityId'].every((key) => typeof candidate[key] === 'string')
}

/**
 * One SignalR connection per signed-in session (ADR-0022). Every connect, reconnect and pushed
 * message reads the list again. When the connection cannot be made the page carries on with the
 * list alone and the connection is tried again later.
 */
export function createNotificationLive(options: NotificationLiveOptions): NotificationLive {
  let connection: HubConnection | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  /** Bumped by stop(), so a connection that finishes opening after sign-out is closed. */
  let run = 0
  /** True from start() until connect() has assigned the connection, scheduled a retry or been superseded. */
  let connecting = false
  const retryMs = options.retryMs ?? RETRY_MS
  const loadSignalR = options.loadSignalR ?? (() => import('@microsoft/signalr'))

  function scheduleRetry(mine: number): void {
    if (mine !== run || timer !== null) {
      return
    }
    timer = setTimeout(() => {
      timer = null
      if (mine === run) {
        void connect(mine)
      }
    }, retryMs)
  }

  async function connect(mine: number): Promise<void> {
    let signalR: typeof import('@microsoft/signalr')
    try {
      signalR = await loadSignalR()
    } catch {
      if (mine === run) {
        connecting = false
      }
      scheduleRetry(mine)
      return
    }
    if (mine !== run) {
      return
    }
    const { HubConnectionBuilder, LogLevel } = signalR
    const hub = new HubConnectionBuilder()
      .withUrl(options.url, { accessTokenFactory: () => options.getAccessToken() })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.None)
      .build()
    hub.on(NOTIFICATION_RECEIVED, (payload: unknown) => {
      if (mine === run) {
        options.onRefresh()
        if (isPushedNotification(payload)) {
          options.onNotification?.(payload)
        }
      }
    })
    hub.onreconnected(() => {
      if (mine === run) {
        options.onRefresh()
      }
    })
    hub.onclose(() => {
      if (mine === run) {
        connection = null
        scheduleRetry(mine)
      }
    })
    connection = hub
    connecting = false
    try {
      await hub.start()
    } catch {
      if (mine === run) {
        connection = null
        scheduleRetry(mine)
      }
      return
    }
    if (mine !== run) {
      await hub.stop().catch(() => undefined)
      return
    }
    // A notification committed during the handshake would otherwise be missed.
    options.onRefresh()
  }

  return {
    start() {
      if (connecting || connection !== null || timer !== null) {
        return
      }
      run += 1
      connecting = true
      options.onRefresh()
      void connect(run)
    },
    stop() {
      run += 1
      connecting = false
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      const closing = connection
      connection = null
      if (closing !== null) {
        void closing.stop().catch(() => undefined)
      }
    },
  }
}

export const NOTIFICATION_LIVE: InjectionKey<NotificationLive> = Symbol('notification-live')

/** The live connection the application provides; null where none is provided (tests). */
export function useNotificationLive(): NotificationLive | null {
  return inject(NOTIFICATION_LIVE, null)
}
