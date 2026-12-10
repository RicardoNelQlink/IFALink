<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { FieldErrors } from '../../../api/client'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import { fieldId } from '../../../components/fieldId'
import SelectInput from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { failureText } from '../config/common'
import {
  FORMULA_TYPES,
  OUTPUTS,
  checkParameters,
  formulaTypeLabel,
  parameterFields,
  toParameters,
  typesFor,
  unsetParameters,
  valuesOf,
  type FormulaType,
  type OutputCode,
  type ParameterField,
  type ParameterValues,
} from './formulaTypes'
import { createEntry, updateEntry } from './referenceApi'
import { FORMULA_ASSIGNMENT_TABLE, type ReferenceEntry, type TableContext } from './referenceTables'

/**
 * One formula assignment of a draft rate set version (ADR-0055 decisions 2 and 5; frame 60b): the product type and the output,
 * fixed once it is added; the formula type, chosen from the fixed library; and that type's parameters. It is saved only when
 * the parameters are complete for the formula type: the rule is evaluated here for immediate feedback and again by the API,
 * whose refusals are shown as returned. Rates are typed as percentages and sent as the fractions the API holds.
 */
const props = defineProps<{ rateSetId: string; entry: ReferenceEntry | null; context: TableContext }>()
const emit = defineEmits<{ saved: [created: boolean]; cancel: []; stale: [] }>()

const creating = computed(() => props.entry === null)

function held(key: string): string {
  const value = props.entry?.[key]
  return typeof value === 'string' ? value : ''
}

function asOutput(value: string): OutputCode | null {
  return OUTPUTS.find((item) => item.code === value)?.code ?? null
}

function asType(value: string): FormulaType | null {
  return FORMULA_TYPES.find((item) => item.type === value)?.type ?? null
}

const initialOutput = asOutput(held('outputCode'))
const initialType = asType(held('formulaType'))
const initialValues: ParameterValues = initialOutput !== null && initialType !== null ? valuesOf(initialOutput, initialType, props.entry?.['parameters'], props.entry?.['textParameters']) : {}

/** The parameters the assignment holds with no value, left by the move from the earlier rule: it is incomplete until it is saved. */
const withoutValue = unsetParameters(props.entry?.['unsetParameters'])

const productTypeId = ref(held('productTypeId'))
const outputCode = ref(held('outputCode'))
const formulaType = ref<FormulaType | null>(initialType)
const values = ref<ParameterValues>({ ...initialValues })
const errors = ref<FieldErrors>({})
/** A refusal that names no field; field errors go to the error summary. */
const summary = ref<string | null>(null)
const showProblems = ref(false)
const problems = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const busy = ref(false)

const output = computed(() => asOutput(outputCode.value))
const offered = computed(() => {
  const allowed = output.value === null ? [] : typesFor(output.value)
  return FORMULA_TYPES.filter((item) => allowed.includes(item.type))
})
const fields = computed<ParameterField[]>(() => (output.value === null || formulaType.value === null ? [] : parameterFields(output.value, formulaType.value, values.value)))

const productTypeOptions = computed(() => [
  { value: '', label: 'Choose a product type' },
  ...[...props.context.productTypes.entries()]
    .map(([id, type]) => ({ value: id, label: type.name === null || type.name === '' ? type.code : `${type.code} (${type.name})` }))
    .sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0)),
])
const outputOptions = computed(() => [{ value: '', label: 'Choose an output' }, ...OUTPUTS.map((item) => ({ value: item.code, label: item.label }))])

const heading = computed(() => (creating.value ? 'Add formula assignment' : 'Edit formula assignment'))
const parametersHeading = computed(() => (formulaType.value === null ? 'Parameters' : `Parameters: ${formulaTypeLabel(formulaType.value).toLowerCase()}`))

useUnsavedChanges(
  () =>
    productTypeId.value !== held('productTypeId') || outputCode.value !== held('outputCode') || formulaType.value !== initialType || JSON.stringify(values.value) !== JSON.stringify(initialValues),
)

