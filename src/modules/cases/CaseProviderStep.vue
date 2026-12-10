<script setup lang="ts">
import { ref, watch } from 'vue'
import { fetchLookup } from '../../api/lookups'
import LookupSelect from '../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import type { CaseDraft } from './caseCreateApi'

/**
 * The provider and product type on the first step of the case creation wizard (E04-R05). For New Business they
 * decide the policy shown next and the tasks the case is created with; for a quote without a policy the
 * provider is the one the quote is for; for Increase and Servicing they only narrow the policy search.
 * The products are the provider's own, read from the product list. A New Business case started from a quote (E07-R03)
 * keeps the quote's provider (`providerLocked`); only its product type is chosen, pre-filled with the quote's.
 */
const props = defineProps<{ errors?: Readonly<Record<string, readonly string[]>>; providerLocked?: boolean }>()

const draft = defineModel<CaseDraft>({ required: true })

const NO_PRODUCT: SelectOption = { value: '', label: 'Any product' }
const products = ref<SelectOption[]>([NO_PRODUCT])
const productsFailed = ref(false)
let controller: AbortController | null = null

async function loadProducts(provider: string): Promise<void> {
  controller?.abort()
  products.value = [NO_PRODUCT]
  productsFailed.value = false
  if (provider === '') {
    return
  }
  controller = new AbortController()
  const signal = controller.signal
  try {
    const page = await fetchLookup('products', { providerId: provider, limit: 200 }, signal)
    if (!signal.aborted) {
      products.value = [NO_PRODUCT, ...page.items.map((item) => ({ value: item.id, label: item.name }))]
    }
  } catch {
    if (!signal.aborted) {
      productsFailed.value = true
    }
  }
}

watch(() => draft.value.productProviderId, (provider) => void loadProducts(provider), { immediate: true })

function setProvider(value: string): void {
  draft.value = { ...draft.value, productProviderId: value, productId: '', policy: null }
}

function setProduct(value: string): void {
  draft.value = { ...draft.value, productId: value, policy: null }
}

function messages(field: string): readonly string[] {
  return props.errors?.[field] ?? []
}
</script>

<template>
  <div class="stack">
    <p class="provider-step__intro">
      <template v-if="props.providerLocked">
        The provider is the quote's. Choose the product type of the new business; the quote's product type is pre-filled.
      </template>
      <template v-else-if="draft.caseType === 'NewBusiness'">
        Choose the provider and the product type of the new business. Its policy is created with the case.
      </template>
      <template v-else-if="draft.caseType === 'Quotes'">
        Choose the provider the quote is for. For a quote with a policy this also narrows the policy search.
      </template>
      <template v-else>
        Optionally choose a provider and product to narrow the policy search.
      </template>
    </p>
    <div class="form-grid">
      <LookupSelect
        :model-value="draft.productProviderId"
        list="providers"
        :label="draft.caseType === 'NewBusiness' || draft.caseType === 'Quotes' ? 'Provider (required)' : 'Provider'"
        name="productProviderId"
        :errors="messages('productProviderId')"
        :disabled="props.providerLocked"
        @update:model-value="setProvider"
      />
      <SelectInput
        :model-value="draft.productId"
        label="Product type"
        :options="products"
        :required="draft.caseType === 'NewBusiness'"
        name="productId"
        :errors="messages('productId')"
        :disabled="draft.productProviderId === ''"
        :hint="productsFailed ? 'The products could not be loaded. Choose the provider again to retry.' : draft.productProviderId === '' ? 'Choose a provider first.' : undefined"
        @update:model-value="setProduct"
      />
    </div>
  </div>
</template>

<style scoped>
.provider-step__intro {
  margin: 0;
  color: var(--text-secondary);
}
</style>
