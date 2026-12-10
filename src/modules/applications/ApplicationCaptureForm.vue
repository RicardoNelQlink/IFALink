<script setup lang="ts">
import { percentFromValue } from '../../format/percent'
import { computed } from 'vue'
import type { FieldErrors } from '../../api/client'
import CheckboxInput from '../../components/CheckboxInput.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { todayInTenantZone } from '../admin/format'
import { policyStatusLabel } from '../policies/policiesApi'
import { evaluateRules, type RuleFinding } from '../validation/ruleEvaluator'
import type { ScreenValidationRule } from '../validation/screenRules'
import { groupsOf, LOOKUPS, type CaptureField, type CaptureFormState } from './applicationApi'

/**
 * The fields of the New Business screen NB-STD (E06-R09), in the order and with the input types the API gives them. Each
 * field shows its requirement (E03-R04), and a field the form's extraction could not read or that failed validation is
 * flagged with the reason so that the user completes it manually (E06-R06). A provider's section (E03-R19) appears
 * only when the API sends it. A field the API marks read-only (the policy ID, and on an Increase case every field but the
 * increase fields, E06-R12) is shown as text, a master data choice by its name. The browser marks the fields; the API
 * enforces every rule.
 */
const props = withDefaults(
  defineProps<{
    fields: readonly CaptureField[]
    statusOptions: readonly string[]
    routeOptions: readonly string[]
    policyNumberRequiredRoutes: readonly string[]
    errors?: FieldErrors
    /** The screen's configured validation rules, evaluated here for immediate feedback; the API still enforces them. */
    rules?: readonly ScreenValidationRule[]
    disabled?: boolean
  }>(),
  { errors: () => ({}), rules: () => [], disabled: false },
)

const state = defineModel<CaptureFormState>({ required: true })

const groups = computed(() => groupsOf(props.fields))

const YES_NO = [
  { value: '', label: 'Not answered' },
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
] as const

function valueOf(code: string): string {
  return state.value[code] ?? ''
}

function set(code: string, value: string | boolean): void {
  state.value = { ...state.value, [code]: String(value) }
}

/** What the configured rules find wrong with the values as typed (the checks a draft save makes), by field. */
const findings = computed(() => {
  const byField = new Map<string, RuleFinding[]>()
  if (props.disabled) {
    return byField
  }
  const editable = new Set(props.fields.filter((field) => !field.isReadOnly && field.requirement !== 'SystemGenerated').map((field) => field.code))
  for (const finding of evaluateRules(props.rules, state.value, 'Draft', todayInTenantZone()).filter((item) => editable.has(item.fieldCode))) {
    byField.set(finding.fieldCode, [...(byField.get(finding.fieldCode) ?? []), finding])
  }
  return byField
})

function warningsOf(code: string): RuleFinding[] {
  return (findings.value.get(code) ?? []).filter((finding) => finding.severity === 'Warning')
}

/** The API's refusals of the field and the blocking rules the browser finds now; a message the API also sent is shown once. */
function errorsOf(code: string): string[] {
  const blocking = (findings.value.get(code) ?? []).filter((finding) => finding.severity === 'Blocking').map((finding) => finding.message)
  const fromApi = props.errors[code] ?? []
  return [...fromApi, ...blocking.filter((message) => !fromApi.includes(message))]
}

function optionsOf(field: CaptureField): { value: string; label: string }[] {
  const current = valueOf(field.code)
  if (field.code === 'status') {
    const values = props.statusOptions.includes(current) || current === '' ? props.statusOptions : [...props.statusOptions, current]
    return [{ value: '', label: 'No status' }, ...values.map((value) => ({ value, label: policyStatusLabel(value) }))]
  }
  const values = props.routeOptions.includes(current) || current === '' ? props.routeOptions : [...props.routeOptions, current]
  return [{ value: '', label: 'Not set' }, ...values.map((value) => ({ value, label: value }))]
}

function hintOf(field: CaptureField): string | undefined {
  const parts: string[] = []
  if (field.requirement === 'Conditional') {
    parts.push(field.condition ?? 'Required in some cases.')
  } else if (field.requirement === 'Optional') {
    parts.push('Optional')
  }
  if (field.code === 'policyNumber' && props.policyNumberRequiredRoutes.includes(valueOf('applicationRoute'))) {
    parts.push('Required to submit by this application route.')
  }
  // A warning goes in the hint, which the control's description refers to, so a screen reader reads it with the field.
  for (const finding of warningsOf(field.code)) {
    parts.push(`Warning: ${finding.message}${finding.requiresConfirmation ? ' You will be asked to confirm it when you submit.' : ''}`)
  }
  return parts.length === 0 ? undefined : parts.join(' ')
}

/** The visible flag of a field (E06-R06): what the extraction found, and what to do about it. */
function flagOf(field: CaptureField): { tone: 'warning' | 'info'; text: string } | null {
  switch (field.extractionStatus) {
    case 'NotFound':
      return { tone: 'warning', text: `Needs attention: not found on the form. ${field.extractionMessage ?? 'Capture it manually.'}` }
    case 'Invalid':
      return {
        tone: 'warning',
        text: `Needs attention: ${field.extractionMessage ?? 'the value read from the form is not valid.'}${field.extractedValue === null ? '' : ` Read from the form: ${field.extractedValue}.`} Correct it manually.`,
      }
    case 'Manual':
      return { tone: 'warning', text: 'Needs attention: this field is not on the form. Capture it manually.' }
    case 'Extracted':
      return { tone: 'info', text: 'Read from the form. Check it before you confirm.' }
    default:
      return null
  }
}

