<script setup lang="ts">
import { useActiveOptionInView } from '../../composables/useActiveOptionInView'
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { fieldId } from '../../components/fieldId'
import { roleLabel } from '../admin/roles'
import type { AssigneeCandidatePage, AssigneeTarget, AssigneeUserCandidate } from './casesApi'

/**
 * Chooses who holds a case: a user (by display name and role), from the candidates the API says the case
 * may move to; never a queue (BRS v1.7, Q LINK 28 November 2026: no queue-based allocation). A search box
 * (the ARIA combobox pattern with a listbox, as in LookupMultiSelect) with the users in one group, a
 * debounced search through the API, and keyset "Load more" for users. The model is the chosen target; names are shown, never
 * identifiers. `load` reads one page, so the same picker serves reassignment and case creation.
 */
type Row = { key: string; target: AssigneeTarget; detail: string }

const props = withDefaults(
  defineProps<{
    label: string
    load: (query: { search: string; cursor: string | null }, signal: AbortSignal) => Promise<AssigneeCandidatePage>
    errors?: readonly string[]
    name?: string
    disabled?: boolean
    debounceMs?: number
  }>(),
  { name: undefined, errors: () => [], disabled: false, debounceMs: 300 },
)

const model = defineModel<AssigneeTarget | null>({ required: true })

