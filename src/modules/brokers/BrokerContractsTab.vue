<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { FieldErrors } from '../../api/client'
import CheckboxInput from '../../components/CheckboxInput.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import FormField from '../../components/FormField.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import { fieldErrors, optional } from './additionalDetails'
import {
  addBrokerContract,
  listBrokerContractProviders,
  listBrokerContracts,
  updateBrokerContract,
  type BrokerContract,
  type BrokerContractProviderOption,
} from './brokersApi'
import { CONTRACT_STATUS_LABELS, CONTRACT_STATUSES, PROVIDER_EXCLUSION_MESSAGE, contractStatusLabel } from './contracts'

/**
 * The Contracts tab of the broker profile (Broker Contracts, E09-R08, FR10.5; W084): the broker's contracts, one per product
 * provider, and a form to add one or edit one. Add offers only the providers without a contract for this broker, with the
 * explanatory message of E09-R08 (E09-AC01); Edit keeps the provider and changes the other terms. PMCM is offered only for a
 * provider flagged "allows PMCM contracts" (OI-67) and the API refuses it otherwise (E09-AC08). The date the status changed is
 * set by the API and shown read-only. The code, the date code awarded and the status are required (BA ruling of 2 November
 * 2026), checked here before the request is sent and again by the API; the case count per year stays optional. A contract is
 * never deleted: it ends by its status, so the tab offers no delete. The tab is shown only to a user holding `contract.manage`
 * (E09 section 7).
 */
const props = defineProps<{ brokerId: string; membershipNumber: string | null }>()

const CODE_MAX = 50
/** The refusals of an edit that leave the contract as it is: the list is reloaded so that it shows what the API holds. */
const REFUSED = new Map<string, string>([
  ['broker-contract.not-found', 'This contract is no longer available.'],
  ['concurrency.stale', 'This contract was changed since the list was loaded.'],
])

