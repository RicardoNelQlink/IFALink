<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import { single } from '../config/common'
import { formatDay } from '../format'
import { NO_PUBLISHED_VERSION, isDraft, type RateSetVersion } from './rateSets'
import { differenceCount, entryName, fieldLabel, fieldValue, hasDifferences, inScreenOrder, loadComparison, shownFields, tableLabel, type RateSetEntryValues } from './rateSetComparison'

/**
 * A rate set version compared against another (E16 section 8, "view diff against current"; IFALink-kd46, IFALink-ke4): by
 * default against the current published version, or against the version named by `against` in the route query. Per table, in
 * the order of the rate set screen's tabs: the entries added in the version, those removed from it and those changed, each
 * changed field with its value before and after. Read only.
 */
const route = useRoute()
const id = computed(() => single(route.params['id']))
const against = computed(() => {
  const value = single(route.query['against'])
  return value === '' ? null : value
})
const query = useApiQuery((signal) => loadComparison(id.value, against.value, signal), {
  watch: [id, against],
  isEmpty: (comparison) => !hasDifferences(comparison),
})
const comparison = computed(() => query.data.value)
const tables = computed(() => (comparison.value === null ? [] : inScreenOrder(comparison.value.tables)))

const title = computed(() =>
  comparison.value === null ? 'Compare rate set versions' : `Version ${String(comparison.value.version.versionNo)} compared with version ${String(comparison.value.against.versionNo)}`,
)

const errorMessage = computed(() => {
  const error = query.error.value
  if (error?.status === 404) {
    return 'One of the rate set versions does not exist.'
  }
  if (error?.code === NO_PUBLISHED_VERSION) {
    return 'There is no published rate set version to compare against.'
  }
  return error?.title
})

const emptyMessage = computed(() =>
  comparison.value === null
    ? 'There are no differences.'
    : `Version ${String(comparison.value.version.versionNo)} holds the same entries as version ${String(comparison.value.against.versionNo)}: there are no differences.`,
)

function describe(version: RateSetVersion): string {
  return version.effectiveFrom === null ? (isDraft(version) ? 'not published yet' : 'the initial version') : `effective from ${formatDay(version.effectiveFrom)}`
}

function summary(count: { added: unknown[]; removed: unknown[]; changed: unknown[] }): string {
  const parts = [
    count.added.length > 0 ? `${String(count.added.length)} added` : '',
    count.removed.length > 0 ? `${String(count.removed.length)} removed` : '',
    count.changed.length > 0 ? `${String(count.changed.length)} changed` : '',
  ].filter((part) => part !== '')
  return parts.length === 0 ? 'No differences' : parts.join(', ')
}

function details(table: string, entry: RateSetEntryValues): string {
  return shownFields(table, entry)
    .map((field) => `${fieldLabel(table, field)}: ${fieldValue(table, field, entry.values)}`)
    .join(' · ')
}
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    :back-fallback="`/admin/rate-sets/${id}`"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Rate sets', to: '/admin/rate-sets' }, { label: 'Comparison' }]"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="errorMessage"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      :empty-message="emptyMessage"
      @retry="query.reload"
    >
      <div
        v-if="comparison !== null"
        class="stack"
      >
        <dl class="facts">
          <div>
            <dt>Version</dt>
            <dd>
              Version {{ comparison.version.versionNo }}, {{ describe(comparison.version) }}
              <StatusPill
                :status="comparison.version.status"
                :tone="isDraft(comparison.version) ? 'warning' : 'success'"
              />
            </dd>
          </div>
          <div>
            <dt>Compared with</dt>
            <dd>Version {{ comparison.against.versionNo }}, {{ describe(comparison.against) }}</dd>
          </div>
        </dl>
        <p class="note">
          Added entries are in version {{ comparison.version.versionNo }} only; removed entries are in version {{ comparison.against.versionNo }} only. An entry is matched across the versions by the fields that identify it in its table, so an entry whose identifying fields changed shows as removed and added.
        </p>
        <section
          v-for="table in tables"
          :key="table.table"
          class="stack table-difference"
          :aria-labelledby="`compare-${table.table}`"
        >
          <h2 :id="`compare-${table.table}`">
            {{ tableLabel(table.table) }}
            <span class="count">{{ summary(table) }}</span>
          </h2>
          <template v-if="differenceCount(table) > 0">
            <div
              v-if="table.changed.length > 0"
              class="stack"
            >
              <h3>Changed</h3>
              <ul class="entries">
                <li
                  v-for="change in table.changed"
                  :key="change.after.id"
                >
                  <strong>{{ entryName(table.table, change.after) }}</strong>
                  <table class="fields">
                    <caption class="sr-only">
                      Changes to {{ entryName(table.table, change.after) }}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">
                          Field
                        </th>
                        <th scope="col">
                          Version {{ comparison.against.versionNo }}
                        </th>
                        <th scope="col">
                          Version {{ comparison.version.versionNo }}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="field in change.changedFields"
                        :key="field"
                      >
                        <th scope="row">
                          {{ fieldLabel(table.table, field) }}
                        </th>
                        <td>{{ fieldValue(table.table, field, change.before.values) }}</td>
                        <td>{{ fieldValue(table.table, field, change.after.values) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </li>
              </ul>
            </div>
            <div
              v-if="table.added.length > 0"
              class="stack"
            >
              <h3>Added</h3>
              <ul class="entries">
                <li
                  v-for="entry in table.added"
                  :key="entry.id"
                >
                  <strong>{{ entryName(table.table, entry) }}</strong>
                  <span class="detail">{{ details(table.table, entry) }}</span>
                </li>
              </ul>
            </div>
            <div
              v-if="table.removed.length > 0"
              class="stack"
            >
              <h3>Removed</h3>
              <ul class="entries">
                <li
                  v-for="entry in table.removed"
                  :key="entry.id"
                >
                  <strong>{{ entryName(table.table, entry) }}</strong>
                  <span class="detail">{{ details(table.table, entry) }}</span>
                </li>
              </ul>
            </div>
          </template>
        </section>
      </div>
    </ViewState>
  </div>
</template>

<style scoped>
.facts {
  display: flex;
  flex-wrap: wrap;
  gap: 1.5rem;
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.facts dd {
  margin: 0;
  font-weight: 600;
}

.note,
.count,
.detail {
  color: var(--text-secondary);
}

.note {
  margin: 0;
}

.count {
  margin-left: 0.75rem;
  font-size: 0.875rem;
  font-weight: 400;
}

.table-difference {
  padding-top: 1rem;
  border-top: 1px solid var(--border-default);
}

.entries {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.entries li {
  display: grid;
  gap: 0.25rem;
}

.fields {
  border-collapse: collapse;
}

.fields th,
.fields td {
  padding: 0.25rem 1rem 0.25rem 0;
  text-align: left;
  vertical-align: top;
}

.fields thead th {
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 600;
}
</style>
