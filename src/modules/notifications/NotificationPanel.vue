<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../../components/AppIcon.vue'
import ViewState, { type ViewStateName } from '../../components/ViewState.vue'
import { asApiError } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { listNotifications, markAllNotificationsRead, markNotificationRead, notificationTarget, type NotificationView } from './notificationsApi'
import { useNotificationsStore } from './notificationsStore'

/**
 * The notifications panel under the banner bell (E01-R26, E01-R27; frame 32): the newest notifications with an unread
 * marker, opening a notification's case or task and marking it read, Mark all as read, the note that notifications are in
 * the system only, and a link to the notification centre. A disclosure like the account menu: Escape closes it and
 * returns focus to the bell, a click outside closes it. The bell shows the unread count from the store.
 */
const PANEL_SIZE = 8

const store = useNotificationsStore()
const route = useRoute()
const router = useRouter()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const items = ref<NotificationView[]>([])
const state = ref<ViewStateName>('loading')
const failure = ref<string | undefined>(undefined)
const notice = ref<string | null>(null)
const marking = ref(false)

const unreadText = computed(() => `${String(store.unreadCount)}${store.unreadMore ? '+' : ''}`)
const bellLabel = computed(() => (store.unreadCount === 0 ? 'Notifications' : `Notifications, ${unreadText.value} unread`))

let controller: AbortController | null = null

async function load(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  const signal = controller.signal
  state.value = items.value.length === 0 ? 'loading' : state.value
  failure.value = undefined
  try {
    const page = await listNotifications({ limit: PANEL_SIZE, signal })
    if (!signal.aborted) {
      items.value = page.items
      state.value = page.items.length === 0 ? 'empty' : 'data'
    }
  } catch (caught) {
    if (!signal.aborted) {
      failure.value = asApiError(caught).title
      state.value = 'error'
    }
  }
}

function close(returnFocus: boolean): void {
  open.value = false
  if (returnFocus) {
    void nextTick(() => button.value?.focus())
  }
}

function onDocumentPointer(event: PointerEvent): void {
  if (event.target instanceof Node && root.value !== null && !root.value.contains(event.target)) {
    close(false)
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    notice.value = null
    void load()
    document.addEventListener('pointerdown', onDocumentPointer)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer)
  }
})

// A pushed notification refreshes the store; an open panel reads its list again.
watch(
  () => store.revision,
  () => {
    if (open.value) {
      void load()
    }
  },
)

watch(
  () => route.fullPath,
  () => {
    open.value = false
  },
)

onBeforeUnmount(() => {
  controller?.abort()
  document.removeEventListener('pointerdown', onDocumentPointer)
})

async function choose(notification: NotificationView): Promise<void> {
  const target = notificationTarget(notification)
  if (notification.readAt === null) {
    // Opening is never held up by the read mark; the bell is read again either way.
    void markNotificationRead(notification.id)
      .catch(() => undefined)
      .finally(() => void store.refresh())
  }
  open.value = false
  if (target !== null) {
    await router.push(target)
  }
}

/** Marks every unread notification read in one request; the bell and the list are read again afterwards. */
async function markAllRead(): Promise<void> {
  marking.value = true
  notice.value = null
  try {
    await markAllNotificationsRead()
  } catch (caught) {
    notice.value = asApiError(caught).title
  } finally {
    marking.value = false
    await store.refresh()
    await load()
  }
}
</script>

