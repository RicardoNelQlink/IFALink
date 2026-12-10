<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { SelectOption } from './SelectInput.vue'

export interface FilterDefinition {
  key: string
  label: string
  options: readonly SelectOption[]
  /** The selected option value; an empty string selects the first option ("All"). */
  value: string
}

/**
 * The search box and select filters above a list. The search text is passed on after a pause in
 * typing; the parent keeps both in the route query so Back restores them.
 */
const props = withDefaults(
  defineProps<{
    searchLabel: string
    search: string
    filters?: readonly FilterDefinition[]
    debounceMs?: number
  }>(),
  { filters: () => [], debounceMs: 300 },
)

const emit = defineEmits<{ 'update:search': [value: string]; 'update:filter': [key: string, value: string] }>()

const text = ref(props.search)
let timer: ReturnType<typeof setTimeout> | null = null

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

function onInput(): void {
  clearTimer()
  timer = setTimeout(() => {
    timer = null
    emit('update:search', text.value)
  }, props.debounceMs)
}

function onSearchKey(): void {
  clearTimer()
  emit('update:search', text.value)
}

// A change of the route (Back, or a cleared filter) replaces what is typed.
watch(
  () => props.search,
  (value) => {
    if (value !== text.value) {
      clearTimer()
      text.value = value
    }
  },
)

onBeforeUnmount(clearTimer)

function onFilter(key: string, event: Event): void {
  if (event.target instanceof HTMLSelectElement) {
    emit('update:filter', key, event.target.value)
  }
}
</script>

<template>
  <form
    class="filter-bar"
    role="search"
    @submit.prevent="onSearchKey"
  >
    <div class="filter-bar__field filter-bar__search">
      <label
        class="filter-bar__label"
        for="filter-bar-search"
      >{{ searchLabel }}</label>
      <input
        id="filter-bar-search"
        v-model="text"
        class="form-control"
        type="search"
        autocomplete="off"
        @input="onInput"
      >
    </div>
    <div
      v-for="filter in filters"
      :key="filter.key"
      class="filter-bar__field"
    >
      <label
        class="filter-bar__label"
        :for="`filter-bar-${filter.key}`"
      >{{ filter.label }}</label>
      <select
        :id="`filter-bar-${filter.key}`"
        class="form-control"
        :value="filter.value"
        @change="onFilter(filter.key, $event)"
      >
        <option
          v-for="option in filter.options"
          :key="option.value"
          :value="option.value"
        >
          {{ option.label }}
        </option>
      </select>
    </div>
    <slot />
  </form>
</template>

<style scoped>
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  align-items: flex-end;
  margin-bottom: 1rem;
}

.filter-bar__field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 10rem;
}

.filter-bar__search {
  flex: 1 1 18rem;
}

.filter-bar__label {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}
</style>
