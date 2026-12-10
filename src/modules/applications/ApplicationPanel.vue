<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError, type FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { formatDateTime } from '../admin/format'
import { loadScreenRules, type ScreenValidationRule } from '../validation/screenRules'
import DuplicateWarningDialog from '../policies/DuplicateWarningDialog.vue'
import { duplicateWarningOf, type DuplicateConfirmation, type DuplicateWarning } from '../policies/policiesApi'
import ApplicationCaptureForm from './ApplicationCaptureForm.vue'
import ApplicationExtractionCard from './ApplicationExtractionCard.vue'
import ApplicationNoteDialog from './ApplicationNoteDialog.vue'
import ApplicationWarningsDialog from './ApplicationWarningsDialog.vue'
import IncreaseBeforeAfter from './IncreaseBeforeAfter.vue'
import SubmissionPanel from './SubmissionPanel.vue'
import {
  bodyOf,
  confirmExtraction,
  escalateApplication,
  formStateOf,
  getApplication,
  getExtraction,
  pendApplication,
  refusalMessage,
  saveApplicationDraft,
  STALE_VERSION,
  submitApplication,
  uploadApplicationForm,
  warningsOf,
  type ApplicationCaptureView,
  type CaptureFormState,
  type ExtractionView,
  type ValidationWarning,
  type WarningConfirmation,
} from './applicationApi'

/**
 * The Application tab of a New Business or Increase case (E06-R05 to E06-R12): the application form and its extraction, the
 * capture form NB-STD, Save draft, Submit (with the warnings confirmed with reasons), and Pend for outstanding information and
 * Escalate. An Increase case shows the same screen pre-filled from its policy, with only the increase fields and the date the
 * increase commences editable, and once submitted the increase before and after. Once submitted the capture is read-only
 * and the submission panel records the submission to the provider (E06-R14). Everything needs `case.update` except the read
 * (`content.view`); without it, or on a closed case, the screen is read-only. The API enforces every rule again.
 */
const props = defineProps<{ caseId: string }>()
/** FR04.13 (frame 41b): the submission's Not Taken Up outcome, closed as NTU by the case's own action. */
const emit = defineEmits<{ closeAsNtu: [category: string, text: string | null] }>()

const POLL_MS = 3000
/** About five minutes of polling; after that the screen says the read is still pending. */
const MAX_POLLS = 100

const session = useSessionStore()

const query = useApiQuery(async (signal) => {
  const loaded = await getApplication(props.caseId, signal)
  const extraction = loaded.extraction === null ? null : ((await getExtraction(props.caseId, signal)).extraction ?? null)
  // The screen's rules give immediate feedback; the API re-evaluates them on save, so a screen without them still works.
  const rules = await loadScreenRules(loaded.screenCode, signal).then((read) => read.items).catch(() => [])
  return { view: loaded, extraction, rules }
}, { watch: [() => props.caseId] })

const view = ref<ApplicationCaptureView | null>(null)
const extraction = ref<ExtractionView | null>(null)
const rules = ref<ScreenValidationRule[]>([])
const form = ref<CaptureFormState>({})
const fieldErrors = ref<FieldErrors>({})
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const stale = ref(false)
const busy = ref(false)
const gaveUp = ref(false)
const warnings = ref<ValidationWarning[] | null>(null)
const duplicate = ref<DuplicateWarning | null>(null)
const afterSave = ref<'submit' | null>(null)
const dialog = ref<'pend' | 'escalate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

/** The form as last loaded or saved, to tell whether it holds unsaved changes. */
let baseline = JSON.stringify(form.value)

function apply(next: ApplicationCaptureView, resetForm = true): void {
  view.value = next
  if (resetForm) {
    form.value = formStateOf(next.fields)
    baseline = JSON.stringify(form.value)
  }
}

watch(
  query.data,
  (loaded) => {
    if (loaded !== null) {
      extraction.value = loaded.extraction
      rules.value = loaded.rules
      gaveUp.value = false
      apply(loaded.view)
    }
  },
  { immediate: true },
)

const canUpdate = computed(() => session.hasAnyPermission('case.update'))
const submitted = computed(() => view.value?.submission != null)
const caseClosed = computed(() => view.value !== null && (view.value.caseStatus === 'Completed' || view.value.caseStatus === 'Cancelled'))
const editable = computed(() => canUpdate.value && !submitted.value && !caseClosed.value)
const canPend = computed(() => editable.value && view.value?.outstandingInformationTask == null)
const canEscalate = computed(() => editable.value && view.value?.outstandingInformationTask != null && view.value.escalationTask == null)
useUnsavedChanges(() => editable.value && JSON.stringify(form.value) !== baseline)

