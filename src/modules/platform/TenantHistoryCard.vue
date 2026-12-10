<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { listTenantHistory, refusalMessage, type TenantHistoryEntry } from './platformApi'

/**
 * A tenant record's change history in the Admin Portal (frames 27d and 61): when, by whom and what changed, newest first,
 * with the reason given. Read from the tenant's own audit trail by the API; a change of `reloadKey` reads it again (after a
 * status or catalogue change on the same page).
 */
const props = withDefaults(defineProps<{ tenantId: string; reloadKey?: number }>(), { reloadKey: 0 })

const columns: readonly DataTableColumn[] = [
  { key: 'when', label: 'When' },
  { key: 'by', label: 'By' },
  { key: 'change', label: 'Change' },
]

/** The names the screens give the tenant record's columns. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  code: 'Code',
  name: 'Name',
  hostname: 'Host name',
  status: 'Status',
  time_zone: 'Time zone',
  database_placement: 'Database placement',
  storage_account: 'Storage account',
  data_key_reference: 'Data-key reference',
  region: 'Region',
  invitation_expiry_days: 'Invitation expiry (days)',
  rate_limit_per_minute: 'Requests per minute',
  rate_limit_burst: 'Request burst',
}

type Values = Record<string, unknown>

function parse(json: string | null): Values {
  if (json === null) {
    return {}
  }
  try {
    const value: unknown = JSON.parse(json)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Values) : {}
  } catch {
    return {}
  }
}

function shown(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return 'empty'
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value)
}

/** What changed, in words: the creation names the code and host, a change each field with its values before and after. */
function describe(entry: TenantHistoryEntry): string {
  const after = parse(entry.afterValues)
  if (entry.action === 'Created') {
    return `Tenant created: code ${shown(after['code'])}, host ${shown(after['hostname'])}`
  }
  const before = parse(entry.beforeValues)
  const fields = Object.keys(after)
  if (fields.length === 0) {
    return entry.action
  }
  return fields.map((field) => `${FIELD_LABELS[field] ?? field}: ${shown(before[field])} → ${shown(after[field])}`).join('; ')
}

const extra = ref<TenantHistoryEntry[]>([])
const nextCursor = ref<string | null>(null)
const loadingMore = ref(false)
const moreError = ref<string | undefined>(undefined)

const query = useApiQuery(
  async (signal) => {
    const page = await listTenantHistory(props.tenantId, null, signal)
    extra.value = []
    nextCursor.value = page.nextCursor
    moreError.value = undefined
    return page.items
  },
  { watch: [() => props.tenantId], isEmpty: (items) => items.length === 0 },
)

watch(
  () => props.reloadKey,
  () => {
    void query.reload()
  },
)

const rows = computed(() => [...(query.data.value ?? []), ...extra.value])

async function loadMore(): Promise<void> {
  if (nextCursor.value === null) {
    return
  }
  loadingMore.value = true
  moreError.value = undefined
  try {
    const page = await listTenantHistory(props.tenantId, nextCursor.value)
    extra.value = [...extra.value, ...page.items]
    nextCursor.value = page.nextCursor
  } catch (caught) {
    moreError.value = refusalMessage(asApiError(caught))
  } finally {
    loadingMore.value = false
  }
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="tenant-history-heading"
  >
    <h2 id="tenant-history-heading">
      Change history
    </h2>
    <DataTable
      label="Change history"
      :columns="columns"
      :rows="rows"
      :row-key="(entry: TenantHistoryEntry) => entry.id"
      :state="query.state.value"
      :error="query.error.value"
      empty-message="No changes have been recorded for this tenant."
      :has-more="nextCursor !== null"
      :loading-more="loadingMore"
      :more-error="moreError"
      @retry="query.reload"
      @load-more="loadMore"
    >
      <template #cell-when="{ row }">
        {{ formatDateTime(row.occurredAt) }}
      </template>
      <template #cell-by="{ row }">
        {{ row.bySuperUser ? 'Super User' : 'System' }}
      </template>
      <template #cell-change="{ row }">
        <span class="history-change">{{ describe(row) }}</span>
        <span
          v-if="row.reason !== null"
          class="history-reason"
        >Reason: {{ row.reason }}</span>
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.history-change {
  overflow-wrap: anywhere;
}

.history-reason {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}
</style>
