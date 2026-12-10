<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ApiError, FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import StatusPill from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useNoticeStore } from '../../stores/notices'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { NTU_REASON_OPTIONS } from '../cases/caseDetailApi'
import { formatDay } from '../admin/format'
import { createPaymentUpdate, emptyPaymentForm, getOriginalAmountPreview, newRequestId, PAYMENT_STATUS_OPTIONS, paymentInputFromForm, REQUEST_REUSED_CODE, todayText, type PaymentFormState } from './paymentsApi'
import { formatRand, getPolicy, policyStatusLabel, SELECTABLE_POLICY_STATUS_OPTIONS } from './policiesApi'

/**
 * Add a Payment Update to a Policy (`payment.update`, E03-R14, FR04.13): opened from a selected policy. Policy Number and
 * Policy ID are the policy's, read-only (the number may still be blank); Original Amount is read-only: the screen shows the
 * figure the calculator gives the policy now, with its rate set version and the manual-revenue flag (E03-R14, E16-R02, E16-R12),
 * and the API calculates it again when the update is saved and fixes it then (E03-R15, E03-R16); Policy Status is pre-filled with the policy's current status and
 * saving sets it (OI-69), with the NTU reason when Not Taken Up is chosen. Lapse Amount and Lapse Date go with the status
 * Lapse. No field is mandatory except as E03-R15 says (OI-113). The browser marks the fields; the API enforces every rule.
 * The form names its request (ADR-0040): the identifier is made when the form opens and kept until a save succeeds, so a
 * double click, a retry or a resubmission after a time-out is the same request and the API creates one update.
 * Actuals and manual overrides are not captured here: they belong to the Commissions Calculator screen (E03-R17).
 */
const route = useRoute()
const router = useRouter()
const notices = useNoticeStore()

const policyId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getPolicy(policyId.value, signal), { watch: [policyId] })
const record = computed(() => query.data.value)
const notFound = computed(() => query.error.value?.status === 404)

/** Original Amount as the update would store it now; its failure leaves the form usable, since the save calculates it anyway. */
const preview = useApiQuery((signal) => getOriginalAmountPreview(policyId.value, signal), { watch: [policyId] })

const originalAmountText = computed(() => {
  const value = preview.data.value
  return value?.status === 'Calculated' ? formatRand(value.amount) : ''
})

const originalAmountHint = computed(() => {
  if (preview.state.value === 'loading') {
    return 'Calculating from the rate set in force on the submission date.'
  }
  const value = preview.data.value
  if (value === null) {
    return 'The amount could not be shown. It is still calculated and fixed when the update is saved.'
  }
  if (value.status === 'SubmissionDateRequired') {
    return 'Not calculated: the policy has no submission date. The update is saved without an Original Amount.'
  }
  if (value.status === 'RatesNotConfigured') {
    return 'Not calculated: no rates are configured for the submission date. The update is saved without an Original Amount.'
  }
  const source = `Calculated from rate set version ${value.rateSetVersionNo === null ? '–' : String(value.rateSetVersionNo)}, in force on the submission date (${value.submissionDate === null ? '–' : formatDay(value.submissionDate)}). Fixed when the update is saved.`
  return value.manualRevenueRequired ? `Capture the AH override on the Commissions Calculator; until then the update stores R 0.00. ${source}` : source
})

const state = ref<PaymentFormState>(emptyPaymentForm(null))
const localErrors = ref<FieldErrors>({})
const failure = ref<ApiError | null>(null)
const submitting = ref(false)
/** The identifier of this save (ADR-0040); replaced only after a save succeeds, or when the API says it was used elsewhere. */
let requestId = newRequestId()
/** The form as it opened, to tell whether anything has been changed; set again once the policy is read. */
let baseline = JSON.stringify(state.value)
/** Set once the update is saved, so that returning to the policy is not held back by the warning. */
let saved = false
useUnsavedChanges(() => !saved && JSON.stringify(state.value) !== baseline)

watch(
  record,
  (value) => {
    if (value !== null) {
      state.value = emptyPaymentForm(value.status)
      baseline = JSON.stringify(state.value)
    }
  },
  { immediate: true },
)

