<script setup lang="ts">
import { percentFromFraction, percentFromValue } from '../../format/percent'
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
import { formatDateTime, formatDay, formatInstantDay } from '../admin/format'
import {
  calculatorForm,
  calculatorInputFromForm,
  formatPpRate,
  getCommissionCalculator,
  historicalRows,
  MONEY_OUTPUTS,
  OVERRIDE_REASON_MAX_LENGTH,
  saveCommissionCalculator,
  type CalculatorFormState,
  type CommissionCalculator,
  type HistoricalOutputKind,
} from './commissionCalculatorApi'
import { formatRand } from './policiesApi'

/**
 * The Commissions Calculator of a policy (`commission.calculate`, E16-R14, Figma frames 18 and 18b): the policy's values
 * read-only, the calculator's own inputs (the Sanlam and Cadiz subtypes where the product type offers them, the actuals,
 * and the manual overrides with a reason, E16-R06), and the outputs with the rate set version they were calculated with
 * and the manual-input flags (E16-R12). "Save and recalculate" stores the inputs; the API recalculates with the rate set
 * in effect on the submission date and audits the change. The browser marks the fields; the API enforces every rule.
 * A migrated policy's imported historical values are shown read-only in their own card, labelled as imported, beside the
 * current outputs or in their place (ADR-0059 decision 4); they are never edited or recalculated here.
 */
const route = useRoute()
const router = useRouter()

const policyId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getCommissionCalculator(policyId.value, signal), { watch: [policyId] })
const saved = ref<CommissionCalculator | null>(null)
const calculator = computed(() => saved.value ?? query.data.value)
const notFound = computed(() => query.error.value?.status === 404)

const state = ref<CalculatorFormState>(calculatorForm({
  sanlamAdSubtype: null,
  sanlamAhSubtype: null,
  cadizAhSubtype: null,
  actualRevenuePaid: null,
  finalRevenuePaid: null,
  submittedActualRevenue: null,
  lapseRevenue: null,
  manualAcOverride: null,
  manualAdOverride: null,
  manualAhOverride: null,
  overrideReason: null,
}))
const localErrors = ref<FieldErrors>({})
const failure = ref<ApiError | null>(null)
const submitting = ref(false)
const done = ref(false)

watch(
  () => query.data.value,
  (value) => {
    if (value !== null) {
      saved.value = null
      state.value = calculatorForm(value.inputs)
    }
  },
  { immediate: true },
)

/** The form is unsaved while it differs from the inputs as stored, as read or as last saved. */
useUnsavedChanges(() => calculator.value !== null && JSON.stringify(state.value) !== JSON.stringify(calculatorForm(calculator.value.inputs)))

