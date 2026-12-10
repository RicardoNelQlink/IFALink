<script setup lang="ts">
import { useId } from 'vue'
import StatusPill from '../../../components/StatusPill.vue'
import type { NotificationPreference } from './notificationPreferences'

/**
 * The notification types of a tenant (BRS v1.7, "Notifications"), one row each with its name and description. A mandatory type
 * is shown on and locked, with the requirement that makes it mandatory. An optional type is a switch (`role="switch"`, named by
 * the type) unless the list is read only, when it shows On or Off. `draft` holds the value each switch shows.
 */
const props = withDefaults(
  defineProps<{
    items: readonly NotificationPreference[]
    draft: Readonly<Record<string, boolean>>
    readonly?: boolean
    disabled?: boolean
  }>(),
  { readonly: false, disabled: false },
)

const emit = defineEmits<{ toggle: [type: string] }>()

const id = useId()

function rowId(item: NotificationPreference): string {
  return `${id}-${item.type}`
}

function isOn(item: NotificationPreference): boolean {
  return item.mandatory || props.draft[item.type] === true
}
</script>

<template>
  <ul class="preferences">
    <li
      v-for="item in items"
      :key="item.type"
      class="preferences__row"
    >
      <div class="preferences__control">
        <button
          v-if="!readonly"
          :id="`${rowId(item)}-switch`"
          type="button"
          role="switch"
          class="preferences__switch"
          :aria-checked="isOn(item) ? 'true' : 'false'"
          :aria-labelledby="`${rowId(item)}-name`"
          :aria-describedby="`${rowId(item)}-description ${rowId(item)}-state`"
          :disabled="item.mandatory || disabled"
          @click="emit('toggle', item.type)"
        >
          <span
            class="preferences__thumb"
            aria-hidden="true"
          />
        </button>
      </div>
      <div class="preferences__text">
        <span
          :id="`${rowId(item)}-name`"
          class="preferences__name"
        >{{ item.name }}</span>
        <span
          :id="`${rowId(item)}-description`"
          class="preferences__description"
        >{{ item.description }}</span>
        <span
          v-if="item.mandatory"
          class="preferences__reason"
        >Mandatory: {{ item.mandatoryReason }}</span>
      </div>
      <span :id="`${rowId(item)}-state`">
        <StatusPill
          v-if="item.mandatory"
          status="Always on"
          tone="info"
        />
        <StatusPill
          v-else
          :status="isOn(item) ? 'On' : 'Off'"
          :tone="isOn(item) ? 'success' : 'neutral'"
        />
      </span>
    </li>
  </ul>
</template>

<style scoped>
.preferences {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.preferences__row {
  display: grid;
  grid-template-columns: 3rem minmax(0, 1fr) auto;
  gap: 0.75rem;
  align-items: start;
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--border-default);
}

.preferences__row:last-child {
  border-bottom: 0;
}

.preferences__text {
  display: grid;
  gap: 0.25rem;
}

.preferences__name {
  font-weight: 600;
}

.preferences__description,
.preferences__reason {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.preferences__switch {
  position: relative;
  width: 2.75rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  cursor: pointer;
}

.preferences__switch[aria-checked='true'] {
  border-color: var(--accent-primary);
  background: var(--accent-primary);
}

.preferences__switch:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.preferences__switch:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.preferences__thumb {
  position: absolute;
  top: 0.125rem;
  left: 0.125rem;
  width: 1.125rem;
  height: 1.125rem;
  border-radius: 50%;
  background: var(--bg-surface);
  box-shadow: 0 0 0 1px var(--border-default);
  transition: transform 0.15s ease;
}

.preferences__switch[aria-checked='true'] .preferences__thumb {
  transform: translateX(1.25rem);
}

@media (prefers-reduced-motion: reduce) {
  .preferences__thumb {
    transition: none;
  }
}

@media (width < 40rem) {
  .preferences__row {
    grid-template-columns: 3rem minmax(0, 1fr);
  }
}
</style>
