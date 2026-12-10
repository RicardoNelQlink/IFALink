<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { asApiError } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { useSessionStore } from '../../stores/session'
import { formatDateTime } from '../admin/format'
import DocumentUploadDialog from './DocumentUploadDialog.vue'
import DocumentVersionsDialog from './DocumentVersionsDialog.vue'
import LegacyDocumentsPanel from './LegacyDocumentsPanel.vue'
import NewVersionDialog from './NewVersionDialog.vue'
import { formatSize, LEGAL_HOLD_REQUEST_REFERENCE_MAX_LENGTH, legalHoldFailure, listBrokerDocuments, listCaseDocuments, listPolicyDocuments, openFailure, placeLegalHold, readDocumentContent, releaseLegalHold, scanLabel, type DocumentView, type LegalHoldSubject } from './documentsApi'
import { useScanWatch } from './useScanWatch'
import { openInNewTab } from './openFile'

/**
 * The Documents tab of a case (E10-R03 to R06): the case's documents and its tasks', newest first, with Upload
 * document and New version (not on originals) under `document.upload` and Open for a document whose malware scan is clean. The read link the API
 * returns is used once, in a new window, and never kept. Under `document.legalhold.manage` (E10-R11) a document, or on a case's
 * list the whole case, is placed on legal hold with a reason, or released; the API refuses a hold already placed or one
 * that is not there. A Super User holds that permission only while the tenant they view is Suspended, and gives the
 * reference to the authorised request when placing (with the reason) and when releasing (ADR-0037 as amended on 18 November 2026). Below the documents, the record's legacy document references from the client's document index, read-only.
 */
const props = defineProps<{
  /** The case whose documents are listed; omit when `policyId` is given. */
  caseId?: string
  /** The policy whose documents (its own and its cases') are listed, read-only: the policy view's Documents tab (E03-R11). */
  policyId?: string
  /** Names an uploader the API gave no name for. */
  userName: (id: string | null) => string
  /** The broker whose documents (its linked cases' and its own) are listed, read-only: the broker profile's Documents tab (E09-R01). */
  brokerId?: string
  /** True for a Cancelled case, to which no document is added (E04-R17). */
  cancelled?: boolean
  /** True while the case itself is on legal hold (the case view's `onLegalHold`); decides whether Place or Release shows. */
  caseOnLegalHold?: boolean
}>()

/** `changed`: a document was added or a hold placed or released, so the tab's count and hold states are out of date. */
const emit = defineEmits<{
  changed: []
  /** The case's own hold is now placed (`true`) or released (`false`), so the case view's `onLegalHold` is out of date. */
  caseHoldChanged: [held: boolean]
}>()

const session = useSessionStore()
const forPolicy = computed(() => props.policyId !== undefined)
const forBroker = computed(() => props.brokerId !== undefined)
const list = useKeysetList<DocumentView>((cursor, signal) => {
  if (props.brokerId !== undefined) {
    return listBrokerDocuments(props.brokerId, cursor, signal)
  }
  return props.policyId === undefined ? listCaseDocuments(props.caseId ?? '', cursor, signal) : listPolicyDocuments(props.policyId, cursor, signal)
}, [], { refusal: 'inline' })

const canUpload = computed(() => !forPolicy.value && !forBroker.value && !props.cancelled && session.hasAnyPermission('document.upload'))
const subject = computed(() => (forBroker.value ? 'broker' : forPolicy.value ? 'policy' : 'case'))
/** The record whose legacy document references are listed below its documents (BA ruling 7 of 11 November 2026). */
const subjectId = computed(() => props.brokerId ?? props.policyId ?? props.caseId ?? '')
const canHold = computed(() => session.hasAnyPermission('document.legalhold.manage') && (session.crossTenant === null || session.crossTenant.tenantSuspended === true))
/** A Super User viewing a Suspended tenant: the hold needs the reference to the authorised request. */
const needsRequestReference = computed(() => session.crossTenant !== null)
const requestReference = ref('')

