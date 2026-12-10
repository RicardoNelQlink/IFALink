<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { asApiError } from './composables/useApiQuery'
import { unsavedChangesPrompt } from './composables/unsavedChanges'
import { shortcutsHelpOpen, useShortcuts } from './composables/useShortcuts'
import AppBanner from './components/AppBanner.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import CrossTenantBanner from './components/CrossTenantBanner.vue'
import SessionTimeoutDialog from './components/SessionTimeoutDialog.vue'
import ShortcutsHelpDialog from './components/ShortcutsHelpDialog.vue'
import ViewState from './components/ViewState.vue'
import { menuGroupFor } from './modules/admin/adminMenu'
import { pageAnnouncement } from './router/pageTitle'
import { useNotificationLive } from './modules/notifications/notificationLive'
import { useNotificationsStore } from './modules/notifications/notificationsStore'
import { useSessionRuntime } from './session/runtime'
import { endTenantSelection, PLATFORM_LANDING_ROUTE, useSessionStore } from './stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const runtime = useSessionRuntime()

const ready = computed(() => session.status === 'ready')
/** The sign-in pages stand alone; every other page has the banner once the profile is loaded. */
const bare = computed(() => route.meta.bare === true)
/** A page that needs the profile shows its loading or error state until it is there. */
const waiting = computed(() => !bare.value && route.meta.public !== true && !ready.value)
const warningEndsAt = runtime.warningEndsAt
/** The master data and configuration screens have their group's side menu beside the page (frames 14, 33 to 38, 42). */
const AdminSideMenu = defineAsyncComponent(() => import('./modules/admin/AdminSideMenu.vue'))
const adminMenu = computed(() => ready.value && menuGroupFor(route.path) !== undefined)
const live = useNotificationLive()
const notifications = useNotificationsStore()

// IFALink-qe07: the shortcuts of every screen (the help panel lists them; the screens add their own).
useShortcuts([
  {
    keys: 'Alt+Shift+N',
    description: 'New case',
    handler: () => void router.push({ name: 'case-new' }),
    when: () => ready.value && session.hasAnyPermission('case.create'),
  },
  {
    keys: 'Alt+Shift+M',
    description: 'Go to my tasks',
    handler: () => void router.push({ name: 'tasks' }),
    when: () => ready.value && session.hasAnyPermission('content.view'),
  },
  {
    keys: 'Alt+Shift+K',
    description: 'Show the keyboard shortcuts',
    handler: () => {
      shortcutsHelpOpen.value = !shortcutsHelpOpen.value
    },
    when: () => ready.value,
    dialog: () => document.querySelector('dialog.shortcuts-help'),
  },
])

/** The skip link: moves focus to the page's main region without a navigation of the router. */
function skipToMain(): void {
  document.querySelector<HTMLElement>('main.shell-main')?.focus()
}

// The idle clock runs while a profile is loaded and stops when the session ends.
watch(
  ready,
  (isReady) => {
    if (isReady) {
      runtime.monitor.start(window)
      if (!session.isPlatform) {
        live?.start()
      }
    } else {
      runtime.monitor.stop()
      live?.stop()
      notifications.reset()
      warningEndsAt.value = null
    }
  },
  { immediate: true },
)

async function retry(): Promise<void> {
  await session.load()
  if (session.status === 'ready') {
    // Runs the guard again (permissions, landing screen) for the page that was being opened.
    await router.replace({ path: route.path, query: route.query, hash: route.hash, force: true })
  }
}

function signOut(): void {
  void runtime.actions.signOut('signed-out')
}

/** ADR-0037: ending a Super User's view of a tenant, from the banner or by expiry. */
const endingView = ref(false)
const endViewError = ref<string | undefined>(undefined)

async function leaveView(): Promise<void> {
  await session.load()
  if (session.status === 'ready') {
    await router.push(PLATFORM_LANDING_ROUTE)
  }
}

async function endView(): Promise<void> {
  endingView.value = true
  endViewError.value = undefined
  try {
    await endTenantSelection('Ended')
    await leaveView()
  } catch (caught) {
    endViewError.value = asApiError(caught).title
  } finally {
    endingView.value = false
  }
}
</script>

