<script setup lang="ts">
import CheckboxInput from '../../../components/CheckboxInput.vue'
import SelectInput from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import { CROSS_VALUE_TYPES, DATA_TYPES, NAMED_FORMATS, OPERATORS, optionsOf, RANGE_VALUE_TYPES, type ParametersDraft } from './validationRules'

/**
 * The parameters of one rule type as typed fields; the API's own checks (a pattern that cannot be
 * matched safely, a bound out of order) come back against the field they belong to.
 */
defineProps<{ ruleType: string; errorsOf: (field: string) => string[] }>()
const draft = defineModel<ParametersDraft>({ required: true })

const FORMAT_MODES = [
  { value: 'named', label: 'A standard format' },
  { value: 'pattern', label: 'A pattern' },
]
</script>

<template>
  <div class="form-grid">
    <template v-if="ruleType === 'DataType'">
      <SelectInput
        v-model="draft.dataType"
        label="Data type"
        :options="optionsOf(DATA_TYPES)"
        name="parameters.dataType"
        :errors="errorsOf('parameters.dataType')"
      />
      <TextInput
        v-if="draft.dataType === 'Text'"
        v-model="draft.maxLength"
        label="Maximum length"
        hint="Optional, from 1 to 4000 characters."
        name="parameters.maxLength"
        :errors="errorsOf('parameters.maxLength')"
      />
    </template>

    <template v-else-if="ruleType === 'Format'">
      <SelectInput
        v-model="draft.formatMode"
        label="Format kind"
        :options="FORMAT_MODES"
        name="parameters"
        :errors="errorsOf('parameters')"
      />
      <SelectInput
        v-if="draft.formatMode === 'named'"
        v-model="draft.namedFormat"
        label="Standard format"
        :options="optionsOf(NAMED_FORMATS)"
        name="parameters.namedFormat"
        :errors="errorsOf('parameters.namedFormat')"
      />
      <TextInput
        v-else
        v-model="draft.pattern"
        label="Pattern"
        hint="A regular expression the whole value must match, up to 200 characters. Back-references and look-arounds are not allowed."
        :maxlength="200"
        name="parameters.pattern"
        :errors="errorsOf('parameters.pattern')"
      />
    </template>

    <template v-else-if="ruleType === 'Range'">
      <SelectInput
        v-model="draft.valueType"
        label="Compares"
        :options="optionsOf(RANGE_VALUE_TYPES)"
        name="parameters.valueType"
        :errors="errorsOf('parameters.valueType')"
      />
      <TextInput
        v-model="draft.min"
        label="Minimum"
        :hint="draft.valueType === 'Date' ? 'A date as yyyy-MM-dd, or today.' : 'A number. Leave empty for no minimum.'"
        name="parameters.min"
        :errors="errorsOf('parameters.min')"
      />
      <TextInput
        v-model="draft.max"
        label="Maximum"
        :hint="draft.valueType === 'Date' ? 'A date as yyyy-MM-dd, or today.' : 'A number. Leave empty for no maximum.'"
        name="parameters.max"
        :errors="errorsOf('parameters.max')"
      />
      <CheckboxInput
        v-model="draft.minInclusive"
        label="The minimum itself is allowed"
        name="parameters.minInclusive"
        :errors="errorsOf('parameters.minInclusive')"
      />
      <CheckboxInput
        v-model="draft.maxInclusive"
        label="The maximum itself is allowed"
        name="parameters.maxInclusive"
        :errors="errorsOf('parameters.maxInclusive')"
      />
    </template>

    <template v-else-if="ruleType === 'CrossField'">
      <SelectInput
        v-model="draft.operator"
        label="Comparison"
        :options="optionsOf(OPERATORS)"
        name="parameters.operator"
        :errors="errorsOf('parameters.operator')"
      />
      <TextInput
        v-model="draft.otherField"
        label="Other field"
        hint="The field code of the sibling field, for example dateAccepted."
        :maxlength="80"
        name="parameters.otherField"
        :errors="errorsOf('parameters.otherField')"
      />
      <TextInput
        v-if="draft.operator === 'RequiredIf'"
        v-model="draft.equals"
        label="Only when the other field holds"
        hint="Optional. Leave empty to require this field whenever the other field is filled in."
        :maxlength="200"
        name="parameters.equals"
        :errors="errorsOf('parameters.equals')"
      />
      <SelectInput
        v-else
        v-model="draft.valueType"
        label="Compares"
        :options="optionsOf(CROSS_VALUE_TYPES)"
        name="parameters.valueType"
        :errors="errorsOf('parameters.valueType')"
      />
    </template>

    <p
      v-else
      class="none"
    >
      A mandatory rule has no parameters: the field must be filled in.
    </p>
  </div>
</template>

<style scoped>
.none {
  margin: 0;
  color: var(--text-secondary);
}
</style>