function chooseOutput(value: string): void {
  outputCode.value = value
  const next = asOutput(value)
  if (next === null || formulaType.value === null || !typesFor(next).includes(formulaType.value)) {
    formulaType.value = null
    values.value = {}
  }
}

function chooseType(type: FormulaType): void {
  if (formulaType.value !== type) {
    formulaType.value = type
    // Each formula type reads its own parameters: the previous type's are not carried over.
    values.value = type === initialType ? { ...initialValues } : {}
  }
}

function setValue(name: string, value: string): void {
  values.value = { ...values.value, [name]: value }
}

function choiceOptions(field: ParameterField): readonly { value: string; label: string }[] {
  const options = field.options ?? []
  return field.required && !options.some((option) => option.value === '') ? [{ value: '', label: 'Choose' }, ...options] : options
}

function validate(): FieldErrors {
  const found: FieldErrors = {}
  if (creating.value && productTypeId.value === '') {
    found['productTypeId'] = ['Product type is required.']
  }
  if (output.value === null) {
    found['outputCode'] = ['Output is required.']
  }
  if (formulaType.value === null) {
    found['formulaType'] = ['Choose a formula type.']
  } else if (output.value !== null) {
    for (const [name, message] of Object.entries(checkParameters(output.value, formulaType.value, values.value))) {
      found[name] = [message]
    }
  }
  return found
}

/** Shows the error summary and moves focus to it, once it is on the page. */
async function listProblems(): Promise<void> {
  showProblems.value = true
  await nextTick()
  await problems.value?.focus()
}

async function save(): Promise<void> {
  summary.value = null
  showProblems.value = false
  const found = validate()
  errors.value = found
  if (Object.keys(found).length > 0 || output.value === null || formulaType.value === null) {
    await listProblems()
    return
  }
  busy.value = true
  try {
    const body: Record<string, unknown> = { productTypeId: productTypeId.value, outputCode: output.value, formulaType: formulaType.value, ...toParameters(output.value, formulaType.value, values.value) }
    if (props.entry === null) {
      await createEntry(props.rateSetId, FORMULA_ASSIGNMENT_TABLE, body)
    } else {
      await updateEntry(props.rateSetId, FORMULA_ASSIGNMENT_TABLE, props.entry.id, { ...body, version: props.entry.version })
    }
    emit('saved', props.entry === null)
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    const byField = error.status === 400 && Object.keys(error.fieldErrors).length > 0
    summary.value = byField ? null : failureText(error, 'formula assignment')
    if (error.status === 409 && error.code === 'concurrency.stale') {
      emit('stale')
    }
  } finally {
    busy.value = false
  }
  if (Object.keys(errors.value).length > 0 && summary.value === null) {
    await listProblems()
  }
}
</script>