const list = useApiQuery((signal) => listBrokerContracts(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns: readonly DataTableColumn[] = [
  { key: 'productProviderName', label: 'Product provider' },
  { key: 'accreditedWithProvider', label: 'Accredited' },
  { key: 'code', label: 'Code' },
  { key: 'dateCodeAwarded', label: 'Date code awarded' },
  { key: 'status', label: 'Status' },
  { key: 'caseCountPerYear', label: 'Case count per year' },
  { key: 'statusChangedOn', label: 'Status changed on' },
  { key: 'actions', label: 'Actions' },
]

/** The contract being edited, `'new'` while adding one, or null when the form is closed. */
const editing = ref<BrokerContract | 'new' | null>(null)
const form = reactive({ productProviderId: '', accreditedWithProvider: false, code: '', dateCodeAwarded: '', status: '', caseCountPerYear: '' })

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value !== null && JSON.stringify(form) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
/** Set after a save refused for its fields: the summary at the top of the form lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

const providers = ref<BrokerContractProviderOption[] | null>(null)
const providersError = ref<string | null>(null)

const providerOptions = computed<SelectOption[]>(() => [
  { value: '', label: providers.value !== null && providers.value.length === 0 ? 'No product provider is available' : 'Choose a product provider' },
  ...(providers.value ?? []).map((provider) => ({ value: provider.id, label: provider.name })),
])

/** Whether the provider of the form allows PMCM contracts (OI-67). */
const allowsPmcm = computed(() => {
  const target = editing.value
  if (target === null) {
    return false
  }
  if (target !== 'new') {
    return target.providerAllowsPmcmContracts
  }
  return providers.value?.find((provider) => provider.id === form.productProviderId)?.allowsPmcmContracts ?? false
})

/** E09-R08: every status, PMCM only where the provider allows it (or where the contract already holds it, so it shows). */
const statusOptions = computed<SelectOption[]>(() => {
  const current = editing.value !== null && editing.value !== 'new' ? editing.value.status : null
  return [
    { value: '', label: 'Choose a status' },
    ...CONTRACT_STATUSES.filter((status) => status !== 'PMCM' || allowsPmcm.value || current === 'PMCM').map((status) => ({ value: status, label: CONTRACT_STATUS_LABELS[status] })),
  ]
})

const statusHint = computed(() => (allowsPmcm.value ? undefined : 'PMCM is offered only for a product provider that allows PMCM contracts.'))

// A provider that does not allow PMCM never keeps a PMCM status chosen for another one.
watch(
  () => form.productProviderId,
  () => {
    if (editing.value === 'new' && form.status === 'PMCM' && !allowsPmcm.value) {
      form.status = ''
    }
  },
)

async function loadProviders(): Promise<void> {
  providersError.value = null
  providers.value = null
  try {
    providers.value = (await listBrokerContractProviders(props.brokerId)).items
  } catch (caught) {
    providersError.value = asApiError(caught).title
  }
}

function open(contract: BrokerContract | 'new'): void {
  editing.value = contract
  errors.value = {}
  showSummary.value = false
  notice.value = null
  form.productProviderId = contract === 'new' ? '' : contract.productProviderId
  form.accreditedWithProvider = contract === 'new' ? false : contract.accreditedWithProvider
  form.code = contract === 'new' ? '' : (contract.code ?? '')
  form.dateCodeAwarded = contract === 'new' ? '' : (contract.dateCodeAwarded ?? '')
  form.status = contract === 'new' ? '' : contract.status
  form.caseCountPerYear = contract === 'new' || contract.caseCountPerYear === null ? '' : String(contract.caseCountPerYear)
  if (contract === 'new') {
    // Read every time Add is opened: another user may have added a contract since.
    void loadProviders()
  }
  editStart = JSON.stringify(form)
}

function close(): void {
  editing.value = null
  errors.value = {}
}

/** The case count as the API takes it: a whole number of zero or more, null when blank, undefined when it is not one. */
function caseCount(value: string): number | null | undefined {
  const trimmed = value.trim()
  if (trimmed === '') {
    return null
  }
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : undefined
}

/** The fields the form can refuse before sending (BA ruling of 2 November 2026); the API checks them all again. */
function check(adding: boolean, cases: number | null | undefined): FieldErrors {
  const found: Record<string, string[]> = {}
  if (adding && form.productProviderId === '') {
    found.productProviderId = ['Product provider is required.']
  }
  if (optional(form.code) === null) {
    found.code = ['Code is required.']
  }
  if (optional(form.dateCodeAwarded) === null) {
    found.dateCodeAwarded = ['Date code awarded is required.']
  }
  if (form.status === '') {
    found.status = ['Status is required.']
  }
  if (cases === undefined) {
    found.caseCountPerYear = ['Case count per year must be a whole number of zero or more.']
  }
  return found
}

async function save(): Promise<void> {
  const target = editing.value
  if (target === null) {
    return
  }
  const cases = caseCount(form.caseCountPerYear)
  const refused = check(target === 'new', cases)
  if (cases === undefined || Object.keys(refused).length > 0) {
    errors.value = refused
    notice.value = null
    await showProblems()
    return
  }
  busy.value = true
  errors.value = {}
  notice.value = null
  showSummary.value = false
  const input = {
    accreditedWithProvider: form.accreditedWithProvider,
    code: optional(form.code),
    dateCodeAwarded: optional(form.dateCodeAwarded),
    status: CONTRACT_STATUSES.find((status) => status === form.status) ?? null,
    caseCountPerYear: cases,
  }
  try {
    if (target === 'new') {
      await addBrokerContract(props.brokerId, { ...input, productProviderId: optional(form.productProviderId) })
    } else {
      await updateBrokerContract(props.brokerId, target.id, { ...input, version: target.version })
    }
    editing.value = null
    await list.reload()
    notice.value = { tone: 'success', text: target === 'new' ? 'The contract was added.' : 'The contract was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    const refused = REFUSED.get(error.code)
    if (refused === undefined && Object.keys(error.fieldErrors).length > 0) {
      await showProblems()
      return
    }
    notice.value = { tone: 'danger', text: refused === undefined ? error.title : `${refused} The list has been reloaded.` }
    if (refused !== undefined) {
      editing.value = null
      await list.reload()
    }
  } finally {
    busy.value = false
  }
}

function dash(value: string | number | null): string {
  return value === null || value === '' ? '–' : String(value)
}
</script>

<template>
  <section
    class="card stack"
    aria-labelledby="broker-contracts-title"
  >
    <h2
      id="broker-contracts-title"
      class="panel-title"
    >
      Contracts
    </h2>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <DataTable
      label="Contracts of the broker, by product provider"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerContract) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No contracts have been loaded for this broker."
      @retry="list.reload"
    >
      <template #cell-accreditedWithProvider="{ row }">
        {{ row.accreditedWithProvider ? 'Yes' : 'No' }}
      </template>
      <template #cell-code="{ row }">
        {{ dash(row.code) }}
      </template>
      <template #cell-dateCodeAwarded="{ row }">
        {{ row.dateCodeAwarded === null ? '–' : formatDay(row.dateCodeAwarded) }}
      </template>
      <template #cell-status="{ row }">
        {{ contractStatusLabel(row.status) }}
      </template>
      <template #cell-caseCountPerYear="{ row }">
        {{ dash(row.caseCountPerYear) }}
      </template>
      <template #cell-statusChangedOn="{ row }">
        {{ formatDay(row.statusChangedOn) }}
      </template>
      <template #cell-actions="{ row }">
        <button
          type="button"
          class="button"
          :aria-label="`Edit the contract with ${row.productProviderName}`"
          :disabled="busy"
          @click="open(row)"
        >
          Edit
        </button>
      </template>
    </DataTable>
    <div
      v-if="editing === null && list.state.value !== 'loading' && list.state.value !== 'error'"
      class="button-row"
    >
      <button
        type="button"
        class="button button--primary"
        @click="open('new')"
      >
        Add contract
      </button>
    </div>
    <form
      v-if="editing !== null"
      class="stack"
      novalidate
      :aria-label="editing === 'new' ? 'Add a contract' : 'Edit the contract'"
      @submit.prevent="save"
    >
      <dl class="read-only-fields">
        <div>
          <dt>Broker (IFAnet membership number)</dt>
          <dd>{{ dash(membershipNumber) }}</dd>
        </div>
        <div v-if="editing !== 'new'">
          <dt>Product provider</dt>
          <dd>{{ editing.productProviderName }}</dd>
        </div>
        <div v-if="editing !== 'new'">
          <dt>Status changed on</dt>
          <dd>{{ formatDay(editing.statusChangedOn) }}</dd>
        </div>
      </dl>
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="errors"
        @dismiss="showSummary = false"
      />
      <ToastMessage
        v-if="providersError !== null"
        tone="danger"
        @dismiss="providersError = null"
      >
        The product providers could not be loaded: {{ providersError }}
        <button
          type="button"
          class="button"
          @click="loadProviders"
        >
          Try again
        </button>
      </ToastMessage>
      <div class="form-grid">
        <SelectInput
          v-if="editing === 'new'"
          v-model="form.productProviderId"
          name="productProviderId"
          label="Product provider"
          required
          :options="providerOptions"
          :hint="PROVIDER_EXCLUSION_MESSAGE"
          :disabled="providers === null"
          :errors="fieldErrors(errors, 'productProviderId')"
        />
        <TextInput
          v-model="form.code"
          name="code"
          label="Code"
          required
          :maxlength="CODE_MAX"
          :errors="fieldErrors(errors, 'code')"
        />
        <TextInput
          v-model="form.dateCodeAwarded"
          name="dateCodeAwarded"
          label="Date code awarded"
          type="date"
          required
          :errors="fieldErrors(errors, 'dateCodeAwarded')"
        />
        <SelectInput
          v-model="form.status"
          name="status"
          label="Status"
          required
          :options="statusOptions"
          :hint="statusHint"
          :errors="fieldErrors(errors, 'status')"
        />
        <FormField
          v-slot="{ id, describedby, invalid }"
          name="caseCountPerYear"
          label="Case count per year"
          hint="A whole number: a term of the contract, not counted from cases."
          :errors="fieldErrors(errors, 'caseCountPerYear')"
        >
          <input
            :id="id"
            :value="form.caseCountPerYear"
            class="form-control"
            type="number"
            inputmode="numeric"
            min="0"
            step="1"
            :aria-describedby="describedby"
            :aria-invalid="invalid ? 'true' : undefined"
            @input="form.caseCountPerYear = ($event.target as HTMLInputElement).value"
          >
        </FormField>
      </div>
      <CheckboxInput
        v-model="form.accreditedWithProvider"
        name="accreditedWithProvider"
        label="Accredited with product provider"
        :errors="fieldErrors(errors, 'accreditedWithProvider')"
      />
      <p
        v-if="fieldErrors(errors, 'version').length > 0"
        class="hint"
      >
        {{ fieldErrors(errors, 'version').join(' ') }}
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
          Save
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

.hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.read-only-fields {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
  margin: 0;
}

.read-only-fields dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.read-only-fields dd {
  margin: 0;
}
</style>
