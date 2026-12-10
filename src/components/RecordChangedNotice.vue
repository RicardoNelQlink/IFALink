<script setup lang="ts">
/**
 * ADR-0065 (IFALink-qe04): another user changed the record on screen. The screen keeps what it shows until the user chooses
 * to see the new version, so nothing typed is lost.
 */
defineProps<{
  text: string
}>()

const emit = defineEmits<{ show: [] }>()
</script>

<template>
  <div
    class="record-changed"
    role="status"
  >
    <span>{{ text }}</span>
    <button
      type="button"
      class="button"
      @click="emit('show')"
    >
      Show changes
    </button>
  </div>
</template>

<style scoped>
.record-changed {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border: 1px solid var(--accent-primary);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}
</style>
