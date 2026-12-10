<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'

/**
 * Completes the documents check task of a Servicing or Quotes flow (E07-R05): "Are all required documents correct and
 * complete?" must be answered Yes or No. A No creates the task "Request corrected or missing documents from broker" for
 * the case's assignee and keeps the case open; a Yes proceeds to submission. The API checks the answer again.
 */
defineProps<{ taskTitle: string; busy: boolean; errorMessage?: string }>()

const emit = defineEmits<{ confirm: [documentsComplete: boolean]; cancel: [] }>()

const name = useId()
const answer = ref<'yes' | 'no' | ''>('')
const incomplete = computed(() => answer.value === '')

function confirm(): void {
  if (answer.value !== '') {
    emit('confirm', answer.value === 'yes')
  }
}
</script>

<template>
  <ConfirmDialog
    title="Complete task"
    :message="`Complete ${taskTitle}? Answer the question below.`"
    confirm-label="Complete task"
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="'Choose Yes or No.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <fieldset class="docs-check">
      <legend>Are all required documents correct and complete? <span class="docs-check__required">(required)</span></legend>
      <div class="docs-check__options">
        <label class="docs-check__option">
          <input
            v-model="answer"
            type="radio"
            :name="name"
            value="yes"
          >
          <span>
            <span class="docs-check__label">Yes</span>
            <span class="docs-check__detail">Every required document is on the case and correct.</span>
          </span>
        </label>
        <label class="docs-check__option">
          <input
            v-model="answer"
            type="radio"
            :name="name"
            value="no"
          >
          <span>
            <span class="docs-check__label">No</span>
            <span class="docs-check__detail">Something is missing or wrong.</span>
          </span>
        </label>
      </div>
      <p class="docs-check__hint">
        Choosing No creates the task "Request corrected or missing documents from broker" for the case assignee. The case stays open.
      </p>
    </fieldset>
  </ConfirmDialog>
</template>

<style scoped>
.docs-check {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  padding: 0;
  border: 0;
}

.docs-check legend {
  padding: 0;
  font-weight: 600;
}

.docs-check__required {
  color: var(--text-secondary);
  font-weight: 400;
}

.docs-check__options {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
}

.docs-check__option {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.docs-check__option:has(input:checked) {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.docs-check__label {
  display: block;
  font-weight: 600;
}

.docs-check__detail {
  display: block;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.docs-check__option input {
  width: 1.125rem;
  height: 1.125rem;
  accent-color: var(--accent-primary);
}

.docs-check__hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
