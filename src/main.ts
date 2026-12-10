import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createApiClient, setApiClient } from './api/client'
import App from './App.vue'
import { captureActivationToken } from './auth/activation'
import { setAuth, startAuth } from './auth/auth'
import { loadAuthConfig } from './auth/config'
import ConfigurationErrorView from './auth/ConfigurationErrorView.vue'
import { installUnsavedChangesGuard } from './composables/unsavedChanges'
import { createAppRouter } from './router'
import { installSessionGuard } from './router/guard'
import { installPageTitle } from './router/pageTitle'
import { installRoutePrefetch } from './router/prefetch'
import { createNotificationLive, NOTIFICATION_LIVE } from './modules/notifications/notificationLive'
import { useNotificationsStore } from './modules/notifications/notificationsStore'
import { createSessionRuntime, SESSION_RUNTIME } from './session/runtime'
import { rememberNotice } from './session/signOut'
import { useBrandingStore } from './stores/branding'
import { pruneFormDrafts } from './stores/formDrafts'
import { useListCacheStore } from './stores/listCache'
import { useLiveUpdatesStore } from './stores/liveUpdates'
import { useSessionStore } from './stores/session'
import { applyStartupBranding, readHostBranding } from './stores/startupBranding'
import { useThemeStore } from './stores/theme'
import './styles/tokens.css'
import './styles/base.css'

/** The path Entra returns to after sign-in (the registered redirect URI). */
const SIGNED_IN_PATH = '/signed-in'

async function bootstrap(): Promise<void> {
  // Before anything else reads the address: the activation token leaves the URL at once.
  captureActivationToken()
  // ADR-0067: unsaved form drafts older than 24 hours, or not readable, go before any form can offer them.
  pruneFormDrafts()

  const result = await loadAuthConfig()
  if (!result.ok) {
    const failure = createApp(ConfigurationErrorView, { problems: result.problems })
    failure.use(createPinia())
    useThemeStore()
    failure.mount('#app')
    return
  }
  const config = result.config

  // ADR-0070: the tenant's branding by host name is read alongside the sign-in handling, with no token.
  const hostBranding = readHostBranding(config.apiBaseUrl)

  const { auth, outcome } = await startAuth(config)
  setAuth(auth)

  // The sign-in return page is never shown: the address becomes the page the user was opening.
  if (window.location.pathname === new URL(config.redirectUri).pathname || window.location.pathname === SIGNED_IN_PATH) {
    if (outcome.kind === 'failed') {
      rememberNotice('failed')
    }
    const target = outcome.kind === 'signed-in' ? outcome.returnTo : outcome.kind === 'failed' ? '/sign-in' : '/'
    window.history.replaceState(null, '', target)
  } else if (outcome.kind === 'failed') {
    rememberNotice('failed')
    window.history.replaceState(null, '', '/sign-in')
  }

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  useThemeStore()
  useBrandingStore()
  // Waits for it at most 500 ms more; a later answer is applied unless /api/me has answered.
  await applyStartupBranding(hostBranding)
  const session = useSessionStore()
  if (outcome.kind === 'signed-in') {
    session.expectLanding()
  }
  const router = createAppRouter()

  const runtime = createSessionRuntime({
    auth,
    router,
    session,
    idleTimeoutSeconds: config.idleTimeoutSeconds,
    idleWarningSeconds: config.idleWarningSeconds,
  })
  setApiClient(
    createApiClient({
      baseUrl: config.apiBaseUrl,
      getAccessToken: () => auth.acquireToken(),
      onRefusal: (error, request) => runtime.actions.onRefusal(error, request),
      // ADR-0064: after a change the user made, or may have made, the lists kept in memory are read afresh.
      onWritten: (request) => {
        useListCacheStore().onWritten(request)
      },
    }),
  )
  installUnsavedChangesGuard(router)
  installSessionGuard(router, { auth, session })
  installPageTitle(router)
  installRoutePrefetch(router)

  app.provide(SESSION_RUNTIME, runtime)
  app.provide(
    NOTIFICATION_LIVE,
    createNotificationLive({
      url: `${config.apiBaseUrl}/hubs/notifications`,
      getAccessToken: () => auth.acquireToken(),
      onRefresh: () => {
        void useNotificationsStore().refresh()
      },
      onNotification: (notification) => {
        useLiveUpdatesStore().received(notification)
      },
    }),
  )
  app.use(router)
  app.mount('#app')
}

void bootstrap()
