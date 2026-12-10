<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import ChangeReasonField from './ChangeReasonField.vue'
import { useAction } from './common'
import { saveMappings, TRANSFORMS, type CaptureFields, type MappingInput, type PdfField, type PdfTemplate, type PdfTemplateDetail } from './pdfTemplates'
import type { ValidationRule } from './validationRules'

/**
 * The mapping designer (E06-R02): for each capture field of the template's screen, the PDF field that fills it, a
 * transform and an optional validation rule. A capture field with no PDF field is "manual" at extraction, and a PDF field
 * nobody maps is ignored. Saving replaces the whole set of mappings and needs the reason for the change (BA ruling 2
 * November 2026). An inactive template cannot be changed.
 */
interface Row {
  code: string
  label: string
  kind: string
  pdfFieldName: string
  transform: string
  validationRuleId: string
}

const props = defineProps<{
  template: PdfTemplate
  pdfFields: readonly PdfField[]
  captureFields: CaptureFields
  /** The active validation rules of the screen; empty when they could not be read. */
  rules: readonly ValidationRule[]
  rulesAvailable: boolean
}>()
const emit = defineEmits<{ saved: [detail: PdfTemplateDetail] }>()

const rows = ref<Row[]>([])
const reason = ref('')
const action = useAction(() => 'PDF template')
const sentCodes = ref<string[]>([])

/** The mappings as they were read or last saved, to tell whether the designer holds unsaved changes. */
let savedMappings = ''
const mappingsText = (): string => JSON.stringify(rows.value.map((row) => [row.code, row.pdfFieldName, row.transform, row.validationRuleId]))

watch(
  () => props.captureFields,
  (fields) => {
    rows.value = fields.items.map((item) => ({
      code: item.code,
      label: item.label,
      kind: item.kind,
      pdfFieldName: item.pdfFieldName ?? '',
      transform: item.transform ?? 'None',
      validationRuleId: item.validationRuleId ?? '',
    }))
    savedMappings = mappingsText()
  },
  { immediate: true },
)

useUnsavedChanges(() => props.template.isActive && (mappingsText() !== savedMappings || reason.value !== ''))

const locked = computed(() => !props.template.isActive || action.busy.value)
const manualCount = computed(() => rows.value.filter((row) => row.pdfFieldName === '').length)

function rulesOf(row: Row): { value: string; label: string }[] {
  const matching = props.rules.filter((rule) => rule.fieldCode === row.code && rule.screenCode === props.captureFields.screenCode)
  const options = [{ value: '', label: 'No validation rule' }, ...matching.map((rule) => ({ value: rule.id, label: rule.message }))]
  if (row.validationRuleId !== '' && !options.some((option) => option.value === row.validationRuleId)) {
    options.push({ value: row.validationRuleId, label: 'Current validation rule' })
  }
  return options
}

function rowErrors(row: Row): string[] {
  const index = sentCodes.value.indexOf(row.code)
  if (index < 0) {
    return []
  }
  const prefix = `mappings[${String(index)}].`
  return Object.entries(action.fieldErrors.value)
    .filter(([key]) => key.startsWith(prefix))
    .flatMap(([key, messages]) => messages.map((message) => `${key.slice(prefix.length)}: ${message}`))
}

function mappingsOf(): MappingInput[] {
  return rows.value
    .filter((row) => row.pdfFieldName !== '')
    .map((row) => ({
      pdfFieldName: row.pdfFieldName,
      captureFieldCode: row.code,
      transform: row.transform,
      validationRuleId: row.validationRuleId === '' ? null : row.validationRuleId,
    }))
}

async function save(): Promise<void> {
  const mappings = mappingsOf()
  sentCodes.value = mappings.map((mapping) => mapping.captureFieldCode)
  const result = await action.run(() => saveMappings(props.template.id, mappings, reason.value), 'The mappings were saved.')
  if (result !== undefined) {
    reason.value = ''
    savedMappings = mappingsText()
    emit('saved', result.value)
  }
}
</script>

