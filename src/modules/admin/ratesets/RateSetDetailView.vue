<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import ChangeHistory from '../config/ChangeHistory.vue'
import { single } from '../config/common'
import { formatAuditMinute, formatDay } from '../format'
import PublishRateSetDialog from './PublishRateSetDialog.vue'
import { isDraft, loadRateSet, rateSetRecordLabel, rateSetVersionHistoryPath, userName, type RateSetVersion } from './rateSets'
import ReferenceTableSection from './ReferenceTableSection.vue'
import { TABLES, tableDef } from './referenceTables'

/**
 * One rate set version (E16-R15; ADR-0055, frames 60 to 60d) with its tables, a tab each: the formula assignments, the rate
 * lookup, the product types, the entry types and the BC commission rate (the table is in the route query, so that a reload or a
 * link opens the same one). A published version is read-only; a draft is edited here and published from an effective date.
 * There is no approval step and no approval status (E16-R09 withdrawn). "Compare with current version" opens the differences
 * from the current published version (E16 section 8, view diff against current). The change history under the tables lists the
 * changes to this version and its entries only (Figma frame 60f).
 */
const route = useRoute()
const router = useRouter()
const id = computed(() => single(route.params['id']))
const query = useApiQuery((signal) => loadRateSet(id.value, signal), { watch: [id] })
const rateSet = computed(() => query.data.value)
const publishing = ref(false)

const active = computed(() => tableDef(single(route.query['table'])) ?? TABLES[0])
const title = computed(() => (rateSet.value === null ? 'Rate set version' : `Rate set version ${String(rateSet.value.versionNo)}`))
const editable = computed(() => rateSet.value !== null && isDraft(rateSet.value))

function selectTable(key: string): void {
  void router.replace({ query: { ...route.query, table: key } })
}

function onKeydown(event: KeyboardEvent, index: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABLES.length - 1 : index + step
  const target = TABLES[Math.min(Math.max(next, 0), TABLES.length - 1)]
  if (target === undefined || (step === 0 && event.key !== 'Home' && event.key !== 'End')) {
    return
  }
  event.preventDefault()
  selectTable(target.key)
  void nextTick(() => document.getElementById(`rateset-tab-${target.key}`)?.focus())
}

function published(result: RateSetVersion): void {
  publishing.value = false
  query.data.value = result
}
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    back-fallback="/admin/rate-sets"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Rate sets', to: '/admin/rate-sets' }, { label: title }]"
  >
    <template #actions>
      <StatusPill
        v-if="rateSet !== null"
        :status="rateSet.status"
        :tone="isDraft(rateSet) ? 'warning' : 'success'"
      />
      <RouterLink
        v-if="rateSet !== null"
        class="button"
        :to="`/admin/rate-sets/${rateSet.id}/compare`"
      >
        Compare with current version
      </RouterLink>
      <button
        v-if="rateSet !== null && isDraft(rateSet)"
        type="button"
        class="button button--primary"
        @click="publishing = true"
      >
        Publish
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This rate set version does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This rate set version could not be found."
      @retry="query.reload"
    >
      <div
        v-if="rateSet !== null"
        class="stack"
      >
        <dl class="facts">
          <div>
            <dt>Effective from</dt>
            <dd>{{ rateSet.effectiveFrom === null ? 'Not published yet' : formatDay(rateSet.effectiveFrom) }}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>
              {{ formatAuditMinute(rateSet.createdAt) }}<template v-if="rateSet.createdByUserId !== null">
                by {{ userName(rateSet.createdByName, rateSet.createdByUserId) }}
              </template>
            </dd>
          </div>
          <div v-if="rateSet.publishedAt !== null">
            <dt>Published</dt>
            <dd>
              {{ formatAuditMinute(rateSet.publishedAt) }}<template v-if="rateSet.publishedByUserId !== null">
                by {{ userName(rateSet.publishedByName, rateSet.publishedByUserId) }}
              </template>
            </dd>
          </div>
        </dl>
        <p class="note">
          {{
            editable
              ? 'This is a draft. Change its tables below, then publish it from an effective date. Nothing in it applies to policies until then.'
              : 'This version is published and read-only. To change rates, create a draft from the rate set versions screen.'
          }}
        </p>
        <div
          role="tablist"
          aria-label="Reference tables"
          class="tabs"
        >
          <button
            v-for="(table, index) in TABLES"
            :id="`rateset-tab-${table.key}`"
            :key="table.key"
            type="button"
            role="tab"
            class="tabs__tab"
            :aria-selected="active?.key === table.key"
            :aria-controls="`rateset-panel-${table.key}`"
            :tabindex="active?.key === table.key ? 0 : -1"
            @click="selectTable(table.key)"
            @keydown="onKeydown($event, index)"
          >
            {{ table.label }}
          </button>
        </div>
        <div
          v-if="active !== undefined"
          :id="`rateset-panel-${active.key}`"
          role="tabpanel"
          :aria-labelledby="`rateset-tab-${active.key}`"
        >
          <ReferenceTableSection
            :key="`${rateSet.id}-${active.key}-${String(editable)}`"
            :rate-set-id="rateSet.id"
            :def="active"
            :editable="editable"
          />
        </div>
      </div>
    </ViewState>
    <ChangeHistory
      v-if="rateSet !== null"
      :key="rateSet.id"
      :path="rateSetVersionHistoryPath(rateSet.id)"
      :subject="`rate set version ${String(rateSet.versionNo)}`"
      :record-label="rateSetRecordLabel"
    />
    <PublishRateSetDialog
      v-if="publishing && rateSet !== null"
      :rate-set="rateSet"
      @published="published"
      @cancel="publishing = false"
    />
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

.note {
  margin: 0;
  color: var(--text-secondary);
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--border-default);
}

.tabs__tab {
  padding: 0.5rem 1rem;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-weight: 600;
  cursor: pointer;
}

.tabs__tab[aria-selected='true'] {
  border-bottom-color: var(--accent-primary);
  color: var(--accent-text);
}
</style>
