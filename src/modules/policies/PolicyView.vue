<script setup lang="ts">
import { percentFromFraction } from '../../format/percent'
import { computed, nextTick, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useNoticeStore } from '../../stores/notices'
import { useSessionStore } from '../../stores/session'
import { formatDateTime, formatDay } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { ntuReasonLabel } from '../cases/caseDetailApi'
import CaseHistoryPanel from '../cases/CaseHistoryPanel.vue'
import CaseDocumentsPanel from '../documents/CaseDocumentsPanel.vue'
import PolicyCasesTab from './PolicyCasesTab.vue'
import PolicyCommentsTab from './PolicyCommentsTab.vue'
import PolicyIncreasesTab from './PolicyIncreasesTab.vue'
import PolicyPaymentsTab from './PolicyPaymentsTab.vue'
import PolicyTasksTab from './PolicyTasksTab.vue'
import { clientName, creationOriginLabel, formatRand, getPolicy, listPolicyHistory, policyStatusLabel } from './policiesApi'
import { captureFieldLabel, captureFieldValue } from './policyForm'

/**
 * One policy (`content.view`, scoped; E03-R11): the header, and the tabs Overview, Cases, Tasks, Documents,
 * Comments, Increase history (E03-R12), Payments and Audit trail, the active tab in the route query so that a reload or a
 * link opens the same one. Each tab reads its data the first time it is opened and has its own loading, error, empty and
 * data states. A user holding
 * `policy.update` opens the policy edit from here, one holding `payment.update` adds a payment update (E03-R14), and one holding `commission.calculate` opens the Commissions Calculator (E16-R14). The policy ID is shown as six digits (E03-R02); the provider's
 * capture sections (E03-R19), such as "Sanlam and FMI", are shown under their headings.
 */
const route = useRoute()
const router = useRouter()

const policyId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getPolicy(policyId.value, signal), { watch: [policyId] })
const record = computed(() => query.data.value)
const notFound = computed(() => query.error.value?.status === 404)

const session = useSessionStore()
const notices = useNoticeStore()
onBeforeUnmount(() => { notices.clear() })
const canEdit = computed(() => record.value !== null && session.hasAnyPermission('policy.update'))
const canAddPayment = computed(() => record.value !== null && session.hasAnyPermission('payment.update'))
const canCalculate = computed(() => record.value !== null && session.hasAnyPermission('commission.calculate'))

const lookups = useLookupOptions(() => ['providers', 'products', 'brokers', 'brokerages', 'branches', 'staff:BrokerConsultant', 'staff:MarketingAssistant'])

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'cases', label: 'Cases' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'documents', label: 'Documents' },
  { key: 'comments', label: 'Comments' },
  { key: 'increases', label: 'Increase history' },
  { key: 'payments', label: 'Payments' },
  { key: 'history', label: 'Audit trail' },
] as const
type TabKey = (typeof TABS)[number]['key']

const activeTab = computed<TabKey>(() => {
  const raw = route.query['tab']
  const value = Array.isArray(raw) ? raw[0] : raw
  return TABS.find((tab) => tab.key === value)?.key ?? 'overview'
})

function selectTab(key: TabKey): void {
  void router.replace({ query: { ...route.query, tab: key } })
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const last = TABS.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : index + step
  const target = TABS[Math.min(Math.max(next, 0), last)]
  if (target === undefined || (step === 0 && event.key !== 'Home' && event.key !== 'End')) {
    return
  }
  event.preventDefault()
  selectTab(target.key)
  void nextTick(() => document.getElementById(`policy-tab-${target.key}`)?.focus())
}

function dash(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === '' ? '–' : String(value)
}

function day(value: string | null): string {
  return value === null ? '–' : formatDay(value)
}

function yesNo(value: boolean | null): string {
  return value === null ? '–' : value ? 'Yes' : 'No'
}

function name(list: string, id: string | null): string {
  return lookups.nameOf(list, id) ?? '–'
}

const STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  Accepted: 'success',
  Lapse: 'danger',
  NotTakenUp: 'danger',
  Outstanding: 'warning',
  OutstandingFinalOffer: 'warning',
  OutstandingParked: 'warning',
  FinalOffer: 'info',
  Upgrade: 'info',
  Cancelled: 'danger',
}

const client = computed(() =>
  record.value === null
    ? '–'
    : clientName({ initials: record.value.policyOwnerInitials, surname: record.value.policyOwnerSurname }, { initials: record.value.lifeAssuredInitials, surname: record.value.lifeAssuredSurname }),
)

const title = computed(() => (record.value === null ? 'Policy' : `Policy ${record.value.policyIdDisplay}`))

interface Field {
  label: string
  value: string
  /** Where the value links to, when it names a record the user may open (IFALink-w7r). */
  to?: RouteLocationRaw
}

/** The broker's name, linked to the broker profile for a user who may open it; the policy carries the broker's id. */
function brokerField(id: string | null): Field {
  const field: Field = { label: 'Broker', value: name('brokers', id) }
  if (id !== null && session.hasAnyPermission('content.view')) {
    field.to = { name: 'broker', params: { id } }
  }
  return field
}

const header = computed<Field[]>(() => {
  const value = record.value
  if (value === null) {
    return []
  }
  return [
    { label: 'Policy number', value: value.policyNumber ?? 'Not yet issued' },
    { label: 'Provider', value: name('providers', value.productProviderId) },
    { label: 'Product', value: name('products', value.productId) },
    { label: 'Client', value: client.value },
    brokerField(value.brokerId),
    { label: 'Broker Consultant', value: name('staff:BrokerConsultant', value.brokerConsultantStaffId) },
    { label: 'Marketing Assistant', value: name('staff:MarketingAssistant', value.marketingAssistantStaffId) },
    { label: 'Monthly premium', value: formatRand(value.monthlyPremium) },
    { label: 'Date submitted', value: day(value.dateSubmitted) },
    { label: 'Date accepted', value: day(value.dateAccepted) },
    { label: 'Commencement', value: day(value.dateOfCommencement) },
  ]
})