<template>
  <div
    ref="root"
    class="notifications"
    @keydown.esc.stop="open && close(true)"
  >
    <button
      ref="button"
      type="button"
      class="notifications__bell"
      :aria-label="bellLabel"
      aria-controls="notifications-panel"
      :aria-expanded="open"
      @click="open = !open"
    >
      <AppIcon name="bell" />
      <span
        v-if="store.unreadCount > 0"
        class="notifications__badge"
        aria-hidden="true"
      >{{ unreadText }}</span>
    </button>
    <Transition name="motion-panel">
      <section
        v-if="open"
        id="notifications-panel"
        class="notifications__panel"
        aria-labelledby="notifications-panel-title"
      >
        <div class="notifications__head">
          <h2
            id="notifications-panel-title"
            class="notifications__title"
          >
            Notifications
          </h2>
          <span
            v-if="store.unreadCount > 0"
            class="notifications__unread"
          >{{ unreadText }} unread</span>
          <button
            v-if="store.unreadCount > 0"
            type="button"
            class="notifications__link"
            :disabled="marking"
            @click="markAllRead"
          >
            {{ marking ? 'Marking' : 'Mark all as read' }}
          </button>
        </div>
        <p
          v-if="notice !== null"
          class="notifications__notice"
          role="alert"
        >
          {{ notice }}
        </p>
        <ViewState
          :state="state"
          :error-message="failure"
          empty-message="You have no notifications. A notification appears here when a case or task needs you."
          @retry="load"
        >
          <ul class="notifications__list">
            <li
              v-for="item in items"
              :key="item.id"
            >
              <button
                type="button"
                :class="['notifications__item', { 'notifications__item--unread': item.readAt === null }]"
                @click="choose(item)"
              >
                <span
                  class="notifications__dot"
                  aria-hidden="true"
                />
                <span class="notifications__text">
                  <span class="notifications__item-title">
                    {{ item.title }}<span
                      v-if="item.readAt === null"
                      class="sr-only"
                    > (unread)</span>
                  </span>
                  <span class="notifications__body">{{ item.body }}</span>
                </span>
                <time
                  class="notifications__time"
                  :datetime="item.createdAt"
                >{{ formatDateTime(item.createdAt) }}</time>
              </button>
            </li>
          </ul>
        </ViewState>
        <div class="notifications__foot">
          <p class="notifications__note">
            Each notification opens its case or task. Notifications are sent in the system only: never by email or SMS.
          </p>
          <RouterLink
            to="/notifications"
            class="notifications__link"
          >
            All notifications
          </RouterLink>
        </div>
      </section>
    </Transition>
  </div>
</template>

<style scoped>
.notifications {
  position: relative;
}

.notifications__bell {
  position: relative;
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-on-nav);
  cursor: pointer;
}

.notifications__bell:hover {
  background: var(--nav-active);
}

.notifications__bell:focus-visible {
  outline-color: var(--text-on-nav);
}

.notifications__badge {
  position: absolute;
  top: 0;
  right: 0;
  min-width: 1rem;
  padding: 0 0.25rem;
  border-radius: var(--radius-pill);
  background: var(--status-danger);
  color: var(--text-on-accent);
  font-size: 0.6875rem;
  font-weight: 700;
  line-height: 1rem;
  text-align: center;
}

.notifications__panel {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  z-index: 110;
  width: min(26rem, calc(100vw - 2rem));
  overflow: hidden;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.notifications__head {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.875rem 1rem;
  border-bottom: 1px solid var(--border-default);
}

.notifications__title {
  margin: 0;
  font-size: 1rem;
}

.notifications__unread {
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 0.75rem;
  font-weight: 600;
}

.notifications__link {
  margin-left: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font: inherit;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}

.notifications__notice {
  margin: 0;
  padding: 0.5rem 1rem;
  color: var(--status-danger);
  font-size: 0.875rem;
}

.notifications__panel :deep(.view-state) {
  margin: 0.75rem;
}

.notifications__list {
  max-height: 24rem;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.notifications__item {
  display: grid;
  gap: 0.5rem;
  grid-template-columns: 0.5rem minmax(0, 1fr) auto;
  align-items: start;
  width: 100%;
  padding: 0.75rem 1rem;
  border: 0;
  border-bottom: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.notifications__item:hover {
  background: var(--bg-subtle);
}

.notifications__item--unread {
  background: var(--accent-soft);
}

.notifications__dot {
  width: 0.5rem;
  height: 0.5rem;
  margin-top: 0.375rem;
  border-radius: 50%;
}

.notifications__item--unread .notifications__dot {
  background: var(--accent-primary);
}

.notifications__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.notifications__item-title {
  font-weight: 600;
}

.notifications__body {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}

.notifications__time {
  color: var(--text-secondary);
  font-size: 0.75rem;
  white-space: nowrap;
}

.notifications__foot {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.75rem 1rem;
  background: var(--bg-subtle);
}

.notifications__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.75rem;
}
</style>
