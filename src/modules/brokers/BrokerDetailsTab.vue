<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { FieldErrors } from '../../api/client'
import { fetchLookup, type LookupItem } from '../../api/lookups'
import CheckboxInput from '../../components/CheckboxInput.vue'
import FormDraftNotice from '../../components/FormDraftNotice.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import FormField from '../../components/FormField.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useFormDraft } from '../../composables/useFormDraft'
import { requestFormSubmit, useShortcuts } from '../../composables/useShortcuts'
import { useSessionStore } from '../../stores/session'
import IdentityNumbersAction from './IdentityNumbersAction.vue'
import { BROKER_DETAILS_DRAFT_EXCLUDED, BROKER_MANAGE, formFrom, inputFrom, validateForm, type BrokerDetailsForm } from './brokerDetails'
import { BROKER_TITLES, getBrokerDetails, getBrokerIdentityNumbers, saveBrokerDetails, type BrokerDetails, type BrokerIdentityNumbers } from './brokersApi'

/**
 * The Broker Details tab of the broker profile (E09-R03, E09-R14, E09-R15, E09-AC12; W082): the 35 fields of the BRS 27 October
 * Broker Details table in its order, read-only for a user holding `content.view` and editable for one holding `broker.manage`.
 * Status replaces the earlier Inactive tick box. POPIA Compliant is a tick box that shows and requires the consent date while
 * ticked and clears it when cleared. The identity numbers and the membership number are shown, never edited; the identity numbers
 * arrive masked. A save sends every field with the version read; the API's field errors are shown against the fields, and a
 * change by someone else is answered with an offer to reload.
 */
const props = defineProps<{ brokerId: string }>()
const emit = defineEmits<{ saved: [details: BrokerDetails] }>()

const session = useSessionStore()
const query = useApiQuery((signal) => getBrokerDetails(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId] })
const canManage = computed(() => session.hasAnyPermission(BROKER_MANAGE))

const editing = ref(false)
const saving = ref(false)
const errors = ref<FieldErrors>({})
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const stale = ref(false)
/** Set after a save refused for its fields: the summary lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const form = reactive<BrokerDetailsForm>(formFrom(emptyDetails()))
const classifications = ref<LookupItem[]>([])
const statuses = ref<LookupItem[]>([])
const listsFailed = ref(false)

/**
 * The identity numbers in clear (E09-R11, E09-AC03), held only here: not in a store, storage, a URL or a log, and dropped on Hide,
 * on a reload, when the broker changes, after a save and when the tab is left. The API records each read in the audit trail.
 */
const revealed = ref<BrokerIdentityNumbers | null>(null)
const revealing = ref(false)
const revealError = ref<string | null>(null)
let revealRun = 0

function hideNumbers(): void {
  revealRun += 1
  revealed.value = null
  revealing.value = false
  revealError.value = null
}

async function showNumbers(): Promise<void> {
  const run = ++revealRun
  revealing.value = true
  revealError.value = null
  try {
    const numbers = await getBrokerIdentityNumbers(props.brokerId)
    if (run === revealRun) {
      revealed.value = numbers
    }
  } catch (caught) {
    if (run === revealRun) {
      const error = asApiError(caught)
      revealError.value = error.code === 'broker.not-found' ? 'The broker was not found.' : error.title
    }
  } finally {
    if (run === revealRun) {
      revealing.value = false
    }
  }
}

watch(() => props.brokerId, hideNumbers)
onBeforeUnmount(hideNumbers)

