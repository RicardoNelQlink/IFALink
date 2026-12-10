<script setup lang="ts" generic="Row extends object">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { ApiError } from '../api/client'
import ViewState, { type ViewStateName } from './ViewState.vue'
import WideTableContainer from './WideTableContainer.vue'

export interface DataTableColumn {
  key: string
  label: string
  sortable?: boolean
  /** The shape of the column's cell while the list loads: a line of text (the default), a status `pill`, or a `stack` of a title over a note. */
  placeholder?: 'text' | 'pill' | 'stack'
}

/** A group of rows under a heading row, for example the due states of a task list. */
export interface DataTableGroup {
  key: string
  label: string
}

export interface TableSort {
  key: string
  direction: 'asc' | 'desc'
}

/**
 * A list in a wide-table container (no taller than the window, header row kept in view) with the four view states, sortable column headers (the
 * button in the header carries `aria-sort` on its cell), a link on the first column that opens
 * the row, and a "Load more" button for a keyset-paged list. Cells are the `cell-<key>` slots;
 * a column without a slot shows the row's property of that name. With `groupOf`, consecutive rows of the same group
 * sit in their own body under a heading row naming the group and its count; the caller orders the rows.
 */
const props = withDefaults(
  defineProps<{
    /** What the table lists, for example "Users"; names the scrolling region and the table. */
    label: string
    columns: readonly DataTableColumn[]
    rows: readonly Row[]
    rowKey: (row: Row) => string
    /** Where a row opens; the first cell then holds the link. A row it gives no place for opens nothing. */
    rowTo?: (row: Row) => RouteLocationRaw | undefined
    state: ViewStateName
    error?: ApiError | null
    emptyMessage?: string
    sort?: TableSort | null
    hasMore?: boolean
    loadingMore?: boolean
    /** True while the rows are read again over the rows on screen (a sort or filter change): the table is marked busy for assistive technology and stays in place. */
    busy?: boolean
    /** Why the last "Load more" failed. */
    moreError?: string
    /** The group of a row; rows are shown in groups when given. */
    groupOf?: (row: Row) => DataTableGroup
    /** Marks a row as the chosen one (for example the event shown beside the list); it is tinted. */
    rowSelected?: (row: Row) => boolean
    /** Marks a row a live update brought or changed (IFALink-qe04): it carries `data-live-highlight` and a brief tint that fades, steady under reduced motion. */
    rowHighlighted?: (row: Row) => boolean
    /** How many placeholder rows the loading state shows, in a table with the real column labels (IFALink-qe02). */
    placeholderRows?: number
  }>(),
  { placeholderRows: 8, rowTo: undefined, rowSelected: undefined, rowHighlighted: undefined, error: null, emptyMessage: undefined, sort: null, hasMore: false, loadingMore: false, busy: false, moreError: undefined, groupOf: undefined },
)

const emit = defineEmits<{ sort: [key: string]; retry: []; loadMore: [] }>()

defineSlots<{ 'empty-action'?: () => unknown } & Record<`cell-${string}`, (props: { row: Row }) => unknown>>()

function ariaSort(column: DataTableColumn): 'ascending' | 'descending' | 'none' | undefined {
  if (column.sortable !== true) {
    return undefined
  }
  if (props.sort?.key !== column.key) {
    return 'none'
  }
  return props.sort.direction === 'asc' ? 'ascending' : 'descending'
}

const bodies = computed(() => {
  const groupOf = props.groupOf
  if (groupOf === undefined) {
    return [{ group: null, rows: props.rows }]
  }
  const result: { group: DataTableGroup | null; rows: Row[] }[] = []
  for (const row of props.rows) {
    const group = groupOf(row)
    const last = result[result.length - 1]
    if (last?.group?.key === group.key) {
      last.rows.push(row)
    } else {
      result.push({ group, rows: [row] })
    }
  }
  return result
})

