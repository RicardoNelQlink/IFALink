<script setup lang="ts">
import { computed } from 'vue'
import type { FormDraftOffer } from '../composables/useFormDraft'
import { formatDateTime } from '../modules/admin/format'
import ToastMessage from './ToastMessage.vue'

/**
 * ADR-0067 (IFALink-qe05): the unsaved changes kept for this form, offered back. Nothing is filled until the user chooses
 * Restore; Discard removes them. It says when the record has changed since, and which excluded fields must be entered again,
 * before and after the restore.
 */
const props = defineProps<{
  offer: FormDraftOffer | null
  /** After a restore: the excluded fields to enter again. */
  reenter: readonly string[]
}>()

const emit = defineEmits<{ restore: []; discard: []; dismiss: [] }>()

const when = computed(() => (props.offer === null ? '' : formatDateTime(new Date(props.offer.savedAt).toISOString())))

/** "Identity number and Assistant identity number must be entered again: they are never kept with unsaved changes." */
function enterAgain(names: readonly string[]): string {
  if (names.length === 0) {
    return ''
  }
  const last = names.at(-1) ?? ''
  const list = names.length === 1 ? last : `${names.slice(0, -1).join(', ')} and ${last}`
  return `${list} must be entered again: ${names.length === 1 ? 'it is' : 'they are'} never kept with unsaved changes.`
}
</script>

<template>
  <div
    v-if="offer !== null"
    class="form-draft"
    role="status"
    data-testid="form-draft-notice"
  >
    <div class="form-draft__text">
      <p>Restore your unsaved changes from {{ when }}?</p>
      <p v-if="offer.changedSince">
        This record has changed since. Check the restored changes against it before you save.
      </p>
      <p v-if="offer.reenter.length > 0">
        {{ enterAgain(offer.reenter) }}
      </p>
    </div>
    <div class="button-row">
      <button
        type="button"
        class="button button--primary"
        @click="emit('restore')"
      >
        Restore
      </button>
      <button
        type="button"
        class="button"
        @click="emit('discard')"
      >
        Discard
      </button>
    </div>
  </div>
  <ToastMessage
    v-else-if="reenter.length > 0"
    tone="warning"
    @dismiss="emit('dismiss')"
  >
    Your unsaved changes are restored. {{ enterAgain(reenter) }}
  </ToastMessage>
</template>

<style scoped>
.form-draft {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border: 1px solid var(--accent-primary);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.form-draft__text p {
  margin: 0;
}
</style>
