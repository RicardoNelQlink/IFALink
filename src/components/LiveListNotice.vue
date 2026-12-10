<script setup lang="ts">
/**
 * The live region of a list that updates from notifications (ADR-0065), present from the start so that assistive
 * technology hears what is put in it, and the "New items." prompt shown when the user has loaded more pages.
 */
defineProps<{
  announcement: string
  newItems: boolean
}>()

const emit = defineEmits<{ refresh: [] }>()
</script>

<template>
  <div
    class="sr-only"
    data-testid="live-announcement"
    aria-live="polite"
    aria-atomic="true"
  >
    {{ announcement }}
  </div>
  <p
    v-if="newItems"
    class="live-list-notice"
  >
    New items.
    <button
      type="button"
      class="button"
      @click="emit('refresh')"
    >
      Refresh
    </button>
  </p>
</template>

<style scoped>
.live-list-notice {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin: 0 0 0.75rem;
  padding: 0.5rem 1rem;
  border: 1px solid var(--accent-primary);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}
</style>