<template>
  <form
    class="card"
    novalidate
    aria-label="Mapping designer"
    @submit.prevent="save"
  >
    <h2>Mapping designer</h2>
    <p class="note">
      Choose the PDF field that fills each capture field of the {{ captureFields.screenCode }} screen. A capture field with no PDF field is left for the user to capture manually; PDF fields that are not mapped are ignored.
    </p>
    <p
      v-if="!template.isActive"
      class="note"
      role="status"
    >
      This template is inactive, so its mappings cannot be changed. Reactivate it to change them.
    </p>
    <p
      v-if="!rulesAvailable"
      class="note"
    >
      The validation rules could not be read, so they cannot be changed here. You need the validation rules permission to choose one. Mappings keep the rule they have.
    </p>
    <p
      v-if="action.notice.value !== null && action.notice.value.tone === 'danger'"
      class="outcome outcome--danger"
      role="alert"
    >
      {{ action.notice.value.text }}
    </p>
    <p
      v-if="(action.fieldErrors.value['mappings'] ?? []).length > 0"
      class="outcome outcome--danger"
      role="alert"
    >
      {{ (action.fieldErrors.value['mappings'] ?? []).join(' ') }}
    </p>
    <div class="table-wrap">
      <table class="designer">
        <caption class="sr-only">
          Capture fields and the PDF fields that fill them
        </caption>
        <thead>
          <tr>
            <th scope="col">
              Capture field
            </th>
            <th scope="col">
              PDF field
            </th>
            <th scope="col">
              Transform
            </th>
            <th scope="col">
              Validation rule
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.code"
          >
            <th scope="row">
              {{ row.label }}
              <span class="code">{{ row.code }} · {{ row.kind }}</span>
              <span
                v-if="row.pdfFieldName === ''"
                class="manual"
              >Manual</span>
              <span
                v-for="message in rowErrors(row)"
                :key="message"
                class="row-error"
                role="alert"
              >{{ message }}</span>
            </th>
            <td>
              <select
                v-model="row.pdfFieldName"
                class="form-control"
                :aria-label="`PDF field for ${row.label}`"
                :disabled="locked"
              >
                <option value="">
                  Not mapped (manual)
                </option>
                <option
                  v-for="field in pdfFields"
                  :key="field.name"
                  :value="field.name"
                >
                  {{ field.name }}
                </option>
              </select>
            </td>
            <td>
              <select
                v-model="row.transform"
                class="form-control"
                :aria-label="`Transform for ${row.label}`"
                :disabled="locked || row.pdfFieldName === ''"
              >
                <option
                  v-for="option in TRANSFORMS"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
            </td>
            <td>
              <select
                v-model="row.validationRuleId"
                class="form-control"
                :aria-label="`Validation rule for ${row.label}`"
                :disabled="locked || row.pdfFieldName === '' || !rulesAvailable"
              >
                <option
                  v-for="option in rulesOf(row)"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">
      {{ manualCount }} of {{ rows.length }} capture fields will be captured manually.
    </p>
    <ChangeReasonField
      v-model="reason"
      :errors="action.errorsOf('reason')"
    />
    <div class="button-row">
      <button
        type="submit"
        class="button button--primary"
        :disabled="locked"
      >
        {{ action.busy.value ? 'Saving' : 'Save mappings' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.note {
  margin: 0;
  color: var(--text-secondary);
}

.table-wrap {
  overflow-x: auto;
}

.designer {
  width: 100%;
  border-collapse: collapse;
}

.designer th,
.designer td {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: top;
}

.designer thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.code {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 400;
}

.manual {
  display: inline-block;
  margin-top: 0.25rem;
  padding: 0.125rem 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
}

.row-error {
  display: block;
  margin-top: 0.25rem;
  color: var(--status-danger);
  font-size: 0.8125rem;
  font-weight: 400;
}

.outcome {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  color: var(--text-primary);
}

.outcome--danger {
  background: var(--status-danger-soft);
  border: 1px solid var(--status-danger);
}
</style>