function cellValue(row: Row, key: string): string {
  const value = (row as Record<string, unknown>)[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}
</script>

<template>
  <ViewState
    :state="state"
    :error-message="error?.title"
    :error-status="error?.status"
    :correlation-id="error?.correlationId ?? undefined"
    :empty-message="emptyMessage"
    @retry="emit('retry')"
  >
    <template #loading>
      <WideTableContainer
        :label="label"
        fit-viewport
      >
        <table aria-hidden="true">
          <thead>
            <tr>
              <th
                v-for="column in columns"
                :key="column.key"
                scope="col"
              >
                {{ column.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="placeholderRow in placeholderRows"
              :key="placeholderRow"
            >
              <td
                v-for="(column, index) in columns"
                :key="column.key"
              >
                <span
                  v-if="column.placeholder === 'stack'"
                  class="data-table__stack"
                >
                  <span class="data-table__bar data-table__bar--title" />
                  <span class="data-table__bar data-table__bar--note" />
                </span>
                <span
                  v-else-if="column.placeholder === 'pill'"
                  class="data-table__bar data-table__bar--pill"
                />
                <span
                  v-else
                  :class="['data-table__bar', { 'data-table__bar--link': index === 0 && rowTo !== undefined }]"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
    </template>
    <template #empty-action>
      <slot name="empty-action" />
    </template>
    <WideTableContainer
      :label="label"
      fit-viewport
    >
      <table :aria-busy="busy ? 'true' : undefined">
        <caption class="sr-only">
          {{ label }}
        </caption>
        <thead>
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              scope="col"
              :aria-sort="ariaSort(column)"
            >
              <button
                v-if="column.sortable === true"
                type="button"
                class="data-table__sort"
                @click="emit('sort', column.key)"
              >
                {{ column.label }}
                <span
                  class="data-table__arrow"
                  aria-hidden="true"
                >{{ sort?.key === column.key ? (sort.direction === 'asc' ? '▲' : '▼') : '↕' }}</span>
              </button>
              <template v-else>
                {{ column.label }}
              </template>
            </th>
          </tr>
        </thead>
        <tbody
          v-for="(body, bodyIndex) in bodies"
          :key="body.group?.key ?? bodyIndex"
        >
          <tr
            v-if="body.group !== null"
            class="data-table__group"
          >
            <th
              scope="rowgroup"
              :colspan="columns.length"
            >
              {{ body.group.label }} <span class="data-table__group-count">{{ body.rows.length }}</span>
            </th>
          </tr>
          <tr
            v-for="row in body.rows"
            :key="rowKey(row)"
            :class="['data-table__row', { 'data-table__row--selected': rowSelected?.(row) === true, 'data-table__row--live': rowHighlighted?.(row) === true }]"
            :data-live-highlight="rowHighlighted?.(row) === true ? '' : undefined"
          >
            <td
              v-for="(column, index) in columns"
              :key="column.key"
            >
              <RouterLink
                v-if="index === 0 && rowTo?.(row) !== undefined"
                class="data-table__link"
                :to="rowTo?.(row) ?? ''"
              >
                <slot
                  :name="`cell-${column.key}`"
                  :row="row"
                >
                  {{ cellValue(row, column.key) }}
                </slot>
              </RouterLink>
              <slot
                v-else
                :name="`cell-${column.key}`"
                :row="row"
              >
                {{ cellValue(row, column.key) }}
              </slot>
            </td>
          </tr>
        </tbody>
      </table>
    </WideTableContainer>
    <div
      v-if="hasMore || moreError !== undefined"
      class="data-table__more"
    >
      <p
        v-if="moreError !== undefined"
        class="data-table__more-error"
        role="alert"
      >
        {{ moreError }}
      </p>
      <button
        v-if="hasMore"
        type="button"
        class="button"
        :disabled="loadingMore"
        @click="emit('loadMore')"
      >
        {{ loadingMore ? 'Loading' : 'Load more' }}
      </button>
    </div>
  </ViewState>
</template>

<style scoped>
th,
td {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: middle;
}

.data-table__group th {
  padding: 0.5rem 1rem;
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.data-table__group-count {
  margin-left: 0.375rem;
  color: var(--text-secondary);
  font-weight: 600;
}

thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

tbody tr:last-child td {
  border-bottom: 0;
}

tbody tr:hover {
  background: var(--bg-subtle);
}

/* A row that is new after a read fades in (IFALink-qe10); the rows already shown keep their element, so they do not. */
tbody tr.data-table__row {
  animation: data-table-row-in var(--motion-duration-short) var(--motion-easing);
}

@keyframes data-table-row-in {
  from {
    opacity: 0;
  }
}

tbody tr.data-table__row--selected {
  background: var(--accent-soft);
}

tbody tr.data-table__row--live {
  background: var(--accent-soft);
  animation: data-table-live-fade 2s ease-out forwards;
}

@keyframes data-table-live-fade {
  from {
    background: var(--accent-soft);
  }

  to {
    background: transparent;
  }
}

@media (prefers-reduced-motion: reduce) {
  tbody tr.data-table__row--live {
    animation: none;
  }
}

.data-table__sort {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  cursor: pointer;
}

.data-table__arrow {
  margin-left: 0.25rem;
}

.data-table__link {
  font-weight: 600;
}

/*
 * The placeholder bars take their height from the same structure as the data they stand in for, so a placeholder row is as
 * tall as a data row in any font: a zero-width space in the cell's own font gives one line box, the visible bar is drawn
 * inside it, and a pill or a title with a note is built the way the real one is.
 */
.data-table__bar {
  position: relative;
  display: inline-block;
  width: 70%;
  color: transparent;
  vertical-align: baseline;
}

.data-table__bar::before {
  content: '\200b';
}

.data-table__bar::after {
  content: '';
  position: absolute;
  inset: 0.25em 0;
  border-radius: var(--radius-control);
  background: var(--border-default);
  animation: data-table-pulse 1.4s ease-in-out infinite;
}

.data-table__bar--link {
  font-weight: 600;
}

/* The shape of a status pill: its padding, font, gap and dot, with the text blank. */
.data-table__bar--pill {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  width: 5rem;
  padding: 0.125rem 0.625rem;
  border-radius: var(--radius-pill);
  background: var(--border-default);
  font-size: 0.8125rem;
  font-weight: 600;
  animation: data-table-pulse 1.4s ease-in-out infinite;
}

.data-table__bar--pill::before {
  content: '';
  width: 0.375rem;
  height: 0.375rem;
}

.data-table__bar--pill::after {
  content: '\200b';
  position: static;
  border-radius: 0;
  background: none;
  animation: none;
}

/* A bold title line over a smaller note line, as the task and due cells are. */
.data-table__stack {
  display: block;
  width: 70%;
}

.data-table__stack .data-table__bar {
  display: block;
  width: 100%;
}

.data-table__stack .data-table__bar--title {
  font-weight: 600;
}

.data-table__stack .data-table__bar--note {
  width: 60%;
  font-size: 0.8125rem;
}

@keyframes data-table-pulse {
  50% {
    opacity: 0.5;
  }
}

@media (prefers-reduced-motion: reduce) {
  .data-table__bar,
  .data-table__bar::after {
    animation: none;
  }
}

.data-table__more {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  margin-top: 1rem;
}

.data-table__more-error {
  margin: 0;
  color: var(--status-danger);
}
</style>
