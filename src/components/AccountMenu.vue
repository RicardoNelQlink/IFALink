<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { shortcutsHelpOpen } from '../composables/useShortcuts'
import AppIcon from './AppIcon.vue'

/**
 * The banner's account button and its small panel: who is signed in, the landing preference and
 * Sign out. A disclosure (button with aria-expanded) rather than an ARIA menu: Tab moves through
 * its items, Escape closes it and returns focus to the button, a click outside closes it.
 */
const props = defineProps<{
  initials: string
  displayName: string
  email: string
}>()

const emit = defineEmits<{ signOut: [] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const route = useRoute()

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
    document.addEventListener('pointerdown', onDocumentPointer)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer)
  }
})

watch(
  () => route.fullPath,
  () => {
    open.value = false
  },
)

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
})

function showShortcuts(): void {
  open.value = false
  shortcutsHelpOpen.value = true
}

function signOut(): void {
  open.value = false
  emit('signOut')
}
</script>

<template>
  <div
    ref="root"
    class="account"
    @keydown.esc.stop="open && close(true)"
  >
    <button
      ref="button"
      type="button"
      class="account__button"
      :aria-label="props.initials === '' ? 'Account' : `${props.initials}, account`"
      aria-controls="account-panel"
      :aria-expanded="open"
      @click="open = !open"
    >
      <template v-if="props.initials !== ''">
        {{ props.initials }}
      </template>
      <AppIcon
        v-else
        name="user"
        :size="18"
      />
    </button>
    <Transition name="motion-panel">
      <div
        v-show="open"
        id="account-panel"
        class="account__panel"
      >
        <p class="account__name">
          {{ props.displayName }}
        </p>
        <p class="account__email">
          {{ props.email }}
        </p>
        <ul class="account__list">
          <li>
            <RouterLink
              to="/account"
              class="account__item"
            >
              Landing screen preference
            </RouterLink>
          </li>
          <li>
            <button
              type="button"
              class="account__item"
              @click="showShortcuts"
            >
              Keyboard shortcuts
            </button>
          </li>
          <li>
            <button
              type="button"
              class="account__item"
              @click="signOut"
            >
              Sign out
            </button>
          </li>
        </ul>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.account {
  position: relative;
}

.account__button {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 0;
  border-radius: 50%;
  background: var(--accent-primary);
  color: var(--text-on-accent);
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}

.account__button:focus-visible {
  outline-color: var(--text-on-nav);
}

.account__panel {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  z-index: 110;
  width: max-content;
  min-width: 15rem;
  max-width: min(22rem, calc(100vw - 2rem));
  padding: 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.account__name {
  margin: 0;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.account__email {
  margin: 0 0 0.5rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.account__list {
  margin: 0;
  padding: 0.5rem 0 0;
  border-top: 1px solid var(--border-default);
  list-style: none;
}

.account__item {
  display: block;
  width: 100%;
  padding: 0.5rem;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.account__item:hover {
  background: var(--bg-subtle);
}

.account__item:focus-visible {
  outline-color: var(--accent-primary);
}
</style>