const overview = computed<Field[]>(() => {
  const v = record.value
  if (v === null) {
    return []
  }
  const ntu = v.ntuReasonCategory === null ? '–' : v.ntuReasonText === null ? ntuReasonLabel(v.ntuReasonCategory) : `${ntuReasonLabel(v.ntuReasonCategory)}: ${v.ntuReasonText}`
  return [
    { label: 'Policy ID', value: v.policyIdDisplay },
    { label: 'Policy number', value: v.policyNumber ?? 'Not yet issued' },
    { label: 'Legacy reference', value: dash(v.legacyReference) },
    { label: 'Status', value: policyStatusLabel(v.status) },
    { label: 'Not Taken Up reason', value: ntu },
    { label: 'Created from', value: creationOriginLabel(v.creationOrigin) },
    { label: 'Group scheme', value: dash(v.groupSchemeName) },
    { label: 'Policy owner', value: dash([v.policyOwnerInitials, v.policyOwnerSurname].filter((part) => part !== null && part !== '').join(' ')) },
    { label: 'Trust or company owned', value: yesNo(v.isTrustOrCompanyOwned) },
    { label: 'Life assured', value: dash([v.lifeAssuredInitials, v.lifeAssuredSurname].filter((part) => part !== null && part !== '').join(' ')) },
    { label: 'Life assured date of birth', value: day(v.lifeAssuredDateOfBirth) },
    { label: 'Branch', value: name('branches', v.branchId) },
    { label: 'Brokerage', value: name('brokerages', v.brokerageId) },
    brokerField(v.brokerId),
    { label: 'Broker Consultant', value: name('staff:BrokerConsultant', v.brokerConsultantStaffId) },
    { label: 'Marketing Assistant', value: name('staff:MarketingAssistant', v.marketingAssistantStaffId) },
    { label: 'Provider', value: name('providers', v.productProviderId) },
    { label: 'Product', value: name('products', v.productId) },
    { label: 'Submitted', value: v.isSubmitted ? 'Yes' : 'No' },
    { label: 'Date submitted', value: day(v.dateSubmitted) },
    { label: 'Date accepted', value: day(v.dateAccepted) },
    { label: 'Date of commencement', value: day(v.dateOfCommencement) },
    { label: 'Policy term (years)', value: dash(v.policyTermYears) },
    { label: 'Policy term as captured before', value: dash(v.policyTermLegacy) },
    { label: 'Term needs correction', value: v.termNeedsCorrection ? 'Yes' : 'No' },
    { label: 'Monthly premium', value: formatRand(v.monthlyPremium) },
    { label: 'Annual premium', value: formatRand(v.annualPremium) },
    { label: 'Single investment / lump sum', value: formatRand(v.singleInvestmentAmount) },
    { label: 'Sum assured', value: formatRand(v.sumAssured) },
    { label: 'Commission taken by broker', value: percentFromFraction(v.commissionPctTakenByBroker) ?? '–' },
    { label: 'Commission subtype, Sanlam AD', value: dash(v.commissionSubtypeSanlamAd) },
    { label: 'Commission subtype, Sanlam AH', value: dash(v.commissionSubtypeSanlamAh) },
    { label: 'Commission subtype, Cadiz AH', value: dash(v.commissionSubtypeCadizAh) },
    { label: 'Application route', value: dash(v.applicationRoute) },
    { label: 'Entry type', value: dash(v.entryType) },
    { label: 'Outstanding requirements', value: dash(v.outstandingRequirements) },
    { label: 'Other', value: dash(v.other) },
    { label: 'Comments', value: dash(v.comments) },
    { label: 'Created', value: formatDateTime(v.createdAt) },
    { label: 'Last updated', value: formatDateTime(v.lastUpdatedAt) },
  ]
})

/** The provider's capture sections (E03-R19), each heading with its fields' values; none for a provider without any. */
const sections = computed<{ heading: string; fields: Field[] }[]>(() => {
  const v = record.value
  if (v === null) {
    return []
  }
  const result: { heading: string; fields: Field[] }[] = []
  for (const field of v.captureFields) {
    let section = result.find((item) => item.heading === field.sectionCode)
    if (section === undefined) {
      section = { heading: field.sectionCode, fields: [] }
      result.push(section)
    }
    section.fields.push({ label: captureFieldLabel(field.fieldName), value: captureFieldValue(v, field.fieldName) })
  }
  return result
})

function loadHistory(cursor: string | null, signal: AbortSignal) {
  return listPolicyHistory(policyId.value, cursor, signal)
}

function unnamed(): string {
  return 'Another user'
}
</script>