const errors = computed<FieldErrors>(() => ({ ...(failure.value?.fieldErrors ?? {}), ...localErrors.value }))
const message = computed(() => {
  if (Object.keys(localErrors.value).length > 0 || (failure.value?.status === 400 && Object.keys(failure.value.fieldErrors).length > 0)) {
    return null
  }
  if (failure.value?.status === 409) {
    return 'The calculator was changed by someone else since you opened it. Reload it and try again.'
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

function options(labels: string[]) {
  return [{ value: '', label: 'Not chosen' }, ...labels.map((label) => ({ value: label, label }))]
}

const hasSubtypes = computed(() => {
  const offered = calculator.value?.subtypeOptions
  return offered !== undefined && offered.sanlamAd.length + offered.sanlamAh.length + offered.cadizAh.length > 0
})

const productLine = computed(() => {
  const policy = calculator.value?.policy
  if (policy === undefined) {
    return '–'
  }
  const name = policy.providerName ?? '–'
  return policy.providerAbbreviation === null ? name : `${name} (${policy.providerAbbreviation})`
})

/** A read-only calendar date as every other date on the screen shows it, "12 Mar 2023" (UX-08). */
function day(value: string | null): string {
  return value === null ? '–' : formatDay(value)
}

/** "% commission taken by broker" as the API sends it, a fraction from 0 to 1 (E03-R04): 1 reads 100%. */
function brokerShare(value: number | null): string {
  return percentFromFraction(value) ?? '–'
}

/** The line above the panels: how the figures were calculated, or why they were not (E16-R03). */
const basis = computed(() => {
  const value = calculator.value
  if (value === null) {
    return null
  }
  if (value.status === 'SubmissionDateRequired') {
    return { tone: 'warning' as const, text: 'The policy has no submission date, so the calculation does not run. Capture the date on the policy first.' }
  }
  if (value.status === 'NoRateSet') {
    return { tone: 'warning' as const, text: 'No published rate set is in effect on the submission date, so nothing can be calculated.' }
  }
  if (value.status === 'Historical') {
    return {
      tone: 'info' as const,
      text: 'No current calculation: this policy was migrated with its historical values, shown below as imported. Saving here, or a change to the policy\'s calculator inputs, creates the current calculation; the imported values are kept.',
    }
  }
  if (value.status === 'NotCalculated') {
    return { tone: 'warning' as const, text: 'Not calculated yet: this record was imported without figures. Save and recalculate to calculate it with the rate set in effect on the submission date.' }
  }
  const effective = value.policy.dateSubmitted === null ? '' : ` (${formatDay(value.policy.dateSubmitted)})`
  const rateSet = `Calculated with rate set version ${value.rateSetVersionNo === null ? '–' : String(value.rateSetVersionNo)}, in effect on the submission date${effective}.`
  const last = value.isStored
    ? ` Last saved by ${value.calculatedByName ?? 'an unknown user'}, ${formatDateTime(value.calculatedAt)}.`
    : ' Not saved yet: these figures are calculated for display and stored when you save.'
  return { tone: 'info' as const, text: rateSet + last }
})

const manualRequired = computed(() => {
  const outputs = calculator.value?.outputs
  if (outputs === null || outputs === undefined) {
    return []
  }
  return [
    outputs.manualCommissionRequired ? 'AD (broker commission)' : null,
    outputs.manualRevenueRequired ? 'AH (IFAnet revenue)' : null,
    outputs.manualFeeRequired ? 'AC (fee)' : null,
  ].filter((item): item is string => item !== null)
})

/** The imported historical values in panel order, or none (ADR-0059 decision 4). */
const historical = computed(() => {
  const imported = calculator.value?.historicalOutputs
  return imported === null || imported === undefined ? null : { importedOn: formatInstantDay(imported.importedAt), rows: historicalRows(imported.values) }
})

function historicalText(kind: HistoricalOutputKind | 'other', value: number): string {
  if (kind === 'money') {
    return formatRand(value)
  }
  return kind === 'percent' ? (percentFromValue(value) ?? '–') : String(value)
}

const overrideRecorded = computed(() => {
  const value = calculator.value
  return value?.overrideRecordedAt === null || value?.overrideRecordedAt === undefined
    ? null
    : `Override recorded by ${value.overrideRecordedByName ?? 'an unknown user'}, ${formatDateTime(value.overrideRecordedAt)}.`
})

async function submit(): Promise<void> {
  const value = calculator.value
  if (value === null) {
    return
  }
  const { input, errors: found } = calculatorInputFromForm(state.value, value.version)
  localErrors.value = found
  failure.value = null
  done.value = false
  if (Object.keys(found).length > 0) {
    await showProblems()
    return
  }
  submitting.value = true
  try {
    const result = await saveCommissionCalculator(policyId.value, input)
    saved.value = result
    state.value = calculatorForm(result.inputs)
    done.value = true
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    submitting.value = false
  }
  if (failure.value !== null) {
    await showProblems()
  }
}

async function cancel(): Promise<void> {
  if (calculator.value !== null) {
    // An explicit cancel drops the typed inputs, so leaving is not held back by the warning.
    state.value = calculatorForm(calculator.value.inputs)
  }
  await router.push({ name: 'policy', params: { id: policyId.value } })
}
</script>

<template>
  <PageHeader
    title="Commissions Calculator"
    show-back
    :back-fallback="`/policies/${policyId}`"
    :breadcrumb="calculator === null ? [{ label: 'Policies', to: '/policies' }] : [{ label: 'Policies', to: '/policies' }, { label: calculator.policyIdDisplay, to: `/policies/${policyId}` }, { label: 'Commission' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button"
        :disabled="submitting"
        @click="cancel"
      >
        Cancel
      </button>
      <button
        type="submit"
        form="commission-calculator"
        class="button button--primary"
        :disabled="submitting || calculator === null"
      >
        {{ submitting ? 'Saving' : 'Save and recalculate' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Policy not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Policy not found"
      @retry="query.reload"
    >
      <form
        v-if="calculator !== null"
        id="commission-calculator"
        class="stack"
        novalidate
        aria-label="Commissions Calculator"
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
        <ToastMessage
          v-if="done"
          @dismiss="done = false"
        >
          Saved and recalculated.
        </ToastMessage>
        <p
          v-if="basis !== null"
          :class="['calculator__basis', `calculator__basis--${basis.tone}`]"
          data-testid="calculator-basis"
        >
          {{ basis.text }}
        </p>
        <ToastMessage
          v-if="manualRequired.length > 0"
          tone="warning"
          :dismissible="false"
        >
          Manual input required: there is no formula for {{ manualRequired.join(', ') }} for this provider and product type. Enter the figure as a manual override, with a reason.
        </ToastMessage>

        <div class="calculator">
          <section
            class="card"
            aria-labelledby="calculator-policy"
          >
            <h2 id="calculator-policy">
              From the policy (read-only)
            </h2>
            <dl class="calculator__values">
              <div><dt>Provider</dt><dd>{{ productLine }}</dd></div>
              <div><dt>Product type</dt><dd>{{ calculator.policy.productTypeCode ?? '–' }}</dd></div>
              <div><dt>Client date of birth</dt><dd>{{ day(calculator.policy.dateOfBirth) }}</dd></div>
              <div><dt>Date submitted</dt><dd>{{ day(calculator.policy.dateSubmitted) }}</dd></div>
              <div><dt>Date accepted</dt><dd>{{ day(calculator.policy.dateAccepted) }}</dd></div>
              <div><dt>Policy term</dt><dd>{{ calculator.policy.policyTermYears === null ? '–' : `${String(calculator.policy.policyTermYears)} years` }}</dd></div>
              <div><dt>Monthly premium</dt><dd>{{ formatRand(calculator.policy.monthlyPremium) }}</dd></div>
              <div><dt>Annual premium</dt><dd>{{ formatRand(calculator.policy.annualPremium) }}</dd></div>
              <div><dt>Single investment</dt><dd>{{ formatRand(calculator.policy.singleInvestmentAmount) }}</dd></div>
              <div><dt>Entry type</dt><dd>{{ calculator.policy.entryType ?? '–' }}</dd></div>
              <div><dt>% commission taken by broker</dt><dd>{{ brokerShare(calculator.policy.commissionPctTakenByBroker) }}</dd></div>
            </dl>
          </section>

          <div class="stack">
            <fieldset
              class="card calculator__group"
              :disabled="submitting"
            >
              <legend>Calculator inputs</legend>
              <div class="calculator__fields">
                <p
                  v-if="!hasSubtypes"
                  class="calculator__note"
                >
                  Subtypes are offered only for Sanlam and Cadiz product types. This policy is type {{ calculator.policy.productTypeCode ?? '–' }}, so there is nothing to choose.
                </p>
                <SelectInput
                  v-if="calculator.subtypeOptions.sanlamAd.length > 0"
                  v-model="state.sanlamAdSubtype"
                  name="sanlamAdSubtype"
                  label="Sanlam subtype (AD rate)"
                  :options="options(calculator.subtypeOptions.sanlamAd)"
                  :errors="errorsOf('sanlamAdSubtype')"
                />
                <SelectInput
                  v-if="calculator.subtypeOptions.sanlamAh.length > 0"
                  v-model="state.sanlamAhSubtype"
                  name="sanlamAhSubtype"
                  label="Sanlam subtype (AH rate)"
                  :options="options(calculator.subtypeOptions.sanlamAh)"
                  :errors="errorsOf('sanlamAhSubtype')"
                />
                <SelectInput
                  v-if="calculator.subtypeOptions.cadizAh.length > 0"
                  v-model="state.cadizAhSubtype"
                  name="cadizAhSubtype"
                  label="Cadiz subtype (AH rate)"
                  :options="options(calculator.subtypeOptions.cadizAh)"
                  :errors="errorsOf('cadizAhSubtype')"
                />
              </div>
            </fieldset>

            <fieldset
              class="card calculator__group"
              :disabled="submitting"
            >
              <legend>Actuals</legend>
              <div class="calculator__fields calculator__fields--two">
                <TextInput
                  v-model="state.actualRevenuePaid"
                  name="actualRevenuePaid"
                  label="Actual IFAnet revenue paid"
                  inputmode="decimal"
                  :errors="errorsOf('actualRevenuePaid')"
                />
                <TextInput
                  v-model="state.finalRevenuePaid"
                  name="finalRevenuePaid"
                  label="Final IFAnet revenue paid"
                  inputmode="decimal"
                  :errors="errorsOf('finalRevenuePaid')"
                />
                <TextInput
                  v-model="state.submittedActualRevenue"
                  name="submittedActualRevenue"
                  label="Submitted actual revenue (AR)"
                  inputmode="decimal"
                  :errors="errorsOf('submittedActualRevenue')"
                />
                <TextInput
                  v-model="state.lapseRevenue"
                  name="lapseRevenue"
                  label="Lapse IFAnet revenue"
                  inputmode="decimal"
                  :errors="errorsOf('lapseRevenue')"
                />
              </div>
            </fieldset>

            <fieldset
              class="card calculator__group"
              :disabled="submitting"
            >
              <legend>Manual overrides</legend>
              <div class="calculator__fields calculator__fields--three">
                <TextInput
                  v-model="state.manualAcOverride"
                  name="manualAcOverride"
                  label="Manual AC override"
                  inputmode="decimal"
                  :errors="errorsOf('manualAcOverride')"
                />
                <TextInput
                  v-model="state.manualAdOverride"
                  name="manualAdOverride"
                  label="Manual AD override"
                  inputmode="decimal"
                  :errors="errorsOf('manualAdOverride')"
                />
                <TextInput
                  v-model="state.manualAhOverride"
                  name="manualAhOverride"
                  label="Manual AH override"
                  inputmode="decimal"
                  :errors="errorsOf('manualAhOverride')"
                />
                <TextInput
                  v-model="state.overrideReason"
                  name="overrideReason"
                  class="calculator__wide"
                  label="Reason for the override"
                  hint="Leave the overrides blank to use the formula. An override replaces the calculated figure, needs a reason, and is recorded with your name and the time."
                  :maxlength="OVERRIDE_REASON_MAX_LENGTH"
                  :errors="errorsOf('overrideReason')"
                />
                <p
                  v-if="overrideRecorded !== null"
                  class="calculator__note calculator__wide"
                >
                  {{ overrideRecorded }}
                </p>
              </div>
            </fieldset>
          </div>

          <div class="stack">
            <section
              class="card"
              aria-labelledby="calculator-outputs"
            >
              <h2 id="calculator-outputs">
                Outputs
              </h2>
              <p
                v-if="calculator.outputs === null"
                class="calculator__note"
              >
                {{ calculator.status === 'Historical' ? 'No current calculation. The imported historical values are shown below.' : 'No figures: the calculation did not run.' }}
              </p>
              <dl
                v-else
                class="calculator__values"
              >
                <div><dt>BE Age at submission</dt><dd>{{ calculator.outputs.be ?? 'No value' }}</dd></div>
                <div><dt>BF Years to age 75</dt><dd>{{ calculator.outputs.bf ?? 'No value' }}</dd></div>
                <div><dt>AG PP rate</dt><dd>{{ formatPpRate(calculator.outputs.ag) }}</dd></div>
                <div><dt>Z Policy term (effective)</dt><dd>{{ calculator.outputs.z ?? 'No value' }}</dd></div>
                <div
                  v-for="row in MONEY_OUTPUTS"
                  :key="row.code"
                  :class="{ 'calculator__value--strong': row.code === 'ad' || row.code === 'ah' }"
                >
                  <dt>{{ row.label }}</dt>
                  <dd>
                    {{ formatRand(calculator.outputs[row.code]) }}
                    <span
                      v-if="row.flag !== null && calculator.outputs[row.flag]"
                      class="calculator__flag"
                    >Manual input required</span>
                  </dd>
                </div>
              </dl>
              <p class="calculator__note">
                Amounts are rounded once, to 2 decimals, when stored. Inputs and outputs are kept with the rate set version so any figure can be reproduced.
              </p>
            </section>

            <section
              v-if="historical !== null"
              class="card calculator__imported"
              aria-labelledby="calculator-imported"
              data-testid="calculator-imported"
            >
              <h2 id="calculator-imported">
                Imported historical values (read-only)
              </h2>
              <p class="calculator__note">
                Imported on {{ historical.importedOn }} from the legacy system. These figures are kept as they were supplied and are never recalculated.
              </p>
              <dl class="calculator__values">
                <div
                  v-for="row in historical.rows"
                  :key="row.code"
                >
                  <dt>{{ row.label }}</dt>
                  <dd>{{ historicalText(row.kind, row.value) }}</dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
      </form>
    </ViewState>
  </div>
</template>

<style scoped>
.calculator {
  display: grid;
  gap: 1rem;
  grid-template-columns: minmax(16rem, 1fr) minmax(20rem, 1.6fr) minmax(16rem, 1fr);
  align-items: start;
}

@media (width <= 72rem) {
  .calculator {
    grid-template-columns: 1fr;
  }
}

.calculator__basis {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
}

.calculator__basis--info {
  background: var(--status-info-soft);
  color: var(--text-primary);
}

.calculator__basis--warning {
  background: var(--status-warning-soft);
  color: var(--text-primary);
}

.calculator__values {
  display: flex;
  flex-direction: column;
  margin: 0;
}

.calculator__values > div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.5rem 0;
  border-bottom: 1px solid var(--border-default);
}

.calculator__values dt {
  color: var(--text-secondary);
}

.calculator__values dd {
  margin: 0;
  white-space: nowrap;
  font-weight: 600;
  text-align: right;
}

.calculator__value--strong dd {
  font-size: 1.0625rem;
}

.calculator__flag {
  display: block;
  color: var(--status-warning);
  font-size: 0.8125rem;
  font-weight: 500;
}

.calculator__group {
  margin: 0;
}

.calculator__group legend {
  float: left;
  width: 100%;
  margin-bottom: 0.75rem;
  padding: 0;
  font-size: 1.125rem;
  font-weight: 600;
}

.calculator__fields {
  display: grid;
  clear: both;
  gap: 0.75rem 1rem;
}

.calculator__fields--two {
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
}

.calculator__fields--three {
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
}

.calculator__wide {
  grid-column: 1 / -1;
}

.calculator__imported {
  border-style: dashed;
}

.calculator__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
