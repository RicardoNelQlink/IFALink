<script setup lang="ts">
import { ref, watch } from 'vue'
import { fetchLookup } from '../../../api/lookups'
import LookupSelect from '../../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../../components/SelectInput.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import { CASE_TYPE_OPTIONS, humanise } from './common'
import { resolveConfig, routeLabel, type ResolvedConfig } from './providerConfigs'

/**
 * Shows the configuration case creation would follow for a provider, product and case type: the
 * product's own when it has an active one, otherwise the provider-wide default (E02-R06).
 */
const provider = ref('')
const product = ref('')
const caseType = ref('NewBusiness')
const products = ref<SelectOption[]>([{ value: '', label: 'No product (provider-wide default)' }])
const outcome = ref<{ kind: 'idle' } | { kind: 'busy' } | { kind: 'none' } | { kind: 'error'; text: string } | { kind: 'found'; config: ResolvedConfig }>({ kind: 'idle' })
const lookups = useLookupOptions(() => ['providers'])

watch(provider, async (value) => {
  product.value = ''
  outcome.value = { kind: 'idle' }
  products.value = [{ value: '', label: 'No product (provider-wide default)' }]
  if (value === '') {
    return
  }
  try {
    const page = await fetchLookup('products', { providerId: value, limit: 200 })
    products.value = [...products.value, ...page.items.map((item) => ({ value: item.id, label: item.name }))]
  } catch {
    // Only the provider-wide default is then offered.
  }
})

async function resolve(): Promise<void> {
  if (provider.value === '') {
    outcome.value = { kind: 'error', text: 'Choose a provider first.' }
    return
  }
  outcome.value = { kind: 'busy' }
  try {
    const config = await resolveConfig({ productProviderId: provider.value, productId: product.value, caseType: caseType.value })
    outcome.value = config === null ? { kind: 'none' } : { kind: 'found', config }
  } catch (caught) {
    outcome.value = { kind: 'error', text: asApiError(caught).title }
  }
}

function productName(config: ResolvedConfig): string {
  return config.productId === null ? 'Provider-wide default' : (products.value.find((option) => option.value === config.productId)?.label ?? 'Product')
}
</script>

<template>
  <form
    class="card"
    novalidate
    aria-label="Resolve a configuration"
    @submit.prevent="resolve"
  >
    <h2>Which configuration applies?</h2>
    <div class="form-grid">
      <LookupSelect
        v-model="provider"
        list="providers"
        label="Provider"
      />
      <SelectInput
        v-model="product"
        label="Product"
        :options="products"
        :disabled="provider === ''"
      />
      <SelectInput
        v-model="caseType"
        label="Case type"
        :options="CASE_TYPE_OPTIONS"
      />
    </div>
    <div class="button-row">
      <button
        type="submit"
        class="button"
        :disabled="outcome.kind === 'busy'"
      >
        {{ outcome.kind === 'busy' ? 'Resolving' : 'Show configuration' }}
      </button>
    </div>
    <div
      role="status"
      class="result"
    >
      <p v-if="outcome.kind === 'none'">
        There is no active configuration for this provider, product and case type. Cases cannot be created until one is added.
      </p>
      <p
        v-else-if="outcome.kind === 'error'"
        class="error"
      >
        {{ outcome.text }}
      </p>
      <dl
        v-else-if="outcome.kind === 'found'"
        class="facts"
      >
        <dt>Provider</dt>
        <dd>{{ lookups.nameOf('providers', outcome.config.productProviderId) ?? '–' }}</dd>
        <dt>Applies to</dt>
        <dd>{{ productName(outcome.config) }}</dd>
        <dt>Case type</dt>
        <dd>{{ humanise(outcome.config.caseType) }}</dd>
        <dt>Capture screen</dt>
        <dd>{{ outcome.config.captureScreenCode }}</dd>
        <dt>Policy number required for</dt>
        <dd>{{ outcome.config.policyNumberRequiredRoutes.length === 0 ? 'No route' : outcome.config.policyNumberRequiredRoutes.map((route) => routeLabel(route)).join(', ') }}</dd>
        <dt>PDF template</dt>
        <dd>{{ outcome.config.pdfTemplateId === null ? 'None' : 'Linked' }}</dd>
        <dt>Configuration</dt>
        <dd>
          <RouterLink :to="`/admin/provider-configurations/${outcome.config.id}`">
            Open this configuration
          </RouterLink>
        </dd>
      </dl>
    </div>
  </form>
</template>

<style scoped>
.result p {
  margin: 0;
}

.error {
  color: var(--status-danger);
}

.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.375rem 1rem;
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
}

.facts dd {
  margin: 0;
}
</style>
