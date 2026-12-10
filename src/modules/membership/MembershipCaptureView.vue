<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { type FieldErrors } from '../../api/client'
import CheckboxInput from '../../components/CheckboxInput.vue'
import FormDraftNotice from '../../components/FormDraftNotice.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import { fieldId } from '../../components/fieldId'
import LookupSelect from '../../components/LookupSelect.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import StatusPill from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import CopyValueButton from '../../components/CopyValueButton.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useFormDraft } from '../../composables/useFormDraft'
import { useShortcuts } from '../../composables/useShortcuts'
import { useSessionStore } from '../../stores/session'
import AssigneePicker from '../cases/AssigneePicker.vue'
import { type AssigneeCandidatePage, type AssigneeTarget } from '../cases/casesApi'
import DocumentUploadDialog from '../documents/DocumentUploadDialog.vue'
import { refusalMessage } from '../applications/applicationApi'
import {
  ASSISTANT_FOREIGN_IDENTITY_RULE,
  FOREIGN_IDENTITY_RULE,
  identityProblem,
  isMaskedIdentity,
  needsWarning,
  type IdentityType,
} from './identityNumber'
import MembershipExtractionPanel from './MembershipExtractionPanel.vue'
import {
  ENTITY_TYPES,
  EXTRACTION_NOT_CONFIRMED,
  EXTRACTION_PENDING,
  fetchReviewerCandidates,
  getMembership,
  IDENTITY_TYPES,
  MEMBERSHIP_DRAFT_EXCLUDED,
  saveMembership,
  statusLabel,
  statusTone,
  STATUSES_IN_FSP,
  submitMembership,
  TITLES,
  type MembershipApplicationView,
  type MembershipSaveBody,
  type WarningConfirmation,
} from './membershipApi'

/**
 * The membership application capture screen (E08-R01 to E08-R07, W072): about 35 fields in four sections and the
 * supporting documents. Save draft keeps whatever was captured; Submit to BIM checks the required fields, the
 * branch, the documents and the identity numbers. The identity rules (13 digits, check digit, date part matching the
 * date of birth) are evaluated here for immediate feedback and by the API again. A foreign ID or passport number is
 * accepted once the warning is confirmed with a reason. What the screen offers follows the permissions in `/api/me`;
 * the API enforces them.
 */
const route = useRoute()
const session = useSessionStore()
const caseId = computed(() => String(route.params['id']))

const query = useApiQuery<MembershipApplicationView>((signal) => getMembership(caseId.value, signal))
const view = shallowRef<MembershipApplicationView | null>(null)

interface Form {
  branchId: string
  brokerageName: string
  fspRegistrationNo: string
  businessEntityType: string
  businessEntityOther: string
  telephone: string
  fax: string
  physicalAddress: string
  physicalCode: string
  postalAddress: string
  postalCode: string
  firstNames: string
  surname: string
  knownAs: string
  title: string
  titleOther: string
  identityNumberType: string
  identityNumber: string
  dateOfBirth: string
  highestQualification: string
  dateOfEmployment: string
  statusInFsp: string
  cellPhone: string
  directOfficeNumber: string
  directFax: string
  email: string
  assistantEmail: string
  assistantFullNames: string
  assistantIdentityNumberType: string
  assistantIdentityNumber: string
}

const form = reactive<Form>({
  branchId: '', brokerageName: '', fspRegistrationNo: '', businessEntityType: '', businessEntityOther: '',
  telephone: '', fax: '', physicalAddress: '', physicalCode: '', postalAddress: '', postalCode: '',
  firstNames: '', surname: '', knownAs: '', title: '', titleOther: '', identityNumberType: '', identityNumber: '',
  dateOfBirth: '', highestQualification: '', dateOfEmployment: '', statusInFsp: '',
  cellPhone: '', directOfficeNumber: '', directFax: '', email: '', assistantEmail: '', assistantFullNames: '',
  assistantIdentityNumberType: '', assistantIdentityNumber: '',
})

const bim = ref<AssigneeTarget | null>(null)

/** The form and the chosen manager, as a string to compare with the state as last loaded or saved. */
function snapshot(): string {
  return JSON.stringify({ form, bim: bim.value?.id ?? null })
}

let baseline = snapshot()

// ADR-0067: the unsaved changes kept in the tab's session for this application, without the identity numbers.
const draft = useFormDraft<Form>({
  form: 'membership-capture',
  record: () => caseId.value,
  values: () => ({ ...form }),
  apply: (changes) => {
    Object.assign(form, changes)
  },
  excluded: MEMBERSHIP_DRAFT_EXCLUDED,
  labels: { identityNumber: 'Identity number', assistantIdentityNumber: 'Assistant identity number' },
  version: () => view.value?.version ?? null,
  active: () => canCapture.value,
})