const errors = computed<FieldErrors>(() => ({ ...(failure.value?.fieldErrors ?? {}), ...localErrors.value }))
const message = computed(() => {
  if (Object.keys(localErrors.value).length > 0 || (failure.value?.status === 400 && Object.keys(failure.value.fieldErrors).length > 0)) {
    return null
  }
  if (failure.value?.code === REQUEST_REUSED_CODE) {
    return 'This save could not be matched to your earlier one, because its request identifier was already used for another policy or by another user. Check the Payments tab before saving again.'
  }
  return failure.value?.title ?? null
})

/** Set after a save that failed with field errors: the summary lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

async function showProblems(): Promise<void> {
  showSummary.value = Object.keys(errors.value).length > 0
  if (showSummary.value) {
    await nextTick()
    await summary.value?.focus()
  }
}

function errorsOf(field: string): string[] {
  return errors.value[field] ?? []
}

const statusOptions = computed(() => {
  const options = [...SELECTABLE_POLICY_STATUS_OPTIONS]
  return record.value?.status === 'Upgrade' ? [...options, { value: 'Upgrade', label: policyStatusLabel('Upgrade') }] : options
})

const effectiveStatus = computed(() => (state.value.policyStatus === '' ? (record.value?.status ?? null) : state.value.policyStatus))
const isLapse = computed(() => effectiveStatus.value === 'Lapse')
const isNtu = computed(() => state.value.policyStatus === 'NotTakenUp' && record.value?.status !== 'NotTakenUp')

async function submit(): Promise<void> {
  if (record.value === null || submitting.value) {
    return
  }
  const { input, errors: found } = paymentInputFromForm(state.value, record.value.status, todayText())
  localErrors.value = found
  failure.value = null
  if (Object.keys(found).length > 0) {
    await showProblems()
    return
  }
  submitting.value = true
  try {
    const created = await createPaymentUpdate(record.value.id, input, requestId)
    saved = true
    if (created.replayed) {
      notices.set({ tone: 'warning', text: 'This payment update had already been recorded. Nothing was added twice.' })
    }
    requestId = newRequestId()
    await router.push({ name: 'policy', params: { id: record.value.id }, query: { tab: 'payments' } })
  } catch (caught) {
    failure.value = asApiError(caught)
    if (failure.value.code === REQUEST_REUSED_CODE) {
      requestId = newRequestId()
    }
  } finally {
    submitting.value = false
  }
  if (failure.value !== null) {
    await showProblems()
  }
}
</script>

<template>
  <PageHeader
    title="Add a payment update to the policy"
    show-back
    :back-fallback="`/policies/${policyId}`"
    :breadcrumb="record === null ? [{ label: 'Policies', to: '/policies' }] : [{ label: 'Policies', to: '/policies' }, { label: record.policyIdDisplay, to: `/policies/${record.id}` }, { label: 'Payment update' }]"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Policy not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Policy not found"
      @retry="query.reload"
    >
      <form
        v-if="record !== null"
        class="stack"
        novalidate
        aria-label="Add a payment update to the policy"
        @submit.prevent="submit"
      >
        <FormErrorSummary
          v-if="showSummary"
          ref="summary"
          :errors="errors"
          @dismiss="showSummary = false"
        />
        <ToastMessage
          v-if="message !== null"
          tone="danger"
          @dismiss="failure = null"
        >
          {{ message }}
        </ToastMessage>
        <fieldset
          class="payment-form__group"
          :disabled="submitting"
        >
          <legend>Policy</legend>
          <TextInput
            :model-value="record.policyNumber ?? ''"
            label="Policy number"
            :spellcheck="false"
            :hint="record.policyNumber === null ? 'Not yet issued. Set by the system' : 'Set by the system'"
            disabled
          />
          <TextInput
            :model-value="record.policyIdDisplay"
            label="Policy ID"
            hint="Set by the system"
            disabled
          />
        </fieldset>

        <fieldset
          class="payment-form__group"
          :disabled="submitting"
        >
          <legend>Payment</legend>
          <TextInput
            v-model="state.paymentAmount"
            name="paymentAmount"
            label="Payment amount (R)"
            inputmode="decimal"
            hint="An amount greater than 0."
            :errors="errorsOf('paymentAmount')"
          />
          <TextInput
            v-model="state.paymentDate"
            name="paymentDate"
            type="date"
            label="Payment date"
            hint="Not in the future."
            :errors="errorsOf('paymentDate')"
          />
          <div class="original-amount">
            <TextInput
              :model-value="originalAmountText"
              label="Original Amount (estimated IFAnet revenue)"
              :hint="originalAmountHint"
              disabled
            />
            <p
              v-if="preview.data.value?.manualRevenueRequired === true"
              class="original-amount__flag"
            >
              <StatusPill
                status="manual revenue required"
                label="Manual revenue required"
                tone="warning"
              />
            </p>
            <button
              v-if="preview.error.value !== null"
              type="button"
              class="button"
              @click="preview.reload"
            >
              Try again
            </button>
          </div>
          <SelectInput
            v-model="state.paymentStatus"
            name="paymentStatus"
            label="Payment status"
            :options="PAYMENT_STATUS_OPTIONS"
            :errors="errorsOf('paymentStatus')"
          />
        </fieldset>

        <fieldset
          class="payment-form__group"
          :disabled="submitting"
        >
          <legend>Policy status</legend>
          <SelectInput
            v-model="state.policyStatus"
            name="policyStatus"
            label="Policy status"
            hint="Saving sets this as the policy's current status."
            :options="statusOptions"
            :errors="errorsOf('policyStatus')"
          />
          <template v-if="isNtu">
            <SelectInput
              v-model="state.ntuReasonCategory"
              name="ntuReasonCategory"
              label="NTU category"
              required
              :options="[{ value: '', label: 'Choose a category' }, ...NTU_REASON_OPTIONS]"
              :errors="errorsOf('ntuReasonCategory')"
            />
            <TextInput
              v-if="state.ntuReasonCategory === 'Other'"
              v-model="state.ntuReasonText"
              name="ntuReasonText"
              label="Reason for NTU Other"
              required
              :maxlength="1000"
              :errors="errorsOf('ntuReasonText')"
            />
          </template>
          <TextInput
            v-model="state.comment"
            name="comment"
            label="Comment"
            :maxlength="2000"
            :errors="errorsOf('comment')"
          />
        </fieldset>

        <fieldset
          class="payment-form__group"
          :disabled="submitting || !isLapse"
        >
          <legend>Lapse</legend>
          <TextInput
            v-model="state.lapseAmount"
            name="lapseAmount"
            label="Lapse amount (R)"
            inputmode="decimal"
            :required="isLapse"
            :hint="isLapse ? undefined : 'Only when the policy status is Lapse.'"
            :errors="errorsOf('lapseAmount')"
          />
          <TextInput
            v-model="state.lapseDate"
            name="lapseDate"
            type="date"
            label="Lapse date"
            :required="isLapse"
            :hint="isLapse ? undefined : 'Only when the policy status is Lapse.'"
            :errors="errorsOf('lapseDate')"
          />
        </fieldset>

        <div class="button-row">
          <RouterLink
            class="button"
            :to="{ name: 'policy', params: { id: policyId }, query: { tab: 'payments' } }"
          >
            Cancel
          </RouterLink>
          <button
            type="submit"
            class="button button--primary"
            :disabled="submitting"
          >
            {{ submitting ? 'Saving' : 'Save payment update' }}
          </button>
        </div>
      </form>
    </ViewState>
  </div>
</template>

<style scoped>
.payment-form__group {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: 0.5rem;
}

.original-amount {
  display: grid;
  gap: 0.5rem;
  justify-items: start;
}

.original-amount > :first-child {
  justify-self: stretch;
}

.original-amount__flag {
  margin: 0;
}

.payment-form__group legend {
  padding: 0 0.25rem;
  font-weight: 600;
}
</style>
