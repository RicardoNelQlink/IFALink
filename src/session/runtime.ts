import { inject, ref, type InjectionKey, type Ref } from 'vue'
import type { Router } from 'vue-router'
import type { AuthService } from '../auth/auth'
import type { useSessionStore } from '../stores/session'
import { createIdleMonitor, createSessionChannel, type IdleMonitor, type SessionChannel } from './idle'
import { createSessionActions, type SessionActions } from './signOut'

/** What the shell needs to run the signed-in session: sign-out, idle monitoring and its warning. */
export interface SessionRuntime {
  actions: SessionActions
  monitor: IdleMonitor
  /** When the session ends while the idle warning shows; null when it does not. */
  warningEndsAt: Ref<number | null>
}

export const SESSION_RUNTIME: InjectionKey<SessionRuntime> = Symbol('session-runtime')

export interface SessionRuntimeOptions {
  auth: AuthService
  router: Router
  session: ReturnType<typeof useSessionStore>
  idleTimeoutSeconds: number
  idleWarningSeconds: number
  channel?: SessionChannel
}

export function createSessionRuntime(options: SessionRuntimeOptions): SessionRuntime {
  const channel = options.channel ?? createSessionChannel()
  const warningEndsAt = ref<number | null>(null)
  let navigationTarget: string | null = null

  options.router.beforeEach((to) => {
    navigationTarget = to.fullPath
  })
  options.router.afterEach(() => {
    navigationTarget = null
    monitor.recordActivity()
  })

  // The monitor's announcement goes through the same channel the monitor listens on.
  const announce = (reason: 'idle' | 'signed-out'): void => {
    channel.post({ type: 'signed-out', reason })
  }

  const actions = createSessionActions({
    auth: options.auth,
    router: options.router,
    session: options.session,
    announceSignOut: announce,
    currentPath: () => navigationTarget ?? options.router.currentRoute.value.fullPath,
  })

  const monitor: IdleMonitor = createIdleMonitor({
    timeoutMs: options.idleTimeoutSeconds * 1000,
    warningMs: options.idleWarningSeconds * 1000,
    channel,
    onWarning: (endsAt) => {
      warningEndsAt.value = endsAt
    },
    onActive: () => {
      warningEndsAt.value = null
    },
    onTimeout: () => {
      warningEndsAt.value = null
      // The monitor has already told the other tabs.
      options.session.clear()
      void signOutAfterIdle()
    },
    onRemoteSignOut: (reason) => {
      warningEndsAt.value = null
      void actions.endLocally(reason)
    },
  })

  async function signOutAfterIdle(): Promise<void> {
    try {
      await actions.signOut('idle')
    } catch {
      // Entra could not be reached: this tab's session still ends.
      await actions.endLocally('idle')
    }
  }

  return { actions, monitor, warningEndsAt }
}

export function useSessionRuntime(): SessionRuntime {
  const runtime = inject(SESSION_RUNTIME, null)
  if (runtime === null) {
    throw new Error('The session runtime is not provided.')
  }
  return runtime
}
