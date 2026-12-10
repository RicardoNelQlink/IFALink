<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../../components/FilterBar.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useKeysetList } from '../../../composables/useKeysetList'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import { CASE_TYPE_OPTIONS, humanise, single, useAction } from './common'
import { HISTORY_PATHS } from './history'
import { useSlaChoices } from './slaChoices'
import TaskTemplateSetForm from './TaskTemplateSetForm.vue'
import { createSet, listSets, setDraftOf, type SetDraft, type TaskTemplateSet } from './taskTemplates'

/**
 * The task template library (E02-R11): the sets of task templates for each case type and provider.
 * Search and filters live in the route query so Back from a set restores them; a set is opened to
 * maintain its templates. The library's change history lists every change to its sets and templates
 * with the reason given (BA ruling 2 November 2026).
 */
const route = useRoute()
const router = useRouter()
const search = computed(() => single(route.query['q']))
const caseType = computed(() => single(route.query['caseType']))
const status = computed(() => single(route.query['status']))

const list = useKeysetList<TaskTemplateSet>(
  (cursor, signal) => listSets({ search: search.value, caseType: caseType.value, status: status.value }, cursor, signal),
  [search, caseType, status], { keepOnWatch: true }
)
const lookups = useLookupOptions(() => ['providers', 'servicing-types'])
const sla = useSlaChoices()
const action = useAction(() => 'template set')

const creating = ref(false)
const draft = ref<SetDraft>(setDraftOf(null))
const reason = ref('')

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
const formText = (): string => JSON.stringify([draft.value, reason.value])
useUnsavedChanges(() => creating.value && formText() !== editStart)

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Set' },
  { key: 'caseType', label: 'Case type' },
  { key: 'productProviderId', label: 'Provider' },
  { key: 'servicingTypeId', label: 'Servicing type' },
  { key: 'caseSlaRuleId', label: 'Case SLA' },
  { key: 'isActive', label: 'Status' },
]

const filters = computed<FilterDefinition[]>(() => [
  { key: 'caseType', label: 'Case type', options: [{ value: '', label: 'All case types' }, ...CASE_TYPE_OPTIONS], value: caseType.value },
  {
    key: 'status',
    label: 'Status',
    options: [
      { value: '', label: 'All statuses' },
      { value: 'Active', label: 'Active' },
      { value: 'Inactive', label: 'Inactive' },
    ],
    value: status.value,
  },
])

const filtered = computed(() => search.value.trim() !== '' || caseType.value !== '' || status.value !== '')

function setQuery(patch: Record<string, string>): void {
  const merged: Record<string, unknown> = { ...route.query, ...patch }
  void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => typeof value === 'string' && value !== '')) as Record<string, string> })
}

function startNew(): void {
  action.reset()
  draft.value = setDraftOf(null)
  reason.value = ''
  creating.value = true
  editStart = formText()
}

async function create(): Promise<void> {
  const result = await action.run(() => createSet(draft.value, reason.value), 'The template set was added.')
  if (result !== undefined) {
    // Closed before the navigation, so that opening the new set is not held back by the warning.
    creating.value = false
    await router.push(`/admin/task-templates/${result.value.id}`)
  }
}
</script>

<template>
  <PageHeader
    title="Task template library"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Task template library' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button button--primary"
        @click="startNew"
      >
        Add template set
      </button>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <ActionNotice
      :notice="action.notice.value"
      @dismiss="action.reset"
      @reload="list.reload"
    />
    <TaskTemplateSetForm
      v-if="creating"
      v-model="draft"
      v-model:reason="reason"
      :sla-options="sla.caseOptions.value"
      :sla-available="sla.available.value"
      :fixed="false"
      :busy="action.busy.value"
      submit-label="Add set"
      :errors-of="action.errorsOf"
      @submit="create"
      @cancel="creating = false"
    />
    <FilterBar
      search-label="Search sets by name"
      :search="search"
      :filters="filters"
      @update:search="setQuery({ q: $event })"
      @update:filter="(key, value) => setQuery({ [key]: value })"
    />
    <DataTable
      label="Task template sets"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: TaskTemplateSet) => row.id"
      :row-to="(row: TaskTemplateSet) => `/admin/task-templates/${row.id}`"
      :state="list.state.value"
      :error="list.error.value"
      :empty-message="filtered ? 'No template sets match these filters.' : 'There are no task template sets yet.'"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-caseType="{ row }">
        {{ humanise(row.caseType) }}
      </template>
      <template #cell-productProviderId="{ row }">
        {{ row.productProviderId === null ? 'All providers (default)' : (lookups.nameOf('providers', row.productProviderId) ?? '–') }}
      </template>
      <template #cell-servicingTypeId="{ row }">
        {{ row.servicingTypeId === null ? (row.caseType === 'Servicing' ? 'All servicing types' : '–') : (lookups.nameOf('servicing-types', row.servicingTypeId) ?? 'Servicing type') }}
      </template>
      <template #cell-caseSlaRuleId="{ row }">
        {{ row.caseSlaRuleId === null ? '–' : (sla.labelOf(row.caseSlaRuleId) ?? 'Set') }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.taskLibrary"
      subject="the task template library"
    />
  </div>
</template>
