<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'

/**
 * Asks the user to confirm an action. A native modal dialog: the browser keeps focus inside it, makes the page
 * behind it inert, and returns focus to where it was when it closes. Focus starts on the first field; without a
 * field it starts on Cancel, so a stray Enter never carries out the action. Escape and Cancel cancel at once,
 * unless the user has typed in a field: then the dialog first asks whether to discard what was typed. The default slot holds any further fields of the form, before the reason.
 * With `requireReason` the confirm button stays disabled until a reason is written.
 * <p>
 * The actions follow the one rule of the screens (audit step 6): Cancel first, then the confirming button, at the end of the
 * row. While the confirming button is disabled, a line beside it says why, and the button names that line as its
 * description, so the reason is read out too. The question about discarding what was typed follows the same rule:
 * "Keep editing" first, then "Discard".
 */
const props = withDefaults(
  defineProps<{
    title: string
    message: string
    confirmLabel: string
    cancelLabel?: string
    requireReason?: boolean
    reasonLabel?: string
    /** The longest reason the form accepts. */
    reasonMaxLength?: number
    /** The shortest reason the form accepts, once trimmed; the confirming button stays disabled until it is reached. */
    reasonMinLength?: number
    /** A line under the reason saying what it takes, for example "Required. Between 10 and 500 characters." */
    reasonHint?: string
    /** What the line beside the disabled confirming button says while the reason is missing or too short. */
    reasonMessage?: string
    /** The action is running: both buttons are disabled. */
    busy?: boolean
    /** Why the last attempt failed, shown inside the dialog. */
    errorMessage?: string
    danger?: boolean
    /** Further requirements of the form in the default slot that are not met yet. */
    confirmDisabled?: boolean
    /** What is missing while `confirmDisabled` holds, for example "Choose the new assignee." */
    confirmDisabledReason?: string
  }>(),
  {
    confirmDisabled: false,
    confirmDisabledReason: undefined,
    cancelLabel: 'Cancel',
    requireReason: false,
    reasonLabel: 'Reason',
    reasonMaxLength: 500,
    reasonMinLength: 1,
    reasonHint: undefined,
    reasonMessage: undefined,
    busy: false,
    errorMessage: undefined,
    danger: false,
  },
)

const reason = ref('')

/** The reason is required and shorter than the form accepts (blank counts as too short). */
const reasonMissing = computed(() => props.requireReason && reason.value.trim().length < Math.max(1, props.reasonMinLength))

/** Why the confirming button cannot be pressed yet; undefined while it can, or while the action runs. */
const whyDisabled = computed(() => {
  if (props.busy) {
    return undefined
  }
  if (props.confirmDisabled) {
    return props.confirmDisabledReason ?? 'Complete the details above to continue.'
  }
  if (!reasonMissing.value) {
    return undefined
  }
  return props.reasonMessage ?? `Write the ${props.reasonLabel.toLowerCase()} to continue.`
})

const emit = defineEmits<{ confirm: [reason: string | undefined]; cancel: [] }>()

const FIELDS = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled])'

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
const keepEditingButton = ref<HTMLButtonElement | null>(null)
/** The dialog holds fields, so the space for the question about discarding what was typed is kept. */
const hasFields = ref(false)
/** The user has typed in the reason or in a field of the slot. */
const edited = ref(false)
/** "Discard what you typed?" is shown. */
const askingToDiscard = ref(false)
/** The field that last had focus, which "Keep editing" returns to. */
let lastField: HTMLElement | null = null
let unmounting = false

function fields(): HTMLElement[] {
  return Array.from(dialog.value?.querySelectorAll<HTMLElement>(FIELDS) ?? [])
}

function focusFirstControl(): void {
  const field = fields()[0]
  if (field !== undefined) {
    field.focus()
  } else {
    cancelButton.value?.focus()
  }
}

function confirm(): void {
  const text = reason.value.trim()
  if (props.busy || props.confirmDisabled || reasonMissing.value) {
    return
  }
  emit('confirm', props.requireReason ? text : undefined)
}

/** Cancel and Escape: cancel at once when nothing has been typed, otherwise ask first. */
function requestCancel(): void {
  if (props.busy) {
    return
  }
  if (!edited.value) {
    emit('cancel')
    return
  }
  askingToDiscard.value = true
  void nextTick(() => keepEditingButton.value?.focus())
}

function keepEditing(): void {
  askingToDiscard.value = false
  const field = lastField !== null && dialog.value?.contains(lastField) === true && lastField.matches(FIELDS) ? lastField : fields()[0]
  void nextTick(() => field?.focus())
}

function onEdited(): void {
  hasFields.value = true
  edited.value = true
}