function plainValue(field: CaptureField): string {
  const value = valueOf(field.code)
  if (value === '') {
    return '–'
  }
  if (field.code === 'status') {
    return policyStatusLabel(value)
  }
  if (field.kind === 'YesNo' || field.kind === 'TickBox') {
    return value === 'true' ? 'Yes' : 'No'
  }
  return field.kind === 'Percentage' ? (percentFromValue(value) ?? value) : value
}
/** The keyboard for a field (audit step 5): digits and a decimal point for amounts and percentages, digits for whole numbers. */
function inputModeOf(kind: string): 'decimal' | 'numeric' | undefined {
  if (kind === 'Currency' || kind === 'Percentage') {
    return 'decimal'
  }
  return kind === 'WholeNumber' ? 'numeric' : undefined
}
</script>

<template>
  <div class="capture-form">
    <fieldset
      v-for="(group, index) in groups"
      :key="`${group.heading ?? 'main'}-${index}`"
      class="capture-form__group"
      :disabled="disabled"
    >
      <legend>{{ group.heading ?? (index === 0 ? 'Application details' : 'Application details (continued)') }}</legend>
      <div
        v-for="field in group.fields"
        :key="field.code"
        :class="['capture-field', { 'capture-field--flagged': flagOf(field)?.tone === 'warning' }]"
        :data-field="field.code"
      >
        <LookupSelect
          v-if="field.isReadOnly && LOOKUPS[field.code] !== undefined"
          :model-value="valueOf(field.code)"
          :list="LOOKUPS[field.code]?.list ?? ''"
          :role-type="LOOKUPS[field.code]?.roleType"
          :label="field.label"
          disabled
        />
        <div
          v-else-if="field.isReadOnly || field.requirement === 'SystemGenerated'"
          class="capture-field__plain"
        >
          <span class="capture-field__plain-label">{{ field.label }}</span>
          <span class="capture-field__plain-value">{{ plainValue(field) }}</span>
        </div>
        <CheckboxInput
          v-else-if="field.kind === 'TickBox'"
          :model-value="valueOf(field.code) === 'true'"
          :label="field.label"
          :hint="hintOf(field)"
          :name="field.code"
          :errors="errorsOf(field.code)"
          @update:model-value="set(field.code, $event)"
        />
        <SelectInput
          v-else-if="field.kind === 'YesNo'"
          :model-value="valueOf(field.code)"
          :label="field.label"
          :options="YES_NO"
          :required="field.requirement === 'Required'"
          :hint="hintOf(field)"
          :name="field.code"
          :errors="errorsOf(field.code)"
          @update:model-value="set(field.code, $event)"
        />
        <LookupSelect
          v-else-if="LOOKUPS[field.code] !== undefined"
          :model-value="valueOf(field.code)"
          :list="LOOKUPS[field.code]?.list ?? ''"
          :role-type="LOOKUPS[field.code]?.roleType"
          :label="field.requirement === 'Required' ? `${field.label} (required)` : field.label"
          :hint="hintOf(field)"
          :name="field.code"
          :errors="errorsOf(field.code)"
          @update:model-value="set(field.code, $event)"
        />
        <SelectInput
          v-else-if="field.code === 'status' || field.code === 'applicationRoute'"
          :model-value="valueOf(field.code)"
          :label="field.label"
          :options="optionsOf(field)"
          :required="field.requirement === 'Required'"
          :hint="hintOf(field)"
          :name="field.code"
          :errors="errorsOf(field.code)"
          @update:model-value="set(field.code, $event)"
        />
        <TextInput
          v-else
          :model-value="valueOf(field.code)"
          :type="field.kind === 'Date' ? 'date' : 'text'"
          :inputmode="inputModeOf(field.kind)"
          :label="field.label"
          :required="field.requirement === 'Required'"
          :hint="hintOf(field)"
          :name="field.code"
          :errors="errorsOf(field.code)"
          @update:model-value="set(field.code, $event)"
        />
        <p
          v-if="flagOf(field) !== null"
          :class="['capture-field__flag', `capture-field__flag--${flagOf(field)?.tone}`]"
        >
          {{ flagOf(field)?.text }}
        </p>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.capture-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.capture-form__group {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  margin: 0;
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: 0.5rem;
}

.capture-form__group legend {
  padding: 0 0.25rem;
  font-weight: 600;
}

.capture-field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  min-width: 0;
}

.capture-field--flagged {
  padding: 0.5rem;
  border-left: 3px solid var(--status-warning);
  background: var(--status-warning-soft);
  border-radius: 0.375rem;
}

.capture-field__flag {
  margin: 0;
  font-size: 0.8125rem;
}

.capture-field__flag--warning {
  color: var(--status-warning);
  font-weight: 600;
}

.capture-field__flag--info {
  color: var(--status-info);
}

.capture-field__plain {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.capture-field__plain-label {
  font-weight: 600;
}

.capture-field__plain-value {
  color: var(--text-secondary);
}
</style>