<template>
  <PageHeader
    :title="title"
    :breadcrumb="record === null ? [{ label: 'Policies', to: '/policies' }] : [{ label: 'Policies', to: '/policies' }, { label: record.policyIdDisplay }]"
    show-back
    back-fallback="/policies"
  >
    <template #actions>
      <RouterLink
        v-if="canCalculate && record !== null"
        class="button"
        :to="{ name: 'policy-commission-calculator', params: { id: record.id } }"
      >
        Commissions calculator
      </RouterLink>
      <RouterLink
        v-if="canAddPayment && record !== null"
        class="button"
        :to="{ name: 'policy-payment-new', params: { id: record.id } }"
      >
        Add payment update
      </RouterLink>
      <RouterLink
        v-if="canEdit && record !== null"
        class="button"
        :to="{ name: 'policy-edit', params: { id: record.id } }"
      >
        Edit policy
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Policy not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Policy not found"
      :placeholder="{ shape: 'record', sections: 2, fields: 6 }"
      @retry="query.reload"
    >
      <div
        v-if="record !== null"
        class="stack"
      >
        <ToastMessage
          v-if="notices.notice !== null"
          :tone="notices.notice.tone"
          @dismiss="notices.clear()"
        >
          {{ notices.notice.text }}
        </ToastMessage>
        <section
          class="card"
          aria-labelledby="policy-header-title"
        >
          <h2
            id="policy-header-title"
            class="sr-only"
          >
            Policy summary
          </h2>
          <p class="summary">
            <StatusPill
              :status="record.status ?? ''"
              :label="policyStatusLabel(record.status)"
              :tone="record.status === null ? 'neutral' : (STATUS_TONES[record.status] ?? 'neutral')"
            />
          </p>
          <dl class="fields fields--header">
            <div
              v-for="field in header"
              :key="field.label"
            >
              <dt>{{ field.label }}</dt>
              <dd>
                <RouterLink
                  v-if="field.to !== undefined"
                  :to="field.to"
                >
                  {{ field.value }}
                </RouterLink>
                <template v-else>
                  {{ field.value }}
                </template>
              </dd>
            </div>
          </dl>
        </section>

        <div
          role="tablist"
          aria-label="Policy sections"
          class="tabs"
        >
          <button
            v-for="(tab, index) in TABS"
            :id="`policy-tab-${tab.key}`"
            :key="tab.key"
            type="button"
            role="tab"
            class="tabs__tab"
            :aria-selected="activeTab === tab.key"
            :aria-controls="`policy-panel-${tab.key}`"
            :tabindex="activeTab === tab.key ? 0 : -1"
            @click="selectTab(tab.key)"
            @keydown="onTabKeydown($event, index)"
          >
            {{ tab.label }}
          </button>
        </div>
        <div
          :id="`policy-panel-${activeTab}`"
          role="tabpanel"
          :aria-labelledby="`policy-tab-${activeTab}`"
          class="panel"
        >
          <section
            v-if="activeTab === 'overview'"
            class="card"
            aria-labelledby="policy-overview-title"
          >
            <h2 id="policy-overview-title">
              Overview
            </h2>
            <dl class="fields">
              <div
                v-for="field in overview"
                :key="field.label"
              >
                <dt>{{ field.label }}</dt>
                <dd>
                  <RouterLink
                    v-if="field.to !== undefined"
                    :to="field.to"
                  >
                    {{ field.value }}
                  </RouterLink>
                  <template v-else>
                    {{ field.value }}
                  </template>
                </dd>
              </div>
            </dl>
            <template
              v-for="section in sections"
              :key="section.heading"
            >
              <h3 class="section-heading">
                {{ section.heading }}
              </h3>
              <dl class="fields">
                <div
                  v-for="field in section.fields"
                  :key="field.label"
                >
                  <dt>{{ field.label }}</dt>
                  <dd>{{ field.value }}</dd>
                </div>
              </dl>
            </template>
          </section>
          <PolicyCasesTab
            v-else-if="activeTab === 'cases'"
            :policy-id="record.id"
          />
          <PolicyTasksTab
            v-else-if="activeTab === 'tasks'"
            :policy-id="record.id"
          />
          <CaseDocumentsPanel
            v-else-if="activeTab === 'documents'"
            :policy-id="record.id"
            :user-name="unnamed"
          />
          <PolicyCommentsTab
            v-else-if="activeTab === 'comments'"
            :policy-id="record.id"
          />
          <PolicyIncreasesTab
            v-else-if="activeTab === 'increases'"
            :policy-id="record.id"
          />
          <PolicyPaymentsTab
            v-else-if="activeTab === 'payments'"
            :policy-id="record.id"
          />
          <CaseHistoryPanel
            v-else
            :load="loadHistory"
            panel-title="Audit trail"
            empty-message="Nothing has been recorded for this policy yet."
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
  margin: 0;
}

.fields {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  margin: 0;
}

.section-heading {
  margin: 1.25rem 0 0.75rem;
  font-size: 1rem;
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