const isIncrease = computed(() => view.value?.caseType === 'Increase')
/** The draft's version as read, which an Increase save and submission send back (E06-R12). */
const increaseVersion = computed(() => view.value?.increase?.version ?? null)
const recordedIncrease = computed(() => (view.value?.increase?.capturedAt == null ? null : view.value.increase))

function labelOf(code: string | null): string | null {
  return code === null ? null : (view.value?.fields.find((field) => field.code === code)?.label ?? null)
}

const missing = computed(() => (view.value?.missingForSubmission ?? []).map((code) => labelOf(code) ?? code))

/** Set after a save or submission refused for its fields: the summary lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

function fail(caught: unknown): ApiError {
  const error = asApiError(caught)
  if (error.handled) {
    return error
  }
  stale.value = error.code === STALE_VERSION
  if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
    fieldErrors.value = error.fieldErrors
    notice.value = null
    void showProblems()
  } else {
    notice.value = { tone: 'danger', text: refusalMessage(error) }
  }
  return error
}

async function reload(): Promise<void> {
  stale.value = false
  notice.value = null
  fieldErrors.value = {}
  await query.reload()
}

/** Reads the screen and the extraction again without leaving the data state. */
async function refresh(resetForm: boolean): Promise<void> {
  const loaded = await getApplication(props.caseId)
  extraction.value = loaded.extraction === null ? null : ((await getExtraction(props.caseId)).extraction ?? null)
  apply(loaded, resetForm)
}

async function save(confirmation?: DuplicateConfirmation): Promise<ApplicationCaptureView | null> {
  if (view.value === null) {
    return null
  }
  const { body, errors } = bodyOf(view.value.fields, form.value)
  fieldErrors.value = errors
  if (Object.keys(errors).length > 0) {
    notice.value = null
    await showProblems()
    return null
  }
  busy.value = true
  notice.value = null
  showSummary.value = false
  try {
    const saved = await saveApplicationDraft(props.caseId, body, view.value.version, confirmation, increaseVersion.value)
    stale.value = false
    duplicate.value = null
    apply(saved)
    return saved
  } catch (caught) {
    const found = duplicateWarningOf(caught)
    if (found !== null) {
      duplicate.value = found
    } else {
      fail(caught)
    }
    return null
  } finally {
    busy.value = false
  }
}

async function saveDraft(): Promise<void> {
  afterSave.value = null
  if ((await save()) !== null) {
    notice.value = { tone: 'success', text: 'The draft is saved.' }
  }
}

async function send(version: number, confirmations: readonly WarningConfirmation[]): Promise<void> {
  busy.value = true
  try {
    const result = await submitApplication(props.caseId, version, confirmations, increaseVersion.value)
    warnings.value = null
    apply(result)
    notice.value = {
      tone: 'success',
      text: result.caseType === 'Increase' ? 'The increase is submitted and the policy is updated.' : 'The application is submitted.',
    }
  } catch (caught) {
    const found = warningsOf(caught)
    const copy = duplicateWarningOf(caught)
    if (found !== null) {
      warnings.value = found
      dialogError.value = confirmations.length > 0 ? 'The warnings changed. Give a reason for each one.' : undefined
    } else if (copy !== null) {
      afterSave.value = 'submit'
      duplicate.value = copy
    } else {
      warnings.value = null
      fail(caught)
    }
  } finally {
    busy.value = false
  }
}

async function submit(): Promise<void> {
  afterSave.value = 'submit'
  const saved = await save()
  if (saved !== null) {
    afterSave.value = null
    await send(saved.version, [])
  }
}

async function confirmWarnings(confirmations: WarningConfirmation[]): Promise<void> {
  if (view.value !== null) {
    await send(view.value.version, confirmations)
  }
}

async function confirmDuplicate(reason: string): Promise<void> {
  const current = duplicate.value
  if (current === null) {
    return
  }
  const resubmit = afterSave.value === 'submit'
  const saved = await save({ reason, candidateFingerprint: current.candidateFingerprint })
  if (saved === null) {
    return
  }
  if (resubmit) {
    afterSave.value = null
    await send(saved.version, [])
  } else {
    notice.value = { tone: 'success', text: 'The draft is saved.' }
  }
}

function dismissDuplicate(): void {
  duplicate.value = null
  afterSave.value = null
}