function applyForm(source: MembershipApplicationView): void {
  form.branchId = source.branchId ?? ''
  form.brokerageName = source.brokerageName ?? ''
  form.fspRegistrationNo = source.fspRegistrationNo ?? ''
  form.businessEntityType = source.businessEntityType ?? ''
  form.businessEntityOther = source.businessEntityOther ?? ''
  form.telephone = source.telephone ?? ''
  form.fax = source.fax ?? ''
  form.physicalAddress = source.physicalAddress ?? ''
  form.physicalCode = source.physicalCode ?? ''
  form.postalAddress = source.postalAddress ?? ''
  form.postalCode = source.postalCode ?? ''
  form.firstNames = source.firstNames ?? ''
  form.surname = source.surname ?? ''
  form.knownAs = source.knownAs ?? ''
  form.title = source.title ?? ''
  form.titleOther = source.titleOther ?? ''
  form.identityNumberType = source.identityNumberType ?? ''
  form.identityNumber = source.identityNumber ?? ''
  form.dateOfBirth = source.dateOfBirth ?? ''
  form.highestQualification = source.highestQualification ?? ''
  form.dateOfEmployment = source.dateOfEmployment ?? ''
  form.statusInFsp = source.statusInFsp ?? ''
  form.cellPhone = source.cellPhone ?? ''
  form.directOfficeNumber = source.directOfficeNumber ?? ''
  form.directFax = source.directFax ?? ''
  form.email = source.email ?? ''
  form.assistantEmail = source.assistantEmail ?? ''
  form.assistantFullNames = source.assistantFullNames ?? ''
  form.assistantIdentityNumberType = source.assistantIdentityNumberType ?? ''
  form.assistantIdentityNumber = source.assistantIdentityNumber ?? ''
}

// The form is filled once, from the first read; a later read (after an upload) refreshes the documents and the
// notice only, so nothing typed is lost. The values read from the membership form (E08-R04) fill only the fields that
// are still empty, see `fillBlanks`.
let populated = false
watch(query.data, (data) => {
  if (data === null) {
    return
  }
  view.value = data
  if (!populated) {
    applyForm(data)
    baseline = snapshot()
    populated = true
    draft.begin()
  }
})

const FORM_FIELDS = Object.keys(form).filter((key) => key !== 'branchId') as (keyof Form)[]

/** E08-R04: a field the user has not filled takes the value the API pre-filled from the form; what was typed stands. */
function fillBlanks(source: MembershipApplicationView): void {
  const values = source as unknown as Record<string, string | null>
  for (const key of FORM_FIELDS) {
    if (form[key].trim() === '') {
      form[key] = values[key] ?? ''
    }
  }
}

const flags = computed(() => new Map((view.value?.fieldExtractions ?? []).map((item) => [item.code, item])))

/** E06-R06: a field the form did not give (not found, or not valid) is flagged with the reason until the user completes it. */
function flagFor(code: keyof Form): string | undefined {
  const found = flags.value.get(code)
  if (found === undefined || form[code].trim() !== '') {
    return undefined
  }
  if (found.status === 'NotFound') {
    return `Needs attention: not found on the form. ${found.message ?? 'Capture it manually.'}`
  }
  if (found.status === 'Invalid') {
    return `Needs attention: ${found.message ?? 'the value read from the form is not valid.'}${found.extractedValue === null ? '' : ` Read from the form: ${found.extractedValue}.`} Correct it manually.`
  }
  return undefined
}

const unconfirmedExtraction = computed(() => view.value?.extraction?.status === 'Extracted' && !view.value.extraction.isConfirmed)
const extractionPending = computed(() => view.value?.extraction?.status === 'Pending')
const canChangeForm = computed(() => editable.value && session.hasAnyPermission('case.update'))

async function onExtractionChanged(): Promise<void> {
  try {
    const data = await getMembership(caseId.value)
    view.value = data
    const clean = snapshot() === baseline
    fillBlanks(data)
    if (clean) {
      baseline = snapshot()
      draft.rebase()
    }
  } catch (caught) {
    notice.value = { tone: 'danger', text: asApiError(caught).title }
  }
}

function onExtractionNotice(tone: 'success' | 'danger', text: string): void {
  notice.value = { tone, text }
}

