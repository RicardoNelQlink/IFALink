<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import { failureText, humanise, single, useAction } from './common'
import { HISTORY_PATHS, REASON_MAX_LENGTH } from './history'
import PdfTemplateMappingDesigner from './PdfTemplateMappingDesigner.vue'
import PdfTemplateTestPanel from './PdfTemplateTestPanel.vue'
import { loadCaptureFields, loadPdfTemplate, setPdfTemplateActive, shortFingerprint, type PdfField, type PdfTemplateDetail } from './pdfTemplates'
import { loadRules, type ValidationRule } from './validationRules'

/**
 * One PDF template (E06-R01 to R03): its version, pages and fingerprint, the form fields found in the PDF, the mapping
 * designer, deactivation and reactivation, and the change history. Every change carries the reason for it (BA ruling
 * 2 November 2026). Cases already in flight keep the version they started with.
 */
const route = useRoute()
const id = computed(() => single(route.params['id']))
const query = useApiQuery((signal) => loadPdfTemplate(id.value, signal), { watch: [id] })
const detail = computed(() => query.data.value)
const discovery = computed(() => detail.value?.template.discoveryStatus ?? null)
/** The capture fields are only known once the form fields have been read; before that the API refuses with 409. */
const captureQuery = useApiQuery((signal) => (discovery.value === 'Discovered' ? loadCaptureFields(id.value, signal) : Promise.resolve(null)), { watch: [id, discovery] })
const action = useAction(() => 'PDF template')

/** The form fields are read in the background; the page reads the template again until they are known. */
const POLL_MS = 3000
const GIVE_UP_MS = 5 * 60 * 1000
const stillReading = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null
let pollStarted = 0
let polling = false

function stopPolling(): void {
  if (pollTimer !== null) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function pollOnce(): Promise<void> {
  if (polling) {
    return
  }
  polling = true
  try {
    const next = await loadPdfTemplate(id.value)
    if (pollTimer !== null) {
      query.data.value = next
    }
  } catch {
    // The next tick tries again; the page keeps showing what it has.
  } finally {
    polling = false
  }
  if (pollTimer !== null && Date.now() - pollStarted > GIVE_UP_MS) {
    stopPolling()
    stillReading.value = true
  }
}

watch(
  discovery,
  (status) => {
    stopPolling()
    if (status === 'Pending') {
      stillReading.value = false
      pollStarted = Date.now()
      pollTimer = setInterval(() => void pollOnce(), POLL_MS)
    }
  },
  { immediate: true },
)

onBeforeUnmount(stopPolling)
const rules = ref<ValidationRule[]>([])
const rulesAvailable = ref(true)
const dialog = ref<'deactivate' | 'reactivate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

const fieldColumns: DataTableColumn[] = [
  { key: 'name', label: 'PDF field' },
  { key: 'type', label: 'Type' },
  { key: 'isMapped', label: 'Mapping' },
]

/** The validation rules of the template's screen; they need the validation rules permission, so a refusal only disables the choice. */
async function readRules(screenCode: string): Promise<void> {
  try {
    rules.value = (await loadRules(screenCode, undefined, 'inline')).items.filter((rule) => rule.isActive)
    rulesAvailable.value = true
  } catch {
    rules.value = []
    rulesAvailable.value = false
  }
}

watch(
  () => detail.value?.template.screenCode,
  (screen) => {
    if (screen !== undefined) {
      void readRules(screen)
    }
  },
  { immediate: true },
)

async function onSaved(saved: PdfTemplateDetail): Promise<void> {
  query.data.value = saved
  action.notice.value = { tone: 'success', text: 'The mappings were saved.', stale: false }
  await captureQuery.reload()
}

async function confirm(given: string | undefined): Promise<void> {
  const current = detail.value
  const activate = dialog.value === 'reactivate'
  if (current === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    query.data.value = await setPdfTemplateActive(current.template.id, activate, given ?? '')
    await captureQuery.reload()
    action.notice.value = { tone: 'success', text: activate ? 'The template was reactivated.' : 'The template was deactivated. It is no longer used to pre-fill new applications.', stale: false }
    dialog.value = null
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'PDF template')
  } finally {
    action.busy.value = false
  }
}

async function reload(): Promise<void> {
  action.reset()
  await Promise.all([query.reload(), captureQuery.reload()])
}

function open(next: 'deactivate' | 'reactivate'): void {
  dialogError.value = undefined
  dialog.value = next
}
</script>

