<script setup lang="ts">
import { ref, watch } from 'vue'
import { fetchLookup } from '../../../api/lookups'
import LookupSelect from '../../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import ChangeReasonField from './ChangeReasonField.vue'
import { CASE_TYPE_OPTIONS } from './common'
import { loadActiveSets, routeLabel, ROUTES, type ConfigDraft } from './providerConfigs'

/**
 * The fields of a provider and product configuration. The provider, product and case type identify
 * it and are fixed once it exists. The task template set is chosen from the active sets of the case
 * type (read from the task library, which needs its permission). The PDF template has no picker
 * yet, so an existing link is kept as it is. Saving needs the reason for the change (BA ruling 2 November 2026).
 */
const props = defineProps<{
  fixed: boolean
  busy: boolean
  submitLabel: string
  pdfLinked: boolean
  /** The set already linked, kept in the choices even when it is no longer active. */
  currentSetId: string | null
  errorsOf: (field: string) => string[]
}>()

const draft = defineModel<ConfigDraft>({ required: true })
const reason = defineModel<string>('reason', { required: true })
const emit = defineEmits<{ submit: [] }>()

const lookups = useLookupOptions(() => ['providers'])
const products = ref<SelectOption[]>([{ value: '', label: 'Provider-wide default (all products)' }])
const sets = ref<SelectOption[]>([])
const setsFailed = ref(false)

watch(
  () => draft.value.productProviderId,
  async (provider) => {
    products.value = [{ value: '', label: 'Provider-wide default (all products)' }]
    if (provider === '') {
      return
    }
    try {
      const page = await fetchLookup('products', { providerId: provider, limit: 200 }, undefined, 'inline')
      products.value = [...products.value, ...page.items.map((item) => ({ value: item.id, label: item.name }))]
    } catch {
      // The product choice then offers only the provider-wide default.
    }
  },
  { immediate: true },
)

watch(
  () => draft.value.caseType,
  async (caseType) => {
    setsFailed.value = false
    try {
      const page = await loadActiveSets(caseType)
      sets.value = page.items.map((item) => ({
        value: item.id,
        label: item.productProviderId === null ? `${item.name} (default set)` : `${item.name} (${lookups.nameOf('providers', item.productProviderId) ?? 'provider set'})`,
      }))
    } catch {
      sets.value = []
      setsFailed.value = true
    }
  },
  { immediate: true },
)

function setOptions(): SelectOption[] {
  const known = sets.value.some((option) => option.value === props.currentSetId)
  return [
    { value: '', label: 'Choose a template set' },
    ...(props.currentSetId !== null && !known ? [{ value: props.currentSetId, label: 'Current template set' }] : []),
    ...sets.value,
  ]
}

function toggle(route: string, on: boolean): void {
  const rest = draft.value.routes.filter((item) => item !== route)
  draft.value.routes = on ? [...rest, route] : rest
}
</script>

<template>
  <form
    class="card"
    novalidate
    :aria-label="fixed ? 'Edit the configuration' : 'Add a configuration'"
    @submit.prevent="emit('submit')"
  >
    <div class="form-grid">
      <LookupSelect
        v-model="draft.productProviderId"
        list="providers"
        label="Provider"
        :disabled="fixed"
        name="productProviderId"
        :errors="errorsOf('productProviderId')"
      />
      <SelectInput
        v-model="draft.productId"
        label="Product"
        :options="products"
        :hint="fixed ? 'The product of a configuration cannot be changed.' : 'Choose the provider-wide default to cover every product without its own configuration.'"
        :disabled="fixed || draft.productProviderId === ''"
        name="productId"
        :errors="errorsOf('productId')"
      />
      <SelectInput
        v-model="draft.caseType"
        label="Case type"
        :options="CASE_TYPE_OPTIONS"
        :disabled="fixed"
        name="caseType"
        :errors="errorsOf('caseType')"
      />
      <TextInput
        v-model="draft.captureScreenCode"
        label="Capture screen code"
        hint="Upper-case letters, digits, hyphens and underscores, for example NB-STD."
        required
        :maxlength="50"
        name="captureScreenCode"
        :errors="errorsOf('captureScreenCode')"
      />
      <SelectInput
        v-model="draft.taskTemplateSetId"
        label="Task template set"
        :options="setOptions()"
        required
        :hint="setsFailed ? 'The task template sets could not be read. You need the task library permission to choose another set.' : 'The set must be for the same case type and provider.'"
        name="taskTemplateSetId"
        :errors="errorsOf('taskTemplateSetId')"
      />
    </div>
    <fieldset class="routes">
      <legend>Policy number required at submission</legend>
      <p class="hint">
        Applications that arrive by these routes need the policy number before they can be submitted.
      </p>
      <label
        v-for="route in ROUTES"
        :key="route"
        class="route"
      >
        <input
          type="checkbox"
          :checked="draft.routes.includes(route)"
          @change="toggle(route, ($event.target as HTMLInputElement).checked)"
        >
        {{ routeLabel(route) }}
      </label>
      <p
        v-if="errorsOf('policyNumberRequiredRoutes').length > 0"
        class="error"
      >
        {{ errorsOf('policyNumberRequiredRoutes').join(' ') }}
      </p>
    </fieldset>
    <p
      v-if="pdfLinked"
      class="hint"
    >
      A PDF template is linked to this configuration and is kept when you save.
    </p>
    <ChangeReasonField
      v-model="reason"
      :errors="errorsOf('reason')"
    />
    <div class="button-row">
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

<style scoped>
.routes {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.routes legend {
  padding: 0;
  font-weight: 600;
}

.route {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.route input {
  width: 1.125rem;
  height: 1.125rem;
  accent-color: var(--accent-primary);
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}

.error {
  margin: 0;
  color: var(--status-danger);
}
</style>
