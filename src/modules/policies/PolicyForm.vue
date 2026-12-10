<script setup lang="ts">
import { computed } from 'vue'
import CheckboxInput from '../../components/CheckboxInput.vue'
import FormField from '../../components/FormField.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import type { FieldErrors } from '../../api/client'
import { SELECTABLE_POLICY_STATUS_OPTIONS, policyStatusLabel, type PolicyCaptureField } from './policiesApi'
import { captureFieldLabel, sectionsOf, type PolicyFormState } from './policyForm'

/**
 * The fields of the New Business screen (E03-R04, E06-R09) for the policy edit and the direct creation, in the screen's
 * order: placement, group scheme (E03-R18), dates and Submitted, client, provider and product, policy number and term, the
 * three premium fields (E03-R07), the provider's capture sections (E03-R19, shown only for a provider that has them),
 * status, commission share, entry type and the notes. The browser marks the fields; the API enforces every rule.
 */
const props = withDefaults(
  defineProps<{
    errors?: FieldErrors
    captureFields: readonly PolicyCaptureField[]
    /** The status the policy holds now: Upgrade stays shown on a migrated policy but is never offered (E03-R13). */
    currentStatus?: string | null
    disabled?: boolean
    /** The provider's capture fields could not be read: the form says so, with a way to read them again. */
    captureFieldsFailed?: boolean
  }>(),
  { errors: () => ({}), currentStatus: null, disabled: false, captureFieldsFailed: false },
)

const state = defineModel<PolicyFormState>({ required: true })
const emit = defineEmits<{ retryCaptureFields: [] }>()

function errorsOf(field: string): string[] {
  return props.errors[field] ?? []
}

const statusOptions = computed(() => {
  const options = [{ value: '', label: 'No status' }, ...SELECTABLE_POLICY_STATUS_OPTIONS]
  return props.currentStatus === 'Upgrade' ? [...options, { value: 'Upgrade', label: policyStatusLabel('Upgrade') }] : options
})

