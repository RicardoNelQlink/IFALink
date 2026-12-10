<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { FieldErrors } from '../../api/client'
import { fetchLookup, type LookupItem } from '../../api/lookups'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import FormField from '../../components/FormField.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import { fieldErrors, optional } from './additionalDetails'
import { addBrokerTraining, listBrokerTraining, type BrokerTrainingRecord } from './brokersApi'

/**
 * The Training tab of the broker profile (training register, E09-R07, FR10.4; W079): the broker's training, latest first, and a
 * form to add an entry with the training date, the training provider (from the list the System Administrator maintains, empty
 * at go-live, OI-73), the product provider, the product (offered for the chosen provider only) and notes. Only the training
 * date is required. Entries are added and read; they are not edited (E09 section 7). The tab is shown only to a user holding
 * `relationship.manage`.
 */
const props = defineProps<{ brokerId: string }>()

const NOTES_MAX = 4000
const LIST_LIMIT = 200

const list = useApiQuery((signal) => listBrokerTraining(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns: readonly DataTableColumn[] = [
  { key: 'trainingDate', label: 'Training date' },
  { key: 'trainingProviderName', label: 'Training provider' },
  { key: 'productProviderName', label: 'Product provider' },
  { key: 'productName', label: 'Product' },
  { key: 'notes', label: 'Notes' },
  { key: 'createdByName', label: 'Added by' },
]

const adding = ref(false)
const form = reactive({ trainingDate: '', trainingProviderId: '', productProviderId: '', productId: '', notes: '' })

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => adding.value && JSON.stringify(form) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)

const trainingProviders = ref<LookupItem[] | null>(null)
const providers = ref<LookupItem[] | null>(null)
const products = ref<LookupItem[]>([])
const productsLoading = ref(false)
const choicesError = ref<string | null>(null)

function choices(items: readonly LookupItem[] | null, blank: string): SelectOption[] {
  return [{ value: '', label: blank }, ...(items ?? []).map((item) => ({ value: item.id, label: item.name }))]
}

const trainingProviderOptions = computed(() => choices(trainingProviders.value, 'Not recorded'))
const providerOptions = computed(() => choices(providers.value, 'Not recorded'))
const productOptions = computed(() => choices(products.value, form.productProviderId === '' ? 'Choose a product provider first' : 'Not recorded'))
const trainingProviderHint = computed(() =>
  trainingProviders.value !== null && trainingProviders.value.length === 0 ? 'No training providers have been set up yet. The System Administrator maintains the list.' : undefined,
)

async function loadChoices(): Promise<void> {
  choicesError.value = null
  try {
    const [trainers, productProviders] = await Promise.all([fetchLookup('training-providers', { limit: LIST_LIMIT }), fetchLookup('providers', { limit: LIST_LIMIT })])
    trainingProviders.value = trainers.items
    providers.value = productProviders.items
  } catch (caught) {
    choicesError.value = asApiError(caught).title
  }
}

// The product dropdown is filtered by the chosen provider (E09-R07); a product of another provider is never kept.
watch(
  () => form.productProviderId,
  async (provider) => {
    form.productId = ''
    products.value = []
    if (provider === '') {
      return
    }
    productsLoading.value = true
    try {
      const page = await fetchLookup('products', { providerId: provider, limit: LIST_LIMIT })
      if (form.productProviderId === provider) {
        products.value = page.items
      }
    } catch (caught) {
      choicesError.value = asApiError(caught).title
    } finally {
      productsLoading.value = false
    }
  },
)

function open(): void {
  adding.value = true
  errors.value = {}
  notice.value = null
  form.trainingDate = ''
  form.trainingProviderId = ''
  form.productProviderId = ''
  form.productId = ''
  form.notes = ''
  if (trainingProviders.value === null || providers.value === null) {
    void loadChoices()
  }
  editStart = JSON.stringify(form)
}

function close(): void {
  adding.value = false
  errors.value = {}
}

async function save(): Promise<void> {
  busy.value = true
  errors.value = {}
  notice.value = null
  try {
    await addBrokerTraining(props.brokerId, {
      trainingDate: optional(form.trainingDate),
      trainingProviderId: optional(form.trainingProviderId),
      productProviderId: optional(form.productProviderId),
      productId: optional(form.productId),
      notes: optional(form.notes),
    })
    adding.value = false
    await list.reload()
    notice.value = { tone: 'success', text: 'The training was added.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    notice.value = { tone: 'danger', text: error.title }
  } finally {
    busy.value = false
  }
}

function dash(value: string | null): string {
  return value === null || value === '' ? '–' : value
}
</script>

<template>
  <section
    class="card stack"
    aria-labelledby="broker-training-title"
  >
    <h2
      id="broker-training-title"
      class="panel-title"
    >
      Training
    </h2>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <DataTable
      label="Training register of the broker, latest first"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerTrainingRecord) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No training has been recorded for this broker."
      @retry="list.reload"
    >
      <template #cell-trainingDate="{ row }">
        {{ formatDay(row.trainingDate) }}
      </template>
      <template #cell-trainingProviderName="{ row }">
        {{ dash(row.trainingProviderName) }}
      </template>
      <template #cell-productProviderName="{ row }">
        {{ dash(row.productProviderName) }}
      </template>
      <template #cell-productName="{ row }">
        {{ dash(row.productName) }}
      </template>
      <template #cell-notes="{ row }">
        <span class="notes">{{ dash(row.notes) }}</span>
      </template>
      <template #cell-createdByName="{ row }">
        {{ dash(row.createdByName ?? null) }}
      </template>
    </DataTable>
    <div
      v-if="!adding && list.state.value !== 'loading' && list.state.value !== 'error'"
      class="button-row"
    >
      <button
        type="button"
        class="button button--primary"
        @click="open"
      >
        Add training
      </button>
    </div>
    <form
      v-if="adding"
      class="stack"
      novalidate
      aria-label="Add training"
      @submit.prevent="save"
    >
      <ToastMessage
        v-if="choicesError !== null"
        tone="danger"
        @dismiss="choicesError = null"
      >
        The dropdown choices could not be loaded: {{ choicesError }}
        <button
          type="button"
          class="button"
          @click="loadChoices"
        >
          Try again
        </button>
      </ToastMessage>
      <div class="form-grid">
        <TextInput
          v-model="form.trainingDate"
          label="Training date"
          type="date"
          required
          :errors="fieldErrors(errors, 'trainingDate')"
        />
        <SelectInput
          v-model="form.trainingProviderId"
          label="Training provider"
          :options="trainingProviderOptions"
          :hint="trainingProviderHint"
          :disabled="trainingProviders === null"
          :errors="fieldErrors(errors, 'trainingProviderId')"
        />
        <SelectInput
          v-model="form.productProviderId"
          label="Product provider"
          :options="providerOptions"
          :disabled="providers === null"
          :errors="fieldErrors(errors, 'productProviderId')"
        />
        <SelectInput
          v-model="form.productId"
          label="Product"
          :options="productOptions"
          :disabled="form.productProviderId === '' || productsLoading"
          :errors="fieldErrors(errors, 'productId')"
        />
      </div>
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Notes"
        :errors="fieldErrors(errors, 'notes')"
      >
        <textarea
          :id="id"
          v-model="form.notes"
          class="form-control"
          rows="4"
          :maxlength="NOTES_MAX"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
      <div class="button-row">
        <button
          type="button"
          class="button"
          :disabled="busy"
          @click="close"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="button button--primary"
          :disabled="busy"
        >
          Add training
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0;
  font-size: 1.125rem;
}

.notes {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
