<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { fetchLookup } from '../../api/lookups'
import { useKeysetList } from '../../composables/useKeysetList'
import { focusListSearch, useShortcuts } from '../../composables/useShortcuts'
import { searchBrokers, type BrokerSearchItem } from './brokersApi'

/**
 * Brokers (`content.view`, IFALink-kao): a read-only search of the brokers in the user's data scope, by name, code,
 * membership number, brokerage or status, and by branch (BR10.7). The text and the branch lives in the route query so that Back from a broker restores it; a
 * row opens the broker profile. The API lists only the brokers in scope.
 */
const route = useRoute()
const router = useRouter()
useShortcuts([{ keys: 'Alt+Shift+F', description: 'Search this list', handler: focusListSearch }])

const applied = computed(() => {
  const first: unknown = Array.isArray(route.query.search) ? route.query.search[0] : route.query.search
  return typeof first === 'string' ? first : ''
})

const appliedBranch = computed(() => {
  const first: unknown = Array.isArray(route.query.branchId) ? route.query.branchId[0] : route.query.branchId
  return typeof first === 'string' ? first : ''
})

// The branches the user may choose from: the lookup lists the branches the caller's scope allows. A failure leaves only "All branches".
const branches = ref<{ value: string; label: string }[]>([])
void fetchLookup('branches', { limit: 200 })
  .then((page) => {
    branches.value = page.items.map((item) => ({ value: item.id, label: item.name }))
  })
  .catch(() => undefined)
const branchOptions = computed(() => [{ value: '', label: 'All branches' }, ...branches.value])

// What is typed is applied on Search (or Enter), so that every key press does not read the list again.
const typed = ref(applied.value)
const typedBranch = ref(appliedBranch.value)
watch(applied, (value) => {
  typed.value = value
})
watch(appliedBranch, (value) => {
  typedBranch.value = value
})

function search(): void {
  const text = typed.value.trim()
  void router.replace({ query: { ...(text === '' ? {} : { search: text }), ...(typedBranch.value === '' ? {} : { branchId: typedBranch.value }) } })
}

function clear(): void {
  typed.value = ''
  typedBranch.value = ''
  void router.replace({ query: {} })
}

const list = useKeysetList<BrokerSearchItem>((cursor, signal) => searchBrokers(applied.value, cursor, signal, appliedBranch.value), [applied, appliedBranch], {
  keepOnWatch: true,
  // ADR-0064: Back from a broker shows the last first page at once while it is read again.
  cache: { list: 'brokers', filters: () => ({ search: applied.value, branchId: appliedBranch.value }) },
})

const columns: readonly DataTableColumn[] = [
  { key: 'name', label: 'Broker' },
  { key: 'code', label: 'Code' },
  { key: 'membershipNumber', label: 'Membership number' },
  { key: 'brokerage', label: 'Brokerage' },
  { key: 'branch', label: 'Branch' },
  { key: 'status', label: 'Status', placeholder: 'pill' },
]

/**
 * Figma frames 58 and 58c: the footnote under the list. The search is keyset paged with no total, so the count is of the
 * brokers loaded so far; the API sorts by surname.
 */
const footnote = computed(() => {
  const count = list.items.value.length
  const noun = count === 1 ? 'broker' : 'brokers'
  const shown = list.hasMore.value ? `Showing the first ${String(count)} ${noun}; load more to see the rest` : `Showing ${String(count)} ${noun}`
  return `${shown} · sorted by surname. Read-only: only brokers in your data scope are listed. Rows open the broker profile.`
})

const emptyMessage = computed(() => (applied.value === '' && appliedBranch.value === '' ? 'There are no brokers in your scope yet.' : 'No brokers match this search.'))
</script>

<template>
  <PageHeader
    title="Brokers"
    :breadcrumb="[{ label: 'Brokers' }]"
  />
  <div class="page-body">
    <form
      class="filters"
      role="search"
      aria-label="Search brokers"
      @submit.prevent="search"
    >
      <TextInput
        v-model="typed"
        label="Search"
        hint="Name, code, membership number, brokerage or status"
      />
      <SelectInput
        v-model="typedBranch"
        label="Branch"
        :options="branchOptions"
      />
      <div class="filters__actions">
        <button
          type="submit"
          class="button button--primary"
        >
          Search
        </button>
        <button
          type="button"
          class="button"
          @click="clear"
        >
          Clear
        </button>
      </div>
    </form>
    <DataTable
      label="Brokers"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: BrokerSearchItem) => row.id"
      :row-to="(row: BrokerSearchItem) => ({ name: 'broker', params: { id: row.id } })"
      :state="list.state.value"
      :error="list.error.value"
      :busy="list.refreshing.value"
      :empty-message="emptyMessage"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #empty-action>
        <button
          v-if="applied !== '' || appliedBranch !== ''"
          type="button"
          class="button"
          @click="clear"
        >
          Clear filters
        </button>
      </template>
      <template #cell-name="{ row }">
        {{ row.displayName }}
      </template>
      <template #cell-membershipNumber="{ row }">
        {{ row.membershipNumber ?? '–' }}
      </template>
      <template #cell-brokerage="{ row }">
        {{ row.brokerage.name }}
      </template>
      <template #cell-branch="{ row }">
        {{ row.branch.name }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          v-if="row.status !== null"
          :status="row.status"
          :label="row.status"
          :tone="row.isActive ? 'success' : 'neutral'"
        />
        <template v-else>
          –
        </template>
      </template>
    </DataTable>
    <p
      v-if="list.state.value === 'data'"
      class="footnote"
    >
      {{ footnote }}
    </p>
  </div>
</template>

<style scoped>
.footnote {
  margin: 0.75rem 0 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.filters {
  display: grid;
  grid-template-columns: minmax(14rem, 28rem) minmax(10rem, 16rem) auto;
  gap: 0.75rem 1rem;
  align-items: start;
  margin-bottom: 1rem;
}

.filters__actions {
  display: flex;
  gap: 0.5rem;
  /* Level with the controls, below their one-line labels; the search field's hint sits under its control. */
  align-self: start;
  margin-top: calc(1lh + 0.25rem);
}
</style>
