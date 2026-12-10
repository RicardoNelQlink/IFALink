<script setup lang="ts">
import { computed } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useKeysetList } from '../../../composables/useKeysetList'
import { listRecords } from './api'
import { findKind, productTypeName } from './kinds'
import type { MasterRecord } from './types'

/** The products of one provider, listed under it (products exist only under their provider). */
const props = defineProps<{ providerId: string; canManage: boolean }>()

const kind = findKind('products')
if (kind === undefined) {
  throw new Error('The product kind is not configured.')
}
const context = computed(() => ({ providerId: props.providerId }))

const list = useKeysetList<MasterRecord>(
  (cursor, signal) => listRecords(kind, context.value, { search: '', status: '', sort: '', descending: false, filters: {}, cursor }, signal),
  [() => props.providerId],
)

const columns: readonly DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'code', label: 'Code' },
  { key: 'productTypeCode', label: 'Product type' },
  { key: 'isActive', label: 'Status' },
]
</script>

<template>
  <section
    class="card"
    aria-labelledby="products-heading"
  >
    <div class="products-head">
      <h2 id="products-heading">
        Products
      </h2>
      <RouterLink
        v-if="canManage"
        class="button button--primary"
        :to="kind.newPath(context)"
      >
        Add product
      </RouterLink>
    </div>
    <DataTable
      label="Products"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: MasterRecord) => row.id"
      :row-to="(row: MasterRecord) => kind.recordPath(context, row.id)"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="This provider has no products yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-productTypeCode="{ row }">
        {{ typeof row.productTypeCode === 'string' ? productTypeName(row.productTypeCode) : '–' }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.products-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.products-head h2 {
  margin: 0;
  font-size: 1.125rem;
}
</style>
