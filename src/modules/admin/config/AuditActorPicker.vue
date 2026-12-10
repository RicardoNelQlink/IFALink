<script setup lang="ts">
import { useActiveOptionInView } from '../../../composables/useActiveOptionInView'
import { computed, onBeforeUnmount, ref, useId } from 'vue'
import { humanise } from './common'
import { lookUpActors, type AuditActor } from './audit'

/**
 * Chooses the user whose actions the audit viewer lists (BA ruling 2 November 2026): a search box (the ARIA combobox
 * pattern with a listbox, as in the case pickers) over the tenant's users by the start of their name or email, deactivated
 * users included, since they may have acted. The name is shown; the user identifier is sent as the filter.
 */
const props = withDefaults(defineProps<{ debounceMs?: number }>(), { debounceMs: 300 })

const actor = defineModel<string>('actor', { required: true })
const actorName = defineModel<string>('actorName', { required: true })

const id = useId()
const input = ref<HTMLInputElement | null>(null)
const open = ref(false)
const text = ref('')
const items = ref<AuditActor[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const failed = ref(false)
const loaded = ref(false)
const active = ref(-1)

let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null
let generation = 0

async function fetchPage(append: boolean): Promise<void> {
  generation += 1
  const mine = generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  failed.value = false
  try {
    const page = await lookUpActors(text.value, append ? cursor.value : null, controller.signal)
    if (mine !== generation) {
      return
    }
    items.value = append ? [...items.value, ...page.items] : page.items
    cursor.value = page.nextCursor
    loaded.value = true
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

const empty = computed(() => items.value.length === 0)
const chosen = computed(() => (actor.value === '' ? null : actorName.value === '' ? `User ${actor.value.slice(0, 8)}` : actorName.value))

function show(): void {
  open.value = true
  if (!loaded.value && !loading.value) {
    void fetchPage(false)
  }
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
    void fetchPage(false)
  }, props.debounceMs)
}

function choose(item: AuditActor): void {
  actor.value = item.userId
  actorName.value = item.displayName
  text.value = ''
  close()
}

function clear(): void {
  actor.value = ''
  actorName.value = ''
  input.value?.focus()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    show()
    active.value = Math.min(active.value + 1, items.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter' && open.value) {
    event.preventDefault()
    const item = items.value[active.value]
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

const activeId = computed(() => (active.value >= 0 && items.value[active.value] !== undefined ? `${id}-opt-${String(active.value)}` : undefined))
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
      :for="`${id}-input`"
    >User</label>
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
      :id="`${id}-input`"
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
      placeholder="Type a name or email to search"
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
        aria-label="Users"
      >
        <li
          v-for="(item, position) in items"
          :id="`${id}-opt-${String(position)}`"
          :key="item.userId"
          role="option"
          :aria-selected="item.userId === actor ? 'true' : 'false'"
          :class="['picker__option', { 'picker__option--active': position === active }]"
          @mousedown.prevent
          @click="choose(item)"
        >
          {{ item.displayName }} <span class="picker__detail">{{ item.email }}<template v-if="item.status !== 'Active'"> · {{ humanise(item.status) }}</template></span>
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
          @click="fetchPage(false)"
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
        Load more
      </button>
    </div>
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

.picker__status--error {
  color: var(--status-danger);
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
