<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { ApiError } from '../../api/client'
import CheckboxInput from '../../components/CheckboxInput.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState, { type ViewStateName } from '../../components/ViewState.vue'
import { asApiError } from '../../composables/useApiQuery'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { formatPolicyId } from '../policies/policiesApi'
import { searchPolicies, toChoice, type CaseDraft, type PolicySearch, type PolicySearchItem } from './caseCreateApi'

/**
 * The policy on the first step of the case creation wizard (E04-R05). Increase and Servicing cases are
 * linked to an existing policy, found by policy number, policy ID or client surname within the provider and
 * product already chosen; a quote may instead continue without a policy for a requesting broker; a Membership
 * case has no policy. A New Business case has no search: it names a broker (the provider and product are chosen
 * above it) and the API creates its policy with the case.
 */
const props = defineProps<{ errors?: Readonly<Record<string, readonly string[]>> }>()

const draft = defineModel<CaseDraft>({ required: true })

const lookups = useLookupOptions(() => ['providers'])

const form = ref({ policyNumber: '', policyId: '', client: '' })
const rows = ref<PolicySearchItem[]>([])
const cursor = ref<string | null>(null)
const searched = ref(false)
const loading = ref(false)
const failure = ref<ApiError | null>(null)
let controller: AbortController | null = null
let generation = 0

const hasCriteria = (): boolean => Object.values(form.value).some((value) => value.trim() !== '')

function criteria(): PolicySearch {
  return { ...form.value, productProviderId: draft.value.productProviderId, productId: draft.value.productId }
}

async function search(append: boolean): Promise<void> {
  generation += 1
  const mine = generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  failure.value = null
  try {
    const page = await searchPolicies(criteria(), append ? cursor.value : null, controller.signal)
    if (mine === generation) {
      rows.value = append ? [...rows.value, ...page.items] : page.items
      cursor.value = page.nextCursor
      searched.value = true
    }
  } catch (caught) {
    if (mine === generation) {
      failure.value = asApiError(caught)
    }
  } finally {
    if (mine === generation) {
      loading.value = false
    }
  }
}

function state(): ViewStateName {
  if (loading.value && rows.value.length === 0) {
    return 'loading'
  }
  if (failure.value !== null) {
    return 'error'
  }
  return rows.value.length === 0 ? 'empty' : 'data'
}

function choose(item: PolicySearchItem): void {
  draft.value = { ...draft.value, policy: toChoice(item) }
}

function setWithoutPolicy(value: boolean): void {
  draft.value = { ...draft.value, withoutPolicy: value, policy: null, brokerId: value ? draft.value.brokerId : '' }
}

function setBroker(value: string): void {
  draft.value = { ...draft.value, brokerId: value }
}

function owner(item: PolicySearchItem): string {
  return item.policyOwnerSurname ?? item.lifeAssuredSurname ?? 'No client recorded'
}

function messages(field: string): readonly string[] {
  return props.errors?.[field] ?? []
}

onBeforeUnmount(() => {
  generation += 1
  controller?.abort()
})
</script>

