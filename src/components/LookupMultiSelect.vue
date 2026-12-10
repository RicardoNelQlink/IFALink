<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { fieldId } from './fieldId'
import { fetchLookup, resolveLookupNames, type LookupItem, type LookupNarrowing } from '../api/lookups'
import { useActiveOptionInView } from '../composables/useActiveOptionInView'

/**
 * Chooses records from a master data list (`/api/lookups/{list}`) with a search box (the ARIA
 * combobox pattern with a listbox), keyset "Load more", and the chosen records as removable chips.
 * It shows names, never identifiers; the chosen identifiers are the model. With `single` at most
 * one record is held and choosing another replaces it.
 */
const props = withDefaults(
  defineProps<{
    /** The lookup list, for example `branches`. */
    list: string
    /** Narrows the staff list to one role type, for example `BrokerConsultant`. */
    roleType?: string
    /**
     * Narrows the list to the records under a parent, for example the products of the chosen provider. A change empties the
     * options, so the next opening reads the narrowed list; the chosen records are kept, and the API checks them on save.
     */
    narrowing?: LookupNarrowing
    label: string
    hint?: string
    errors?: readonly string[]
    disabled?: boolean
    single?: boolean
    debounceMs?: number
    /** The field's key in the errors dictionary: the input's id is then `fieldId(name)`, which the form's error summary links to. */
    name?: string
  }>(),
  { roleType: undefined, narrowing: undefined, hint: undefined, errors: () => [], disabled: false, single: false, debounceMs: 300, name: undefined },
)

const model = defineModel<string[]>({ required: true })