const YES_NO = [
  { value: '', label: 'Not answered' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
] as const

const NTU_REASONS = [
  { value: '', label: 'Choose a reason' },
  { value: 'Declined', label: 'NTU Declined' },
  { value: 'FallOff', label: 'NTU Fall-Off' },
  { value: 'Other', label: 'NTU Other' },
] as const

const ROUTES = [
  { value: '', label: 'Not set' },
  { value: 'Hand', label: 'Hand' },
  { value: 'Portal', label: 'Portal' },
] as const

const sections = computed(() => sectionsOf(props.captureFields))
/** The capture fields this form has an input for; any other is shown with its label and its errors (E03-R19). */
const DRAWN_CAPTURE_FIELDS: ReadonlySet<string> = new Set(['escalationPct'])

// The dependent lists are narrowed to the chosen parent (audit step 4): brokerages of the branch, brokers of the brokerage
// (or of the branch while no brokerage is chosen) and the products of the provider. A record already chosen is kept; the
// API checks the combination on save.
const brokerageNarrowing = computed(() => ({ branchId: state.value.branchId }))
const brokerNarrowing = computed(() => (state.value.brokerageId === '' ? { branchId: state.value.branchId } : { brokerageId: state.value.brokerageId }))
const productNarrowing = computed(() => ({ providerId: state.value.productProviderId }))
const groupScheme = computed(() => state.value.groupSchemeId !== '')
</script>

<template>
  <div class="policy-form">
    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Placement</legend>
      <LookupSelect
        v-model="state.branchId"
        name="branchId"
        list="branches"
        label="Branch"
        :errors="errorsOf('branchId')"
      />
      <LookupSelect
        v-model="state.brokerageId"
        name="brokerageId"
        list="brokerages"
        label="Brokerage"
        :narrowing="brokerageNarrowing"
        :errors="errorsOf('brokerageId')"
      />
      <LookupSelect
        v-model="state.brokerId"
        name="brokerId"
        list="brokers"
        label="Broker"
        :narrowing="brokerNarrowing"
        :errors="errorsOf('brokerId')"
      />
      <LookupSelect
        v-model="state.brokerConsultantStaffId"
        name="brokerConsultantStaffId"
        list="staff"
        role-type="BrokerConsultant"
        label="Broker Consultant"
        hint="Left empty, it is taken from the broker."
        :errors="errorsOf('brokerConsultantStaffId')"
      />
      <LookupSelect
        v-model="state.marketingAssistantStaffId"
        name="marketingAssistantStaffId"
        list="staff"
        role-type="MarketingAssistant"
        label="Marketing Assistant"
        hint="Left empty, it is taken from the broker."
        :errors="errorsOf('marketingAssistantStaffId')"
      />
      <LookupSelect
        v-model="state.groupSchemeId"
        name="groupSchemeId"
        list="group-schemes"
        label="Group scheme"
        hint="For a group scheme application; the policy owner and life assured names are then not required."
        :errors="errorsOf('groupSchemeId')"
      />
    </fieldset>

    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Dates</legend>
      <CheckboxInput
        v-model="state.isSubmitted"
        name="isSubmitted"
        label="Submitted"
        hint="Date submitted is required once this is ticked."
        :errors="errorsOf('isSubmitted')"
      />
      <TextInput
        v-model="state.dateSubmitted"
        name="dateSubmitted"
        type="date"
        label="Date submitted"
        :required="state.isSubmitted"
        :errors="errorsOf('dateSubmitted')"
      />
      <TextInput
        v-model="state.dateAccepted"
        name="dateAccepted"
        type="date"
        label="Date accepted"
        :required="state.status === 'Accepted'"
        :errors="errorsOf('dateAccepted')"
      />
      <TextInput
        v-model="state.dateOfCommencement"
        name="dateOfCommencement"
        type="date"
        label="Date of commencement"
        :errors="errorsOf('dateOfCommencement')"
      />
      <TextInput
        v-model="state.lifeAssuredDateOfBirth"
        name="lifeAssuredDateOfBirth"
        type="date"
        label="Date of birth of life assured"
        :errors="errorsOf('lifeAssuredDateOfBirth')"
      />
    </fieldset>

    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Client</legend>
      <SelectInput
        v-model="state.isTrustOrCompanyOwned"
        name="isTrustOrCompanyOwned"
        label="Trust or company"
        :options="YES_NO"
        :errors="errorsOf('isTrustOrCompanyOwned')"
      />
      <TextInput
        v-model="state.policyOwnerInitials"
        name="policyOwnerInitials"
        label="Policy owner initials"
        :maxlength="20"
        :hint="groupScheme ? 'Not required for a group scheme.' : undefined"
        :errors="errorsOf('policyOwnerInitials')"
      />
      <TextInput
        v-model="state.policyOwnerSurname"
        name="policyOwnerSurname"
        label="Policy owner surname"
        :maxlength="100"
        :hint="groupScheme ? 'Not required for a group scheme.' : undefined"
        :errors="errorsOf('policyOwnerSurname')"
      />
      <TextInput
        v-model="state.lifeAssuredInitials"
        name="lifeAssuredInitials"
        label="Life assured initials"
        :maxlength="20"
        :hint="groupScheme ? 'Not required for a group scheme.' : undefined"
        :errors="errorsOf('lifeAssuredInitials')"
      />
      <TextInput
        v-model="state.lifeAssuredSurname"
        name="lifeAssuredSurname"
        label="Life assured surname"
        :maxlength="100"
        :hint="groupScheme ? 'Not required for a group scheme.' : undefined"
        :errors="errorsOf('lifeAssuredSurname')"
      />
    </fieldset>

    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Product and premium</legend>
      <LookupSelect
        v-model="state.productProviderId"
        name="productProviderId"
        list="providers"
        label="Product provider"
        :errors="errorsOf('productProviderId')"
      />
      <LookupSelect
        v-model="state.productId"
        name="productId"
        list="products"
        label="Product type"
        :narrowing="productNarrowing"
        :hint="state.productProviderId === '' ? 'Choose the product provider to see its products only.' : undefined"
        :errors="errorsOf('productId')"
      />
      <TextInput
        v-model="state.policyNumber"
        name="policyNumber"
        label="Policy number"
        :spellcheck="false"
        hint="As issued by the provider; leave blank until it is issued."
        :maxlength="20"
        :errors="errorsOf('policyNumber')"
      />
      <TextInput
        v-model="state.policyTermYears"
        name="policyTermYears"
        label="Policy term (years)"
        inputmode="numeric"
        :errors="errorsOf('policyTermYears')"
      />
      <TextInput
        v-model="state.monthlyPremium"
        name="monthlyPremium"
        label="Monthly premium (R)"
        inputmode="decimal"
        :errors="errorsOf('monthlyPremium')"
      />
      <TextInput
        v-model="state.annualPremium"
        name="annualPremium"
        label="Annual premium (R)"
        inputmode="decimal"
        :errors="errorsOf('annualPremium')"
      />
      <TextInput
        v-model="state.singleInvestmentAmount"
        name="singleInvestmentAmount"
        label="Single investment / lump sum (R)"
        inputmode="decimal"
        :errors="errorsOf('singleInvestmentAmount')"
      />
    </fieldset>

    <div
      v-if="captureFieldsFailed"
      class="policy-form__alert"
      role="alert"
    >
      <p>The provider's own fields could not be loaded, so any it requires are not shown.</p>
      <button
        type="button"
        class="button"
        @click="emit('retryCaptureFields')"
      >
        Try again
      </button>
    </div>

    <fieldset
      v-for="section in sections"
      :key="section.heading"
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>{{ section.heading }}</legend>
      <template
        v-for="field in section.fields"
        :key="field.fieldName"
      >
        <TextInput
          v-if="field.fieldName === 'escalationPct'"
          v-model="state.escalationPct"
          name="escalationPct"
          :label="captureFieldLabel(field.fieldName)"
          inputmode="decimal"
          :required="field.isRequired"
          :errors="errorsOf('escalationPct')"
        />
        <FormField
          v-else-if="!DRAWN_CAPTURE_FIELDS.has(field.fieldName)"
          :name="field.fieldName"
          :label="captureFieldLabel(field.fieldName)"
          :errors="errorsOf(field.fieldName)"
        >
          <template #default="{ id, describedby }">
            <output
              :id="id"
              class="policy-form__undrawn"
              tabindex="-1"
              :aria-describedby="describedby"
            >This field is captured on the case's application form, not here.</output>
          </template>
        </FormField>
      </template>
    </fieldset>

    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Status and commission</legend>
      <SelectInput
        v-model="state.status"
        name="status"
        label="Policy status"
        :options="statusOptions"
        :errors="errorsOf('status')"
      />
      <template v-if="state.status === 'NotTakenUp'">
        <SelectInput
          v-model="state.ntuReasonCategory"
          name="ntuReasonCategory"
          label="NTU reason"
          :options="NTU_REASONS"
          :errors="errorsOf('ntuReasonCategory')"
        />
        <TextInput
          v-model="state.ntuReasonText"
          name="ntuReasonText"
          label="NTU reason text"
          :required="state.ntuReasonCategory === 'Other'"
          :errors="errorsOf('ntuReasonText')"
        />
      </template>
      <TextInput
        v-model="state.commissionPctTakenByBroker"
        name="commissionPctTakenByBroker"
        label="% Commission taken by broker"
        inputmode="decimal"
        :errors="errorsOf('commissionPctTakenByBroker')"
      />
      <TextInput
        v-model="state.entryType"
        name="entryType"
        label="Entry type"
        :maxlength="40"
        :errors="errorsOf('entryType')"
      />
      <SelectInput
        v-model="state.applicationRoute"
        name="applicationRoute"
        label="Application route"
        :options="ROUTES"
        :errors="errorsOf('applicationRoute')"
      />
    </fieldset>

    <fieldset
      class="policy-form__group"
      :disabled="disabled"
    >
      <legend>Notes</legend>
      <TextInput
        v-model="state.comments"
        name="comments"
        label="Comments"
        :errors="errorsOf('comments')"
      />
      <TextInput
        v-model="state.outstandingRequirements"
        name="outstandingRequirements"
        label="Outstanding requirements"
        :errors="errorsOf('outstandingRequirements')"
      />
      <TextInput
        v-model="state.other"
        name="other"
        label="Other"
        :errors="errorsOf('other')"
      />
    </fieldset>
  </div>
</template>

<style scoped>
.policy-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.policy-form__group {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: 0.5rem;
}

.policy-form__alert {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: 0.5rem;
  background: var(--status-danger-soft);
}

.policy-form__alert p {
  margin: 0;
}

.policy-form__undrawn {
  color: var(--text-secondary);
}

.policy-form__group legend {
  padding: 0 0.25rem;
  font-weight: 600;
}
</style>