async function onUpload(file: File): Promise<void> {
  busy.value = true
  notice.value = null
  try {
    extraction.value = await uploadApplicationForm(props.caseId, file)
    gaveUp.value = false
    notice.value = { tone: 'success', text: `${file.name} is uploaded and is being read.` }
    await refresh(false)
  } catch (caught) {
    const error = asApiError(caught)
    fail(caught)
    if (error.status === 400 && error.fieldErrors['file'] !== undefined) {
      notice.value = { tone: 'danger', text: error.fieldErrors['file'].join(' ') }
    }
  } finally {
    busy.value = false
  }
}

async function onConfirmExtraction(): Promise<void> {
  const current = extraction.value
  if (current === null) {
    return
  }
  busy.value = true
  notice.value = null
  try {
    await confirmExtraction(props.caseId, current.id, current.version)
    // The user's entries stay: only the confirmation and the extraction flags are read again.
    await refresh(false)
    notice.value = { tone: 'success', text: 'The extracted values are confirmed.' }
  } catch (caught) {
    fail(caught)
  } finally {
    busy.value = false
  }
}

async function runTask(note: string | null): Promise<void> {
  const kind = dialog.value
  if (kind === null) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    const result = kind === 'pend' ? await pendApplication(props.caseId, note) : await escalateApplication(props.caseId, note)
    dialog.value = null
    apply(result, false)
    notice.value = {
      tone: 'success',
      text: kind === 'pend' ? 'The case is pended for outstanding information.' : 'The outstanding information is escalated.',
    }
  } catch (caught) {
    dialogError.value = refusalMessage(asApiError(caught))
  } finally {
    busy.value = false
  }
}

function openDialog(kind: 'pend' | 'escalate'): void {
  dialogError.value = undefined
  dialog.value = kind
}

// Polls the extraction while the form is being read (E06-R05); the screen is read again once it has finished.
let timer: ReturnType<typeof setTimeout> | null = null
let polls = 0
let gone = false

