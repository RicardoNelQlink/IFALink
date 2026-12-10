<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { useKeysetList } from '../../../composables/useKeysetList'
import ActionNotice from '../config/ActionNotice.vue'
import ChangeHistory from '../config/ChangeHistory.vue'
import { failureText, type Notice } from '../config/common'
import { formatAuditMinute, formatDay } from '../format'
import { createDraft, isDraft, loadRateSets, OPEN_VERSION_EXISTS, RATE_SET_HISTORY_PATH, rateSetRecordLabel, userName, type RateSetVersion } from './rateSets'

/**
 * The rate set versions (E16 section 8, E16-R15): each with its status, the date it applies from and who published it. A draft
 * is created as a copy of the current published version, its tables are edited and it is published from an effective date; a
 * published version is read-only. There is no approval step. The change history lists every change to the versions, their
 * tables and the revenue per case, with who made it and the values before and after (FR13.6, IFALink-kc12).
 */
const list = useKeysetList((cursor, signal) => loadRateSets(cursor, signal))
const router = useRouter()
const notice = ref<Notice | null>(null)
const creating = ref(false)
const draft = computed(() => list.items.value.find(isDraft))

const columns: DataTableColumn[] = [
  { key: 'versionNo', label: 'Version' },
  { key: 'status', label: 'Status' },
  { key: 'effectiveFrom', label: 'Effective from' },
  { key: 'publishedAt', label: 'Published' },
  { key: 'publishedBy', label: 'Published by' },
  { key: 'createdAt', label: 'Created' },
  { key: 'createdBy', label: 'Created by' },
]

async function create(): Promise<void> {
  creating.value = true
  notice.value = null
  try {
    const created = await createDraft()
    await router.push(`/admin/rate-sets/${created.id}`)
  } catch (caught) {
    const error = asApiError(caught)
    notice.value = { tone: 'danger', text: failureText(error, 'rate set version'), stale: false }
    if (error.code === OPEN_VERSION_EXISTS) {
      await list.reload()
    }
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <PageHeader
    title="Rate sets"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Rate sets' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button button--primary"
        :disabled="creating"
        @click="create"
      >
        {{ creating ? 'Creating draft' : 'Create draft' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <p class="intro">
      A draft is a copy of the current published version. Change its reference tables, then publish it from an effective date: it applies to policies submitted on or after that date, and earlier submissions keep the version they used. There is no approval step.
    </p>
    <ActionNotice
      :notice="notice"
      @dismiss="notice = null"
      @reload="list.reload"
    />
    <p v-if="notice !== null && draft !== undefined">
      <RouterLink :to="`/admin/rate-sets/${draft.id}`">
        Open draft version {{ draft.versionNo }}
      </RouterLink>
    </p>
    <DataTable
      label="Rate set versions"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: RateSetVersion) => row.id"
      :row-to="(row: RateSetVersion) => `/admin/rate-sets/${row.id}`"
      :state="list.state.value"
      :error="list.error.value"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      empty-message="This tenant has no rate set versions yet."
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-versionNo="{ row }">
        Version {{ row.versionNo }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status"
          :tone="isDraft(row) ? 'warning' : 'success'"
        />
      </template>
      <template #cell-effectiveFrom="{ row }">
        {{ row.effectiveFrom === null ? '–' : formatDay(row.effectiveFrom) }}
      </template>
      <template #cell-publishedAt="{ row }">
        {{ row.publishedAt === null ? '–' : formatAuditMinute(row.publishedAt) }}
      </template>
      <template #cell-publishedBy="{ row }">
        {{ userName(row.publishedByName, row.publishedByUserId) }}
      </template>
      <template #cell-createdAt="{ row }">
        {{ formatAuditMinute(row.createdAt) }}
      </template>
      <template #cell-createdBy="{ row }">
        {{ userName(row.createdByName, row.createdByUserId) }}
      </template>
    </DataTable>
    <ChangeHistory
      :path="RATE_SET_HISTORY_PATH"
      subject="the rate sets"
      :record-label="rateSetRecordLabel"
    />
  </div>
</template>

<style scoped>
.intro {
  margin: 0;
  color: var(--text-secondary);
}
</style>
