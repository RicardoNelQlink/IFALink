<script setup lang="ts">
import { computed } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import ChangeHistory from './ChangeHistory.vue'
import { formatInstantDay } from '../format'
import { humanise } from './common'
import { HISTORY_PATHS, type ConfigurationChange } from './history'
import { loadRules, MEMBERSHIP, type NumberingRule } from './numbering'

/**
 * The numbering rules (E02-R14): one rule for each kind of number, with its prefix and padding as issued and the number it would
 * issue next (BA ruling 3 November 2026, IFALink-kav). The change history
 * lists every change with its reason; the numbers issued, which advance a rule, are not changes and are left out
 * (BA ruling 2 November 2026, IFALink-k7b).
 */
const query = useApiQuery(async (signal) => (await loadRules(signal)).items, { isEmpty: (items) => items.length === 0 })

function ruleLabel(change: ConfigurationChange): string | undefined {
  const rule = query.data.value?.find((item) => item.id === change.entityId)
  return rule === undefined ? undefined : humanise(rule.entityType)
}

/** The membership number's rule, whose starting value the tenant supplies at go-live (E02-R14, frame 38). */
const membership = computed(() => query.data.value?.find((rule) => rule.entityType === MEMBERSHIP))

/**
 * Frame 38: "Starting value 0400, set by Karen Naidoo on 1 Oct 2026, before the first allocation". The value is shown in its
 * digits, padded as issued; who set it and when follow when the API knows them (a value set before they were recorded has neither).
 */
const startingValueText = computed(() => {
  const rule = membership.value
  if (rule === undefined || rule.startingValue === null) {
    return 'No starting value is set yet'
  }
  const value = `Starting value ${String(rule.startingValue).padStart(rule.padding, '0')}`
  const at = rule.startingValueSetAt ?? null
  if (at === null) {
    return value
  }
  const by = rule.startingValueSetByName ?? null
  return `${value}, set ${by === null ? '' : `by ${by} `}on ${formatInstantDay(at)}, before the first allocation`
})

const columns: DataTableColumn[] = [
  { key: 'entityType', label: 'Number' },
  { key: 'prefix', label: 'Prefix' },
  { key: 'padding', label: 'Padding' },
  { key: 'nextNumber', label: 'Next number' },
  { key: 'isLocked', label: 'State' },
]
</script>

<template>
  <PageHeader
    title="Numbering rules"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Numbering rules' }]"
  />
  <div class="page-body stack">
    <p class="hint">
      Each kind of number has one rule, with the number it will issue next. The policy ID (six digits) and the membership number (MEM and at
      least four digits) have a fixed format. Once numbers have been issued from a rule only its padding can be changed, so no number is ever
      issued twice.
      The change history lists the changes made to the rules with their reasons; the numbers issued are not listed in it.
    </p>
    <DataTable
      label="Numbering rules"
      :columns="columns"
      :rows="query.data.value ?? []"
      :row-key="(row: NumberingRule) => row.id"
      :row-to="(row: NumberingRule) => `/admin/numbering/${row.id}`"
      :state="query.state.value"
      :error="query.error.value"
      empty-message="This tenant has no numbering rules yet."
      @retry="query.reload"
    >
      <template #cell-entityType="{ row }">
        {{ humanise(row.entityType) }}
      </template>
      <template #cell-prefix="{ row }">
        {{ row.prefix ?? '–' }}
      </template>
      <template #cell-nextNumber="{ row }">
        {{ row.nextNumber ?? 'Not started' }}
      </template>
      <template #cell-isLocked="{ row }">
        <StatusPill
          :status="row.isLocked ? 'Locked' : 'Open'"
          :tone="row.isLocked ? 'warning' : 'success'"
        />
      </template>
    </DataTable>

    <section
      v-if="membership !== undefined"
      class="card"
      aria-labelledby="membership-start-heading"
    >
      <h2 id="membership-start-heading">
        Membership number starting value
      </h2>
      <div class="start">
        <p>
          <strong>{{ startingValueText }}</strong>
        </p>
        <StatusPill
          :status="membership.isLocked ? 'Locked' : 'Open'"
          :tone="membership.isLocked ? 'warning' : 'success'"
        />
      </div>
      <p class="hint">
        The tenant supplies the starting value at go-live. It can never be lowered, and once a membership number has been issued it is locked.
        Numbers are never reused, reissued or lowered, and a cancelled creation leaves a gap. The policy ID is always six digits with no prefix.
        <RouterLink
          v-if="!membership.isLocked"
          :to="`/admin/numbering/${membership.id}`"
        >
          {{ membership.startingValue === null ? 'Set the starting value' : 'Change the starting value' }}
        </RouterLink>
      </p>
    </section>

    <ChangeHistory
      :path="HISTORY_PATHS.numberingRules"
      subject="the numbering rules"
      :record-label="ruleLabel"
    />
  </div>
</template>

<style scoped>
.hint {
  margin: 0;
  color: var(--text-secondary);
}

h2 {
  margin: 0;
  font-size: 1.0625rem;
}

.start {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.start p {
  margin: 0;
}
</style>