// E08-R07: a first submission names the Business Information Manager; the resubmission of a requested correction
// does not, the case keeps its BIM.
const isCorrection = computed(() => view.value?.status === 'CorrectionRequested')

// The System Administrators the submission accepts (E08-R07), from the membership list: the case creation picker offers a
// capturer who is assigned the case themselves only themselves (client ruling 4b), which is not the submission's rule.
async function loadBimCandidates(query: { search: string; cursor: string | null }, signal: AbortSignal): Promise<AssigneeCandidatePage> {
  const page = await fetchReviewerCandidates(caseId.value, { search: query.search, cursor: query.cursor }, signal)
  return { items: page.items, nextCursor: page.nextCursor }
}

const editable = computed(() => view.value?.isEditable === true)
const canCapture = computed(() => editable.value && session.hasAnyPermission('membership.capture'))
const canUpload = computed(() => canCapture.value && session.hasAnyPermission('document.upload'))
const readOnlyFields = computed(() => !canCapture.value)

useUnsavedChanges(() => canCapture.value && snapshot() !== baseline)

const pageState = computed(() => {
  const state = query.state.value
  if (state === 'data' && view.value === null) {
    return 'loading' as const
  }
  return state
})
const notFound = computed(() => query.error.value?.status === 404)

// Validation for immediate feedback.
const attempted = ref(false)
const serverErrors = ref<FieldErrors>({})
const confirmedIdentity = ref(false)
const reasonIdentity = ref('')
const confirmedAssistant = ref(false)
const reasonAssistant = ref('')

// A read-only screen judges nothing, and a masked number (ADR-0028) is never judged: it is shown as the API returned it.
const HIDDEN_NUMBER = 'This number is hidden. Enter the full identity number to change it, or leave the application unchanged.'
// In an editable form a masked number blocks saving and submitting: it is never sent, and it never clears the stored number.
const identityError = computed(() =>
  readOnlyFields.value ? null : isMaskedIdentity(form.identityNumber) ? HIDDEN_NUMBER : identityProblem(form.identityNumberType as IdentityType | '', form.identityNumber, form.dateOfBirth, 'Identity number'),
)
const assistantIdentityError = computed(() =>
  readOnlyFields.value
    ? null
    : isMaskedIdentity(form.assistantIdentityNumber)
      ? HIDDEN_NUMBER
      : identityProblem(form.assistantIdentityNumberType as IdentityType | '', form.assistantIdentityNumber, '', 'Assistant identity number'),
)
const identityWarning = computed(() => needsWarning(form.identityNumberType as IdentityType | '', form.identityNumber))
const assistantWarning = computed(() => needsWarning(form.assistantIdentityNumberType as IdentityType | '', form.assistantIdentityNumber))

const requiredMessages: Record<string, string> = {
  branchId: 'Branch is required.',
  brokerageName: 'Full brokerage name is required.',
  fspRegistrationNo: 'FSP registration number is required.',
  businessEntityType: 'Business entity is required.',
  firstNames: 'First names are required.',
  surname: 'Surname is required.',
  title: 'Title is required.',
  statusInFsp: 'Status in FSP is required.',
  cellPhone: 'Cell phone number is required.',
  email: 'Email address is required.',
  identityNumberType: 'Identity type is required.',
  identityNumber: 'Identity number is required.',
}

const clientErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = {}
  for (const [field, message] of Object.entries(requiredMessages)) {
    if ((form as unknown as Record<string, string>)[field]?.trim() === '' && attempted.value) {
      errors[field] = [message]
    }
  }
  if (attempted.value && form.businessEntityType === 'Other' && form.businessEntityOther.trim() === '') {
    errors['businessEntityOther'] = ['Describe the business entity when Other is chosen.']
  }
  if (attempted.value && form.title === 'Other' && form.titleOther.trim() === '') {
    errors['titleOther'] = ['Describe the title when Other is chosen.']
  }
  if (attempted.value && !isCorrection.value && bim.value === null) {
    errors['assigneeUserId'] = ['Choose the Business Information Manager.']
  }
  if (attempted.value && form.assistantIdentityNumber.trim() !== '' && form.assistantIdentityNumberType === '') {
    errors['assistantIdentityNumberType'] = ['Identity type is required with an identity number.']
  }
  if (identityError.value !== null) {
    errors['identityNumber'] = [identityError.value]
  }
  if (assistantIdentityError.value !== null) {
    errors['assistantIdentityNumber'] = [assistantIdentityError.value]
  }
  return errors
})

