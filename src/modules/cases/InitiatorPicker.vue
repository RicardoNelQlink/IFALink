<script setup lang="ts">
import { useActiveOptionInView } from '../../composables/useActiveOptionInView'
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { fieldId } from '../../components/fieldId'
import { fetchInitiatorCandidates, type CaseDraft, type InitiatorCandidate } from './caseCreateApi'

/**
 * Chooses the staff member who initiated the case (E04-R11; BA ruling 28 October 2026 (13)): a search box (the ARIA
 * combobox pattern with a listbox, as in LookupMultiSelect) over the active Broker Sales Desk Consultants within the
 * user's scope, which the API accepts instead of the user. When the user has not chosen or cleared the initiator, the
 * API's prefill (the user's own staff record) is filled in, and it stays offered at the top of the list. The initiator
 * is required on every case type; a Sales Broker Consultant is never offered. Names are shown, the staff record
 * identifier is sent.
 */
const props = withDefaults(
  defineProps<{
    errors?: readonly string[]
    name?: string
    debounceMs?: number
  }>(),
  { name: undefined, errors: () => [], debounceMs: 300 },
)

const draft = defineModel<CaseDraft>({ required: true })

const id = useId()
/** The input's id: `fieldId(name)` when the form names the field, so that its error summary links here. */
const inputId = props.name === undefined ? `${id}-input` : fieldId(props.name)
const input = ref<HTMLInputElement | null>(null)
const open = ref(false)
const text = ref('')
const items = ref<InitiatorCandidate[]>([])
const own = ref<InitiatorCandidate | null>(null)
const cursor = ref<string | null>(null)
const loading = ref(false)
const failed = ref(false)
const active = ref(-1)

let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null
let generation = 0

async function fetchPage(append: boolean, applyPrefill: boolean): Promise<void> {
  generation += 1
  const mine = generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  failed.value = false
  try {
    const page = await fetchInitiatorCandidates({ search: text.value, cursor: append ? cursor.value : null }, controller.signal)
    if (mine !== generation) {
      return
    }
    items.value = append ? [...items.value, ...page.items] : page.items
    cursor.value = page.nextCursor
    if (applyPrefill) {
      own.value = page.prefill === null ? null : { staffRecordId: page.prefill.staffRecordId, code: '', fullName: page.prefill.fullName, branchId: null }
    }
    if (applyPrefill && page.prefill !== null && !draft.value.initiatorTouched && draft.value.initiatedByStaffId !== page.prefill.staffRecordId) {
      draft.value = { ...draft.value, initiatedByStaffId: page.prefill.staffRecordId, initiatedByName: page.prefill.fullName }
    }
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

void fetchPage(false, true)

/** The options: the user's own staff record first while the search is empty, then the Broker Sales Desk Consultants. */
const options = computed<InitiatorCandidate[]>(() => {
  const mine = own.value
  if (mine === null || text.value.trim() !== '' || items.value.some((item) => item.staffRecordId === mine.staffRecordId)) {
    return items.value
  }
  return [mine, ...items.value]
})

const empty = computed(() => options.value.length === 0)
const chosen = computed(() => (draft.value.initiatedByStaffId === '' ? null : draft.value.initiatedByName))

function show(): void {
  open.value = true
}

function close(): void {
  open.value = false
  active.value = -1
}

function onInput(): void {
  open.value = true
  active.value = -1
  if (timer !== null) {
    clearTimeout(timer)
  }
  timer = setTimeout(() => {
    timer = null
    void fetchPage(false, false)
  }, props.debounceMs)
}

function choose(item: InitiatorCandidate): void {
  draft.value = { ...draft.value, initiatedByStaffId: item.staffRecordId, initiatedByName: item.fullName, initiatorTouched: true }
  text.value = ''
  close()
}

function clear(): void {
  draft.value = { ...draft.value, initiatedByStaffId: '', initiatedByName: '', initiatorTouched: true }
  input.value?.focus()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    show()
    active.value = Math.min(active.value + 1, options.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter' && open.value) {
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

const errorId = `${id}-error`
const activeId = computed(() => (active.value >= 0 && options.value[active.value] !== undefined ? `${id}-opt-${String(active.value)}` : undefined))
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
    >Initiated by<span class="picker__required"> (required)</span></label>
    <p
      v-if="chosen !== null"
      class="picker__chosen"
    >
      <span class="picker__chip">
        {{ chosen }}
        <button
          type="button"
          class="picker__remove"
          :aria-label="`Remove ${chosen}`"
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
        aria-label="Initiated by"
      >
        <li
          v-for="(item, position) in options"
          :id="`${id}-opt-${String(position)}`"
          :key="item.staffRecordId"
          role="option"
          :aria-selected="item.staffRecordId === draft.initiatedByStaffId ? 'true' : 'false'"
          :class="['picker__option', { 'picker__option--active': position === active }]"
          @mousedown.prevent
          @click="choose(item)"
        >
          {{ item.fullName }} <span
            v-if="item.staffRecordId === own?.staffRecordId"
            class="picker__detail"
          >(you)</span><span
            v-else
            class="picker__detail"
          >{{ item.code }}</span>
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
          @click="fetchPage(false, true)"
        >
          Try again
        </button>
      </p>
      <p
        v-else-if="empty"
        class="picker__status"
        role="status"
      >
        No matching Broker Sales Desk Consultants.
      </p>
      <button
        v-if="cursor !== null && !loading"
        type="button"
        class="picker__more"
        @click="fetchPage(true, false)"
      >
        Load more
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

.picker__required {
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 400;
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
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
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
