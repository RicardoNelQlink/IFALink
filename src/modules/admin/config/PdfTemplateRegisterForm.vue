<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { FieldErrors } from '../../../api/client'
import { fetchLookup } from '../../../api/lookups'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import FormField from '../../../components/FormField.vue'
import LookupSelect from '../../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { hasProvider, PDF_CASE_TYPE_OPTIONS, pdfFileProblem, type RegisterDraft } from './pdfTemplates'

/**
 * Registers a pre-fillable PDF template (E06-R01): the AcroForm PDF, its name, case type, provider and product,
 * and optionally the form field that holds the form code. A Membership form has no provider or product. The
 * file checks here give immediate feedback; the API checks the content and size again. Registering needs the
 * reason for the change (BA ruling 2 November 2026).
 */
const props = defineProps<{
  busy: boolean
  /** A refusal that belongs to no field (for example a file that is too large). */
  failure?: string
  errorsOf: (field: string) => string[]
  /** The field errors of a refused registration, listed by the error summary; null while there are none to list. */
  refused?: FieldErrors | null
}>()

const draft = defineModel<RegisterDraft>({ required: true })
const reason = defineModel<string>('reason', { required: true })
const emit = defineEmits<{ submit: []; cancel: []; dismissSummary: [] }>()

const fileProblems = ref<string[]>([])
const products = ref<SelectOption[]>([{ value: '', label: 'Every product of the provider' }])

watch(
  () => draft.value.productProviderId,
  async (provider) => {
    draft.value.productId = ''
    products.value = [{ value: '', label: 'Every product of the provider' }]
    if (provider === '') {
      return
    }
    try {
      const page = await fetchLookup('products', { providerId: provider, limit: 200 }, undefined, 'inline')
      products.value = [...products.value, ...page.items.map((item) => ({ value: item.id, label: item.name }))]
    } catch {
      // The product choice then offers only every product of the provider.
    }
  },
)

watch(
  () => draft.value.caseType,
  (caseType) => {
    if (!hasProvider(caseType)) {
      draft.value.productProviderId = ''
      draft.value.productId = ''
    }
  },
)

const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
/** The refused fields, with the file's own problems found here. */
const summaryErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = { ...(props.refused ?? {}) }
  if (fileProblems.value.length > 0) {
    errors['file'] = [...fileProblems.value, ...(errors['file'] ?? [])]
  }
  return errors
})

/** Moves focus to the error summary, once it is on the page; called after a refused registration. */
async function focusSummary(): Promise<void> {
  await nextTick()
  await summary.value?.focus()
}

defineExpose({ focusSummary })

function onFile(event: Event): void {
  const chosen = (event.target as HTMLInputElement).files?.[0] ?? null
  draft.value.file = chosen
  const problem = chosen === null ? null : pdfFileProblem(chosen)
  fileProblems.value = problem === null ? [] : [problem]
}
</script>

<template>
  <form
    class="card"
    novalidate
    aria-label="Register a PDF template"
    @submit.prevent="emit('submit')"
  >
    <h2>Register a PDF template</h2>
    <FormErrorSummary
      v-if="refused !== null && refused !== undefined"
      ref="summary"
      :errors="summaryErrors"
      @dismiss="emit('dismissSummary')"
    />
    <p
      v-if="failure !== undefined"
      class="failure"
      role="alert"
    >
      {{ failure }}
    </p>
    <div class="form-grid">
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="PDF file"
        hint="One pre-fillable (AcroForm) PDF of at most 25 MB. A new upload for the same case type, provider and product becomes the next version."
        name="file"
        :errors="[...fileProblems, ...errorsOf('file')]"
        required
      >
        <input
          :id="id"
          type="file"
          class="form-control"
          accept=".pdf,application/pdf"
          :disabled="busy"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
          @change="onFile"
        >
      </FormField>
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
        :options="PDF_CASE_TYPE_OPTIONS"
        name="caseType"
        :errors="errorsOf('caseType')"
      />
      <LookupSelect
        v-if="hasProvider(draft.caseType)"
        v-model="draft.productProviderId"
        list="providers"
        label="Provider"
        name="productProviderId"
        :errors="errorsOf('productProviderId')"
      />
      <SelectInput
        v-if="hasProvider(draft.caseType)"
        v-model="draft.productId"
        label="Product"
        :options="products"
        :disabled="draft.productProviderId === ''"
        name="productId"
        :errors="errorsOf('productId')"
      />
      <TextInput
        v-model="draft.formCodeField"
        label="Form code field"
        hint="Optional. The name of the PDF field whose value identifies the form."
        name="formCodeField"
        :errors="errorsOf('formCodeField')"
      />
    </div>
    <ChangeReasonField
      v-model="reason"
      :errors="errorsOf('reason')"
    />
    <div class="button-row">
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
        {{ busy ? 'Registering' : 'Register template' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.failure {
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-card);
  background: var(--status-danger-soft);
  color: var(--text-primary);
}
</style>
