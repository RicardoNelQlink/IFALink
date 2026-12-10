<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { type FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import FormField from '../../components/FormField.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError } from '../../composables/useApiQuery'
import { formatDateTime, formatDay } from '../admin/format'
import { NTU_REASON_OPTIONS } from '../cases/caseDetailApi'
import DuplicateWarningDialog from '../policies/DuplicateWarningDialog.vue'
import { duplicateWarningOf, type DuplicateConfirmation, type DuplicateWarning } from '../policies/policiesApi'
import {
  CHECKLIST_MAX_ITEMS,
  checklistOf,
  checklistProblem,
  PROVIDER_REFERENCE_MAX_LENGTH,
  recordSubmission,
  refusalMessage,
  STALE_VERSION,
  SUBMISSION_STATUSES,
  type ApplicationCaptureView,
  type SubmissionBody,
  type SubmissionStatus,
} from './applicationApi'

/**
 * The submission panel of a submitted application (E06-R14, E06-R15): the MA records the date the application was sent and the
 * checklist of documents sent, then on the provider's response the provider's reference (such as Hollard's case number), the
 * date accepted, the date of commencement and the policy number once issued. On an Increase case the policy's dates and
 * number are shown but not changed here (E06-R12). The status moves forward only. Completing the case, which needs the policy
 * number and date accepted and sets the policy Accepted (E03-R13), is the case's own action. Needs `case.update` on an open
 * case; the API enforces every rule again.
 *
 * FR04.13 (frames 41 and 41b): the Outcome choice. Accepted is the path above. Not Taken Up asks for the NTU category, and the
 * reason when it is NTU Other (E03-R13), and closes the case as NTU through the case's own action, which the case detail runs.
 */
const props = defineProps<{ caseId: string; view: ApplicationCaptureView; canEdit: boolean }>()
const emit = defineEmits<{ recorded: [view: ApplicationCaptureView]; reload: []; closeAsNtu: [category: string, text: string | null] }>()

type Outcome = 'Accepted' | 'NotTakenUp'
const outcome = ref<Outcome>('Accepted')
const ntuCategory = ref('')
const ntuText = ref('')
const ntuIncomplete = computed(() => ntuCategory.value === '' || (ntuCategory.value === 'Other' && ntuText.value.trim() === ''))

function closeAsNtu(): void {
  if (ntuIncomplete.value) {
    return
  }
  emit('closeAsNtu', ntuCategory.value, ntuCategory.value === 'Other' ? ntuText.value.trim() : null)
}

interface PanelForm {
  status: SubmissionStatus
  dateSubmitted: string
  dateAccepted: string
  dateOfCommencement: string
  policyNumber: string
  providerReference: string
  checklist: string
}

const ORDER: readonly SubmissionStatus[] = ['Pending', 'Submitted', 'Acknowledged']

const form = ref<PanelForm>(formOf(props.view))
const fieldErrors = ref<FieldErrors>({})
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const stale = ref(false)
const busy = ref(false)
const duplicate = ref<DuplicateWarning | null>(null)
/** Set after a record refused for its fields: the summary lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

const isIncrease = computed(() => props.view.caseType === 'Increase')
const step = computed(() => props.view.submission)
/** The statuses offered: the step's own and those after it, since it moves forward only. */
const statusOptions = computed(() => {
  const from = ORDER.indexOf(step.value?.status ?? 'Pending')
  return SUBMISSION_STATUSES.filter((item) => ORDER.indexOf(item.value) >= from)
})
const policyNumber = computed(() => valueOf(props.view, 'policyNumber'))
const dateAccepted = computed(() => valueOf(props.view, 'dateAccepted'))
const readyToComplete = computed(() => policyNumber.value !== '' && dateAccepted.value !== '')

function valueOf(view: ApplicationCaptureView, code: string): string {
  const value = view.fields.find((field) => field.code === code)?.value
  return value === null || value === undefined ? '' : String(value).slice(0, code.startsWith('date') ? 10 : undefined)
}

function formOf(view: ApplicationCaptureView): PanelForm {
  return {
    status: view.submission?.status ?? 'Pending',
    dateSubmitted: valueOf(view, 'dateSubmitted'),
    dateAccepted: valueOf(view, 'dateAccepted'),
    dateOfCommencement: valueOf(view, 'dateOfCommencement'),
    policyNumber: valueOf(view, 'policyNumber'),
    providerReference: view.submission?.providerReference ?? '',
    checklist: (view.submission?.checklist ?? []).join('\n'),
  }
}

watch(
  () => props.view,
  (next) => {
    form.value = formOf(next)
  },
)

useUnsavedChanges(() => props.canEdit && JSON.stringify(form.value) !== JSON.stringify(formOf(props.view)))

// On a New Business case a date sent moves the step to Submitted, and the date accepted, the provider's response, to
// Acknowledged, as the API requires; the user may still move it further.
watch(
  () => [form.value.dateSubmitted, form.value.dateAccepted] as const,
  ([submitted, accepted]) => {
    if (isIncrease.value) {
      return
    }
    if (accepted !== '' && form.value.status !== 'Acknowledged') {
      form.value.status = 'Acknowledged'
    } else if (submitted !== '' && form.value.status === 'Pending') {
      form.value.status = 'Submitted'
    }
  },
)

function orNull(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}

function bodyOf(confirmation?: DuplicateConfirmation): SubmissionBody | null {
  const current = step.value
  if (current === null) {
    return null
  }
  const checklist = checklistOf(form.value.checklist)
  const problem = checklistProblem(checklist)
  fieldErrors.value = problem === null ? {} : { checklist: [problem] }
  if (problem !== null) {
    notice.value = null
    return null
  }
  const body: SubmissionBody = {
    status: form.value.status,
    checklist,
    providerReference: orNull(form.value.providerReference),
    version: props.view.version,
    submissionVersion: current.version,
  }
  if (!isIncrease.value) {
    body.dateSubmitted = orNull(form.value.dateSubmitted)
    body.dateAccepted = orNull(form.value.dateAccepted)
    body.dateOfCommencement = orNull(form.value.dateOfCommencement)
    body.policyNumber = orNull(form.value.policyNumber)
  }
  if (confirmation !== undefined) {
    body.duplicateConfirmation = confirmation
  }
  return body
}

async function record(confirmation?: DuplicateConfirmation): Promise<void> {
  const body = bodyOf(confirmation)
  if (body === null) {
    if (Object.keys(fieldErrors.value).length > 0) {
      await showProblems()
    }
    return
  }
  busy.value = true
  notice.value = null
  showSummary.value = false
  try {
    const saved = await recordSubmission(props.caseId, body)
    duplicate.value = null
    stale.value = false
    emit('recorded', saved)
    notice.value = { tone: 'success', text: 'The submission is recorded.' }
  } catch (caught) {
    const warning = duplicateWarningOf(caught)
    if (warning !== null) {
      duplicate.value = warning
      return
    }
    const error = asApiError(caught)
    if (error.handled) {
      return
    }
    stale.value = error.code === STALE_VERSION
    if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      fieldErrors.value = error.fieldErrors
      await showProblems()
    } else {
      notice.value = { tone: 'danger', text: refusalMessage(error) }
    }
  } finally {
    busy.value = false
  }
}

