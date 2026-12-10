<script setup lang="ts">
import { ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { asApiError } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import {
  listBrokerConsent,
  removeBrokerRelationshipInformation,
  REQUEST_REFERENCE_MAX_LENGTH,
  type BrokerConsentItem,
  type BrokerRelationshipRemoval,
} from './brokersApi'

/**
 * The Consent and POPIA tab of the broker profile (E09-R09, E09-R10, `relationship.remove_on_request`): the consent the broker
 * gave at membership onboarding, with its withdrawal when there is one, and the removal of the broker's relationship
 * information on request, confirmed with the reference of the broker's request. The POPIA Compliant tick box is on the
 * Broker Details tab (W082).
 */
const props = defineProps<{ brokerId: string }>()

const list = useKeysetList<BrokerConsentItem>((cursor, signal) => listBrokerConsent(props.brokerId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'consentType', label: 'Consent' },
  { key: 'givenAt', label: 'Given' },
  { key: 'state', label: 'State' },
  { key: 'withdrawn', label: 'Withdrawn' },
]

const confirming = ref(false)
const busy = ref(false)
const dialogError = ref<string | undefined>(undefined)
const notice = ref<string | null>(null)

function consentLabel(type: string): string {
  return type === 'RelationshipInformation' ? 'Relationship information' : type
}

function openDialog(): void {
  dialogError.value = undefined
  notice.value = null
  confirming.value = true
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`
}

/** What the removal cleared, in words, for the notice. */
function summary(removed: BrokerRelationshipRemoval): string {
  if (removed.alreadyRemoved) {
    return `Nothing was left to remove for request ${removed.requestReference}; nothing was changed.`
  }
  const parts = [
    removed.additionalDetailsCleared ? 'the additional details' : null,
    removed.childrenRemoved > 0 ? plural(removed.childrenRemoved, 'child', 'children') : null,
    removed.personalAssistantsRemoved > 0 ? plural(removed.personalAssistantsRemoved, 'personal assistant', 'personal assistants') : null,
    removed.productSplitsRemoved > 0 ? plural(removed.productSplitsRemoved, 'product split', 'product splits') : null,
    removed.meetingNotesCleared > 0 ? plural(removed.meetingNotesCleared, 'meeting note', 'meeting notes') : null,
    removed.trainingNotesCleared > 0 ? plural(removed.trainingNotesCleared, 'training note', 'training notes') : null,
    removed.consentsWithdrawn > 0 ? 'consent withdrawn' : null,
    removed.popiaComplianceCleared ? 'POPIA Compliant cleared' : null,
  ].filter((part): part is string => part !== null)
  return `The relationship information was removed for request ${removed.requestReference}: ${parts.join(', ')}.`
}

async function remove(reference: string | undefined): Promise<void> {
  if (reference === undefined) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    const removed = await removeBrokerRelationshipInformation(props.brokerId, reference)
    confirming.value = false
    notice.value = summary(removed)
    await list.reload()
  } catch (caught) {
    const error = asApiError(caught)
    dialogError.value = error.fieldErrors.requestReference?.[0] ?? error.title
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="broker-consent-title">
    <div class="tab-header">
      <h2
        id="broker-consent-title"
        class="panel-title"
      >
        Consent and POPIA
      </h2>
      <button
        type="button"
        class="button button--danger"
        :disabled="busy"
        @click="openDialog"
      >
        Remove on request
      </button>
    </div>
    <ToastMessage
      v-if="notice !== null"
      tone="success"
      @dismiss="notice = null"
    >
      {{ notice }}
    </ToastMessage>
    <DataTable
      label="Consents of the broker"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: BrokerConsentItem) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No consent is recorded for this broker."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-consentType="{ row }">
        {{ consentLabel(row.consentType) }}
      </template>
      <template #cell-givenAt="{ row }">
        {{ formatDateTime(row.givenAt) }}
      </template>
      <template #cell-state="{ row }">
        <StatusPill
          :status="row.withdrawnAt === null ? 'Given' : 'Withdrawn'"
          :tone="row.withdrawnAt === null ? 'success' : 'danger'"
        />
      </template>
      <template #cell-withdrawn="{ row }">
        {{ row.withdrawnAt === null ? '–' : `${formatDateTime(row.withdrawnAt)}${row.withdrawnByName === null ? '' : ` by ${row.withdrawnByName}`}` }}
      </template>
    </DataTable>
  </section>
  <ConfirmDialog
    v-if="confirming"
    title="Remove the relationship information?"
    message="This permanently clears the broker's additional details, children, personal assistants, product splits, meeting notes and training notes, withdraws the broker's consent and clears POPIA Compliant. Contact details, the membership number and contracts are kept. It cannot be undone."
    confirm-label="Remove"
    danger
    require-reason
    reason-label="Reference of the broker's request"
    :reason-max-length="REQUEST_REFERENCE_MAX_LENGTH"
    :busy="busy"
    :error-message="dialogError"
    @confirm="remove"
    @cancel="confirming = false"
  />
</template>

<style scoped>
.tab-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 0.75rem;
}

.panel-title {
  margin: 0;
  font-size: 1.125rem;
}
</style>