const id = useId()
const inputId = props.name === undefined ? `${id}-input` : fieldId(props.name)
const input = ref<HTMLInputElement | null>(null)
const open = ref(false)
const text = ref('')
const options = ref<LookupItem[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const failed = ref(false)
const active = ref(-1)
/** Names of every record seen, so a chip keeps its name when the search moves on. */
const known = ref(new Map<string, LookupItem>())
const resolving = ref(false)

let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null
let generation = 0

function remember(items: readonly LookupItem[]): void {
  const next = new Map(known.value)
  for (const item of items) {
    next.set(item.id, item)
  }
  known.value = next
}

async function load(append: boolean): Promise<void> {
  generation += 1
  const mine = generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  failed.value = false
  try {
    const page = await fetchLookup(props.list, { search: text.value, cursor: append ? cursor.value : null, ...(props.roleType === undefined ? {} : { roleType: props.roleType }), ...props.narrowing }, controller.signal)
    if (mine !== generation) {
      return
    }
    remember(page.items)
    options.value = append ? [...options.value, ...page.items] : page.items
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

function show(): void {
  if (props.disabled) {
    return
  }
  open.value = true
  if (options.value.length === 0 && !loading.value) {
    void load(false)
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
    void load(false)
  }, props.debounceMs)
}

function close(): void {
  open.value = false
  active.value = -1
}

function choose(item: LookupItem): void {
  remember([item])
  if (props.single) {
    model.value = [item.id]
    text.value = ''
    close()
  } else if (!model.value.includes(item.id)) {
    model.value = [...model.value, item.id]
  }
}

function remove(itemId: string): void {
  model.value = model.value.filter((value) => value !== itemId)
  input.value?.focus()
}

function selected(itemId: string): boolean {
  return model.value.includes(itemId)
}

// UX-03: the active option is kept visible as the arrow keys move it.
useActiveOptionInView(() => (active.value >= 0 ? `${id}-option-${String(active.value)}` : undefined))

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!open.value) {
      show()
    }
    active.value = Math.min(active.value + 1, options.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter' && open.value && active.value >= 0) {
    event.preventDefault()
    const item = options.value[active.value]
    if (item !== undefined) {
      choose(item)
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

watch(
  () => JSON.stringify(props.narrowing ?? {}),
  (current, previous) => {
    if (current === previous) {
      return
    }
    generation += 1
    controller?.abort()
    options.value = []
    cursor.value = null
    loading.value = false
    failed.value = false
    active.value = -1
    if (open.value) {
      void load(false)
    }
  },
)

// Names for identifiers chosen earlier (an existing user's scope) are looked up once each.
const attempted = new Set<string>()

watch(
  () => model.value.join(','),
  async () => {
    const missing = model.value.filter((value) => !known.value.has(value) && !attempted.has(value))
    if (missing.length === 0) {
      return
    }
    for (const value of missing) {
      attempted.add(value)
    }
    resolving.value = true
    try {
      remember([...(await resolveLookupNames(props.list, missing, undefined, props.roleType)).values()])
    } catch {
      // The chip then reads as unavailable; the list itself still works.
    } finally {
      resolving.value = false
    }
  },
  { immediate: true },
)

const chips = computed(() =>
  model.value.map((value) => ({
    id: value,
    name: known.value.get(value)?.name ?? (resolving.value ? 'Loading' : 'Unavailable record'),
  })),
)

const hintId = `${id}-hint`
const errorId = `${id}-error`
const describedby = computed(() => [props.hint === undefined ? '' : hintId, props.errors.length > 0 ? errorId : ''].filter((item) => item !== '').join(' ') || undefined)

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
    class="lookup"
    @focusout="onFocusOut"
  >
    <label
      class="lookup__label"
      :for="inputId"
    >{{ label }}</label>
    <p
      v-if="hint !== undefined"
      :id="hintId"
      class="lookup__hint"
    >
      {{ hint }}
    </p>
    <ul
      v-if="chips.length > 0"
      class="lookup__chips"
      :aria-label="`Selected ${label.toLowerCase()}`"
    >
      <li
        v-for="chip in chips"
        :key="chip.id"
        class="lookup__chip"
      >
        {{ chip.name }}
        <button
          v-if="!disabled"
          type="button"
          class="lookup__remove"
          :aria-label="`Remove ${chip.name}`"
          @click="remove(chip.id)"
        >
          <span aria-hidden="true">×</span>
        </button>
      </li>
    </ul>
    <div
      v-if="!disabled || chips.length === 0"
      class="lookup__box"
    >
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
        :aria-controls="open && options.length > 0 ? `${id}-list` : undefined"
        :aria-activedescendant="active >= 0 ? `${id}-option-${String(active)}` : undefined"
        :aria-describedby="describedby"
        :aria-invalid="errors.length > 0 ? 'true' : undefined"
        :disabled="disabled"
        placeholder="Type to search"
        @focus="show"
        @click="show"
        @input="onInput"
        @keydown="onKeydown"
      >
      <div
        v-show="open"
        class="lookup__panel"
      >
        <ul
          v-if="options.length > 0"
          :id="`${id}-list`"
          class="lookup__list"
          role="listbox"
          :aria-label="label"
          :aria-multiselectable="single ? undefined : 'true'"
        >
          <li
            v-for="(option, index) in options"
            :id="`${id}-option-${String(index)}`"
            :key="option.id"
            role="option"
            :aria-selected="selected(option.id) ? 'true' : 'false'"
            :class="['lookup__option', { 'lookup__option--active': index === active }]"
            @mousedown.prevent
            @click="choose(option)"
          >
            {{ option.name }}<span
              v-if="selected(option.id)"
              class="sr-only"
            > (selected)</span>
          </li>
        </ul>
        <p
          v-if="loading"
          class="lookup__status"
          role="status"
        >
          Loading
        </p>
        <p
          v-else-if="failed"
          class="lookup__status lookup__status--error"
          role="alert"
        >
          The list could not be loaded.
          <button
            type="button"
            class="lookup__more"
            @click="load(false)"
          >
            Try again
          </button>
        </p>
        <p
          v-else-if="options.length === 0"
          class="lookup__status"
          role="status"
        >
          No matching records.
        </p>
        <button
          v-if="cursor !== null && !loading"
          type="button"
          class="lookup__more"
          @click="load(true)"
        >
          Load more
        </button>
      </div>
    </div>
    <p
      v-if="errors.length > 0"
      :id="errorId"
      class="lookup__error"
    >
      <span class="sr-only">Error: </span>{{ errors.join(' ') }}
    </p>
  </div>
</template>

<style scoped>
.lookup {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.lookup__label {
  font-weight: 600;
}

.lookup__hint,
.lookup__error {
  margin: 0;
  font-size: 0.875rem;
}

.lookup__hint {
  color: var(--text-secondary);
}

.lookup__error {
  color: var(--status-danger);
}

.lookup__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.lookup__chip {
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

.lookup__remove {
  padding: 0 0.375rem;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.lookup__box {
  position: relative;
}

.lookup__panel {
  position: absolute;
  top: calc(100% + 2px);
  right: 0;
  left: 0;
  z-index: 20;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
}

/* The listbox itself scrolls, inside the combobox (UX-03). */
.lookup__list {
  max-height: 16rem;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.lookup__option {
  padding: 0.5rem 0.75rem;
  cursor: pointer;
}

.lookup__option[aria-selected='true'] {
  font-weight: 700;
}

.lookup__option:hover,
.lookup__option--active {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.lookup__status {
  margin: 0;
  padding: 0.5rem 0.75rem;
  color: var(--text-secondary);
}

.lookup__status--error {
  color: var(--status-danger);
}

.lookup__more {
  padding: 0.5rem 0.75rem;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
