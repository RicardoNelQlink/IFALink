<script setup lang="ts">
import { computed, ref } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import { useKeysetList } from '../../../composables/useKeysetList'
import ActionNotice from '../config/ActionNotice.vue'
import { failureText, type Notice } from '../config/common'
import FormulaAssignmentForm from './FormulaAssignmentForm.vue'
import ReferenceEntryForm from './ReferenceEntryForm.vue'
import { loadAllEntries, loadEntries, setEntryActive } from './referenceApi'
import { ALL_ROWS, PRODUCT_TYPE_TABLE, filterChoices, filterRows, type ReferenceEntry, type TableContext, type TableDef } from './referenceTables'

/**
 * One reference table of a rate set version. A published version is read-only; a draft's entries are added, changed,
 * deactivated and activated here (an entry is never deleted), each change recorded by the API with the user and the
 * previous and new values (E16-R15, FR13.6). Values are shown as the API returned them. The formula assignments (frame 60) name
 * their product types, read from the version's product types, and are edited in a form of their own (frame 60b); the rate lookup
 * (frame 60c) is read whole and filtered here by output, provider and product type.
 */
const props = defineProps<{ rateSetId: string; def: TableDef; editable: boolean }>()

const filtered = computed(() => props.def.filters !== undefined)
// A filtered table is read whole, so that a filter never hides a row that a later page holds.
const list = useKeysetList(async (cursor, signal) =>
  filtered.value ? { items: await loadAllEntries(props.rateSetId, props.def.key, signal), nextCursor: null } : loadEntries(props.rateSetId, props.def.key, cursor, signal),
)
const needsProductTypes = computed(() => props.def.form === 'formula-assignment')
const productTypes = useApiQuery(async (signal) => (needsProductTypes.value ? loadAllEntries(props.rateSetId, PRODUCT_TYPE_TABLE, signal) : []))
const context = computed<TableContext>(() => ({
  productTypes: new Map(
    (productTypes.data.value ?? []).map((type) => [type.id, { code: typeof type['code'] === 'string' ? type['code'] : '', name: typeof type['name'] === 'string' ? type['name'] : null }]),
  ),
}))
const chosen = ref<Record<string, string>>(Object.fromEntries((props.def.filters ?? []).map((filter) => [filter.key, ALL_ROWS])))
const rows = computed(() => (filtered.value ? filterRows(list.items.value, chosen.value) : list.items.value))
const noMatch = computed(() => filtered.value && list.items.value.length > 0 && rows.value.length === 0)
const editing = ref<ReferenceEntry | 'new' | null>(null)
const notice = ref<Notice | null>(null)
const busyId = ref<string | null>(null)

const columns = computed<DataTableColumn[]>(() => [
  ...props.def.columns.map((column) => ({ key: column.key, label: column.label })),
  { key: 'status', label: 'Status' },
  ...(props.editable ? [{ key: 'actions', label: 'Actions' }] : []),
])

const formEntry = computed(() => (editing.value === 'new' || editing.value === null ? null : editing.value))

function startNew(): void {
  notice.value = null
  editing.value = 'new'
}

function startEdit(entry: ReferenceEntry): void {
  notice.value = null
  editing.value = entry
}

async function saved(created: boolean): Promise<void> {
  editing.value = null
  notice.value = { tone: 'success', text: created ? `The ${props.def.singular} was added.` : `The ${props.def.singular} was saved.`, stale: false }
  await list.reload()
}

async function reloadLatest(): Promise<void> {
  notice.value = null
  editing.value = null
  await list.reload()
}

async function toggle(entry: ReferenceEntry): Promise<void> {
  busyId.value = entry.id
  notice.value = null
  try {
    await setEntryActive(props.rateSetId, props.def.key, entry.id, !entry.isActive)
    notice.value = { tone: 'success', text: `The ${props.def.singular} was ${entry.isActive ? 'deactivated' : 'activated'}.`, stale: false }
    await list.reload()
  } catch (caught) {
    const error = asApiError(caught)
    notice.value = { tone: 'danger', text: failureText(error, props.def.singular), stale: error.status === 409 && error.code === 'concurrency.stale' }
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <div class="stack">
    <ActionNotice
      :notice="notice"
      @dismiss="notice = null"
      @reload="reloadLatest"
    />
    <div
      v-if="editable && editing === null && list.state.value !== 'empty'"
      class="section-actions"
    >
      <button
        type="button"
        class="button button--primary"
        @click="startNew"
      >
        Add {{ def.singular }}
      </button>
    </div>
    <FormulaAssignmentForm
      v-if="editing !== null && def.form === 'formula-assignment'"
      :key="`assignment-${formEntry?.id ?? 'new'}`"
      :rate-set-id="rateSetId"
      :entry="formEntry"
      :context="context"
      @saved="saved"
      @stale="notice = { tone: 'danger', text: 'This entry was changed by someone else since you opened it. Reload to see the latest details, then try again.', stale: true }"
      @cancel="editing = null"
    />
    <ReferenceEntryForm
      v-else-if="editing !== null"
      :key="formEntry?.id ?? 'new'"
      :rate-set-id="rateSetId"
      :def="def"
      :entry="formEntry"
      @saved="saved"
      @stale="notice = { tone: 'danger', text: 'This entry was changed by someone else since you opened it. Reload to see the latest details, then try again.', stale: true }"
      @cancel="editing = null"
    />
    <div
      v-if="def.filters !== undefined && list.items.value.length > 0"
      class="filters"
      role="group"
      :aria-label="`Filter the ${def.label.toLowerCase()}`"
    >
      <SelectInput
        v-for="filter in def.filters"
        :key="filter.key"
        :model-value="chosen[filter.key] ?? ALL_ROWS"
        :label="filter.label"
        :options="filterChoices(list.items.value, filter.key)"
        @update:model-value="chosen = { ...chosen, [filter.key]: $event }"
      />
    </div>
    <p
      v-if="noMatch"
      class="note"
      role="status"
    >
      No {{ def.singular }} matches these filters.
    </p>
    <DataTable
      :label="def.label"
      :columns="columns"
      :rows="rows"
      :row-key="(row: ReferenceEntry) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      :empty-message="`This version has no ${def.label.toLowerCase()} yet.`"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template
        v-for="column in def.columns"
        :key="column.key"
        #[`cell-${column.key}`]="{ row }"
      >
        {{ column.show(row, context) }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.isActive ? 'Active' : 'Inactive'"
        />
      </template>
      <template #cell-actions="{ row }">
        <span class="row-actions">
          <button
            type="button"
            class="button"
            :aria-label="`Edit ${def.nameOf(row, context)}`"
            :disabled="busyId === row.id"
            @click="startEdit(row)"
          >
            Edit
          </button>
          <button
            type="button"
            class="button"
            :aria-label="`${row.isActive ? 'Deactivate' : 'Activate'} ${def.nameOf(row, context)}`"
            :disabled="busyId === row.id"
            @click="toggle(row)"
          >
            {{ row.isActive ? 'Deactivate' : 'Activate' }}
          </button>
        </span>
      </template>
      <template
        v-if="editable"
        #empty-action
      >
        <button
          type="button"
          class="button button--primary"
          @click="startNew"
        >
          Add {{ def.singular }}
        </button>
      </template>
    </DataTable>
    <p
      v-if="def.note !== undefined"
      class="note"
    >
      {{ def.note }}
    </p>
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 1rem;
}

.note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