function emptyDetails(): BrokerDetails {
  return {
    id: '', code: '', version: 0, isActive: true, title: null, titleOther: null, firstNames: '', surname: '', knownAs: null,
    brokerage: { id: '', code: '', name: '' }, principal: null, popiaCompliant: false, popiaConsentDate: null, dateOfBirth: null,
    identityNumber: null, fspNumber: null, membershipNumber: null, dateAccepted: null, classification: null, status: null,
    brokerRating: null, area: null, postalAddress: null, physicalAddress: null, postalCode: null, telephone: null, cellPhone: null,
    fax: null, email: null, assistantFullNames: null, assistantIdNumber: null, emailAssistant: null, brokerConsultant: null,
    bcAsOf: null, marketingAssistant: null, sendSms: false, smsCom: false, smsCell: false, referredBy: null, comment: null,
    brokersPerBrokerage: 0,
  }
}

async function loadLists(): Promise<void> {
  listsFailed.value = false
  try {
    const [classification, status] = await Promise.all([fetchLookup('broker-classifications', {}), fetchLookup('broker-statuses', {})])
    classifications.value = classification.items
    statuses.value = status.items
  } catch {
    listsFailed.value = true
  }
}

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value && JSON.stringify(form) !== editStart)

/**
 * ADR-0067: the unsaved changes of an edit, kept in the tab's session for this broker and offered when the tab opens. Restore
 * starts the edit with them; the save still sends the version read, so the API's version check applies as to any other save.
 */
const draft = useFormDraft<BrokerDetailsForm>({
  form: 'broker-details',
  record: () => props.brokerId,
  values: () => ({ ...form }),
  apply: (changes) => {
    Object.assign(form, changes)
  },
  excluded: BROKER_DETAILS_DRAFT_EXCLUDED,
  version: () => query.data.value?.version ?? null,
  active: () => editing.value,
})

watch(
  () => query.data.value,
  (current) => {
    if (current !== null && canManage.value && !editing.value) {
      draft.begin(formFrom(current))
    }
  },
  { immediate: true },
)

function restoreDraft(): void {
  startEdit()
  draft.restore()
}

function startEdit(): void {
  const current = query.data.value
  if (current === null) {
    return
  }
  Object.assign(form, formFrom(current))
  editStart = JSON.stringify(form)
  errors.value = {}
  notice.value = null
  stale.value = false
  editing.value = true
  void loadLists()
}

function cancel(): void {
  editing.value = false
  showSummary.value = false
  errors.value = {}
  stale.value = false
  // The changes are dropped, so the draft of them goes too.
  draft.discard()
}

/** E09-R14: clearing the tick box clears the consent date. */
watch(
  () => form.popiaCompliant,
  (ticked) => {
    if (!ticked) {
      form.popiaConsentDate = ''
    }
  },
)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

