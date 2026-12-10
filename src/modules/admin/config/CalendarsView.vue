<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import { loadCalendars, type BusinessCalendar } from './calendars'
import ChangeHistory from './ChangeHistory.vue'
import { formatDay } from '../format'
import { HISTORY_PATHS, recordedValue, type ConfigurationChange } from './history'

/**
 * The tenant's business calendars (E02 sections 4 and 9); due dates are counted on the default one. The change history
 * lists every change to the calendars and their public holidays with its reason (BA ruling 2 November 2026, IFALink-k7b).
 */
const query = useApiQuery(async (signal) => (await loadCalendars(signal)).items, { isEmpty: (items) => items.length === 0 })

/** A calendar by its name; a public holiday, which may since have been removed, by the name and date it recorded. */
function recordLabel(change: ConfigurationChange): string | undefined {
  if (change.entityType === 'PublicHoliday') {
    const name = recordedValue(change, 'name')
    const date = recordedValue(change, 'date')
    return name === undefined ? undefined : `Holiday: ${name}${date === undefined ? '' : ` (${formatDay(date)})`}`
  }
  return query.data.value?.find((calendar) => calendar.id === change.entityId)?.name ?? recordedValue(change, 'name')
}

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Calendar' },
  { key: 'workingDays', label: 'Working days' },
  { key: 'isDefault', label: 'Default' },
]
</script>

<template>
  <PageHeader
    title="Business calendars"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Business calendars' }]"
  />
  <div class="page-body stack">
    <DataTable
      label="Business calendars"
      :columns="columns"
      :rows="query.data.value ?? []"
      :row-key="(row: BusinessCalendar) => row.id"
      :row-to="(row: BusinessCalendar) => `/admin/calendars/${row.id}`"
      :state="query.state.value"
      :error="query.error.value"
      empty-message="This tenant has no business calendars yet."
      @retry="query.reload"
    >
      <template #cell-workingDays="{ row }">
        {{ row.workingDays.join(', ') }}
      </template>
      <template #cell-isDefault="{ row }">
        <StatusPill
          v-if="row.isDefault"
          status="Default"
          tone="info"
        />
        <span v-else>–</span>
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.calendars"
      subject="the business calendars and their public holidays"
      :record-label="recordLabel"
    />
  </div>
</template>