/** Whether the case itself is on hold: from the case view, then updated by the hold placed or released here. */
const caseHeld = ref(props.caseOnLegalHold)
watch(() => props.caseOnLegalHold, (value) => {
  caseHeld.value = value
})

const uploading = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)

// D5: the rows of documents still being scanned are kept up to date until the scan reports.
useScanWatch(list.items, (document) => {
  notice.value =
    document.scanStatus === 'Clean'
      ? { tone: 'success', text: `${document.fileName} is scanned and can be opened.` }
      : { tone: 'danger', text: `${document.fileName} was refused: the malware scan found a threat.` }
})

const versioning = ref<DocumentView | null>(null)
const viewingVersions = ref<DocumentView | null>(null)
const openingId = ref<string | null>(null)

function onUploaded(document: DocumentView): void {
  uploading.value = false
  notice.value = { tone: 'success', text: `${document.fileName} is uploaded and is being scanned.` }
  emit('changed')
  void list.reload()
}

function onVersionUploaded(document: DocumentView): void {
  versioning.value = null
  notice.value = { tone: 'success', text: `A new version of ${document.fileName} is uploaded and is being scanned.` }
  void list.reload()
}

function onVersionRefused(message: string): void {
  versioning.value = null
  notice.value = { tone: 'danger', text: message }
  void list.reload()
}

/** The legal hold being placed or released, with what it is on, for the confirmation dialog. */
const hold = ref<{ action: 'place' | 'release'; subject: LegalHoldSubject; id: string; name: string } | null>(null)
const holdBusy = ref(false)
const holdError = ref<string | undefined>(undefined)

function askHold(action: 'place' | 'release', subject: LegalHoldSubject, id: string, name: string): void {
  holdError.value = undefined
  requestReference.value = ''
  hold.value = { action, subject, id, name }
}

function setCaseHeld(held: boolean): void {
  caseHeld.value = held
  emit('caseHoldChanged', held)
}

async function confirmHold(reason: string | undefined): Promise<void> {
  const current = hold.value
  if (current === null) {
    return
  }
  holdBusy.value = true
  holdError.value = undefined
  try {
    if (current.action === 'place') {
      await placeLegalHold(current.subject, current.id, reason ?? '', needsRequestReference.value ? requestReference.value.trim() : undefined)
    } else {
      await releaseLegalHold(current.subject, current.id, needsRequestReference.value ? requestReference.value.trim() : undefined)
    }
    if (current.subject === 'case') {
      setCaseHeld(current.action === 'place')
    }
    hold.value = null
    notice.value = { tone: 'success', text: current.action === 'place' ? `${current.name} is on legal hold.` : `The legal hold on ${current.name} is released.` }
    void list.reload()
  } catch (caught) {
    const failure = asApiError(caught)
    // A refusal says what the state is: already held, or not held at all.
    if (current.subject === 'case' && (failure.code === 'legal-hold.already-held' || failure.code === 'legal-hold.not-held')) {
      setCaseHeld(failure.code === 'legal-hold.already-held')
    }
    holdError.value = legalHoldFailure(failure)
  } finally {
    holdBusy.value = false
  }
}

/** Why a document is held: its own hold, or only its case's or its policy's. */
function holdLabel(document: DocumentView): string {
  return document.legalHold ? 'Legal hold' : 'Legal hold (case or policy)'
}

async function open(document: DocumentView): Promise<void> {
  if (openingId.value !== null) {
    return
  }
  openingId.value = document.id
  notice.value = null
  try {
    await openInNewTab(() => readDocumentContent(document.id), document.fileName)
  } catch (caught) {
    notice.value = { tone: 'danger', text: openFailure(asApiError(caught)) }
    void list.reload()
  } finally {
    openingId.value = null
  }
}
</script>