function errorsFor(field: string): string[] {
  return [...(clientErrors.value[field] ?? []), ...(serverErrors.value[field] ?? [])]
}

const missingRequiredDocuments = computed(() => (view.value?.documents ?? []).filter((item) => item.required && !item.uploaded))
const blockers = computed(() => Object.keys(clientErrors.value).length > 0)
const warningsConfirmed = computed(
  () =>
    (!identityWarning.value || (confirmedIdentity.value && reasonIdentity.value.trim() !== '')) &&
    (!assistantWarning.value || (confirmedAssistant.value && reasonAssistant.value.trim() !== '')),
)

/**
 * Everything the error summary lists after a refused save or submit: the field errors found here and by the API, an
 * identity warning not yet confirmed with a reason, and the required documents still to upload.
 */
const summaryErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = {}
  for (const field of new Set([...Object.keys(clientErrors.value), ...Object.keys(serverErrors.value)])) {
    errors[field] = errorsFor(field)
  }
  if (attempted.value && identityWarning.value && !(confirmedIdentity.value && reasonIdentity.value.trim() !== '')) {
    errors['identityWarningReason'] = ['Confirm the identity number warning with a reason.']
  }
  if (attempted.value && assistantWarning.value && !(confirmedAssistant.value && reasonAssistant.value.trim() !== '')) {
    errors['assistantWarningReason'] = ["Confirm the assistant's identity number warning with a reason."]
  }
  if (attempted.value && missingRequiredDocuments.value.length > 0) {
    errors['documents'] = [`Upload ${missingRequiredDocuments.value.map((item) => item.name).join(' and ')} before submitting.`]
  }
  return errors
})
/** Set after a save or submit refused for its fields or documents, cleared when the summary is dismissed. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

// Actions.
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const uploading = ref(false)

function text(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function body(): MembershipSaveBody {
  return {
    version: view.value?.version ?? null,
    branchId: text(form.branchId),
    brokerageName: text(form.brokerageName),
    fspRegistrationNo: text(form.fspRegistrationNo),
    businessEntityType: text(form.businessEntityType),
    businessEntityOther: form.businessEntityType === 'Other' ? text(form.businessEntityOther) : null,
    telephone: text(form.telephone),
    fax: text(form.fax),
    physicalAddress: text(form.physicalAddress),
    physicalCode: text(form.physicalCode),
    postalAddress: text(form.postalAddress),
    postalCode: text(form.postalCode),
    firstNames: text(form.firstNames),
    surname: text(form.surname),
    knownAs: text(form.knownAs),
    title: text(form.title),
    titleOther: form.title === 'Other' ? text(form.titleOther) : null,
    identityNumberType: text(form.identityNumberType),
    identityNumber: text(form.identityNumber),
    dateOfBirth: text(form.dateOfBirth),
    highestQualification: text(form.highestQualification),
    dateOfEmployment: text(form.dateOfEmployment),
    statusInFsp: text(form.statusInFsp),
    cellPhone: text(form.cellPhone),
    directOfficeNumber: text(form.directOfficeNumber),
    directFax: text(form.directFax),
    email: text(form.email),
    assistantEmail: text(form.assistantEmail),
    assistantFullNames: text(form.assistantFullNames),
    assistantIdentityNumberType: text(form.assistantIdentityNumberType),
    assistantIdentityNumber: text(form.assistantIdentityNumber),
  }
}

async function fail(caught: unknown): Promise<void> {
  const error = asApiError(caught)
  serverErrors.value = error.fieldErrors
  const stale = error.code === 'concurrency.stale'
  const extractionRefused = error.code === EXTRACTION_PENDING || error.code === EXTRACTION_NOT_CONFIRMED
  if (!stale && !extractionRefused && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
    // The error summary lists each field the API refused, with a link to it.
    await showProblems()
    return
  }
  notice.value = {
    tone: 'danger',
    text: stale
      ? 'This application was changed by someone else. Reload the page to see the latest version.'
      : extractionRefused
        ? refusalMessage(error)
        : error.status === 403
          ? 'You are not permitted to do this.'
          : error.title,
  }
}

async function saveDraft(): Promise<void> {
  if (busy.value || identityError.value !== null || assistantIdentityError.value !== null) {
    return
  }
  busy.value = true
  serverErrors.value = {}
  notice.value = null
  showSummary.value = false
  try {
    const sent = snapshot()
    view.value = await saveMembership(caseId.value, body())
    baseline = sent
    draft.clear()
    draft.begin()
    notice.value = { tone: 'success', text: 'The draft is saved.' }
  } catch (caught) {
    await fail(caught)
  } finally {
    busy.value = false
  }
}

async function submit(): Promise<void> {
  attempted.value = true
  if (extractionPending.value || unconfirmedExtraction.value) {
    notice.value = {
      tone: 'danger',
      text: extractionPending.value
        ? 'The membership form is still being read. Submit when the read has finished.'
        : 'Review the values read from the membership form and confirm them before submitting.',
    }
    return
  }
  if (busy.value || blockers.value || !warningsConfirmed.value || missingRequiredDocuments.value.length > 0) {
    notice.value = null
    await showProblems()
    return
  }
  busy.value = true
  serverErrors.value = {}
  notice.value = null
  showSummary.value = false
  try {
    const sent = snapshot()
    const saved = await saveMembership(caseId.value, body())
    baseline = sent
    view.value = saved
    draft.clear()
    draft.begin()
    const confirmations: WarningConfirmation[] = []
    if (identityWarning.value) {
      confirmations.push({ rule: FOREIGN_IDENTITY_RULE, reason: reasonIdentity.value.trim() })
    }
    if (assistantWarning.value) {
      confirmations.push({ rule: ASSISTANT_FOREIGN_IDENTITY_RULE, reason: reasonAssistant.value.trim() })
    }
    const resubmission = saved.status === 'CorrectionRequested'
    view.value = await submitMembership(caseId.value, saved.version, confirmations, resubmission ? undefined : bim.value?.id)
    notice.value = {
      tone: 'success',
      text: resubmission
        ? 'The corrected application is sent back to the Business Information Manager.'
        : 'The application is submitted to the Business Information Manager.',
    }
  } catch (caught) {
    await fail(caught)
  } finally {
    busy.value = false
  }
}

function onUploaded(): void {
  uploading.value = false
  notice.value = { tone: 'success', text: 'The document is uploaded and is being scanned.' }
  void query.reload()
}

const existingNotice = computed(() => {
  const found = view.value?.existingBrokerage
  if (found === null || found === undefined || !found.exists) {
    return null
  }
  return found.name === null
    ? 'A brokerage with this FSP registration number is already registered.'
    : `A brokerage with this FSP registration number is already registered: ${found.name}${found.code === null ? '' : ` (${found.code})`}. The application is linked to it.`
})
useShortcuts([{ keys: 'Mod+S', description: 'Save draft', handler: () => void saveDraft(), when: () => view.value !== null }])
</script>

<template>
  <PageHeader
    title="Membership application"
    :breadcrumb="[{ label: 'Cases', to: '/cases' }, { label: 'Case', to: `/cases/${caseId}` }, { label: 'Membership application' }]"
    show-back
    :back-fallback="`/cases/${caseId}`"
  >
    <template #actions>
      <div
        v-if="view !== null && canCapture"
        class="button-row capture-actions"
      >
        <RouterLink
          class="button"
          :to="`/cases/${caseId}`"
        >
          Cancel
        </RouterLink>
        <button
          type="button"
          class="button"
          :disabled="busy"
          @click="saveDraft"
        >
          Save draft
        </button>
        <button
          type="submit"
          form="membership-capture-form"
          class="button button--primary"
          :disabled="busy"
        >
          {{ busy ? 'Working' : isCorrection ? 'Resubmit to BIM' : 'Submit to BIM' }}
        </button>
      </div>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="pageState"
      :error-message="notFound ? 'Membership case not found' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="No membership application has been captured for this case."
      @retry="query.reload"
    >
      <form
        v-if="view !== null"
        id="membership-capture-form"
        class="stack"
        novalidate
        @submit.prevent="submit"
      >
        <FormDraftNotice
          :offer="draft.offer.value"
          :reenter="draft.reenter.value"
          @restore="draft.restore"
          @discard="draft.discard"
          @dismiss="draft.dismissReenter"
        />
        <FormErrorSummary
          v-if="showSummary"
          ref="summary"
          :errors="summaryErrors"
          @dismiss="showSummary = false"
        />
        <ToastMessage
          v-if="notice !== null"
          :tone="notice.tone"
          @dismiss="notice = null"
        >
          {{ notice.text }}
        </ToastMessage>
        <div class="status-line">
          <StatusPill
            :status="view.status"
            :label="statusLabel(view.status)"
            :tone="statusTone(view.status)"
          />
          <template v-if="view.membershipNumber !== null">
            <span>Membership number {{ view.membershipNumber }}</span>
            <CopyValueButton
              :value="view.membershipNumber"
              label="Copy membership number"
            />
          </template>
        </div>
        <ToastMessage
          v-if="isCorrection"
          tone="warning"
          :dismissible="false"
        >
          The Business Information Manager asked for a correction. Make the changes, then resubmit.
          <template v-if="view.decisionReason !== null">
            Reason: {{ view.decisionReason }}
          </template>
          <template v-else>
            The reason is in the description of the correction task on this case.
          </template>
        </ToastMessage>
        <ToastMessage
          v-else-if="view.status === 'Rejected' && view.decisionReason !== null"
          tone="danger"
          :dismissible="false"
        >
          Rejected: {{ view.decisionReason }}
        </ToastMessage>
        <ToastMessage
          v-if="!editable"
          tone="warning"
          :dismissible="false"
        >
          This application can no longer be edited.
        </ToastMessage>

        <MembershipExtractionPanel
          :case-id="caseId"
          :summary="view.extraction"
          :can-change="canChangeForm"
          @changed="onExtractionChanged"
          @notice="onExtractionNotice"
        />

        <section
          class="card"
          aria-labelledby="section-brokerage"
        >
          <h2 id="section-brokerage">
            Brokerage details
          </h2>
          <div class="form-grid">
            <LookupSelect
              v-model="form.branchId"
              name="branchId"
              list="branches"
              label="Branch"
              hint="Pre-filled with your own branch."
              :errors="errorsFor('branchId')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.brokerageName"
              name="brokerageName"
              label="Full brokerage name"
              required
              :maxlength="150"
              :hint="flagFor('brokerageName')"
              :errors="errorsFor('brokerageName')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.fspRegistrationNo"
              name="fspRegistrationNo"
              label="FSP registration number"
              :spellcheck="false"
              required
              :maxlength="30"
              :hint="flagFor('fspRegistrationNo')"
              :errors="errorsFor('fspRegistrationNo')"
              :disabled="readOnlyFields"
            />
            <SelectInput
              v-model="form.businessEntityType"
              name="businessEntityType"
              label="Business entity"
              required
              :options="[{ value: '', label: 'Choose' }, ...ENTITY_TYPES]"
              :hint="flagFor('businessEntityType')"
              :errors="errorsFor('businessEntityType')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-if="form.businessEntityType === 'Other'"
              v-model="form.businessEntityOther"
              name="businessEntityOther"
              label="Describe the business entity"
              required
              :maxlength="100"
              :hint="flagFor('businessEntityOther')"
              :errors="errorsFor('businessEntityOther')"
              :disabled="readOnlyFields"
            />
          </div>
          <p
            v-if="existingNotice !== null"
            class="notice"
            role="status"
          >
            {{ existingNotice }}
          </p>
        </section>

        <section
          class="card"
          aria-labelledby="section-fsp-contact"
        >
          <h2 id="section-fsp-contact">
            FSP contact details
          </h2>
          <div class="form-grid">
            <TextInput
              v-model="form.telephone"
              name="telephone"
              label="Telephone"
              type="tel"
              :maxlength="20"
              :hint="flagFor('telephone')"
              :errors="errorsFor('telephone')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.fax"
              name="fax"
              label="Fax"
              type="tel"
              :maxlength="20"
              :hint="flagFor('fax')"
              :errors="errorsFor('fax')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.physicalAddress"
              name="physicalAddress"
              label="Physical address"
              :maxlength="500"
              :hint="flagFor('physicalAddress')"
              :errors="errorsFor('physicalAddress')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.physicalCode"
              name="physicalCode"
              label="Physical code"
              :spellcheck="false"
              :maxlength="10"
              :hint="flagFor('physicalCode')"
              :errors="errorsFor('physicalCode')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.postalAddress"
              name="postalAddress"
              label="Postal address"
              :maxlength="500"
              :hint="flagFor('postalAddress')"
              :errors="errorsFor('postalAddress')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.postalCode"
              name="postalCode"
              label="Postal code"
              :spellcheck="false"
              :maxlength="10"
              :hint="flagFor('postalCode')"
              :errors="errorsFor('postalCode')"
              :disabled="readOnlyFields"
            />
          </div>
        </section>

        <section
          class="card"
          aria-labelledby="section-advisor"
        >
          <h2 id="section-advisor">
            Financial Adviser personal details
          </h2>
          <div class="form-grid">
            <TextInput
              v-model="form.firstNames"
              name="firstNames"
              label="First names"
              required
              :maxlength="100"
              :hint="flagFor('firstNames')"
              :errors="errorsFor('firstNames')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.surname"
              name="surname"
              label="Surname"
              required
              :maxlength="100"
              :hint="flagFor('surname')"
              :errors="errorsFor('surname')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.knownAs"
              name="knownAs"
              label="Known as"
              :maxlength="100"
              :hint="flagFor('knownAs')"
              :errors="errorsFor('knownAs')"
              :disabled="readOnlyFields"
            />
            <SelectInput
              v-model="form.title"
              name="title"
              label="Title"
              required
              :options="[{ value: '', label: 'Choose' }, ...TITLES]"
              :hint="flagFor('title')"
              :errors="errorsFor('title')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-if="form.title === 'Other'"
              v-model="form.titleOther"
              name="titleOther"
              label="Describe the title"
              required
              :maxlength="100"
              :hint="flagFor('titleOther')"
              :errors="errorsFor('titleOther')"
              :disabled="readOnlyFields"
            />
            <SelectInput
              v-model="form.identityNumberType"
              name="identityNumberType"
              label="Identity type"
              required
              :options="[{ value: '', label: 'Choose' }, ...IDENTITY_TYPES]"
              :hint="flagFor('identityNumberType')"
              :errors="errorsFor('identityNumberType')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.identityNumber"
              name="identityNumber"
              label="Identity number"
              :spellcheck="false"
              :inputmode="form.identityNumberType === 'SouthAfricanId' ? 'numeric' : undefined"
              required
              :maxlength="20"
              :hint="flagFor('identityNumber')"
              :errors="errorsFor('identityNumber')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.dateOfBirth"
              name="dateOfBirth"
              label="Date of birth"
              type="date"
              :hint="flagFor('dateOfBirth')"
              :errors="errorsFor('dateOfBirth')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.highestQualification"
              name="highestQualification"
              label="Highest qualification"
              :maxlength="150"
              :hint="flagFor('highestQualification')"
              :errors="errorsFor('highestQualification')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.dateOfEmployment"
              name="dateOfEmployment"
              label="Date of employment"
              type="date"
              :hint="flagFor('dateOfEmployment')"
              :errors="errorsFor('dateOfEmployment')"
              :disabled="readOnlyFields"
            />
            <SelectInput
              v-model="form.statusInFsp"
              name="statusInFsp"
              label="Status in FSP"
              required
              :options="[{ value: '', label: 'Choose' }, ...STATUSES_IN_FSP]"
              :hint="flagFor('statusInFsp')"
              :errors="errorsFor('statusInFsp')"
              :disabled="readOnlyFields"
            />
          </div>
          <div
            v-if="identityWarning"
            class="notice notice--warning"
            role="group"
            aria-label="Identity number warning"
          >
            <p>The identity number is a foreign ID or passport number and cannot be checked. Confirm it is correct and say why.</p>
            <CheckboxInput
              v-model="confirmedIdentity"
              label="I confirm this identity number is correct"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="reasonIdentity"
              name="identityWarningReason"
              label="Reason"
              :maxlength="500"
              :disabled="readOnlyFields"
              :errors="attempted && !(confirmedIdentity && reasonIdentity.trim() !== '') ? ['Confirm the warning with a reason.'] : []"
            />
          </div>
        </section>

        <section
          class="card"
          aria-labelledby="section-advisor-contact"
        >
          <h2 id="section-advisor-contact">
            Financial Adviser contact details
          </h2>
          <div class="form-grid">
            <TextInput
              v-model="form.cellPhone"
              name="cellPhone"
              label="Cell phone"
              type="tel"
              required
              :maxlength="20"
              :hint="flagFor('cellPhone')"
              :errors="errorsFor('cellPhone')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.directOfficeNumber"
              name="directOfficeNumber"
              label="Direct office number"
              type="tel"
              :maxlength="20"
              :hint="flagFor('directOfficeNumber')"
              :errors="errorsFor('directOfficeNumber')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.directFax"
              name="directFax"
              label="Direct fax"
              :maxlength="20"
              :hint="flagFor('directFax')"
              :errors="errorsFor('directFax')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.email"
              name="email"
              label="Email address"
              type="email"
              required
              :maxlength="254"
              :hint="flagFor('email')"
              :errors="errorsFor('email')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.assistantFullNames"
              name="assistantFullNames"
              label="Assistant full names"
              :maxlength="150"
              :hint="flagFor('assistantFullNames')"
              :errors="errorsFor('assistantFullNames')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.assistantEmail"
              name="assistantEmail"
              label="Assistant email address"
              type="email"
              :maxlength="254"
              :hint="flagFor('assistantEmail')"
              :errors="errorsFor('assistantEmail')"
              :disabled="readOnlyFields"
            />
            <SelectInput
              v-model="form.assistantIdentityNumberType"
              name="assistantIdentityNumberType"
              label="Assistant identity type"
              :options="[{ value: '', label: 'Choose' }, ...IDENTITY_TYPES]"
              :hint="flagFor('assistantIdentityNumberType')"
              :errors="errorsFor('assistantIdentityNumberType')"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="form.assistantIdentityNumber"
              name="assistantIdentityNumber"
              label="Assistant identity number"
              :spellcheck="false"
              :inputmode="form.assistantIdentityNumberType === 'SouthAfricanId' ? 'numeric' : undefined"
              :maxlength="20"
              :hint="flagFor('assistantIdentityNumber')"
              :errors="errorsFor('assistantIdentityNumber')"
              :disabled="readOnlyFields"
            />
          </div>
          <div
            v-if="assistantWarning"
            class="notice notice--warning"
            role="group"
            aria-label="Assistant identity number warning"
          >
            <p>The assistant's identity number is a foreign ID or passport number and cannot be checked. Confirm it is correct and say why.</p>
            <CheckboxInput
              v-model="confirmedAssistant"
              label="I confirm the assistant's identity number is correct"
              :disabled="readOnlyFields"
            />
            <TextInput
              v-model="reasonAssistant"
              name="assistantWarningReason"
              label="Reason"
              :maxlength="500"
              :disabled="readOnlyFields"
              :errors="attempted && !(confirmedAssistant && reasonAssistant.trim() !== '') ? ['Confirm the warning with a reason.'] : []"
            />
          </div>
        </section>

        <section
          class="card"
          aria-labelledby="section-documents"
        >
          <h2 id="section-documents">
            Supporting documents
          </h2>
          <ul class="documents">
            <li
              v-for="item in view.documents"
              :key="item.code"
            >
              <span>{{ item.name }} ({{ item.required ? 'required' : 'optional' }})</span>
              <StatusPill
                :status="item.uploaded ? 'Uploaded' : 'Missing'"
                :tone="item.uploaded ? 'success' : item.required ? 'danger' : 'neutral'"
              />
            </li>
          </ul>
          <p
            v-if="attempted && missingRequiredDocuments.length > 0"
            :id="fieldId('documents')"
            class="notice notice--danger"
            role="alert"
            tabindex="-1"
          >
            Upload {{ missingRequiredDocuments.map((item) => item.name).join(' and ') }} before submitting.
          </p>
          <div class="button-row">
            <button
              v-if="canUpload"
              type="button"
              class="button"
              @click="uploading = true"
            >
              Upload document
            </button>
          </div>
        </section>

        <section
          v-if="canCapture && !isCorrection"
          class="card"
          aria-labelledby="section-bim"
        >
          <h2 id="section-bim">
            Submit to the Business Information Manager
          </h2>
          <AssigneePicker
            v-model="bim"
            name="assigneeUserId"
            label="Business Information Manager"
            :load="loadBimCandidates"
            :errors="errorsFor('assigneeUserId')"
          />
        </section>

        <div
          v-if="canCapture"
          class="button-row capture-actions"
        >
          <RouterLink
            class="button"
            :to="`/cases/${caseId}`"
          >
            Cancel
          </RouterLink>
          <button
            type="button"
            class="button"
            :disabled="busy"
            @click="saveDraft"
          >
            Save draft
          </button>
          <button
            type="submit"
            class="button button--primary"
            :disabled="busy"
          >
            {{ busy ? 'Working' : isCorrection ? 'Resubmit to BIM' : 'Submit to BIM' }}
          </button>
        </div>
      </form>
    </ViewState>
    <DocumentUploadDialog
      v-if="uploading"
      :case-id="caseId"
      :preselected-type-id="missingRequiredDocuments[0]?.documentTypeId ?? ''"
      @uploaded="onUploaded"
      @cancel="uploading = false"
    />
  </div>
</template>

<style scoped>
.capture-actions {
  justify-content: flex-end;
}

.status-line {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  color: var(--text-secondary);
}

.notice {
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-info);
  border-radius: var(--radius-control);
  background: var(--status-info-soft);
  color: var(--text-primary);
}

.notice--warning {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  border-color: var(--status-warning);
  background: var(--status-warning-soft);
}

.notice--warning p {
  margin: 0;
}

.notice--danger {
  border-color: var(--status-danger);
  background: var(--status-danger-soft);
}

.documents {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.documents li {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}
</style>
