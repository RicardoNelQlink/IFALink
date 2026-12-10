<script setup lang="ts">
import { percentFromFraction, percentFromValue } from '../../format/percent'
import { computed, reactive, ref } from 'vue'
import type { FieldErrors } from '../../api/client'
import { fetchLookup, type LookupItem } from '../../api/lookups'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { fieldErrors, fractionToPercent, hundredthsToFraction, optional, percentHundredths } from './additionalDetails'
import {
  addBrokerProductSplit,
  listBrokerProductSplits,
  removeBrokerProductSplit,
  updateBrokerProductSplit,
  type BrokerProductSplit,
  type BrokerProductSplitCategories,
  type BrokerProductSplitType,
} from './brokersApi'

/**
 * The product split of the Products and Services section of the Additional Details tab (E09-R04, E09-R05, domain model 4.7;
 * W083): for each product provider, a recurring premium split and an investments split, each added once and then edited or
 * removed. Values are percentages from 0 to 100 with two decimal places; when any category is filled the categories total
 * exactly 100% (OI-66, E09-AC09), shown as the user types and checked again by the API. Totals are added in hundredths of a
 * per cent, never in floating point. Adding, editing and removing need the right to capture.
 */
const props = defineProps<{ brokerId: string; canManage: boolean }>()

type Category = Exclude<keyof BrokerProductSplitCategories, 'otherText'>

const CATEGORIES: Record<BrokerProductSplitType, readonly { key: Category; label: string }[]> = {
  RecurringPremium: [
    { key: 'lifeCover', label: 'Life cover' },
    { key: 'disabilityCover', label: 'Disability cover' },
    { key: 'criticalIllness', label: 'Critical illness' },
    { key: 'incomeProtection', label: 'Income protection' },
    { key: 'funeral', label: 'Funeral' },
  ],
  Investments: [
    { key: 'singlePremium', label: 'Single premium' },
    { key: 'endowmentsSingle', label: 'Endowments single' },
    { key: 'endowmentsRecurring', label: 'Endowments recurring' },
    { key: 'raSingle', label: 'RA single' },
    { key: 'raRecurring', label: 'RA recurring' },
    { key: 'other', label: 'Other' },
  ],
}

const TYPE_LABELS: Record<BrokerProductSplitType, string> = { RecurringPremium: 'Recurring premium', Investments: 'Investments' }

const TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'RecurringPremium', label: TYPE_LABELS.RecurringPremium },
  { value: 'Investments', label: TYPE_LABELS.Investments },
]

const LIST_LIMIT = 200