<template>
  <form
    class="assignment stack"
    novalidate
    :aria-label="heading"
    @submit.prevent="save"
  >
    <h3 class="assignment__title">
      {{ heading }}
    </h3>
    <FormErrorSummary
      v-if="showProblems"
      ref="problems"
      :errors="errors"
      @dismiss="showProblems = false"
    />
    <div
      v-if="summary !== null"
      class="assignment__summary"
      role="alert"
    >
      <p>{{ summary }}</p>
      <p
        v-for="message in errors['parameters'] ?? []"
        :key="message"
      >
        {{ message }}
      </p>
    </div>
    <div
      v-if="withoutValue.length > 0"
      class="assignment__summary"
      role="note"
      aria-label="Parameters with no value"
    >
      <p>
        This assignment was moved from the earlier rule, which had no value for: {{ withoutValue.join(', ') }}. It is not calculated, and the version cannot be published, until it is saved.
      </p>
      <p>
        Give each a value below where the formula type reads it. Saving without one removes it: the formula is then calculated without it.
      </p>
    </div>
    <div class="assignment__columns">
      <section
        class="assignment__panel stack"
        aria-label="Formula type"
      >
        <h4 class="assignment__heading">
          Formula type
        </h4>
        <SelectInput
          :model-value="productTypeId"
          label="Product type"
          :options="productTypeOptions"
          :disabled="!creating"
          :hint="creating ? undefined : 'Fixed when the assignment was added; deactivate it and add another to change it.'"
          name="productTypeId"
          :errors="errors['productTypeId'] ?? []"
          required
          @update:model-value="productTypeId = $event"
        />
        <SelectInput
          :model-value="outputCode"
          label="Output"
          :options="outputOptions"
          :disabled="!creating"
          name="outputCode"
          :errors="errors['outputCode'] ?? []"
          required
          @update:model-value="chooseOutput"
        />
        <fieldset class="assignment__types">
          <legend class="assignment__legend">
            Formula type
          </legend>
          <p
            v-if="output === null"
            class="assignment__note"
          >
            Choose the output first: each output takes some of the six formula types.
          </p>
          <label
            v-for="(item, index) in offered"
            :key="item.type"
            class="type-card"
            :class="{ 'type-card--chosen': formulaType === item.type }"
          >
            <input
              :id="index === 0 ? fieldId('formulaType') : undefined"
              type="radio"
              name="formula-type"
              class="type-card__radio"
              :value="item.type"
              :checked="formulaType === item.type"
              @change="chooseType(item.type)"
            >
            <span class="type-card__text">
              <span class="type-card__label">{{ item.label }}</span>
              <span class="type-card__description">{{ item.description }}</span>
            </span>
          </label>
          <p
            v-for="message in errors['formulaType'] ?? []"
            :key="message"
            class="assignment__error"
          >
            {{ message }}
          </p>
        </fieldset>
      </section>
      <section
        class="assignment__panel stack"
        :aria-label="parametersHeading"
      >
        <h4 class="assignment__heading">
          {{ parametersHeading }}
        </h4>
        <p
          v-if="formulaType === null"
          class="assignment__note"
        >
          Choose a formula type to see its parameters.
        </p>
        <p
          v-else-if="fields.length === 0"
          class="assignment__note"
        >
          This formula type reads no parameter for this output.
        </p>
        <template
          v-for="field in fields"
          :key="field.name"
        >
          <SelectInput
            v-if="field.kind === 'choice'"
            :model-value="values[field.name] ?? ''"
            :label="field.label"
            :options="choiceOptions(field)"
            :hint="field.hint"
            :required="field.required"
            :name="field.name"
            :errors="errors[field.name] ?? []"
            @update:model-value="setValue(field.name, $event)"
          />
          <TextInput
            v-else
            :model-value="values[field.name] ?? ''"
            :label="field.label"
            type="text"
            :hint="field.hint"
            :required="field.required"
            :maxlength="field.kind === 'text' ? 40 : undefined"
            :name="field.name"
            :errors="errors[field.name] ?? []"
            @update:model-value="setValue(field.name, $event)"
          />
        </template>
        <p class="assignment__note">
          The assignment is saved only when the parameters of its formula type are complete. Conditions such as a provider, an entry type or a submission date are parameters or rate lookup rows, never part of the formula.
        </p>
        <div class="assignment__actions">
          <button
            type="button"
            class="button"
            :disabled="busy"
            @click="emit('cancel')"
          >
            Cancel
          </button>
          <button
            type="submit"
            class="button button--primary"
            :disabled="busy"
          >
            {{ busy ? 'Saving' : 'Save assignment' }}
          </button>
        </div>
      </section>
    </div>
  </form>
</template>

<style scoped>
.assignment__title,
.assignment__heading {
  margin: 0;
}

.assignment__title {
  font-size: 1.125rem;
}

.assignment__heading {
  font-size: 1rem;
}

.assignment__columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
  gap: 1rem;
  align-items: start;
}

.assignment__panel {
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.assignment__types {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.assignment__legend {
  padding: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.type-card {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.type-card--chosen {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.type-card:focus-within {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.type-card__radio {
  margin-top: 0.25rem;
}

.type-card__text {
  display: grid;
  gap: 0.125rem;
}

.type-card__label {
  font-weight: 600;
}

.type-card__description,
.assignment__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.assignment__summary,
.assignment__error {
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--text-primary);
}

.assignment__summary p {
  margin: 0;
}

.assignment__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
}
</style>