<template>
  <section aria-labelledby="documents-title">
    <div class="panel-head">
      <h2
        id="documents-title"
        class="panel-title"
      >
        Documents
      </h2>
      <div class="panel-actions">
        <template v-if="canHold && caseId !== undefined">
          <button
            v-if="!caseHeld"
            type="button"
            class="button"
            @click="askHold('place', 'case', caseId, 'the case')"
          >
            Place case on legal hold
          </button>
          <button
            v-else
            type="button"
            class="button"
            @click="askHold('release', 'case', caseId, 'the case')"
          >
            Release case legal hold
          </button>
        </template>
        <template v-if="canHold && policyId !== undefined">
          <button
            type="button"
            class="button"
            @click="askHold('place', 'policy', policyId, 'the policy')"
          >
            Place policy on legal hold
          </button>
          <button
            type="button"
            class="button"
            @click="askHold('release', 'policy', policyId, 'the policy')"
          >
            Release policy legal hold
          </button>
        </template>
        <button
          v-if="canUpload"
          type="button"
          class="button button--primary"
          @click="uploading = true"
        >
          Upload document
        </button>
      </div>
    </div>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      :empty-message="forBroker ? 'There are no documents on this broker or its cases yet.' : forPolicy ? 'There are no documents on this policy or its cases yet.' : 'There are no documents on this case yet.'"
      @retry="list.reload"
    >
      <WideTableContainer :label="`Documents of the ${subject}`">
        <table class="document-table">
          <caption class="sr-only">
            {{ `Documents of the ${subject}` }}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Name
              </th>
              <th scope="col">
                Type
              </th>
              <th scope="col">
                Version
              </th>
              <th scope="col">
                Uploaded
              </th>
              <th scope="col">
                Status
              </th>
              <th scope="col">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="document in list.items.value"
              :key="document.id"
            >
              <th scope="row">
                {{ document.fileName }}
                <span
                  v-if="document.isOriginalImmutable"
                  class="document-table__note"
                >Original, cannot be changed</span>
                <span class="document-table__note">{{ formatSize(document.sizeBytes) }}</span>
                <span
                  v-if="document.description !== null && document.description !== ''"
                  class="document-table__note"
                >{{ document.description }}</span>
              </th>
              <td>{{ document.documentTypeName }}</td>
              <td>{{ document.currentVersion }}</td>
              <td>
                {{ document.uploadedByName ?? userName(document.uploadedByUserId) }}
                <time
                  class="document-table__note"
                  :datetime="document.uploadedAt"
                >{{ formatDateTime(document.uploadedAt) }}</time>
              </td>
              <td>
                <StatusPill
                  v-if="document.isOriginalImmutable"
                  status="Original"
                  tone="info"
                />
                <StatusPill
                  v-if="document.underLegalHold"
                  status="Legal hold"
                  :label="holdLabel(document)"
                  tone="warning"
                />
                <StatusPill
                  :status="document.scanStatus"
                  :label="scanLabel(document.scanStatus)"
                  :tone="document.scanStatus === 'Infected' ? 'danger' : document.scanStatus === 'Pending' ? 'info' : 'success'"
                />
              </td>
              <td>
                <div class="document-table__actions">
                  <button
                    v-if="document.scanStatus === 'Clean'"
                    type="button"
                    class="button"
                    :disabled="openingId !== null"
                    :aria-label="`Open ${document.fileName}`"
                    @click="open(document)"
                  >
                    Open
                  </button>
                  <span v-else-if="document.scanStatus === 'Pending'">Still being scanned</span>
                  <button
                    v-if="canUpload && !document.isOriginalImmutable"
                    type="button"
                    class="button"
                    :aria-label="`Upload new version of ${document.fileName}`"
                    @click="versioning = document"
                  >
                    New version
                  </button>
                  <button
                    type="button"
                    class="button"
                    :aria-label="`Versions of ${document.fileName}`"
                    @click="viewingVersions = document"
                  >
                    Versions
                  </button>
                  <template v-if="canHold">
                    <button
                      type="button"
                      class="button"
                      :aria-label="`Place legal hold on ${document.fileName}`"
                      @click="askHold('place', 'document', document.id, document.fileName)"
                    >
                      Legal hold
                    </button>
                    <button
                      type="button"
                      class="button"
                      :aria-label="`Release hold on ${document.fileName}`"
                      @click="askHold('release', 'document', document.id, document.fileName)"
                    >
                      Release hold
                    </button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
      <p class="document-table__footnote">
        Documents open in a new tab through a link that lasts five minutes. A file being scanned opens once the scan reports it clean.
      </p>
      <p
        v-if="list.moreError.value !== null"
        role="alert"
      >
        {{ list.moreError.value.title }}
      </p>
      <button
        v-if="list.hasMore.value"
        type="button"
        class="button"
        :disabled="list.loadingMore.value"
        @click="list.loadMore"
      >
        Load more
      </button>
    </ViewState>
    <LegacyDocumentsPanel
      :subject="subject"
      :subject-id="subjectId"
    />
    <DocumentUploadDialog
      v-if="uploading && caseId !== undefined"
      :case-id="caseId"
      @uploaded="onUploaded"
      @cancel="uploading = false"
    />
    <NewVersionDialog
      v-if="versioning !== null"
      :document="versioning"
      @uploaded="onVersionUploaded"
      @refused="onVersionRefused"
      @cancel="versioning = null"
    />
    <ConfirmDialog
      v-if="hold !== null && hold.action === 'place'"
      title="Place legal hold"
      :message="`Place ${hold.name} on legal hold? Automated deletion is suspended until the hold is released. The hold is recorded in the audit trail.`"
      confirm-label="Place legal hold"
      require-reason
      reason-label="Reason for the legal hold"
      :busy="holdBusy"
      :error-message="holdError"
      :confirm-disabled="needsRequestReference && requestReference.trim() === ''"
      @confirm="confirmHold"
      @cancel="hold = null"
    >
      <div
        v-if="needsRequestReference"
        class="hold-reference"
      >
        <label for="legal-hold-request-reference">Reference to the authorised request (required)</label>
        <input
          id="legal-hold-request-reference"
          v-model="requestReference"
          class="form-control"
          type="text"
          :maxlength="LEGAL_HOLD_REQUEST_REFERENCE_MAX_LENGTH"
          autocomplete="off"
          required
        >
      </div>
    </ConfirmDialog>
    <ConfirmDialog
      v-if="hold !== null && hold.action === 'release'"
      title="Release legal hold"
      :message="`Release the legal hold on ${hold.name}? Automated deletion may resume under the retention rules. The release is recorded in the audit trail.`"
      confirm-label="Release legal hold"
      :busy="holdBusy"
      :error-message="holdError"
      :confirm-disabled="needsRequestReference && requestReference.trim() === ''"
      @confirm="confirmHold"
      @cancel="hold = null"
    >
      <div
        v-if="needsRequestReference"
        class="hold-reference"
      >
        <label for="legal-hold-release-request-reference">Reference to the authorised request (required)</label>
        <input
          id="legal-hold-release-request-reference"
          v-model="requestReference"
          class="form-control"
          type="text"
          :maxlength="LEGAL_HOLD_REQUEST_REFERENCE_MAX_LENGTH"
          autocomplete="off"
          required
        >
      </div>
    </ConfirmDialog>
    <DocumentVersionsDialog
      v-if="viewingVersions !== null"
      :document-id="viewingVersions.id"
      :file-name="viewingVersions.fileName"
      :user-name="userName"
      @close="viewingVersions = null"
    />
  </section>
</template>

<style scoped>
.hold-reference {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-bottom: 0.75rem;
}

.hold-reference label {
  font-weight: 600;
}

.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.document-table__footnote {
  margin: 0.5rem 0 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.panel-title {
  margin: 0;
  font-size: 1.125rem;
}

.document-table {
  width: 100%;
  border-collapse: collapse;
}

.document-table th,
.document-table td {
  padding: 0.625rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: middle;
}

.document-table thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.8125rem;
  text-transform: uppercase;
}

.document-table tbody th {
  overflow-wrap: anywhere;
  font-weight: 600;
}

.document-table__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.document-table .button {
  padding: 0.375rem 0.75rem;
}

.document-table__note {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 400;
}
</style>