async function confirmDuplicate(reason: string): Promise<void> {
  const current = duplicate.value
  if (current !== null) {
    await record({ reason, candidateFingerprint: current.candidateFingerprint })
  }
}

function reload(): void {
  stale.value = false
  notice.value = null
  emit('reload')
}
</script>

<template>
  <div
    v-if="step !== null"
    class="stack"
    data-panel="submission"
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

    <p class="submission__note">
      Sent to the provider manually.
      <template v-if="step.submittedAt !== null">
        Recorded as sent {{ formatDateTime(step.submittedAt) }}.
      </template>
    </p>

    <form
      class="stack"
      novalidate
      aria-label="Submission to the provider"
      @submit.prevent="record()"
    >
      <fieldset
        class="submission__grid"
        :disabled="!canEdit || busy"
      >
        <legend class="sr-only">
          Submission to the provider
        </legend>
        <SelectInput
          v-model="form.status"
          name="status"
          label="Submission status"
          :options="statusOptions"
          :errors="fieldErrors['status']"
          required
        />
        <template v-if="!isIncrease">
          <TextInput
            v-model="form.dateSubmitted"
            name="dateSubmitted"
            label="Date submitted"
            type="date"
            hint="The date the application was sent to the provider."
            :errors="fieldErrors['dateSubmitted']"
          />
          <TextInput
            v-model="form.dateAccepted"
            name="dateAccepted"
            label="Date accepted"
            type="date"
            hint="The date the provider's decision to issue was received."
            :errors="fieldErrors['dateAccepted']"
          />
          <TextInput
            v-model="form.dateOfCommencement"
            name="dateOfCommencement"
            label="Date of commencement"
            type="date"
            :errors="fieldErrors['dateOfCommencement']"
            required
          />
          <TextInput
            v-model="form.policyNumber"
            name="policyNumber"
            label="Policy number"
            :spellcheck="false"
            hint="As issued by the provider: letters and digits only."
            :maxlength="20"
            :errors="fieldErrors['policyNumber']"
          />
        </template>
        <TextInput
          v-model="form.providerReference"
          name="providerReference"
          label="Provider reference"
          hint="The provider's own reference before the policy number, such as a case number."
          :maxlength="PROVIDER_REFERENCE_MAX_LENGTH"
          :errors="fieldErrors['providerReference']"
        />
        <FormField
          v-slot="{ id, describedby, invalid }"
          class="submission__wide"
          name="checklist"
          label="Documents sent"
          :hint="`One document per line, at most ${CHECKLIST_MAX_ITEMS}.`"
          :errors="fieldErrors['checklist']"
        >
          <textarea
            :id="id"
            v-model="form.checklist"
            class="form-control"
            rows="4"
            :aria-describedby="describedby"
            :aria-invalid="invalid ? 'true' : undefined"
          />
        </FormField>
      </fieldset>

      <dl
        v-if="isIncrease"
        class="submission__policy"
      >
        <div>
          <dt>Date submitted</dt>
          <dd>{{ form.dateSubmitted === '' ? 'Not recorded' : formatDay(form.dateSubmitted) }}</dd>
        </div>
        <div>
          <dt>Date accepted</dt>
          <dd>{{ form.dateAccepted === '' ? 'Not recorded' : formatDay(form.dateAccepted) }}</dd>
        </div>
        <div>
          <dt>Policy number</dt>
          <dd>{{ form.policyNumber === '' ? 'Not issued' : form.policyNumber }}</dd>
        </div>
      </dl>

      <p
        v-if="!isIncrease && readyToComplete"
        class="submission__note"
      >
        The policy number and date accepted are recorded. Complete the case to set the policy Accepted.
      </p>
      <p
        v-else-if="!isIncrease"
        class="submission__note"
      >
        The case can be completed once the policy number and date accepted are recorded.
      </p>
      <p
        v-else
        class="submission__note"
      >
        The policy's dates and number are not changed by an increase. Complete the case when the provider confirms it.
      </p>

      <div
        v-if="canEdit"
        class="button-row"
      >
        <button
          type="submit"
          class="button button--primary"
          :disabled="busy"
        >
          Record submission
        </button>
      </div>
    </form>

    <section
      v-if="canEdit"
      class="stack"
      aria-labelledby="submission-outcome"
      data-testid="submission-outcome"
    >
      <fieldset class="submission__outcome">
        <legend id="submission-outcome">
          Outcome
        </legend>
        <label>
          <input
            v-model="outcome"
            type="radio"
            name="submissionOutcome"
            value="Accepted"
          >
          Accepted
        </label>
        <label>
          <input
            v-model="outcome"
            type="radio"
            name="submissionOutcome"
            value="NotTakenUp"
          >
          Not Taken Up
        </label>
      </fieldset>
      <p class="submission__note">
        Outcome Accepted needs the policy number and date accepted; Not Taken Up needs an NTU category and no policy number.
      </p>
      <div
        v-if="outcome === 'NotTakenUp'"
        class="submission__grid"
      >
        <SelectInput
          v-model="ntuCategory"
          name="ntuCategory"
          label="NTU category"
          required
          :options="[{ value: '', label: 'Choose a category' }, ...NTU_REASON_OPTIONS]"
        />
        <TextInput
          v-if="ntuCategory === 'Other'"
          v-model="ntuText"
          name="ntuText"
          label="Reason for NTU Other"
          required
          :maxlength="500"
        />
        <div class="button-row submission__wide">
          <button
            type="button"
            class="button button--danger"
            :disabled="busy || ntuIncomplete"
            @click="closeAsNtu"
          >
            Close as NTU
          </button>
        </div>
      </div>
    </section>
  </div>

  <DuplicateWarningDialog
    v-if="duplicate !== null"
    :warning="duplicate"
    :busy="busy"
    @confirm="confirmDuplicate"
    @cancel="duplicate = null"
  />
</template>

<style scoped>
.submission__note {
  margin: 0;
  color: var(--text-secondary);
}

.submission__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.submission__wide {
  grid-column: 1 / -1;
}

.submission__outcome {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.submission__outcome legend {
  margin-bottom: 0.5rem;
  font-weight: 600;
}

.submission__policy {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.submission__policy dt {
  color: var(--text-secondary);
}

.submission__policy dd {
  margin: 0;
}
</style>