<template>
  <div
    class="route-announcer"
    aria-live="polite"
    aria-atomic="true"
  >
    {{ pageAnnouncement }}
  </div>
  <RouterView v-if="bare" />
  <template v-else>
    <a
      v-if="ready"
      class="skip-link"
      href="#main-content"
      @click.prevent="skipToMain"
    >Skip to main content</a>
    <div
      class="shell"
      :inert="warningEndsAt !== null"
    >
      <AppBanner
        v-if="ready"
        @sign-out="signOut"
      />
      <CrossTenantBanner
        v-if="ready && session.crossTenant !== null"
        :view="session.crossTenant"
        :busy="endingView"
        :error-message="endViewError"
        @end="endView"
        @expired="leaveView"
      />
      <main
        id="main-content"
        class="shell-main"
        tabindex="-1"
      >
        <div
          v-if="waiting"
          class="page-body"
        >
          <ViewState
            v-if="session.status === 'error' && session.error?.handled !== true"
            state="error"
            :error-message="session.error?.title ?? 'Your profile could not be loaded.'"
            :correlation-id="session.error?.correlationId ?? undefined"
            @retry="retry"
          />
          <ViewState
            v-else
            state="loading"
          />
        </div>
        <div
          v-else-if="adminMenu"
          class="admin-shell"
        >
          <AdminSideMenu class="admin-shell__menu" />
          <RouterView />
        </div>
        <RouterView v-else />
      </main>
    </div>
    <ConfirmDialog
      v-if="unsavedChangesPrompt !== null"
      title="Leave without saving?"
      message="You have changes that are not saved. If you leave this page they are lost."
      confirm-label="Leave without saving"
      cancel-label="Stay on this page"
      danger
      @confirm="unsavedChangesPrompt?.(true)"
      @cancel="unsavedChangesPrompt?.(false)"
    />
    <ShortcutsHelpDialog v-if="ready" />
    <SessionTimeoutDialog
      v-if="warningEndsAt !== null"
      :ends-at="warningEndsAt"
      @stay="runtime.monitor.stayActive()"
      @sign-out="signOut"
    />
  </template>
</template>

<style scoped>
.shell-main {
  min-width: 0;
}

/* The first focusable element of the page: hidden until it has focus. */
.skip-link {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  z-index: 200;
  padding: 0.5rem 1rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  color: var(--text-primary);
  transform: translateY(-300%);
}

.skip-link:focus {
  transform: none;
}

/* Focus is moved here after a change of page; the landmark is not a control and needs no ring. */
.shell-main:focus {
  outline: none;
}

/* A polite live region: read by screen readers, not seen. It carries no `status` role, which the screens' own messages use. */
.route-announcer {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/*
 * The page's header spans the width; the side menu sits under it on the left and the rest of the page beside it. The
 * page's own parts (header, body, dialogs) are the grid's items, so no screen changes its template.
 */
.admin-shell {
  display: grid;
  grid-template-columns: 16rem minmax(0, 1fr);
  max-width: var(--page-max-width);
  margin: 0 auto;
}

.admin-shell > :deep(*) {
  grid-column: 2;
}

.admin-shell > :deep(.page-header) {
  grid-row: 1;
  grid-column: 1 / -1;
  box-shadow:
    0 0 0 100vmax var(--bg-surface),
    0 1px 0 100vmax var(--border-default);
  clip-path: inset(0 -100vmax -1px);
}

.admin-shell > .admin-shell__menu {
  grid-row: 2 / span 20;
  grid-column: 1;
  align-self: start;
  margin: 1.5rem 0 1.5rem var(--page-gutter);
}

.admin-shell > :deep(.page-body) {
  width: 100%;
  margin: 0;
}

@media (width < 64rem) {
  .admin-shell {
    grid-template-columns: minmax(0, 1fr);
  }

  .admin-shell > :deep(*) {
    grid-column: 1;
  }

  .admin-shell > .admin-shell__menu {
    grid-row: 2;
    margin: 1rem var(--page-gutter) 0;
  }
}
</style>