<template>
  <div class="stack">
    <template v-if="draft.caseType === 'Membership'">
      <p class="policy-step__note">
        A Membership case has no policy. You may link it to a broker.
      </p>
      <LookupSelect
        :model-value="draft.brokerId"
        list="brokers"
        label="Broker"
        name="brokerId"
        :errors="messages('brokerId')"
        @update:model-value="setBroker"
      />
    </template>
    <template v-else-if="draft.caseType === 'NewBusiness'">
      <p class="policy-step__note">
        The policy is created with the case, for the broker, provider and product chosen.
      </p>
      <LookupSelect
        :model-value="draft.brokerId"
        list="brokers"
        label="Broker (required)"
        name="brokerId"
        :errors="messages('brokerId')"
        @update:model-value="setBroker"
      />
    </template>
    <template v-else>
      <CheckboxInput
        v-if="draft.caseType === 'Quotes'"
        :model-value="draft.withoutPolicy"
        label="Continue without a policy"
        hint="The quote is then linked to the requesting broker and to the provider chosen above."
        @update:model-value="setWithoutPolicy"
      />
      <template v-if="draft.withoutPolicy">
        <LookupSelect
          :model-value="draft.brokerId"
          list="brokers"
          label="Requesting broker (required)"
          name="brokerId"
          :errors="messages('brokerId')"
          @update:model-value="setBroker"
        />
        <p
          v-for="message in messages('productProviderId')"
          :key="message"
          class="policy-step__error"
        >
          {{ message }}
        </p>
      </template>
      <template v-else>
        <p class="policy-step__note">
          Find the policy this case is for. 
        </p>
        <div
          class="stack"
          role="search"
          aria-label="Find a policy"
          @keydown.enter.prevent="hasCriteria() && !loading && search(false)"
        >
          <div class="form-grid">
            <TextInput
              v-model="form.policyNumber"
              name="policyId"
              label="Policy number"
              :spellcheck="false"
            />
            <TextInput
              v-model="form.policyId"
              label="Policy ID"
              hint="The sequential policy ID, for example 10234."
            />
            <TextInput
              v-model="form.client"
              label="Client surname"
              hint="The policy owner or life assured."
            />
          </div>
          <div class="button-row">
            <button
              type="button"
              class="button"
              :disabled="loading || !hasCriteria()"
              @click="search(false)"
            >
              Search policies
            </button>
          </div>
        </div>
        <p
          v-if="draft.policy !== null"
          class="policy-step__chosen"
        >
          Linked policy:
          <strong>{{ draft.policy.policyNumber ?? `ID ${formatPolicyId(draft.policy.policyId)}` }}</strong>
          <template v-if="draft.policy.ownerSurname !== null">
            , {{ draft.policy.ownerSurname }}
          </template>
        </p>
        <p
          v-for="message in messages('policyId')"
          :key="message"
          class="policy-step__error"
          role="alert"
        >
          {{ message }}
        </p>
        <p
          v-if="!searched && failure === null && !loading"
          class="policy-step__note"
        >
          Search by policy number, policy ID or client surname to see matching policies.
        </p>
        <ViewState
          v-else
          :state="state()"
          :error-message="failure?.title ?? ''"
          :correlation-id="failure?.correlationId ?? undefined"
          empty-message="No policy matches this search within your scope."
          @retry="search(false)"
        >
          <fieldset class="policy-step__results">
            <legend>Matching policies</legend>
            <label
              v-for="item in rows"
              :key="item.id"
              class="policy-step__row"
            >
              <input
                type="radio"
                name="policy-choice"
                :checked="draft.policy?.id === item.id"
                @change="choose(item)"
              >
              <span>
                <strong>{{ item.policyNumber ?? 'Number not yet issued' }}</strong>
                <span class="policy-step__detail">
                  ID {{ formatPolicyId(item.policyId) }} · {{ owner(item) }} · {{ lookups.nameOf('providers', item.productProviderId) ?? 'Provider' }}<template v-if="item.status !== null"> · {{ item.status }}</template>
                </span>
              </span>
            </label>
            <button
              v-if="cursor !== null"
              type="button"
              class="button"
              :disabled="loading"
              @click="search(true)"
            >
              Load more
            </button>
          </fieldset>
        </ViewState>
      </template>
    </template>
  </div>
</template>

<style scoped>
.policy-step__note {
  margin: 0;
  color: var(--text-secondary);
}

.policy-step__chosen {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.policy-step__error {
  margin: 0;
  color: var(--status-danger);
  font-size: 0.875rem;
}

.policy-step__results {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
}

.policy-step__results legend {
  padding: 0;
  font-weight: 600;
}

.policy-step__row {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.policy-step__row:has(input:checked) {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.policy-step__row input {
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.125rem;
}

.policy-step__detail {
  display: block;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
