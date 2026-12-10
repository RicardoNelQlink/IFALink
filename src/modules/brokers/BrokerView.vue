<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import CaseDocumentsPanel from '../documents/CaseDocumentsPanel.vue'
import BrokerAdditionalDetailsTab from './BrokerAdditionalDetailsTab.vue'
import BrokerCasesTab from './BrokerCasesTab.vue'
import BrokerConsentTab from './BrokerConsentTab.vue'
import BrokerContractsTab from './BrokerContractsTab.vue'
import BrokerDetailsTab from './BrokerDetailsTab.vue'
import BrokerKeyFigures from './BrokerKeyFigures.vue'
import BrokerHistoryTab from './BrokerHistoryTab.vue'
import BrokerMeetingNotesTab from './BrokerMeetingNotesTab.vue'
import BrokerPoliciesTab from './BrokerPoliciesTab.vue'
import BrokerTrainingTab from './BrokerTrainingTab.vue'
import { getBrokerProfile, type BrokerDetails } from './brokersApi'
import { contractSummaryText } from './contracts'

/**
 * The broker profile hub (`content.view`, scoped; E09-R01): a header with the name, membership number, brokerage, branch,
 * Broker Consultant, Marketing Assistant, active status and contract summary, and the tabs Broker Details (the first, so the
 * default; W082), Additional
 * Details, Contracts, Meeting Notes, Training, Linked cases, Policies, Documents, Consent and POPIA and History. The active
 * tab is in the route query so that a reload or a link opens the same one. A tab backed by an endpoint reads its data the
 * first time it is opened and has its own loading, error, empty and data states; the tabs whose screens arrive with later
 * work say so. Additional Details, Meeting Notes and Training show only to a user holding `relationship.manage`, Contracts
 * only to one holding `contract.manage`, and Consent and POPIA only to one holding `relationship.remove_on_request` (E09
 * section 7). History shows the changes of every area the user may read, each area under its tab's permission (IFALink-x1b). A
 * broker outside the user's scope is not found (E09-AC06). Below the header are the figures (Active policies, Commission year
 * to date for a holder of `commission.calculate`, FAIS, Debarment) and the Recent activity card (IFALink-k2b).
 */
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const brokerId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getBrokerProfile(brokerId.value, signal), { watch: [brokerId] })
const profile = computed(() => query.data.value)
const notFound = computed(() => query.error.value?.status === 404)

interface Tab {
  key: string
  label: string
  /** True when the screen of the tab arrives with later work. */
  later?: boolean
  permission?: string
}

const DETAILS_TAB: Tab = { key: 'details', label: 'Broker Details' }

const ALL_TABS: readonly Tab[] = [
  DETAILS_TAB,
  { key: 'additional', label: 'Additional Details', permission: 'relationship.manage' },
  { key: 'contracts', label: 'Contracts', permission: 'contract.manage' },
  { key: 'meeting-notes', label: 'Meeting Notes', permission: 'relationship.manage' },
  { key: 'training', label: 'Training', permission: 'relationship.manage' },
  { key: 'cases', label: 'Linked cases' },
  { key: 'policies', label: 'Policies' },
  { key: 'documents', label: 'Documents' },
  { key: 'consent', label: 'Consent and POPIA', permission: 'relationship.remove_on_request' },
  { key: 'history', label: 'History' },
]

const tabs = computed(() => ALL_TABS.filter((tab) => tab.permission === undefined || session.hasAnyPermission(tab.permission)))

const activeTab = computed<Tab>(() => {
  const raw = route.query['tab']
  const value = Array.isArray(raw) ? raw[0] : raw
  return tabs.value.find((tab) => tab.key === value) ?? tabs.value[0] ?? DETAILS_TAB
})

function selectTab(key: string): void {
  void router.replace({ query: { ...route.query, tab: key } })
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const last = tabs.value.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : index + step
  const target = tabs.value[Math.min(Math.max(next, 0), last)]
  if (target === undefined || (step === 0 && event.key !== 'Home' && event.key !== 'End')) {
    return
  }
  event.preventDefault()
  selectTab(target.key)
  void nextTick(() => document.getElementById(`broker-tab-${target.key}`)?.focus())
}

function dash(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? '–' : value
}

interface Field {
  label: string
  value: string
}

const header = computed<Field[]>(() => {
  const value = profile.value
  if (value === null) {
    return []
  }
  const fields: Field[] = [
    { label: 'Brokerage', value: value.brokerage.name },
    { label: 'Branch', value: value.branch.name },
  ]
  if (value.originalBranch !== null) {
    fields.push({ label: 'Original branch', value: value.originalBranch.name })
  }
  fields.push(
    { label: 'Broker Consultant', value: dash(value.brokerConsultant?.name) },
    { label: 'Marketing Assistant', value: dash(value.marketingAssistant?.name) },
    { label: 'Contract summary', value: contractSummaryText(value.contractSummary) },
  )
  return fields
})