<template>
  <PageHeader
    :title="detail?.template.name ?? 'PDF template'"
    show-back
    back-fallback="/admin/pdf-templates"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'PDF templates', to: '/admin/pdf-templates' }, { label: detail?.template.name ?? 'PDF template' }]"
  >
    <template #actions>
      <StatusPill
        v-if="detail !== null"
        :status="detail.template.isActive ? 'Active' : 'Inactive'"
      />
      <button
        v-if="detail !== null && detail.template.isActive"
        type="button"
        class="button"
        @click="open('deactivate')"
      >
        Deactivate template
      </button>
      <button
        v-else-if="detail !== null"
        type="button"
        class="button"
        @click="open('reactivate')"
      >
        Reactivate template
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This PDF template does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This PDF template could not be found."
      @retry="query.reload"
    >
      <div
        v-if="detail !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <section
          class="card"
          aria-label="Template summary"
        >
          <h2>Summary</h2>
          <dl class="summary">
            <div>
              <dt>Case type</dt>
              <dd>{{ humanise(detail.template.caseType) }}</dd>
            </div>
            <div>
              <dt>Provider</dt>
              <dd>{{ detail.template.productProviderName ?? 'Not applicable' }}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>Version {{ detail.template.versionNumber }}</dd>
            </div>
            <div>
              <dt>Pages</dt>
              <dd>{{ detail.template.pageCount }}</dd>
            </div>
            <div>
              <dt>Form fields</dt>
              <dd>{{ detail.template.fieldCount }} ({{ detail.template.mappedFieldCount }} mapped)</dd>
            </div>
            <div>
              <dt>Capture screen</dt>
              <dd>{{ detail.template.screenCode }}</dd>
            </div>
            <div>
              <dt>Fingerprint</dt>
              <dd :title="detail.template.fingerprintHash">
                {{ shortFingerprint(detail.template.fingerprintHash) }}
              </dd>
            </div>
            <div v-if="detail.template.formCodeField !== null">
              <dt>Form code field</dt>
              <dd>{{ detail.template.formCodeField }}{{ detail.template.formCode === null ? '' : ` (${detail.template.formCode})` }}</dd>
            </div>
          </dl>
        </section>

        <p
          v-if="detail.template.discoveryStatus === 'Pending'"
          class="outcome"
          role="status"
        >
          {{ stillReading ? 'The form is still being read. Refresh this page later.' : 'Reading the form. The fields appear here when it has been read.' }}
        </p>
        <p
          v-else-if="detail.template.discoveryStatus === 'Failed'"
          class="outcome outcome--danger"
          role="alert"
        >
          The form fields could not be read: {{ detail.template.discoveryMessage ?? 'no reason was given.' }} Register the template again with a fillable PDF.
        </p>

        <section
          v-if="detail.template.discoveryStatus === 'Discovered'"
          class="stack"
          aria-label="PDF fields"
        >
          <h2>PDF fields</h2>
          <DataTable
            label="PDF fields"
            :columns="fieldColumns"
            :rows="detail.fields"
            :row-key="(row: PdfField) => row.name"
            :state="detail.fields.length === 0 ? 'empty' : 'data'"
            empty-message="No form fields were found in this PDF."
          >
            <template #cell-isMapped="{ row }">
              {{ row.isMapped ? 'Mapped' : 'Not mapped (ignored)' }}
            </template>
          </DataTable>
        </section>

        <section
          v-if="detail.template.discoveryStatus !== 'Discovered'"
          class="card"
          aria-label="Mapping designer"
        >
          <h2>Mapping designer</h2>
          <p class="note">
            The mapping designer is disabled until the form fields have been read from the PDF.
          </p>
        </section>
        <ViewState
          v-else
          :state="captureQuery.state.value"
          :error-message="captureQuery.error.value?.title"
          :correlation-id="captureQuery.error.value?.correlationId ?? undefined"
          empty-message="The capture screen of this template has no fields to map."
          @retry="captureQuery.reload"
        >
          <PdfTemplateMappingDesigner
            v-if="captureQuery.data.value !== null"
            :template="detail.template"
            :pdf-fields="detail.fields"
            :capture-fields="captureQuery.data.value"
            :rules="rules"
            :rules-available="rulesAvailable"
            @saved="onSaved"
          />
        </ViewState>

        <PdfTemplateTestPanel
          v-if="detail.template.discoveryStatus === 'Discovered' && detail.template.isActive"
          :template="detail.template"
        />

        <ChangeHistory
          :path="HISTORY_PATHS.pdfTemplates"
          subject="the PDF templates"
        />
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog !== null && detail !== null"
    :title="dialog === 'reactivate' ? 'Reactivate this template?' : 'Deactivate this template?'"
    :message="dialog === 'reactivate' ? `${detail.template.name} is used to pre-fill applications again.` : `${detail.template.name} is no longer used to pre-fill new applications. Its mappings are kept.`"
    :confirm-label="dialog === 'reactivate' ? 'Reactivate' : 'Deactivate'"
    :danger="dialog === 'deactivate'"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="dialogError"
    @confirm="confirm"
    @cancel="dialog = null"
  />
</template>

<style scoped>
.summary {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  margin: 0;
}

.summary dt {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.summary dd {
  margin: 0;
  font-weight: 600;
}
</style>
