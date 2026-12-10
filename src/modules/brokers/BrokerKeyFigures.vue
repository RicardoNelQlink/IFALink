<script setup lang="ts">
import { computed } from 'vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { formatAuditTime, formatDay } from '../admin/format'
import { formatRand } from '../policies/policiesApi'
import BrokerFigureTile from './BrokerFigureTile.vue'
import {
  getBrokerActivePolicies,
  getBrokerCommissionSummary,
  getBrokerDetails,
  listBrokerRecentActivity,
  type BrokerHistoryEntry,
} from './brokersApi'

/**
 * The figures and the Recent activity card of the broker profile hub (IFALink-k2b; BA rulings of 2 and 3 November 2026 on
 * IFALink-w7q and IFALink-k2a). Active policies: the broker's policies in force, from the API. Commission: the estimated IFAnet
 * revenue of the policies accepted since 1 March, shown only to a user holding `commission.calculate`, whose data it is. FAIS and
 * Debarment: "Not recorded" until the system holds fields for them; the FAIS tile meanwhile gives the FSP number and the date the
 * broker was accepted. Recent activity: the last five History events, of the areas the user may read, with a link to the History
 * tab. Each figure reads and fails on its own, so one that cannot be read does not hide the rest.
 */
const props = defineProps<{ brokerId: string }>()
const emit = defineEmits<{ openHistory: [] }>()

const session = useSessionStore()
const canCalculate = computed(() => session.hasAnyPermission('commission.calculate'))

const active = useApiQuery((signal) => getBrokerActivePolicies(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId] })
const commission = useApiQuery((signal) => (canCalculate.value ? getBrokerCommissionSummary(props.brokerId, signal) : Promise.resolve(null)), { refusal: 'inline', watch: [() => props.brokerId] })
const details = useApiQuery((signal) => getBrokerDetails(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId] })
const recent = useApiQuery(async (signal) => (await listBrokerRecentActivity(props.brokerId, signal)).items, {
  refusal: 'inline',
  watch: [() => props.brokerId],
  isEmpty: (items) => items.length === 0,
})

const NOT_RECORDED = 'Not recorded'

const faisNote = computed(() => {
  const value = details.data.value
  if (value === null) {
    return ''
  }
  const fsp = value.fspNumber === null || value.fspNumber === '' ? 'No FSP number recorded' : `FSP number ${value.fspNumber}`
  return value.dateAccepted === null ? fsp : `${fsp}, accepted ${formatDay(value.dateAccepted)}`
})

function heading(entry: BrokerHistoryEntry): string {
  return entry.recordLabel === null ? entry.area : `${entry.area}: ${entry.recordLabel}`
}

function actor(entry: BrokerHistoryEntry): string {
  if (entry.actorName !== null) {
    return entry.actorName
  }
  if (entry.isCrossTenant) {
    return 'Platform support'
  }
  return entry.actorUserId === null ? 'System' : 'Another user'
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="broker-figures-title"
  >
    <h2
      id="broker-figures-title"
      class="sr-only"
    >
      Key figures and recent activity
    </h2>
    <ul
      class="figures"
      aria-label="Key figures"
    >
      <BrokerFigureTile
        label="Active policies"
        :state="active.state.value"
        :error-message="active.error.value?.title"
        :error-status="active.error.value?.status"
        @retry="active.reload"
      >
        <template #value>
          {{ active.data.value?.activePolicies ?? 0 }}
        </template>
        <template #note>
          Policies in force
        </template>
      </BrokerFigureTile>
      <BrokerFigureTile
        v-if="canCalculate"
        label="Commission year to date"
        :state="commission.state.value === 'empty' ? 'data' : commission.state.value"
        :error-message="commission.error.value?.title"
        :error-status="commission.error.value?.status"
        @retry="commission.reload"
      >
        <template #value>
          {{ commission.data.value === null ? '–' : formatRand(commission.data.value.estimatedIfanetRevenue) }}
        </template>
        <template #note>
          <template v-if="commission.data.value !== null">
            Estimated IFAnet revenue, policies accepted since {{ formatDay(commission.data.value.since) }}
          </template>
        </template>
      </BrokerFigureTile>
      <BrokerFigureTile
        label="FAIS"
        :state="details.state.value === 'empty' ? 'data' : details.state.value"
        :error-message="details.error.value?.title"
        :error-status="details.error.value?.status"
        @retry="details.reload"
      >
        <template #value>
          {{ NOT_RECORDED }}
        </template>
        <template #note>
          {{ faisNote }}
        </template>
      </BrokerFigureTile>
      <BrokerFigureTile
        label="Debarment"
        state="data"
      >
        <template #value>
          {{ NOT_RECORDED }}
        </template>
        <template #note>
          Register checks are not made here
        </template>
      </BrokerFigureTile>
    </ul>

    <section
      class="card"
      aria-labelledby="broker-activity-title"
    >
      <h2 id="broker-activity-title">
        Recent activity
      </h2>
      <ViewState
        :state="recent.state.value"
        :error-message="recent.error.value?.title"
        :error-status="recent.error.value?.status"
        :correlation-id="recent.error.value?.correlationId ?? undefined"
        empty-message="Nothing has been recorded for this broker yet."
        @retry="recent.reload"
      >
        <ol class="activity">
          <li
            v-for="entry in recent.data.value ?? []"
            :key="entry.id"
          >
            <strong>{{ heading(entry) }}</strong>
            <span>{{ entry.actionLabel }} by {{ actor(entry) }}</span>
            <time :datetime="entry.occurredAt">{{ formatAuditTime(entry.occurredAt) }}</time>
          </li>
        </ol>
        <button
          type="button"
          class="button"
          @click="emit('openHistory')"
        >
          View all history
        </button>
      </ViewState>
    </section>
  </section>
</template>

<style scoped>
.figures {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.activity {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  padding: 0;
  list-style: none;
}

.activity li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
}

.activity time {
  color: var(--text-secondary);
}
</style>
