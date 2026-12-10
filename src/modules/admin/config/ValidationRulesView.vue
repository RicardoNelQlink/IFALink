<script setup lang="ts">
import { computed, ref } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../../components/FilterBar.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import ChangeHistory from './ChangeHistory.vue'
import { humanise } from './common'
import { HISTORY_PATHS, recordedValue, type ConfigurationChange } from './history'
import { describeParameters, fieldLabel, loadRules, optionsOf, RULE_TYPES, screenLabel, type ValidationRule } from './validationRules'

/**
 * Validation rules (E04-R13) for the fields of the capture screens. The API lists all of them; the
 * screen code is sent to it, the other filters narrow the list here. Rules are opened to edit. The
 * change history lists every change with its reason (BA ruling 2 November 2026, IFALink-k7b).
 */
const screen = ref('')
const search = ref('')
const ruleType = ref('')
const status = ref('')
const query = useApiQuery(async (signal) => (await loadRules(screen.value, signal)).items, { isEmpty: (items) => items.length === 0, watch: [screen] })

const columns: DataTableColumn[] = [
  { key: 'screenCode', label: 'Screen' },
  { key: 'fieldCode', label: 'Field' },
  { key: 'ruleType', label: 'Rule' },
  { key: 'parameters', label: 'Requires' },
  { key: 'severity', label: 'Severity' },
  { key: 'message', label: 'Message' },
  { key: 'isActive', label: 'Status' },
]

const filters = computed<FilterDefinition[]>(() => [
  { key: 'ruleType', label: 'Rule', options: [{ value: '', label: 'All rules' }, ...optionsOf(RULE_TYPES)], value: ruleType.value },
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

const rows = computed(() => {
  const text = search.value.trim().toLowerCase()
  return (query.data.value ?? []).filter(
    (rule) =>
      (ruleType.value === '' || rule.ruleType === ruleType.value) &&
      (status.value === '' || rule.isActive === (status.value === 'Active')) &&
      (text === '' || rule.fieldCode.toLowerCase().includes(text) || rule.message.toLowerCase().includes(text)),
  )
})

const filtered = computed(() => screen.value.trim() !== '' || search.value.trim() !== '' || ruleType.value !== '' || status.value !== '')

/** A rule of the history by its screen, field and rule type, as the change recorded them when the list does not hold it. */
function ruleLabel(change: ConfigurationChange): string | undefined {
  const rule = query.data.value?.find((item) => item.id === change.entityId)
  const screenCode = rule?.screenCode ?? recordedValue(change, 'screen_code')
  const fieldCode = rule?.fieldCode ?? recordedValue(change, 'field_code')
  const type = rule?.ruleType ?? recordedValue(change, 'rule_type')
  return screenCode === undefined || fieldCode === undefined ? undefined : `${screenCode} ${fieldCode}${type === undefined ? '' : `: ${humanise(type)}`}`
}

function onFilter(key: string, value: string): void {
  if (key === 'ruleType') {
    ruleType.value = value
  } else {
    status.value = value
  }
}
</script>

<template>
  <PageHeader
    title="Validation rules"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Validation rules' }]"
  >
    <template #actions>
      <RouterLink
        class="button button--primary"
        to="/admin/validation-rules/new"
      >
        Add rule
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <p class="hint">
      Each rule belongs to one field of a capture screen. The browser checks the rules for immediate feedback and the API checks every rule again on save.
    </p>
    <FilterBar
      search-label="Search by field or message"
      :search="search"
      :filters="filters"
      @update:search="search = $event"
      @update:filter="onFilter"
    >
      <div class="screen">
        <label for="rules-screen">Screen code</label>
        <input
          id="rules-screen"
          v-model.lazy="screen"
          class="form-control"
          type="text"
          placeholder="NB-STD"
        >
      </div>
    </FilterBar>
    <DataTable
      label="Validation rules"
      :columns="columns"
      :rows="rows"
      :row-key="(row: ValidationRule) => row.id"
      :row-to="(row: ValidationRule) => `/admin/validation-rules/${row.id}`"
      :state="query.state.value === 'data' && rows.length === 0 ? 'empty' : query.state.value"
      :error="query.error.value"
      :empty-message="filtered ? 'No validation rules match these filters.' : 'There are no validation rules yet.'"
      @retry="query.reload"
    >
      <template #cell-screenCode="{ row }">
        {{ screenLabel(row.screenCode) }}
      </template>
      <template #cell-fieldCode="{ row }">
        <span class="rule-field">
          <span>{{ fieldLabel(row.fieldCode) }}</span>
          <code class="rule-field__code">{{ row.fieldCode }}</code>
        </span>
      </template>
      <template #cell-ruleType="{ row }">
        {{ humanise(row.ruleType) }}
      </template>
      <template #cell-parameters="{ row }">
        {{ describeParameters(row) }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.validationRules"
      subject="the validation rules"
      :record-label="ruleLabel"
    />
  </div>
</template>

<style scoped>
.rule-field {
  display: flex;
  flex-direction: column;
}

.rule-field__code {
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}

.screen {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 10rem;
}

.screen label {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}
</style>