async function save(): Promise<void> {
  const current = query.data.value
  if (current === null || !canManage.value) {
    return
  }
  const found = validateForm(form)
  errors.value = found
  if (Object.keys(found).length > 0) {
    notice.value = null
    await showProblems()
    return
  }
  saving.value = true
  notice.value = null
  showSummary.value = false
  stale.value = false
  try {
    const saved = await saveBrokerDetails(props.brokerId, inputFrom(form, current.version))
    draft.clear()
    query.data.value = saved
    hideNumbers()
    editing.value = false
    emit('saved', saved)
    notice.value = { tone: 'success', text: 'The broker details were saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    stale.value = error.code === 'concurrency.stale'
    if (!stale.value && Object.keys(error.fieldErrors).length > 0) {
      notice.value = null
    } else {
      notice.value = { tone: 'danger', text: stale.value ? 'Someone else changed this broker since you opened it. Reload to see their changes.' : error.title }
    }
  } finally {
    saving.value = false
  }
  if (!stale.value && Object.keys(errors.value).length > 0 && editing.value) {
    await showProblems()
  }
}

async function reload(): Promise<void> {
  hideNumbers()
  editing.value = false
  showSummary.value = false
  errors.value = {}
  notice.value = null
  stale.value = false
  await query.reload()
}

function fieldErrors(field: string): string[] {
  return errors.value[field] ?? []
}

/** The options of a list, with the record already chosen kept when the list no longer offers it. */
function options(items: readonly LookupItem[], chosen: LookupItem | null): SelectOption[] {
  const list = items.map((item) => ({ value: item.id, label: item.name }))
  if (chosen !== null && !list.some((item) => item.value === chosen.id)) {
    list.push({ value: chosen.id, label: chosen.name })
  }
  return [{ value: '', label: 'Not recorded' }, ...list]
}

const classificationOptions = computed(() => options(classifications.value, query.data.value?.classification ?? null))
const statusOptions = computed(() => options(statuses.value, query.data.value?.status ?? null))
const TITLE_OPTIONS: readonly SelectOption[] = [{ value: '', label: 'Not recorded' }, ...BROKER_TITLES.map((title) => ({ value: title, label: title }))]

function dash(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? '–' : value
}

function yesNo(value: boolean): string {
  return value ? 'Yes' : 'No'
}

interface Field {
  label: string
  value: string
  /** The identity number field carries the Show and Hide action. */
  reveal?: boolean
}

const identityShown = computed(() => (revealed.value === null ? null : dash(revealed.value.identityNumber)))
const assistantIdShown = computed(() => (revealed.value === null ? null : dash(revealed.value.assistantIdNumber)))

/** The 35 fields in the order of E09-R03, with the consent date after the POPIA tick box while it is ticked. */
const fields = computed<Field[]>(() => {
  const v = query.data.value
  if (v === null) {
    return []
  }
  const title = v.title === 'Other' && v.titleOther !== null ? `Other: ${v.titleOther}` : v.title
  const list: Field[] = [
    { label: 'Title', value: dash(title) },
    { label: 'Broker full name', value: v.firstNames },
    { label: 'Broker surname', value: v.surname },
    { label: 'Known as', value: dash(v.knownAs) },
    { label: 'Brokerage', value: v.brokerage.name },
    { label: 'Principal', value: dash(v.principal) },
    { label: 'POPIA compliant', value: yesNo(v.popiaCompliant) },
  ]
  if (v.popiaCompliant) {
    list.push({ label: 'POPIA consent date', value: dash(v.popiaConsentDate) })
  }
  list.push(
    { label: 'Date of birth', value: dash(v.dateOfBirth) },
    { label: 'ID number', value: identityShown.value ?? dash(v.identityNumber), reveal: true },
    { label: 'FSP number', value: dash(v.fspNumber) },
    { label: 'IFAnet membership number', value: dash(v.membershipNumber) },
    { label: 'Date accepted', value: dash(v.dateAccepted) },
    { label: 'Classification', value: dash(v.classification?.name) },
    { label: 'Status', value: dash(v.status?.name) },
    { label: 'Broker rating', value: dash(v.brokerRating) },
    { label: 'Area', value: dash(v.area) },
    { label: 'Postal address', value: dash(v.postalAddress) },
    { label: 'Physical address', value: dash(v.physicalAddress) },
    { label: 'Postal code', value: dash(v.postalCode) },
    { label: 'Tel', value: dash(v.telephone) },
    { label: 'Cell', value: dash(v.cellPhone) },
    { label: 'Fax', value: dash(v.fax) },
    { label: 'Email', value: dash(v.email) },
    { label: 'Assistant name', value: dash(v.assistantFullNames) },
    { label: 'Assistant ID number', value: assistantIdShown.value ?? dash(v.assistantIdNumber) },
    { label: 'Assistant email', value: dash(v.emailAssistant) },
    { label: 'Broker Consultant', value: dash(v.brokerConsultant?.name) },
    { label: 'BC as of', value: dash(v.bcAsOf) },
    { label: 'Marketing Assistant', value: dash(v.marketingAssistant?.name) },
    { label: 'Send SMS', value: yesNo(v.sendSms) },
    { label: 'SMS Com', value: yesNo(v.smsCom) },
    { label: 'SMS Cell', value: yesNo(v.smsCell) },
    { label: 'Referred by', value: dash(v.referredBy) },
    { label: 'Comment', value: dash(v.comment) },
    { label: 'Brokers per brokerage', value: String(v.brokersPerBrokerage) },
  )
  return list
})
useShortcuts([
  {
    keys: 'Mod+S',
    description: 'Save',
    handler: () => {
      requestFormSubmit(document.querySelector<HTMLFormElement>('#broker-details-form'))
    },
    when: () => editing.value,
  },
])
</script>

<template>
  <section
    class="card"
    aria-labelledby="broker-details-title"
  >
    <div class="heading">
      <h2 id="broker-details-title">
        Broker Details
      </h2>
      <button
        v-if="canManage && !editing && query.state.value === 'data'"
        type="button"
        class="button"
        @click="startEdit"
      >
        Edit
      </button>
    </div>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="Broker not found"
      @retry="reload"
    >
      <FormDraftNotice
        :offer="draft.offer.value"
        :reenter="draft.reenter.value"
        @restore="restoreDraft"
        @discard="draft.discard"
        @dismiss="draft.dismissReenter"
      />
      <FormErrorSummary
        v-if="showSummary && editing"
        ref="summary"
        :errors="errors"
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
          Reload
        </button>
      </ToastMessage>
      <p
        v-if="revealed !== null"
        class="note"
        role="status"
      >
        The identity numbers are shown in clear. This view is recorded.
      </p>
      <p
        v-if="revealError !== null"
        class="note"
        role="alert"
      >
        {{ revealError }}
      </p>
      <p
        v-if="!canManage"
        class="note read-only-note"
      >
        Read-only: your role can view this broker but cannot change broker details, contracts or consent. The SMS boxes record the
        broker's communication preference only: IFALink sends no SMS. ID numbers are shown masked; only users who may manage brokers
        can reveal them.
      </p>
      <dl
        v-if="!editing"
        class="fields"
        aria-label="Broker details"
      >
        <div
          v-for="field in fields"
          :key="field.label"
        >
          <dt>{{ field.label }}</dt>
          <dd>
            {{ field.value }}
            <IdentityNumbersAction
              v-if="field.reveal === true && canManage"
              :shown="revealed !== null"
              :busy="revealing"
              @show="showNumbers"
              @hide="hideNumbers"
            />
          </dd>
        </div>
      </dl>
      <form
        v-else-if="query.data.value !== null"
        id="broker-details-form"
        class="stack"
        novalidate
        aria-label="Edit broker details"
        @submit.prevent="save"
      >
        <p
          v-if="listsFailed"
          class="note"
          role="alert"
        >
          The classification and status lists could not be read.
          <button
            type="button"
            class="button"
            @click="loadLists"
          >
            Try again
          </button>
        </p>
        <div class="button-row details-actions">
          <button
            type="button"
            class="button"
            :disabled="saving"
            @click="cancel"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="button button--primary"
            :disabled="saving"
          >
            Save
          </button>
        </div>
        <fieldset class="details-group">
          <legend>Broker</legend>
          <div class="form-grid details-group__grid">
            <SelectInput
              v-model="form.title"
              name="title"
              label="Title"
              :options="TITLE_OPTIONS"
              :errors="fieldErrors('title')"
            />
            <TextInput
              v-if="form.title === 'Other'"
              v-model="form.titleOther"
              name="titleOther"
              label="Other title"
              required
              :maxlength="100"
              :errors="fieldErrors('titleOther')"
            />
            <TextInput
              v-model="form.firstNames"
              name="firstNames"
              label="Broker full name"
              required
              :maxlength="150"
              :errors="fieldErrors('firstNames')"
            />
            <TextInput
              v-model="form.surname"
              name="surname"
              label="Broker surname"
              required
              :maxlength="150"
              :errors="fieldErrors('surname')"
            />
            <TextInput
              v-model="form.knownAs"
              name="knownAs"
              label="Known as"
              :maxlength="150"
              :errors="fieldErrors('knownAs')"
            />
            <LookupSelect
              v-model="form.brokerageId"
              name="brokerageId"
              list="brokerages"
              label="Brokerage"
              :errors="fieldErrors('brokerageId')"
            />
            <TextInput
              v-model="form.principal"
              name="principal"
              label="Principal"
              :maxlength="150"
              :errors="fieldErrors('principal')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>POPIA consent</legend>
          <div class="form-grid details-group__grid">
            <CheckboxInput
              v-model="form.popiaCompliant"
              name="popiaCompliant"
              label="POPIA compliant"
              :errors="fieldErrors('popiaCompliant')"
            />
            <TextInput
              v-if="form.popiaCompliant"
              v-model="form.popiaConsentDate"
              name="popiaConsentDate"
              label="POPIA consent date"
              type="date"
              required
              :errors="fieldErrors('popiaConsentDate')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>Identity and membership</legend>
          <div class="form-grid details-group__grid">
            <TextInput
              v-model="form.dateOfBirth"
              name="dateOfBirth"
              label="Date of birth"
              type="date"
              :errors="fieldErrors('dateOfBirth')"
            />
            <div class="readonly">
              <span class="readonly__label">ID number</span>
              <span>{{ identityShown ?? dash(query.data.value.identityNumber) }}</span>
              <IdentityNumbersAction
                v-if="canManage"
                :shown="revealed !== null"
                :busy="revealing"
                @show="showNumbers"
                @hide="hideNumbers"
              />
            </div>
            <TextInput
              v-model="form.fspNumber"
              name="fspNumber"
              label="FSP number"
              :spellcheck="false"
              :maxlength="30"
              :errors="fieldErrors('fspNumber')"
            />
            <div class="readonly">
              <span class="readonly__label">IFAnet membership number</span>
              <span>{{ dash(query.data.value.membershipNumber) }}</span>
            </div>
            <TextInput
              v-model="form.dateAccepted"
              name="dateAccepted"
              label="Date accepted"
              type="date"
              :errors="fieldErrors('dateAccepted')"
            />
            <SelectInput
              v-model="form.classificationId"
              name="classificationId"
              label="Classification"
              :options="classificationOptions"
              :errors="fieldErrors('classificationId')"
            />
            <SelectInput
              v-model="form.statusId"
              name="statusId"
              label="Status"
              :options="statusOptions"
              :errors="fieldErrors('statusId')"
            />
            <TextInput
              v-model="form.brokerRating"
              name="brokerRating"
              label="Broker rating"
              :maxlength="20"
              :errors="fieldErrors('brokerRating')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>Contact and addresses</legend>
          <div class="form-grid details-group__grid">
            <TextInput
              v-model="form.area"
              name="area"
              label="Area"
              :maxlength="150"
              :errors="fieldErrors('area')"
            />
            <TextInput
              v-model="form.postalAddress"
              name="postalAddress"
              label="Postal address"
              :maxlength="500"
              :errors="fieldErrors('postalAddress')"
            />
            <TextInput
              v-model="form.physicalAddress"
              name="physicalAddress"
              label="Physical address"
              :maxlength="500"
              :errors="fieldErrors('physicalAddress')"
            />
            <TextInput
              v-model="form.postalCode"
              name="postalCode"
              label="Postal code"
              :spellcheck="false"
              :maxlength="10"
              :errors="fieldErrors('postalCode')"
            />
            <TextInput
              v-model="form.telephone"
              name="telephone"
              label="Tel"
              type="tel"
              :maxlength="20"
              :errors="fieldErrors('telephone')"
            />
            <TextInput
              v-model="form.cellPhone"
              name="cellPhone"
              label="Cell"
              type="tel"
              :maxlength="20"
              :errors="fieldErrors('cellPhone')"
            />
            <TextInput
              v-model="form.fax"
              name="fax"
              label="Fax"
              type="tel"
              :maxlength="20"
              :errors="fieldErrors('fax')"
            />
            <TextInput
              v-model="form.email"
              name="email"
              label="Email"
              type="email"
              :maxlength="254"
              :errors="fieldErrors('email')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>Assistant</legend>
          <div class="form-grid details-group__grid">
            <TextInput
              v-model="form.assistantFullNames"
              name="assistantFullNames"
              label="Assistant name"
              :maxlength="150"
              :errors="fieldErrors('assistantFullNames')"
            />
            <div class="readonly">
              <span class="readonly__label">Assistant ID number</span>
              <span>{{ assistantIdShown ?? dash(query.data.value.assistantIdNumber) }}</span>
            </div>
            <TextInput
              v-model="form.emailAssistant"
              name="emailAssistant"
              label="Assistant email"
              type="email"
              :maxlength="254"
              :errors="fieldErrors('emailAssistant')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>Broker Consultant and Marketing Assistant</legend>
          <div class="form-grid details-group__grid">
            <LookupSelect
              v-model="form.brokerConsultantStaffId"
              name="brokerConsultantStaffId"
              list="staff"
              role-type="BrokerConsultant"
              label="Broker Consultant"
              :errors="fieldErrors('brokerConsultantStaffId')"
            />
            <TextInput
              v-model="form.bcAsOf"
              name="bcAsOf"
              label="BC as of"
              type="date"
              :errors="fieldErrors('bcAsOf')"
            />
            <LookupSelect
              v-model="form.marketingAssistantStaffId"
              name="marketingAssistantStaffId"
              list="staff"
              role-type="MarketingAssistant"
              label="Marketing Assistant"
              :errors="fieldErrors('marketingAssistantStaffId')"
            />
          </div>
        </fieldset>
        <fieldset class="details-group">
          <legend>Communication and notes</legend>
          <div class="form-grid details-group__grid">
            <CheckboxInput
              v-model="form.sendSms"
              name="sendSms"
              label="Send SMS"
              :errors="fieldErrors('sendSms')"
            />
            <CheckboxInput
              v-model="form.smsCom"
              name="smsCom"
              label="SMS Com"
              :errors="fieldErrors('smsCom')"
            />
            <CheckboxInput
              v-model="form.smsCell"
              name="smsCell"
              label="SMS Cell"
              :errors="fieldErrors('smsCell')"
            />
            <TextInput
              v-model="form.referredBy"
              name="referredBy"
              label="Referred by"
              :maxlength="150"
              :errors="fieldErrors('referredBy')"
            />
            <FormField
              v-slot="{ id, describedby, invalid }"
              name="comment"
              label="Comment"
              :errors="fieldErrors('comment')"
            >
              <textarea
                :id="id"
                v-model="form.comment"
                class="form-control"
                rows="3"
                maxlength="4000"
                :aria-describedby="describedby"
                :aria-invalid="invalid ? 'true' : undefined"
              />
            </FormField>
            <div class="readonly">
              <span class="readonly__label">Brokers per brokerage</span>
              <span>{{ query.data.value.brokersPerBrokerage }}</span>
            </div>
          </div>
        </fieldset>
        <div class="button-row details-actions">
          <button
            type="button"
            class="button"
            :disabled="saving"
            @click="cancel"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="button button--primary"
            :disabled="saving"
          >
            Save
          </button>
        </div>
      </form>
    </ViewState>
  </section>
</template>

<style scoped>
.heading {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  justify-content: space-between;
}

.heading h2 {
  margin: 0;
}

.note {
  margin: 0;
  color: var(--text-secondary);
}

.fields {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  margin: 0;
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

.details-group {
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: 0.5rem;
}

.details-group legend {
  padding: 0 0.25rem;
  font-weight: 600;
}

/* Three columns at desktop width, as frame 45 draws them; fewer as the width narrows. */
.details-group__grid {
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
}

.details-actions {
  justify-content: flex-end;
}

.readonly {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.readonly__label {
  font-weight: 600;
}
</style>