/** A save on the Broker Details tab updates the header's copy of what it changed, without reading the hub again. */
function detailsSaved(saved: BrokerDetails): void {
  const current = query.data.value
  if (current === null) {
    return
  }
  query.data.value = {
    ...current,
    firstNames: saved.firstNames,
    surname: saved.surname,
    knownAs: saved.knownAs,
    brokerage: saved.brokerage,
    brokerConsultant: saved.brokerConsultant,
    marketingAssistant: saved.marketingAssistant,
    classification: saved.classification?.name ?? null,
    status: saved.status?.name ?? null,
    isActive: saved.isActive,
    email: saved.email,
    cellPhone: saved.cellPhone,
    telephone: saved.telephone,
  }
}

const title = computed(() => profile.value?.displayName ?? 'Broker')

function unnamed(): string {
  return 'Another user'
}
</script>

<template>
  <PageHeader
    :title="title"
    :breadcrumb="profile === null ? [{ label: 'Brokers', to: '/brokers' }] : [{ label: 'Brokers', to: '/brokers' }, { label: profile.displayName }]"
    show-back
    back-fallback="/brokers"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Broker not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Broker not found"
      :placeholder="{ shape: 'record', sections: 2, fields: 6 }"
      @retry="query.reload"
    >
      <div
        v-if="profile !== null"
        class="stack"
      >
        <section
          class="card"
          aria-labelledby="broker-header-title"
        >
          <h2
            id="broker-header-title"
            class="sr-only"
          >
            Broker summary
          </h2>
          <p class="summary">
            <strong class="summary__name">{{ profile.displayName }}</strong>
            <StatusPill
              :status="profile.isActive ? 'Active' : 'Inactive'"
              :label="profile.status ?? (profile.isActive ? 'Active' : 'Inactive')"
            />
            <StatusPill
              v-if="profile.membershipNumber !== null"
              status="Membership"
              :label="profile.membershipNumber"
              tone="info"
            />
          </p>
          <dl class="fields fields--header">
            <div
              v-for="field in header"
              :key="field.label"
            >
              <dt>{{ field.label }}</dt>
              <dd>{{ field.value }}</dd>
            </div>
          </dl>
        </section>

        <BrokerKeyFigures
          :broker-id="brokerId"
          @open-history="selectTab('history')"
        />

        <div
          role="tablist"
          aria-label="Broker sections"
          class="tabs"
        >
          <button
            v-for="(tab, index) in tabs"
            :id="`broker-tab-${tab.key}`"
            :key="tab.key"
            type="button"
            role="tab"
            class="tabs__tab"
            :aria-selected="activeTab.key === tab.key"
            :aria-controls="`broker-panel-${tab.key}`"
            :tabindex="activeTab.key === tab.key ? 0 : -1"
            @click="selectTab(tab.key)"
            @keydown="onTabKeydown($event, index)"
          >
            {{ tab.label }}
          </button>
        </div>
        <div
          :id="`broker-panel-${activeTab.key}`"
          role="tabpanel"
          :aria-labelledby="`broker-tab-${activeTab.key}`"
          class="panel"
        >
          <BrokerDetailsTab
            v-if="activeTab.key === 'details'"
            :broker-id="profile.id"
            @saved="detailsSaved"
          />
          <section
            v-else-if="activeTab.later === true"
            class="card"
            :aria-labelledby="`broker-later-${activeTab.key}`"
          >
            <h2 :id="`broker-later-${activeTab.key}`">
              {{ activeTab.label }}
            </h2>
            <p class="empty">
              Not available yet. {{ activeTab.label }} will appear here in a later release.
            </p>
          </section>
          <BrokerAdditionalDetailsTab
            v-else-if="activeTab.key === 'additional'"
            :broker-id="profile.id"
          />
          <BrokerContractsTab
            v-else-if="activeTab.key === 'contracts'"
            :broker-id="profile.id"
            :membership-number="profile.membershipNumber"
          />
          <BrokerMeetingNotesTab
            v-else-if="activeTab.key === 'meeting-notes'"
            :broker-id="profile.id"
          />
          <BrokerTrainingTab
            v-else-if="activeTab.key === 'training'"
            :broker-id="profile.id"
          />
          <BrokerCasesTab
            v-else-if="activeTab.key === 'cases'"
            :broker-id="profile.id"
          />
          <BrokerPoliciesTab
            v-else-if="activeTab.key === 'policies'"
            :broker-id="profile.id"
          />
          <CaseDocumentsPanel
            v-else-if="activeTab.key === 'documents'"
            :broker-id="profile.id"
            :user-name="unnamed"
          />
          <BrokerConsentTab
            v-else-if="activeTab.key === 'consent'"
            :broker-id="profile.id"
          />
          <BrokerHistoryTab
            v-else
            :broker-id="profile.id"
          />
        </div>
      </div>
    </ViewState>
  </div>
</template>

<style scoped>
.summary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  margin: 0 0 1rem;
}

.summary__name {
  font-size: 1.125rem;
}

.empty {
  margin: 0;
  color: var(--text-secondary);
}

.fields {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  margin: 0;
}

.fields--header {
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
}

.fields dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.fields dd {
  margin: 0;
  overflow-wrap: anywhere;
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
