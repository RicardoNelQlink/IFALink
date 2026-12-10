<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * The idle warning (E01-R30): shown 2 minutes before the session ends for inactivity. A native modal alert dialog:
 * announced when it opens, the browser keeps focus inside it and makes the page behind it inert, Escape counts as
 * "Stay signed in", and focus returns where it was when it closes.
 */
const props = defineProps<{
  /** When the session ends, in milliseconds since the epoch. */
  endsAt: number
  now?: () => number
}>()

const emit = defineEmits<{ stay: []; signOut: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const stayButton = ref<HTMLButtonElement | null>(null)
const clock = props.now ?? (() => Date.now())
const remainingMs = ref(Math.max(0, props.endsAt - clock()))

let ticker: ReturnType<typeof setInterval> | null = null

const remainingText = computed(() => {
  const seconds = Math.ceil(remainingMs.value / 1000)
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes === 0) {
    return `${String(rest)} second${rest === 1 ? '' : 's'}`
  }
  return `${String(minutes)} minute${minutes === 1 ? '' : 's'}${rest === 0 ? '' : ` ${String(rest)} second${rest === 1 ? '' : 's'}`}`
})

/** Escape: the dialog stays open until the parent removes it. */
function onCancel(event: Event): void {
  event.preventDefault()
  emit('stay')
}

onMounted(() => {
  dialog.value?.showModal()
  ticker = setInterval(() => {
    remainingMs.value = Math.max(0, props.endsAt - clock())
  }, 1000)
  void nextTick(() => stayButton.value?.focus())
})

onBeforeUnmount(() => {
  if (ticker !== null) {
    clearInterval(ticker)
  }
  dialog.value?.close()
})
</script>

<template>
  <Transition
    name="motion-dialog"
    appear
  >
    <dialog
      ref="dialog"
      class="timeout-dialog motion-dialog"
      role="alertdialog"
      aria-labelledby="timeout-dialog-title"
      aria-describedby="timeout-dialog-description"
      @cancel="onCancel"
    >
      <h2
        id="timeout-dialog-title"
        class="timeout-dialog__title"
      >
        Are you still there?
      </h2>
      <p id="timeout-dialog-description">
        For your security you will be signed out soon because there has been no activity.
      </p>
      <p
        class="timeout-dialog__remaining"
        aria-hidden="true"
      >
        Signing out in {{ remainingText }}
      </p>
      <div class="timeout-dialog__actions">
        <button
          ref="stayButton"
          type="button"
          class="button button--primary"
          @click="emit('stay')"
        >
          Stay signed in
        </button>
        <button
          type="button"
          class="button"
          @click="emit('signOut')"
        >
          Sign out now
        </button>
      </div>
    </dialog>
  </Transition>
</template>

<style scoped>
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: color-mix(in srgb, var(--bg-app) 70%, transparent);
}

.timeout-dialog {
  width: calc(100% - 2rem);
  max-width: 28rem;
  padding: 1.5rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.timeout-dialog p {
  margin: 0 0 0.75rem;
}

.timeout-dialog__title {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
}

.timeout-dialog__remaining {
  font-weight: 600;
}

.timeout-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
}
</style>