function onFocusIn(event: FocusEvent): void {
  if (event.target instanceof HTMLElement && event.target.matches(FIELDS)) {
    lastField = event.target
  }
}

/** Escape: the dialog stays open until the parent removes it. */
function onCancel(event: Event): void {
  event.preventDefault()
  requestCancel()
}

/**
 * The browser can close the dialog without letting the cancel event stop it (a second Escape with no other input
 * in between). It is opened again: it stays open for as long as the parent shows it.
 */
function onClose(): void {
  const element = dialog.value
  if (unmounting || element === null || !element.isConnected || element.open) {
    return
  }
  element.showModal()
  if (askingToDiscard.value) {
    keepEditingButton.value?.focus()
  } else {
    focusFirstControl()
  }
}

onMounted(() => {
  dialog.value?.showModal()
  hasFields.value = fields().length > 0
  void nextTick(focusFirstControl)
})

onBeforeUnmount(() => {
  unmounting = true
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
      class="confirm-dialog motion-dialog"
      :aria-labelledby="`${id}-title`"
      :aria-describedby="`${id}-message`"
      @cancel="onCancel"
      @close="onClose"
      @input="onEdited"
      @change="onEdited"
      @focusin="onFocusIn"
    >
      <h2
        :id="`${id}-title`"
        class="confirm-dialog__title"
      >
        {{ title }}
      </h2>
      <p :id="`${id}-message`">
        {{ message }}
      </p>
      <slot />
      <div
        v-if="requireReason"
        class="confirm-dialog__reason"
      >
        <label :for="`${id}-reason`">{{ reasonLabel }} (required)</label>
        <textarea
          :id="`${id}-reason`"
          v-model="reason"
          class="form-control"
          rows="3"
          :maxlength="reasonMaxLength"
          :minlength="reasonMinLength > 1 ? reasonMinLength : undefined"
          :aria-describedby="reasonHint === undefined ? undefined : `${id}-reason-hint`"
          required
        />
        <p
          v-if="reasonHint !== undefined"
          :id="`${id}-reason-hint`"
          class="confirm-dialog__hint"
        >
          {{ reasonHint }}
        </p>
      </div>
      <p
        v-if="errorMessage !== undefined"
        class="confirm-dialog__error"
        role="alert"
      >
        {{ errorMessage }}
      </p>
      <div class="confirm-dialog__actions">
        <p
          v-if="whyDisabled !== undefined"
          :id="`${id}-why`"
          class="confirm-dialog__why"
        >
          {{ whyDisabled }}
        </p>
        <button
          ref="cancelButton"
          type="button"
          class="button"
          :disabled="busy"
          @click="requestCancel"
        >
          {{ cancelLabel }}
        </button>
        <button
          type="button"
          :class="['button', danger ? 'button--danger' : 'button--primary']"
          :disabled="busy || confirmDisabled || reasonMissing"
          :aria-describedby="whyDisabled === undefined ? undefined : `${id}-why`"
          @click="confirm"
        >
          {{ confirmLabel }}
        </button>
      </div>
      <div
        v-if="hasFields"
        :class="['confirm-dialog__discard', { 'confirm-dialog__discard--shown': askingToDiscard }]"
      >
        <p :id="`${id}-discard`">
          Discard what you typed?
        </p>
        <div class="confirm-dialog__actions">
          <button
            ref="keepEditingButton"
            type="button"
            class="button"
            :aria-describedby="`${id}-discard`"
            @click="keepEditing"
          >
            Keep editing
          </button>
          <button
            type="button"
            class="button button--danger"
            :disabled="busy"
            @click="emit('cancel')"
          >
            Discard
          </button>
        </div>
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

.confirm-dialog {
  width: calc(100% - 2rem);
  max-width: 30rem;
  padding: 1.5rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.confirm-dialog p {
  margin: 0 0 0.75rem;
}

.confirm-dialog .confirm-dialog__hint {
  margin: 0.25rem 0 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.confirm-dialog__title {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
}

.confirm-dialog__reason {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-bottom: 0.75rem;
}

.confirm-dialog__reason label {
  font-weight: 600;
}

.confirm-dialog__error {
  color: var(--status-danger);
}

.confirm-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  justify-content: flex-end;
  margin-top: 1rem;
}

.confirm-dialog .confirm-dialog__why {
  flex: 1 1 12rem;
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

/* Hidden, not removed: its space is kept, so no button moves when the question appears. */
.confirm-dialog__discard {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-default);
  visibility: hidden;
}

.confirm-dialog__discard--shown {
  visibility: visible;
}

.confirm-dialog__discard .confirm-dialog__actions {
  margin-top: 0;
}
</style>
