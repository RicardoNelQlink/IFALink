<script setup lang="ts">
import { computed, reactive, ref, shallowRef, useId, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../../../components/AppIcon.vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import { useKeysetList } from '../../../composables/useKeysetList'
import ExportButton from '../../dashboards/ExportButton.vue'
import { formatAuditMinute, tenantZoneShortName } from '../format'
import { actorLabel, AUDIT_ACTIONS, auditExportPath, changeSummary, fetchAudit, isGuid, type AuditEvent, type AuditFilters } from './audit'
import AuditActorPicker from './AuditActorPicker.vue'
import AuditEventPanel from './AuditEventPanel.vue'
import { humanise, single } from './common'

/**
 * The audit viewer (E01-R25, frame 31): events newest first by entity, record, user, action and date range,
 * with the before and after values of the chosen event in a panel beside the list, and the cross-tenant
 * actions report. The filters are chips that apply as they change (the record and entity as typed, on Enter
 * or Apply); they live in the route query, so Back restores them. The user is chosen by name or email with the actor
 * lookup, and the events the filters select are exported to CSV (BA ruling 2 November 2026); the API
 * audits every export and refuses one of more than 10,000 events.
 */
const route = useRoute()
const router = useRouter()

function fromRoute(): AuditFilters {
  return {
    entityType: single(route.query['entityType']),
    entityId: single(route.query['entityId']),
    actor: single(route.query['actor']),
    actorName: single(route.query['actorName']),
    action: single(route.query['action']),
    from: single(route.query['from']),
    to: single(route.query['to']),
    crossTenant: single(route.query['view']) === 'cross-tenant',
  }
}

const applied = shallowRef<AuditFilters>(fromRoute())
const draft = reactive<AuditFilters>({ ...applied.value })
const problems = ref<Record<string, string>>({})
/** The tenant zone's short name for the date filters' labels. */
const zoneName = computed(() => tenantZoneShortName())
const selected = ref<AuditEvent | null>(null)

watch(
  () => route.query,
  () => {
    if (route.path === '/admin/audit') {
      applied.value = fromRoute()
      Object.assign(draft, applied.value)
      selected.value = null
    }
  },
)

/** How many events the filters select, from the first page of the last read; null when the API gave none. */
const totalCount = ref<number | null>(null)

const list = useKeysetList<AuditEvent>(async (cursor, signal) => {
  const page = await fetchAudit(applied.value, cursor, signal)
  if (cursor === null) {
    totalCount.value = page.totalCount ?? null
  }
  return page
}, [applied], { keepOnWatch: true })

function validate(): boolean {
  const found: Record<string, string> = {}
  if (draft.entityId.trim() !== '' && !isGuid(draft.entityId)) {
    found['entityId'] = 'Enter the record identifier as a GUID, for example 00000000-0000-4000-8000-000000000000.'
  }
  if (draft.from !== '' && draft.to !== '' && draft.from > draft.to) {
    found['to'] = 'The end date cannot be before the start date.'
  }
  problems.value = found
  return Object.keys(found).length === 0
}

function apply(): void {
  if (!validate()) {
    return
  }
  const query: Record<string, string> = {}
  for (const key of ['entityType', 'entityId', 'actor', 'action', 'from', 'to'] as const) {
    const value = draft[key].trim()
    if (value !== '' && !(applied.value.crossTenant && !['from', 'to'].includes(key))) {
      query[key] = value
    }
  }
  if (query['actor'] !== undefined && draft.actorName.trim() !== '') {
    query['actorName'] = draft.actorName.trim()
  }
  if (applied.value.crossTenant) {
    query['view'] = 'cross-tenant'
  }
  void router.replace({ path: '/admin/audit', query })
}

function clear(): void {
  problems.value = {}
  void router.replace({ path: '/admin/audit', query: applied.value.crossTenant ? { view: 'cross-tenant' } : {} })
}

const columns: DataTableColumn[] = [
  { key: 'occurredAt', label: 'When' },
  { key: 'actor', label: 'User' },
  { key: 'action', label: 'Action' },
  { key: 'change', label: 'Change' },
]

const actionOptions = [{ value: '', label: 'All' }, ...AUDIT_ACTIONS.map((value) => ({ value, label: humanise(value) }))]

const exportPath = computed(() => auditExportPath(applied.value))

const filtered = computed(() => ['entityType', 'entityId', 'actor', 'action', 'from', 'to'].some((key) => applied.value[key as keyof AuditFilters] !== ''))
const emptyMessage = computed(() =>
  applied.value.crossTenant ? 'No platform user has taken an action inside this tenant in this period.' : filtered.value ? 'No audit events match these filters.' : 'There are no audit events yet.',
)

/** How many events the filters select when the API says; otherwise how many are loaded (the cross-tenant report has no total). */
const countText = computed(() => {
  if (list.state.value !== 'data' && list.state.value !== 'empty') {
    return ''
  }
  const count = list.items.value.length
  const noun = count === 1 ? 'event' : 'events'
  if (totalCount.value !== null) {
    return list.hasMore.value ? `${String(count)} of ${String(totalCount.value)} ${totalCount.value === 1 ? 'event' : 'events'} loaded` : `${String(totalCount.value)} ${totalCount.value === 1 ? 'event' : 'events'}`
  }
  return list.hasMore.value ? `${String(count)} ${noun} loaded` : `${String(count)} ${noun}`
})

/** The user filter: a chip that opens the actor lookup in a panel; choosing a user applies it at once. */
const userOpen = ref(false)
const userButton = ref<HTMLButtonElement | null>(null)
const userPanelId = useId()

function closeUser(focus: boolean): void {
  userOpen.value = false
  if (focus) {
    userButton.value?.focus()
  }
}

function onUserFocusOut(event: FocusEvent): void {
  const root = event.currentTarget as HTMLElement | null
  if (!(event.relatedTarget instanceof Node) || root === null || !root.contains(event.relatedTarget)) {
    userOpen.value = false
  }
}

watch(
  () => draft.actor,
  (now, was) => {
    if (userOpen.value && now !== was) {
      closeUser(true)
      apply()
    }
  },
)
</script>

<template>
  <PageHeader
    title="Audit viewer"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Audit viewer' }]"
  />
  <div class="page-body stack">
    <nav
      class="views"
      aria-label="Audit views"
    >
      <RouterLink
        :to="{ path: '/admin/audit' }"
        :aria-current="applied.crossTenant ? undefined : 'page'"
        class="views__link"
      >
        All events
      </RouterLink>
      <RouterLink
        :to="{ path: '/admin/audit', query: { view: 'cross-tenant' } }"
        :aria-current="applied.crossTenant ? 'page' : undefined"
        class="views__link"
      >
        Cross-tenant actions
      </RouterLink>
    </nav>
    <p class="hint">
      {{ applied.crossTenant ? 'Actions that platform users took inside this tenant, newest first.' : 'Every material change, newest first. Events are append-only and cannot be edited.' }}
    </p>

    <form
      class="filters"
      role="search"
      novalidate
      aria-label="Audit filters"
      @submit.prevent="apply"
    >
      <div
        v-if="!applied.crossTenant"
        class="filters__record"
      >
        <AppIcon
          name="search"
          :size="18"
        />
        <label
          for="audit-record"
          class="sr-only"
        >Record identifier</label>
        <input
          id="audit-record"
          v-model="draft.entityId"
          class="filters__input"
          type="search"
          placeholder="Record identifier"
          autocomplete="off"
          :aria-invalid="problems['entityId'] === undefined ? undefined : 'true'"
          :aria-describedby="problems['entityId'] === undefined ? undefined : 'audit-record-error'"
        >
      </div>
      <div
        class="chips"
        role="group"
        aria-label="Filters"
      >
        <template v-if="!applied.crossTenant">
          <label :class="['chip', { 'chip--set': applied.entityType !== '' }]">
            <span>Entity:</span>
            <input
              v-model="draft.entityType"
              class="chip__control chip__text"
              type="text"
              placeholder="All"
              maxlength="100"
              aria-label="Entity type"
            >
          </label>
          <label :class="['chip', { 'chip--set': applied.action !== '' }]">
            <span>Action:</span>
            <select
              v-model="draft.action"
              class="chip__control"
              @change="apply"
            >
              <option
                v-for="option in actionOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </option>
            </select>
          </label>
          <div
            class="chip-menu"
            @focusout="onUserFocusOut"
            @keydown.esc="closeUser(true)"
          >
            <button
              ref="userButton"
              type="button"
              :class="['chip', 'chip__button', { 'chip--set': applied.actor !== '' }]"
              :aria-expanded="userOpen ? 'true' : 'false'"
              :aria-controls="userPanelId"
              @click="userOpen = !userOpen"
            >
              User: {{ applied.actor === '' ? 'All' : applied.actorName === '' ? `User ${applied.actor.slice(0, 8)}` : applied.actorName }}
            </button>
            <div
              v-show="userOpen"
              :id="userPanelId"
              class="chip-menu__panel card"
            >
              <AuditActorPicker
                v-model:actor="draft.actor"
                v-model:actor-name="draft.actorName"
              />
            </div>
          </div>
        </template>
        <label :class="['chip', { 'chip--set': applied.from !== '' }]">
          <span>From:</span>
          <input
            v-model="draft.from"
            class="chip__control"
            type="date"
            :aria-label="`From (${zoneName})`"
            @change="apply"
          >
        </label>
        <label :class="['chip', { 'chip--set': applied.to !== '' }]">
          <span>To:</span>
          <input
            v-model="draft.to"
            class="chip__control"
            type="date"
            :aria-label="`To (${zoneName})`"
            :aria-invalid="problems['to'] === undefined ? undefined : 'true'"
            :aria-describedby="problems['to'] === undefined ? undefined : 'audit-to-error'"
            @change="apply"
          >
        </label>
        <button
          v-if="!applied.crossTenant"
          type="submit"
          class="button chips__button"
        >
          Apply
        </button>
        <button
          v-if="filtered"
          type="button"
          class="button chips__button"
          @click="clear"
        >
          Clear filters
        </button>
      </div>
      <p
        class="filters__count"
        aria-live="polite"
      >
        {{ countText }}
      </p>
      <ul
        v-if="Object.keys(problems).length > 0"
        class="filters__errors"
      >
        <li
          v-if="problems['entityId'] !== undefined"
          id="audit-record-error"
        >
          {{ problems['entityId'] }}
        </li>
        <li
          v-if="problems['to'] !== undefined"
          id="audit-to-error"
        >
          {{ problems['to'] }}
        </li>
      </ul>
    </form>

    <div
      v-if="!applied.crossTenant"
      class="export-row"
    >
      <ExportButton
        :path="exportPath"
        file-name="audit-events.csv"
      />
      <p class="hint hint--small">
        The export writes the events these filters select to a CSV file, up to 10,000 events; every export is itself recorded in the audit trail.
      </p>
    </div>

    <div class="layout">
      <DataTable
        label="Audit events"
        :columns="columns"
        :rows="list.items.value"
        :row-key="(row: AuditEvent) => row.id"
        :row-selected="(row: AuditEvent) => selected?.id === row.id"
        :state="list.state.value"
        :error="list.error.value"
        :empty-message="emptyMessage"
        :has-more="list.hasMore.value"
        :loading-more="list.loadingMore.value"
        :more-error="list.moreError.value?.title"
        @retry="list.reload"
        @load-more="list.loadMore"
      >
        <template #cell-occurredAt="{ row }">
          <span class="cell-muted">{{ formatAuditMinute(row.occurredAt) }}</span>
        </template>
        <template #cell-actor="{ row }">
          <span class="cell-strong">{{ actorLabel(row) }}</span>
        </template>
        <template #cell-action="{ row }">
          <span class="cell-muted">{{ humanise(row.action) }}</span>
        </template>
        <template #cell-change="{ row }">
          <button
            type="button"
            class="change"
            :aria-pressed="selected?.id === row.id"
            @click="selected = row"
          >
            {{ changeSummary(row) }}
          </button>
        </template>
      </DataTable>

      <AuditEventPanel
        v-if="selected !== null"
        :event="selected"
      />
      <section
        v-else
        class="card layout__placeholder"
        aria-label="Event detail"
      >
        <p>Choose an event to see who changed what, and the values before and after.</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.views {
  display: flex;
  gap: 1.5rem;
  border-bottom: 1px solid var(--border-default);
}

.views__link {
  margin-bottom: -1px;
  padding: 0.5rem 0.25rem;
  border-bottom: 2px solid transparent;
  color: var(--text-secondary);
  font-weight: 600;
  text-decoration: none;
}

.views__link[aria-current='page'] {
  border-bottom-color: var(--accent-primary);
  color: var(--accent-text);
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}

.hint--small {
  font-size: 0.8125rem;
}

.export-row {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.filters__record {
  display: flex;
  flex: 0 1 20rem;
  gap: 0.5rem;
  align-items: center;
  padding: 0 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  color: var(--text-secondary);
}

.filters__input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.5rem 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
}

.filters__count {
  margin: 0 0 0 auto;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.filters__errors {
  flex-basis: 100%;
  margin: 0;
  padding: 0;
  color: var(--status-danger);
  list-style: none;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.chip {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  padding: 0.125rem 0.25rem 0.125rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.8125rem;
}

.chip--set {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.chip__control {
  max-width: 12rem;
  field-sizing: content;
  padding: 0.25rem;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
}

.chip__text {
  min-width: 3rem;
}

.chip__button {
  min-height: 2rem;
  padding-right: 0.75rem;
  cursor: pointer;
}

.chip-menu {
  position: relative;
}

.chip-menu__panel {
  position: absolute;
  z-index: 10;
  top: calc(100% + 0.375rem);
  left: 0;
  width: 22rem;
  max-width: calc(100vw - 2rem);
}

.chips__button {
  padding: 0.25rem 0.75rem;
  font-size: 0.8125rem;
}

.layout {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: minmax(0, 1fr) minmax(18rem, 25rem);
  align-items: start;
}

@media (width < 64rem) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

.layout__placeholder p {
  margin: 0;
  color: var(--text-secondary);
}

.cell-muted {
  color: var(--text-secondary);
  white-space: nowrap;
}

.cell-strong {
  font-weight: 600;
}

.change {
  display: block;
  max-width: 26rem;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.change:hover,
.change[aria-pressed='true'] {
  color: var(--accent-text);
  text-decoration: underline;
}
</style>
