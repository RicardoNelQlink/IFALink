<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { ApiError, FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { editFormOf, editPaymentUpdate, emptyPaymentForm, getPaymentUpdate, PAYMENT_STATUS_OPTIONS, paymentEditFromForm, todayText, type PaymentFormState } from './paymentsApi'
import { policyStatusLabel } from './policiesApi'

/**
 * Edits the payment fields of a payment update (`payment.update`, E03-R16): payment amount, date and status, the comment
 * and, for an update that carried the status Lapse, the lapse fields. The policy status the update carried, the NTU reason
 * and Original Amount were fixed when it was created and are shown read-only. A stale version is refused by the API, and the
 * screen says to reload. The browser marks the fields; the API enforces every rule.
 */
const route = useRoute()
const router = useRouter()

const policyId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const paymentId = computed(() => (typeof route.params['paymentId'] === 'string' ? route.params['paymentId'] : ''))
const query = useApiQuery((signal) => getPaymentUpdate(policyId.value, paymentId.value, signal), { watch: [policyId, paymentId] })
const record = computed(() => query.data.value)

const state = ref<PaymentFormState>(emptyPaymentForm(null))
const localErrors = ref<FieldErrors>({})
const failure = ref<ApiError | null>(null)
const submitting = ref(false)
let baseline = JSON.stringify(state.value)
let saved = false
useUnsavedChanges(() => !saved && record.value !== null && JSON.stringify(state.value) !== baseline)

watch(
  record,
  (value) => {
    if (value !== null) {
      state.value = editFormOf(value)
      baseline = JSON.stringify(state.value)
    }
  },
  { immediate: true },
)

const errors = computed<FieldErrors>(() => ({ ...(failure.value?.fieldErrors ?? {}), ...localErrors.value }))
const stale = computed(() => failure.value?.status === 409)
const message = computed(() => {
  if (stale.value) {
    return 'This payment update was changed since you opened it. Reload it and make the change again.'
  }
  if (Object.keys(localErrors.value).length > 0 || (failure.value?.status === 400 && Object.keys(failure.value.fieldErrors).length > 0)) {
    return null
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

const isLapse = computed(() => record.value?.policyStatus === 'Lapse')

async function reload(): Promise<void> {
  failure.value = null
  localErrors.value = {}
  await query.reload()
}

async function submit(): Promise<void> {
  if (record.value === null || submitting.value) {
    return
  }
  const { input, errors: found } = paymentEditFromForm(state.value, record.value, todayText())
  localErrors.value = found
  failure.value = null
  if (Object.keys(found).length > 0) {
    await showProblems()
    return
  }
  submitting.value = true
  try {
    await editPaymentUpdate(policyId.value, record.value.id, input, record.value.version)
    saved = true
    await router.push({ name: 'policy', params: { id: policyId.value }, query: { tab: 'payments' } })
  } catch (caught) {
    const error = asApiError(caught)
    if (!error.handled) {
      failure.value = error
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
    title="Edit payment update"
    show-back
    :back-fallback="`/policies/${policyId}`"
    :breadcrumb="[{ label: 'Policies', to: '/policies' }, { label: 'Policy', to: `/policies/${policyId}` }, { label: 'Edit payment update' }]"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This payment update was not found."
      @retry="query.reload"
    >
      <form
        v-if="record !== null"
        class="stack"
        novalidate
        aria-label="Edit payment update"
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
          <button
            v-if="stale"
            type="button"
            class="button"
            @click="reload"
          >
            Reload
          </button>
        </ToastMessage>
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
          <TextInput
            :model-value="record.originalAmount === null ? '' : record.originalAmount.toFixed(2)"
            label="Original Amount (estimated IFAnet revenue)"
            hint="Fixed when the update was created; it cannot be changed."
            disabled
          />
          <SelectInput
            v-model="state.paymentStatus"
            name="paymentStatus"
            label="Payment status"
            :options="PAYMENT_STATUS_OPTIONS"
            :errors="errorsOf('paymentStatus')"
          />
          <TextInput
            :model-value="policyStatusLabel(record.policyStatus)"
            label="Policy status carried"
            hint="Fixed when the update was created; it cannot be changed."
            disabled
          />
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
            @click="saved = true"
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

.payment-form__group legend {
  padding: 0 0.25rem;
  font-weight: 600;
}
</style>