function stopPolling(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

function schedule(): void {
  stopPolling()
  timer = setTimeout(() => void poll(), POLL_MS)
}

async function poll(): Promise<void> {
  timer = null
  polls += 1
  try {
    const latest = (await getExtraction(props.caseId)).extraction
    if (gone) {
      return
    }
    if (latest !== null && latest.status !== 'Pending') {
      await refresh(true)
      return
    }
  } catch {
    // A failed check is tried again at the next interval.
  }
  if (gone) {
    return
  }
  if (polls >= MAX_POLLS) {
    gaveUp.value = true
    return
  }
  schedule()
}

watch(
  () => extraction.value?.status,
  (status) => {
    if (status === 'Pending' && !gaveUp.value) {
      polls = 0
      schedule()
    } else {
      stopPolling()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  gone = true
  stopPolling()
})
</script>

<template>
  <ViewState
    :state="query.state.value"
    :error-message="query.error.value?.status === 409 ? refusalMessage(query.error.value) : query.error.value?.title"
    :correlation-id="query.error.value?.correlationId ?? undefined"
    empty-message="The application is not available."
    @retry="query.reload"
  >
    <div
      v-if="view !== null"
      class="stack"
    >
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="fieldErrors"
        @dismiss="showSummary = false"
      />
      <ToastMessage
        v-if="notice !== null"
        :tone="notice.tone"
        @dismiss="notice = null"
      >
        {{ notice.text }}
        <button
          v-if="stale"
          type="button"
          class="button"
          @click="reload"
        >
          Reload application
        </button>
      </ToastMessage>

      <p class="application__summary">
        <template v-if="isIncrease">
          Increase on
        </template>
        Policy {{ view.policyIdDisplay }}
        <template v-if="view.groupSchemeName !== null">
          · Group scheme {{ view.groupSchemeName }}
        </template>
        <StatusPill
          v-if="submitted"
          status="Submitted"
          tone="success"
        />
      </p>

      <p
        v-if="isIncrease && editable"
        class="application__note"
      >
        This increase is pre-filled from the policy. Only the premiums, the sum assured or cover, the escalation % and the
        date the increase commences can change here; change any other detail through a Servicing case.
      </p>
      <p
        v-if="!canUpdate"
        class="application__note"
      >
        You can view this application but not change it.
      </p>
      <p
        v-else-if="caseClosed"
        class="application__note"
      >
        The case is closed, so the application can no longer change.
      </p>

      <ApplicationExtractionCard
        :extraction="extraction"
        :can-upload="editable"
        :can-confirm="editable"
        :busy="busy"
        :gave-up="gaveUp"
        @upload="onUpload"
        @confirm="onConfirmExtraction"
      />

      <section
        v-if="submitted && view.submission !== null"
        class="card"
        aria-labelledby="application-submission-heading"
      >
        <h2 id="application-submission-heading">
          Submission
        </h2>
        <p class="application__note">
          Submitted {{ formatDateTime(view.submission.createdAt) }}. Submission step: {{ view.submission.mode }}, {{ view.submission.status }}.
        </p>
        <IncreaseBeforeAfter
          v-if="recordedIncrease !== null"
          :before="recordedIncrease.before"
          :after="recordedIncrease.after"
          :increase-commencement-date="recordedIncrease.increaseCommencementDate"
          caption="The policy before and after the increase"
        />
        <SubmissionPanel
          :case-id="caseId"
          :view="view"
          :can-edit="canUpdate && !caseClosed"
          @recorded="apply"
          @reload="reload"
          @close-as-ntu="(category, text) => emit('closeAsNtu', category, text)"
        />
      </section>

      <section
        v-if="view.outstandingInformationTask !== null || view.escalationTask !== null"
        class="card"
        aria-labelledby="application-tasks-heading"
      >
        <h2 id="application-tasks-heading">
          Outstanding information
        </h2>
        <ul class="application__tasks">
          <li v-if="view.outstandingInformationTask !== null">
            {{ view.outstandingInformationTask.title }} ({{ view.outstandingInformationTask.taskNumber }}):
            <StatusPill :status="view.outstandingInformationTask.status" />
          </li>
          <li v-if="view.escalationTask !== null">
            {{ view.escalationTask.title }} ({{ view.escalationTask.taskNumber }}):
            <StatusPill :status="view.escalationTask.status" />
          </li>
        </ul>
      </section>

      <form
        class="stack"
        novalidate
        aria-label="Application capture"
        @submit.prevent="saveDraft"
      >
        <ApplicationCaptureForm
          v-model="form"
          :fields="view.fields"
          :status-options="view.statusOptions"
          :route-options="view.applicationRouteOptions"
          :policy-number-required-routes="view.policyNumberRequiredRoutes"
          :errors="fieldErrors"
          :rules="rules"
          :disabled="!editable || busy"
        />

        <div
          v-if="editable && missing.length > 0"
          class="application__missing"
        >
          <p class="application__note">
            Still needed to submit:
          </p>
          <ul>
            <li
              v-for="item in missing"
              :key="item"
            >
              {{ item }}
            </li>
          </ul>
        </div>

        <div
          v-if="editable"
          class="button-row"
        >
          <button
            type="submit"
            class="button"
            :disabled="busy"
          >
            Save draft
          </button>
          <button
            type="button"
            class="button button--primary"
            :disabled="busy"
            @click="submit"
          >
            {{ isIncrease ? 'Submit increase' : 'Submit application' }}
          </button>
          <button
            type="button"
            class="button"
            :disabled="busy || !canPend"
            @click="openDialog('pend')"
          >
            Pend for outstanding information
          </button>
          <button
            type="button"
            class="button"
            :disabled="busy || !canEscalate"
            @click="openDialog('escalate')"
          >
            Escalate
          </button>
        </div>
      </form>
    </div>
  </ViewState>

  <ApplicationWarningsDialog
    v-if="warnings !== null"
    :warnings="warnings"
    :label-of="labelOf"
    :busy="busy"
    :error-message="dialogError"
    @confirm="confirmWarnings"
    @cancel="warnings = null"
  />
  <DuplicateWarningDialog
    v-if="duplicate !== null"
    :warning="duplicate"
    :busy="busy"
    @confirm="confirmDuplicate"
    @cancel="dismissDuplicate"
  />
  <ApplicationNoteDialog
    v-if="dialog !== null"
    :title="dialog === 'pend' ? 'Pend for outstanding information' : 'Escalate the outstanding information'"
    :message="dialog === 'pend'
      ? 'The case is pended for 5 business days while the broker supplies the outstanding information. A task is added to the case.'
      : 'The broker has not responded. An escalation task is added to the case, held by the case\'s holder, naming the Sales Broker Consultant.'"
    :confirm-label="dialog === 'pend' ? 'Pend case' : 'Escalate'"
    :busy="busy"
    :error-message="dialogError"
    @confirm="runTask"
    @cancel="dialog = null"
  />
</template>

<style scoped>
.application__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin: 0;
  font-weight: 600;
}

.application__note {
  margin: 0;
  color: var(--text-secondary);
}

.application__tasks {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding-left: 1.25rem;
}

.application__missing ul {
  margin: 0.25rem 0 0;
  padding-left: 1.25rem;
}
</style>
