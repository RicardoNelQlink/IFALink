<script setup lang="ts">
import type { ViewStateName } from '../../components/ViewState.vue'

/**
 * One headline figure of the broker profile hub (IFALink-k2b) with the view states of its own: loading, error with a retry,
 * and the figure. A tile with nothing recorded says so in its value (the caller passes "Not recorded"), so it has no separate
 * empty state; an unreadable tile does not stop the others from showing.
 */
withDefaults(
  defineProps<{
    label: string
    state: ViewStateName
    /** What the error state says; the API's title when it sent one. */
    errorMessage?: string
  }>(),
  { errorMessage: 'This figure could not be read.' },
)

defineEmits<{ retry: [] }>()
</script>

<template>
  <li class="card figure">
    <span class="figure__label">{{ label }}</span>
    <template v-if="state === 'loading'">
      <span
        class="figure__loading"
        role="status"
        aria-busy="true"
      >Loading…</span>
    </template>
    <template v-else-if="state === 'error'">
      <span
        class="figure__error"
        role="alert"
      >{{ errorMessage }}</span>
      <button
        type="button"
        class="button"
        @click="$emit('retry')"
      >
        Retry
      </button>
    </template>
    <template v-else>
      <strong class="figure__value"><slot name="value" /></strong>
      <span class="figure__note"><slot name="note" /></span>
    </template>
  </li>
</template>

<style scoped>
.figure {
  gap: 0.25rem;
}

.figure__label {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.figure__value {
  font-size: 1.5rem;
  line-height: 1.2;
}

.figure__note {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.figure__loading {
  color: var(--text-secondary);
}

.figure__error {
  color: var(--status-danger);
  font-size: 0.875rem;
}
</style>
