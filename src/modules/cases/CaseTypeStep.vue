<script setup lang="ts">
import { computed, useId } from 'vue'
import { useSessionStore } from '../../stores/session'
import { emptyDraft, CREATION_CASE_TYPES, type CaseDraft } from './caseCreateApi'

/**
 * Step 1 of the case creation wizard (E04-R05): the case type. Changing the type clears what the later
 * steps chose, because the provider, policy and tasks depend on it. The Membership type is offered only to a holder of
 * `membership.capture` (E08-R01; the Executive Assistant only since 23 November 2026); the API refuses anyone else.
 */
defineProps<{ errors?: readonly string[] }>()

const draft = defineModel<CaseDraft>({ required: true })
const name = useId()
const session = useSessionStore()

const options = computed(() =>
  CREATION_CASE_TYPES.filter((option) => option.value !== 'Membership' || session.hasAnyPermission('membership.capture')),
)

function choose(value: string): void {
  if (draft.value.caseType === value) {
    return
  }
  draft.value = { ...emptyDraft(), caseType: value }
}
</script>

<template>
  <fieldset
    id="field-caseType"
    class="type-step"
    tabindex="-1"
  >
    <legend>Case type <span class="type-step__required">(required)</span></legend>
    <label
      v-for="option in options"
      :key="option.value"
      class="type-step__option"
    >
      <input
        type="radio"
        :name="name"
        :value="option.value"
        :checked="draft.caseType === option.value"
        @change="choose(option.value)"
      >
      <span>
        <span class="type-step__label">{{ option.label }}</span>
        <span class="type-step__hint">{{ option.hint }}</span>
      </span>
    </label>
    <p
      v-if="errors !== undefined && errors.length > 0"
      class="type-step__error"
    >
      <span class="sr-only">Error: </span>{{ errors.join(' ') }}
    </p>
  </fieldset>
</template>

<style scoped>
.type-step {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.type-step legend {
  padding: 0;
  font-weight: 600;
}

.type-step__required,
.type-step__hint {
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 400;
}

.type-step__option {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.75rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.type-step__option:has(input:checked) {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.type-step__option input {
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.125rem;
}

.type-step__label {
  display: block;
  font-weight: 600;
}

.type-step__hint {
  display: block;
}

.type-step__error {
  margin: 0;
  color: var(--status-danger);
  font-size: 0.875rem;
}
</style>
