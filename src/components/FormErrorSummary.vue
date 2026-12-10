<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import type { FieldErrors } from '../api/client'
import { fieldId } from './fieldId'

/**
 * The error summary at the top of a form (WCAG 2.1 3.3.1 and 3.3.3): after a save that failed, it
 * lists every error, each a link that moves focus to its field, and the form calls `focus()` so
 * that the user, and a screen reader, start from the list rather than from a message that only
 * says something is wrong. An error the form has no field for (a refusal that names no field) is
 * listed without a link; a message that names no field is shown in `message`. Fields are linked by
 * name: the control is the one whose `FormField` (or input component) was given that `name`.
 * <p>
 * With `fields` the summary lists the errors in that order. Without it, it finds each error's field
 * on the page and lists them in the order the fields appear, those with no field last. A field is
 * found by the element marked `data-field` with its name inside the summary's own form or section
 * (a page may hold several forms whose fields share a name), then by the id `fieldId(name)`; a mark on a field's wrapper
 * rather than its control links to the first control inside it.
 * <p>
 * The summary is not a live region: the form moves focus to it, which announces it once.
 */
const props = withDefaults(
  defineProps<{
    errors: FieldErrors
    /** The form's fields in the order they appear; optional, the page order is used otherwise. */
    fields?: readonly { name: string; label: string }[]
    message?: string | null
    heading?: string
  }>(),
  { fields: undefined, message: null, heading: 'There is a problem' },
)

const emit = defineEmits<{ dismiss: [] }>()
/** Per instance, so that two summaries on one page each have their own accessible name. */
const headingId = useId()

interface SummaryItem {
  key: string
  text: string
  target: string | null
}

/** The error keys whose field is on the page, in page order, with the id of each field; found after each render that changes the errors. */
const onPage = ref<{ name: string; id: string }[]>([])
const root = ref<HTMLElement | null>(null)

function fieldOf(name: string): HTMLElement | null {
  const scope = root.value?.closest('form, section') ?? null
  const marked = scope?.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`) ?? null
  if (marked !== null && marked.id === '') {
    // The mark is on the field's wrapper: the link goes to the control inside it.
    return marked.querySelector<HTMLElement>('input[id], select[id], textarea[id], button[id]')
  }
  return marked ?? document.getElementById(fieldId(name))
}

function findFields(): void {
  const names = props.fields === undefined ? Object.keys(props.errors) : props.fields.map((field) => field.name)
  const found = names
    .map((name) => ({ name, element: fieldOf(name) }))
    .filter((entry): entry is { name: string; element: HTMLElement } => entry.element !== null && entry.element.id !== '')
  if (props.fields === undefined) {
    found.sort((a, b) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
  }
  onPage.value = found.map((entry) => ({ name: entry.name, id: entry.element.id }))
}

onMounted(findFields)
watch(
  () => props.errors,
  async () => {
    await nextTick()
    findFields()
  },
  { deep: true },
)

const items = computed<SummaryItem[]>(() => {
  const messages = (name: string): string => (props.errors[name] ?? []).join(' ')
  const withErrors = (name: string): boolean => (props.errors[name] ?? []).length > 0
  const ordered = props.fields === undefined ? onPage.value.map((entry) => entry.name) : props.fields.map((field) => field.name)
  const ids = new Map(onPage.value.map((entry) => [entry.name, entry.id]))
  const first = ordered.filter(withErrors).map((name) => ({ key: name, text: messages(name), target: ids.get(name) ?? null }))
  const listed = new Set(ordered)
  const others = Object.keys(props.errors)
    .filter((name) => !listed.has(name) && withErrors(name))
    .map((name) => ({ key: name, text: messages(name), target: null }))
  return [...first, ...others]
})

const visible = computed(() => items.value.length > 0 || (props.message ?? '') !== '')

/** Moves focus to the summary and brings it into view; called by the form after a failed save. */
async function focus(): Promise<void> {
  await nextTick()
  root.value?.focus()
  root.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function go(event: MouseEvent, target: string | null): void {
  if (target === null) {
    return
  }
  const control = document.getElementById(target)
  if (control === null) {
    return
  }
  event.preventDefault()
  control.scrollIntoView({ block: 'center', behavior: 'smooth' })
  control.focus()
}

defineExpose({ focus })
</script>

<template>
  <div
    v-if="visible"
    ref="root"
    class="error-summary"
    tabindex="-1"
    :aria-labelledby="headingId"
  >
    <div class="error-summary__header">
      <h2
        :id="headingId"
        class="error-summary__heading"
      >
        {{ heading }}
      </h2>
      <button
        type="button"
        class="error-summary__dismiss"
        @click="emit('dismiss')"
      >
        Dismiss
      </button>
    </div>
    <p
      v-if="(message ?? '') !== ''"
      class="error-summary__message"
    >
      {{ message }}
    </p>
    <ul
      v-if="items.length > 0"
      class="error-summary__list"
    >
      <li
        v-for="item in items"
        :key="item.key"
      >
        <a
          v-if="item.target !== null"
          :href="`#${item.target}`"
          @click="go($event, item.target)"
        >{{ item.text }}</a>
        <span v-else>{{ item.text }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.error-summary {
  padding: 0.75rem 1rem;
  border: 2px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

.error-summary:focus-visible {
  outline: 3px solid var(--accent-primary);
  outline-offset: 2px;
}

.error-summary__header {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
}

.error-summary__heading {
  margin: 0;
  font-size: 1rem;
}

.error-summary__message {
  margin: 0.5rem 0 0;
}

.error-summary__list {
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
}

.error-summary__list a {
  color: var(--status-danger);
  font-weight: 600;
}

.error-summary__dismiss {
  border: 0;
  background: none;
  color: var(--accent-text);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
