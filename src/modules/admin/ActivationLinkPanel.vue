<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { formatDateTime } from './format'

/**
 * Shows an activation link once (E01-R14, frame 29e): the platform does not email it, so the administrator copies it and
 * passes it on through another channel. It cannot be read again. A native modal dialog with Copy link and Done; Escape does
 * not close it, so the link is not lost by a stray key: Done is the deliberate end.
 */
const props = withDefaults(
  defineProps<{
    link: string
    expiresAt: string
    /** The dialog's title, for example "Invitation sent to Nomsa Zulu". */
    title?: string
    /** Who the link is for, named in the explanation. */
    recipient?: string
    /** The action that issues a new link if this one is lost. */
    resendLabel?: string
  }>(),
  { title: 'Activation link', recipient: undefined, resendLabel: 'Resend invitation' },
)

const emit = defineEmits<{ dismiss: [] }>()

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const copyButton = ref<HTMLButtonElement | null>(null)
const copied = ref<'idle' | 'copied' | 'failed'>('idle')
let unmounting = false

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.link)
    copied.value = 'copied'
  } catch {
    copied.value = 'failed'
  }
}

function onCancel(event: Event): void {
  event.preventDefault()
}

/** The dialog stays open until Done: a close the cancel event could not stop opens it again. */
function onClose(): void {
  const element = dialog.value
  if (unmounting || element === null || !element.isConnected || element.open) {
    return
  }
  element.showModal()
}

onMounted(() => {
  dialog.value?.showModal()
  copyButton.value?.focus()
})

onBeforeUnmount(() => {
  unmounting = true
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="link-dialog"
    :aria-labelledby="`${id}-title`"
    :aria-describedby="`${id}-message`"
    @cancel="onCancel"
    @close="onClose"
  >
    <h2
      :id="`${id}-title`"
      class="link-dialog__title"
    >
      {{ title }}
    </h2>
    <p :id="`${id}-message`">
      Pass this activation link to {{ recipient ?? 'the user' }} yourself, outside IFALink. It is shown only now. It can be
      used once and expires on {{ formatDateTime(expiresAt) }}. If it is lost, use {{ resendLabel }}: a new link is issued
      and this one stops working.
    </p>
    <label
      class="link-dialog__label"
      for="activation-link"
    >Activation link (shown once)</label>
    <input
      id="activation-link"
      class="form-control"
      type="text"
      readonly
      :value="link"
      @focus="($event.target as HTMLInputElement).select()"
    >
    <p
      v-if="copied !== 'idle'"
      class="link-dialog__copied"
      role="status"
    >
      {{ copied === 'copied' ? 'Link copied.' : 'The link could not be copied. Select it and copy it by hand.' }}
    </p>
    <div class="link-dialog__actions">
      <button
        ref="copyButton"
        type="button"
        class="button"
        @click="copy"
      >
        Copy link
      </button>
      <button
        type="button"
        class="button button--primary"
        @click="emit('dismiss')"
      >
        Done
      </button>
    </div>
  </dialog>
</template>

<style scoped>
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  background: color-mix(in srgb, var(--bg-app) 70%, transparent);
}

.link-dialog {
  width: calc(100% - 2rem);
  max-width: 30rem;
  padding: 1.5rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.link-dialog p {
  margin: 0 0 0.75rem;
  color: var(--text-secondary);
}

.link-dialog__title {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
}

.link-dialog__label {
  display: block;
  margin-bottom: 0.25rem;
  font-weight: 600;
}

.link-dialog input {
  width: 100%;
}

.link-dialog .link-dialog__copied {
  margin: 0.5rem 0 0;
  color: var(--text-primary);
}

.link-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
  margin-top: 1rem;
}
</style>