const id = useId()
/** The input's id: `fieldId(name)` when the form names the field, so that its error summary links here. */
const inputId = props.name === undefined ? `${id}-input` : fieldId(props.name)
const input = ref<HTMLInputElement | null>(null)
const open = ref(false)
const text = ref('')
const users = ref<AssigneeUserCandidate[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const failed = ref(false)
const active = ref(-1)

let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null
let generation = 0

const userRows = computed<Row[]>(() =>
  users.value.map((user) => ({ key: `user-${user.userId}`, target: { id: user.userId, name: user.displayName }, detail: roleLabel(user.role) })),
)
const rows = computed<Row[]>(() => userRows.value)
const empty = computed(() => rows.value.length === 0)

async function fetchPage(append: boolean): Promise<void> {
  generation += 1
  const mine = generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  failed.value = false
  try {
    const page = await props.load({ search: text.value, cursor: append ? cursor.value : null }, controller.signal)
    if (mine !== generation) {
      return
    }
    users.value = append ? [...users.value, ...page.items] : page.items
    cursor.value = page.nextCursor
  } catch {
    if (mine === generation) {
      failed.value = true
    }
  } finally {
    if (mine === generation) {
      loading.value = false
    }
  }
}

/** Reads the first page again after a failure, and keeps the list open: the button that was pressed leaves the page, which would close it. */
async function retry(): Promise<void> {
  await fetchPage(false)
  open.value = true
  input.value?.focus()
}

function show(): void {
  if (props.disabled) {
    return
  }
  open.value = true
  if (empty.value && !loading.value && !failed.value) {
    void fetchPage(false)
  }
}

function onInput(): void {
  open.value = true
  active.value = -1
  if (timer !== null) {
    clearTimeout(timer)
  }
  timer = setTimeout(() => {
    timer = null
    void fetchPage(false)
  }, props.debounceMs)
}

function close(): void {
  open.value = false
  active.value = -1
}

function choose(row: Row): void {
  model.value = row.target
  text.value = ''
  close()
}

function clear(): void {
  model.value = null
  input.value?.focus()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!open.value) {
      show()
    }
    active.value = Math.min(active.value + 1, rows.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter' && open.value && active.value >= 0) {
    event.preventDefault()
    const row = rows.value[active.value]
    if (row !== undefined) {
      choose(row)
    }
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
}

function onFocusOut(event: FocusEvent): void {
  const root = (event.currentTarget as HTMLElement | null) ?? null
  if (!(event.relatedTarget instanceof Node) || root === null || !root.contains(event.relatedTarget)) {
    close()
  }
}

function optionId(row: Row): string {
  return `${id}-${row.key}`
}

function isSelected(row: Row): boolean {
  return model.value?.id === row.target.id
}

function isActive(row: Row): boolean {
  return rows.value[active.value]?.key === row.key
}

const errorId = `${id}-error`
const activeId = computed(() => {
  const row = rows.value[active.value]
  return row === undefined ? undefined : optionId(row)
})
// UX-03: the active option is kept visible as the arrow keys move it.
useActiveOptionInView(activeId)

onBeforeUnmount(() => {
  generation += 1
  controller?.abort()
  if (timer !== null) {
    clearTimeout(timer)
  }
})
</script>

<template>
  <div
    class="picker"
    @focusout="onFocusOut"
  >
    <label
      class="picker__label"
      :for="inputId"
    >{{ label }}</label>
    <p
      v-if="model !== null"
      class="picker__chosen"
    >
      <span class="picker__chip">
        {{ model.name }}
        <button
          v-if="!disabled"
          type="button"
          class="picker__remove"
          :aria-label="`Remove ${model.name}`"
          @click="clear"
        >
          <span aria-hidden="true">×</span>
        </button>
      </span>
    </p>
    <input
      :id="inputId"
      ref="input"
      v-model="text"
      class="form-control"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="open && !empty ? `${id}-list` : undefined"
      :aria-activedescendant="activeId"
      :aria-describedby="errors.length > 0 ? errorId : undefined"
      :aria-invalid="errors.length > 0 ? 'true' : undefined"
      :disabled="disabled"
      placeholder="Type a name to search"
      @focus="show"
      @click="show"
      @input="onInput"
      @keydown="onKeydown"
    >
    <div
      v-show="open"
      class="picker__panel"
    >
      <ul
        v-if="!empty"
        :id="`${id}-list`"
        class="picker__list"
        role="listbox"
        :aria-label="label"
      >
        <li
          v-if="userRows.length > 0"
          role="presentation"
        >
          <ul
            role="group"
            :aria-labelledby="`${id}-users`"
            class="picker__group"
          >
            <li
              :id="`${id}-users`"
              role="presentation"
              class="picker__heading"
            >
              Users
            </li>
            <li
              v-for="row in userRows"
              :id="optionId(row)"
              :key="row.key"
              role="option"
              :aria-selected="isSelected(row) ? 'true' : 'false'"
              :class="['picker__option', { 'picker__option--active': isActive(row) }]"
              @mousedown.prevent
              @click="choose(row)"
            >
              {{ row.target.name }} <span class="picker__detail">{{ row.detail }}</span>
            </li>
          </ul>
        </li>
      </ul>
      <p
        v-if="loading"
        class="picker__status"
        role="status"
      >
        Loading
      </p>
      <p
        v-else-if="failed"
        class="picker__status picker__status--error"
        role="alert"
      >
        The list could not be loaded.
        <button
          type="button"
          class="picker__more"
          @click="retry"
        >
          Try again
        </button>
      </p>
      <p
        v-else-if="empty"
        class="picker__status"
        role="status"
      >
        No matching users.
      </p>
      <button
        v-if="cursor !== null && !loading"
        type="button"
        class="picker__more"
        @click="fetchPage(true)"
      >
        Load more users
      </button>
    </div>
    <p
      v-if="errors.length > 0"
      :id="errorId"
      class="picker__error"
    >
      <span class="sr-only">Error: </span>{{ errors.join(' ') }}
    </p>
  </div>
</template>

<style scoped>
.picker {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.picker__label {
  font-weight: 600;
}

.picker__chosen {
  margin: 0;
}

.picker__chip {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  padding: 0.125rem 0.25rem 0.125rem 0.625rem;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 0.875rem;
  font-weight: 600;
}

.picker__remove {
  padding: 0 0.375rem;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.picker__panel {
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
}

/* The listbox itself scrolls, inside the combobox (UX-03). */
.picker__list {
  max-height: 14rem;
  overflow-y: auto;
}

.picker__list,
.picker__group {
  margin: 0;
  padding: 0;
  list-style: none;
}

.picker__heading {
  padding: 0.375rem 0.75rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 700;
}

.picker__option {
  padding: 0.5rem 0.75rem;
  cursor: pointer;
}

.picker__option[aria-selected='true'] {
  font-weight: 700;
}

.picker__option:hover,
.picker__option--active {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.picker__detail {
  margin-left: 0.5rem;
  font-size: 0.875rem;
  opacity: 0.85;
}

.picker__status {
  margin: 0;
  padding: 0.5rem 0.75rem;
  color: var(--text-secondary);
}

.picker__status--error,
.picker__error {
  color: var(--status-danger);
}

.picker__error {
  margin: 0;
  font-size: 0.875rem;
}

.picker__more {
  padding: 0.5rem 0.75rem;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
