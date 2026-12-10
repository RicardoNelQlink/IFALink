<script setup lang="ts">
import { computed } from 'vue'

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

/** The tone each known status shows in; an unknown status is neutral. */
const STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  Active: 'success',
  Invited: 'info',
  Pending: 'info',
  Expired: 'warning',
  Inactive: 'neutral',
  Suspended: 'danger',
}

const props = defineProps<{
  status: string
  /** Overrides the tone the status name gives. */
  tone?: StatusTone
  /** The text shown, when it differs from the status name. */
  label?: string
}>()

const resolved = computed<StatusTone>(() => props.tone ?? STATUS_TONES[props.status] ?? 'neutral')
</script>

<template>
  <span :class="['status-pill', `status-pill--${resolved}`]">
    <span
      class="status-pill__dot"
      aria-hidden="true"
    />
    {{ label ?? status }}
  </span>
</template>

<style scoped>
.status-pill {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  padding: 0.125rem 0.625rem;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
}

.status-pill__dot {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 50%;
  background: currentcolor;
}

.status-pill--success {
  background: var(--status-success-soft);
  color: var(--status-success);
}

.status-pill--warning {
  background: var(--status-warning-soft);
  color: var(--status-warning);
}

.status-pill--danger {
  background: var(--status-danger-soft);
  color: var(--status-danger);
}

.status-pill--info {
  background: var(--status-info-soft);
  color: var(--status-info);
}
</style>