const list = useApiQuery((signal) => listBrokerProductSplits(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns = computed<readonly DataTableColumn[]>(() => [
  { key: 'splitType', label: 'Split' },
  { key: 'productProviderName', label: 'Product provider' },
  { key: 'categories', label: 'Categories' },
  ...(props.canManage ? [{ key: 'actions', label: 'Actions' }] : []),
])

/** The split being edited, `'new'` while adding one, or null when the form is closed. */
const editing = ref<BrokerProductSplit | 'new' | null>(null)
const form = reactive({ splitType: 'RecurringPremium', productProviderId: '', otherText: '' })
const percents = reactive<Record<Category, string>>({
  lifeCover: '',
  disabilityCover: '',
  criticalIllness: '',
  incomeProtection: '',
  funeral: '',
  singlePremium: '',
  endowmentsSingle: '',
  endowmentsRecurring: '',
  raSingle: '',
  raRecurring: '',
  other: '',
})

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value !== null && JSON.stringify([form, percents]) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const removing = ref<BrokerProductSplit | null>(null)
const dialogError = ref<string | undefined>(undefined)
const providers = ref<LookupItem[] | null>(null)
const providersError = ref<string | null>(null)

/** The split type the form shows: the chosen one while adding, the split's own while editing. */
const shownType = computed<BrokerProductSplitType>(() => (editing.value === null || editing.value === 'new' ? typeOf(form.splitType) : editing.value.splitType))

function typeOf(value: string): BrokerProductSplitType {
  return value === 'Investments' ? 'Investments' : 'RecurringPremium'
}
const shownCategories = computed(() => CATEGORIES[shownType.value])

/** The providers that have no split of the chosen type for this broker yet (one of each type per provider). */
const providerOptions = computed<SelectOption[]>(() => {
  const taken = new Set(rows.value.filter((row) => row.splitType === form.splitType).map((row) => row.productProviderId))
  return [{ value: '', label: 'Choose a product provider' }, ...(providers.value ?? []).filter((item) => !taken.has(item.id)).map((item) => ({ value: item.id, label: item.name }))]
})

/** The total of the categories typed, in hundredths of a per cent; null while one is not a percentage of the form. */
const totalHundredths = computed<number | null>(() => {
  let total = 0
  for (const item of shownCategories.value) {
    const value = percentHundredths(percents[item.key])
    if (value === undefined) {
      return null
    }
    total += value ?? 0
  }
  return total
})

const totalLabel = computed(() => (totalHundredths.value === null ? '–' : (percentFromValue(totalHundredths.value / 100, { decimals: 2 }) ?? '–')))

function label(split: BrokerProductSplit): string {
  return `${TYPE_LABELS[split.splitType]} split for ${split.productProviderName}`
}

function summary(split: BrokerProductSplit): string {
  const parts = CATEGORIES[split.splitType].filter((item) => split[item.key] !== null).map((item) => `${item.label} ${percentFromFraction(split[item.key], { decimals: 2 }) ?? ''}`)
  if (split.splitType === 'Investments' && split.otherText !== null) {
    parts.push(`(other: ${split.otherText})`)
  }
  return parts.join(', ')
}

async function loadProviders(): Promise<void> {
  if (providers.value !== null) {
    return
  }
  providersError.value = null
  try {
    providers.value = (await fetchLookup('providers', { limit: LIST_LIMIT })).items
  } catch (caught) {
    providersError.value = asApiError(caught).title
  }
}

function open(split: BrokerProductSplit | 'new'): void {
  editing.value = split
  errors.value = {}
  notice.value = null
  form.splitType = split === 'new' ? 'RecurringPremium' : split.splitType
  form.productProviderId = split === 'new' ? '' : split.productProviderId
  form.otherText = split === 'new' ? '' : (split.otherText ?? '')
  for (const key of Object.keys(percents) as Category[]) {
    percents[key] = split === 'new' ? '' : fractionToPercent(split[key])
  }
  if (split === 'new') {
    void loadProviders()
  }
  editStart = JSON.stringify([form, percents])
}

function close(): void {
  editing.value = null
  errors.value = {}
}

/** The categories as the API takes them, with a message under each that is not a percentage of the form; the API checks again. */
function categories(found: FieldErrors): BrokerProductSplitCategories {
  const result: BrokerProductSplitCategories = {
    lifeCover: null,
    disabilityCover: null,
    criticalIllness: null,
    incomeProtection: null,
    funeral: null,
    singlePremium: null,
    endowmentsSingle: null,
    endowmentsRecurring: null,
    raSingle: null,
    raRecurring: null,
    other: null,
    otherText: shownType.value === 'Investments' ? optional(form.otherText) : null,
  }
  let filled = 0
  for (const item of shownCategories.value) {
    const value = percentHundredths(percents[item.key])
    if (value === undefined) {
      found[item.key] = [`${item.label} must be a percentage from 0 to 100 with at most two decimal places.`]
    } else if (value !== null) {
      result[item.key] = hundredthsToFraction(value)
      filled += 1
    }
  }
  if (Object.keys(found).length === 0) {
    if (filled === 0) {
      found.total = ['Enter at least one category of the split.']
    } else if (totalHundredths.value !== 10000) {
      found.total = ['The categories filled must total 100%.']
    }
  }
  return result
}

async function save(): Promise<void> {
  const target = editing.value
  if (target === null) {
    return
  }
  notice.value = null
  const found: FieldErrors = {}
  if (target === 'new' && form.productProviderId === '') {
    found.productProviderId = ['Product provider is required.']
  }
  const values = categories(found)
  errors.value = found
  if (Object.keys(found).length > 0) {
    return
  }
  busy.value = true
  try {
    if (target === 'new') {
      await addBrokerProductSplit(props.brokerId, { ...values, splitType: typeOf(form.splitType), productProviderId: form.productProviderId })
    } else {
      await updateBrokerProductSplit(props.brokerId, target.id, { ...values, version: target.version })
    }
    editing.value = null
    await list.reload()
    notice.value = { tone: 'success', text: target === 'new' ? 'The product split was added.' : 'The product split was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    const gone = error.code === 'concurrency.stale' || error.code === 'broker-product-split.not-found'
    notice.value = { tone: 'danger', text: gone ? 'Someone else changed this split since the list was loaded. The list has been reloaded.' : error.title }
    if (gone) {
      editing.value = null
      await list.reload()
    }
  } finally {
    busy.value = false
  }
}

async function confirmRemove(): Promise<void> {
  const split = removing.value
  if (split === null) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    await removeBrokerProductSplit(props.brokerId, split.id)
    removing.value = null
    if (editing.value !== null && editing.value !== 'new' && editing.value.id === split.id) {
      editing.value = null
    }
    await list.reload()
    notice.value = { tone: 'success', text: `The ${label(split).charAt(0).toLowerCase()}${label(split).slice(1)} was removed.` }
  } catch (caught) {
    dialogError.value = asApiError(caught).title
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="broker-splits-title"
  >
    <h3
      id="broker-splits-title"
      class="section-title"
    >
      Product split
    </h3>
    <p class="note">
      The share of the broker's recurring premium and investment business with each product provider, by category. Each split's categories total 100%.
    </p>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <DataTable
      label="Product split of the broker"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerProductSplit) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No product split has been recorded for this broker."
      @retry="list.reload"
    >
      <template #cell-splitType="{ row }">
        {{ TYPE_LABELS[row.splitType] }}
      </template>
      <template #cell-categories="{ row }">
        {{ summary(row) }}
      </template>
      <template #cell-actions="{ row }">
        <div class="button-row">
          <button
            type="button"
            class="button"
            :aria-label="`Edit ${label(row)}`"
            :disabled="busy"
            @click="open(row)"
          >
            Edit
          </button>
          <button
            type="button"
            class="button"
            :aria-label="`Remove ${label(row)}`"
            :disabled="busy"
            @click="removing = row"
          >
            Remove
          </button>
        </div>
      </template>
    </DataTable>
    <div
      v-if="canManage && editing === null && list.state.value !== 'loading' && list.state.value !== 'error'"
      class="button-row"
    >
      <button
        type="button"
        class="button button--primary"
        @click="open('new')"
      >
        Add product split
      </button>
    </div>
    <form
      v-if="canManage && editing !== null"
      class="stack"
      novalidate
      :aria-label="editing === 'new' ? 'Add a product split' : 'Edit the product split'"
      @submit.prevent="save"
    >
      <div
        v-if="editing === 'new'"
        class="form-grid"
      >
        <SelectInput
          v-model="form.splitType"
          label="Split"
          :options="TYPE_OPTIONS"
          :errors="fieldErrors(errors, 'splitType')"
        />
        <SelectInput
          v-model="form.productProviderId"
          label="Product provider"
          :options="providerOptions"
          :disabled="providers === null"
          :hint="providersError ?? 'A provider that already has a split of this type is not listed; edit that split instead.'"
          :errors="fieldErrors(errors, 'productProviderId')"
        />
      </div>
      <p
        v-else
        class="note"
      >
        {{ label(editing) }}
      </p>
      <div class="form-grid">
        <TextInput
          v-for="item in shownCategories"
          :key="item.key"
          v-model="percents[item.key]"
          :label="`${item.label} (%)`"
          inputmode="decimal"
          :maxlength="6"
          :errors="fieldErrors(errors, item.key)"
        />
        <TextInput
          v-if="shownType === 'Investments'"
          v-model="form.otherText"
          label="Other investment (describe)"
          :maxlength="100"
          :errors="fieldErrors(errors, 'otherText')"
        />
      </div>
      <p
        class="total"
        :class="{ 'total--invalid': fieldErrors(errors, 'total').length > 0 }"
        aria-live="polite"
      >
        Total: {{ totalLabel }}
        <span
          v-for="message in fieldErrors(errors, 'total')"
          :key="message"
          class="total__error"
        ><span class="sr-only">Error: </span>{{ message }}</span>
      </p>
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
          {{ editing === 'new' ? 'Add product split' : 'Save product split' }}
        </button>
      </div>
    </form>
  </section>
  <ConfirmDialog
    v-if="removing !== null"
    title="Remove this product split?"
    :message="`The ${TYPE_LABELS[removing.splitType].toLowerCase()} split for ${removing.productProviderName} will be removed from the broker's Additional Details. The change is recorded in the audit trail.`"
    confirm-label="Remove"
    danger
    :busy="busy"
    :error-message="dialogError"
    @confirm="confirmRemove"
    @cancel="removing = null; dialogError = undefined"
  />
</template>

<style scoped>
.section-title {
  margin: 0;
  font-size: 1.0625rem;
}

.note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.total {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  font-weight: 700;
}

.total__error {
  color: var(--status-danger);
  font-weight: 400;
}
</style>
