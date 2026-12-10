<script setup lang="ts">
import LookupSelect from '../../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { CASE_TYPE_OPTIONS } from './common'
import { hasCaseSla, hasServicingType, type SetDraft } from './taskTemplates'

/**
 * The fields of a task template set. The case type, provider and servicing type are chosen when the set is made and
 * cannot change afterwards; a Servicing set may name a servicing type (E02-R16); the case-level SLA applies to
 * Servicing and Quotes sets only (OI-26). Saving needs the reason for the change (BA ruling 2 November 2026).
 */
defineProps<{
  slaOptions: readonly SelectOption[]
  slaAvailable: boolean
  /** An existing set: its case type and provider are shown but cannot be changed. */
  fixed: boolean
  busy: boolean
  submitLabel: string
  errorsOf: (field: string) => string[]
}>()

const draft = defineModel<SetDraft>({ required: true })
const reason = defineModel<string>('reason', { required: true })
const emit = defineEmits<{ submit: []; cancel: [] }>()
</script>

<template>
  <form
    class="card"
    novalidate
    :aria-label="fixed ? 'Edit the template set' : 'Add a template set'"
    @submit.prevent="emit('submit')"
  >
    <h2>{{ fixed ? 'Edit the template set' : 'Add a template set' }}</h2>
    <div class="form-grid">
      <TextInput
        v-model="draft.name"
        label="Name"
        required
        :maxlength="100"
        name="name"
        :errors="errorsOf('name')"
      />
      <SelectInput
        v-model="draft.caseType"
        label="Case type"
        :options="CASE_TYPE_OPTIONS"
        :disabled="fixed"
        name="caseType"
        :errors="errorsOf('caseType')"
      />
      <LookupSelect
        v-model="draft.productProviderId"
        list="providers"
        label="Provider"
        :hint="fixed ? 'The provider of a set cannot be changed.' : 'Leave empty for the default set of the case type.'"
        :disabled="fixed"
        name="productProviderId"
        :errors="errorsOf('productProviderId')"
      />
      <LookupSelect
        v-if="hasServicingType(draft.caseType)"
        v-model="draft.servicingTypeId"
        list="servicing-types"
        label="Servicing type"
        :hint="fixed ? 'The servicing type of a set cannot be changed.' : 'Leave empty for a set that serves every servicing type. The most specific active set is used: servicing type and provider, then servicing type, then provider, then the default.'"
        :disabled="fixed"
        name="servicingTypeId"
        :errors="errorsOf('servicingTypeId')"
      />
      <SelectInput
        v-if="hasCaseSla(draft.caseType)"
        v-model="draft.caseSlaRuleId"
        label="Case SLA"
        :options="slaOptions"
        :hint="slaAvailable ? 'The service level of the whole case, in business days.' : 'The SLA rules could not be read. You need the SLA rules permission to choose one.'"
        :disabled="!slaAvailable"
        name="caseSlaRuleId"
        :errors="errorsOf('caseSlaRuleId')"
      />
    </div>
    <ChangeReasonField
      v-model="reason"
      :errors="errorsOf('reason')"
    />
    <div class="button-row">
      <button
        v-if="!fixed"
        type="button"
        class="button"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        type="submit"
        class="button button--primary"
        :disabled="busy"
      >
        {{ busy ? 'Saving' : submitLabel }}
      </button>
    </div>
  </form>
</template>
