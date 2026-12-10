<script setup lang="ts">
/**
 * An inline message announced to screen readers: success (polite status) or a refusal (alert).
 * It stays until dismissed, so nothing is lost to a timer.
 */
withDefaults(
  defineProps<{
    tone?: 'success' | 'danger' | 'warning'
    dismissible?: boolean
  }>(),
  { tone: 'success', dismissible: true },
)

const emit = defineEmits<{ dismiss: [] }>()
</script>

<template>
  <div
    :class="['toast', `toast--${tone}`]"
    :role="tone === 'success' ? 'status' : 'alert'"
  >
    <div class="toast__body">
      <slot />
    </div>
    <button
      v-if="dismissible"
      type="button"
      class="toast__dismiss"
      @click="emit('dismiss')"
    >
      Dismiss
    </button>
  </div>
</template>

<style scoped>
.toast {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border: 1px solid currentcolor;
  border-radius: var(--radius-control);
}

.toast__body {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--text-primary);
}

.toast--success {
  border-color: var(--status-success);
  background: var(--status-success-soft);
}

.toast--danger {
  border-color: var(--status-danger);
  background: var(--status-danger-soft);
}

.toast--warning {
  border-color: var(--status-warning);
  background: var(--status-warning-soft);
}

.toast__dismiss {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
