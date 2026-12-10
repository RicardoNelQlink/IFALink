<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { CrossTenantSession } from '../stores/session'

/**
 * ADR-0037: shown on every screen while a Super User views a tenant they selected. It cannot be dismissed: it names the
 * tenant, says the view is read-only and recorded, shows the time left before the selection expires, and offers End view.
 */
const props = withDefaults(
  defineProps<{
    view: CrossTenantSession
    /** Ending the view is in progress. */
    busy?: boolean
    /** Why ending the view failed, if it did. */
    errorMessage?: string
    /** The clock, replaceable in tests. */
    now?: () => number
  }>(),
  { busy: false, errorMessage: undefined, now: () => Date.now() },
)

const emit = defineEmits<{ end: []; expired: [] }>()

const current = ref(props.now())
let timer: ReturnType<typeof setInterval> | undefined
let announced = false

const remainingSeconds = computed(() => Math.max(0, Math.floor((Date.parse(props.view.expiresAt) - current.value) / 1000)))
const remaining = computed(() => {
  const minutes = Math.floor(remainingSeconds.value / 60)
  const seconds = remainingSeconds.value % 60
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`
})
const expired = computed(() => remainingSeconds.value === 0)

function tick(): void {
  current.value = props.now()
  if (expired.value && !announced) {
    announced = true
    emit('expired')
  }
}

onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
})

onBeforeUnmount(() => {
  if (timer !== undefined) {
    clearInterval(timer)
  }
})
</script>

<template>
  <section
    class="cross-tenant"
    aria-label="Tenant view"
  >
    <div class="cross-tenant__inner">
      <p class="cross-tenant__text">
        You are viewing <strong>{{ view.tenantName }}</strong> ({{ view.tenantCode }}) read-only. Every screen you open is
        recorded in the tenant's audit trail.
      </p>
      <p
        class="cross-tenant__time"
        role="timer"
        aria-live="off"
      >
        <template v-if="expired">
          The view has expired.
        </template>
        <template v-else>
          Time remaining: <time :datetime="view.expiresAt">{{ remaining }}</time>
        </template>
      </p>
      <button
        type="button"
        class="button"
        :disabled="busy"
        @click="emit('end')"
      >
        End view
      </button>
    </div>
    <p
      v-if="errorMessage !== undefined"
      class="cross-tenant__error"
      role="alert"
    >
      {{ errorMessage }}
    </p>
  </section>
</template>

<style scoped>
.cross-tenant {
  position: sticky;
  top: var(--banner-height);
  z-index: 99;
  background: var(--status-warning-soft);
  color: var(--text-primary);
  border-bottom: 2px solid var(--status-warning);
}

.cross-tenant__inner {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  align-items: center;
  padding: 0.5rem 1.5rem;
}

.cross-tenant__text,
.cross-tenant__time,
.cross-tenant__error {
  margin: 0;
}

.cross-tenant__text {
  flex: 1 1 20rem;
}

.cross-tenant__time {
  font-variant-numeric: tabular-nums;
}

.cross-tenant__error {
  padding: 0 1.5rem 0.5rem;
  color: var(--status-danger);
}
</style>
