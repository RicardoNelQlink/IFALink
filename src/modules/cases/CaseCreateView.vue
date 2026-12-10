<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, type FieldErrors } from '../../api/client'
import AppIcon from '../../components/AppIcon.vue'
import PageHeader from '../../components/PageHeader.vue'
import FormDraftNotice from '../../components/FormDraftNotice.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState, { type ViewStateName } from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useFormDraft } from '../../composables/useFormDraft'
import { requestFormSubmit, useShortcuts } from '../../composables/useShortcuts'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { formatPolicyId } from '../policies/policiesApi'
import CaseDetailsStep from './CaseDetailsStep.vue'
import CasePolicyStep from './CasePolicyStep.vue'
import CaseProviderStep from './CaseProviderStep.vue'
import CaseServicingStep from './CaseServicingStep.vue'
import CaseTypeStep from './CaseTypeStep.vue'
import {
  canStartNewBusinessFrom,
  CASE_CREATE_DRAFT_EXCLUDED,
  createBody,
  createCase,
  defaultTitle,
  effectiveProvider,
  emptyDraft,
  FIELD_STEPS,
  needsPolicy,
  startNewBusiness,
  startNewBusinessBody,
  TITLE_MAX_LENGTH,
  type CaseDraft,
} from './caseCreateApi'
import { getCase } from './caseDetailApi'
import { typeLabel } from './casesApi'

/**
 * The case creation wizard (`case.create`, E04-R05), in two steps for every role and every case type (client rulings 4 and 4b
 * of 25 November 2026; frames 11a and 11c as redrawn): the case type with its provider and product, policy (a Servicing case
 * always names an existing policy; E07-R07 is withdrawn) and servicing type (E07-R04); then Confirm, with the assignee, the
 * initiator (E04-R11), title, priority and description beside a summary. The Operational Manager and the System Administrator
 * choose the person the case is assigned to; any other creator is assigned it themselves, their own name shown and not
 * editable (the API decides who chooses, and enforces it). Each step is checked here for immediate feedback; the API checks
 * everything again, and what it refuses is shown on the field and returns the user to the step that holds it.
 *
 * The case is created in one action, with its number, a New Business case's policy shell, the mandatory tasks of its task set
 * and the assignee's notification (E04-R07). The application form (frame 11f) and the optional tasks (frame 11b) are no longer
 * steps of the wizard: the form is uploaded on the case (its Application tab and documents) and the optional tasks are added
 * on the case from its task set. On success the new case opens; a Membership case opens on its capture (E08).
 *
 * Opened from a quote (`/cases/{id}/new-business`, E07-R03, OI-42), it starts a New Business case from a Completed quote
 * for new business: the case type, broker and provider are the quote's and fixed, the product is pre-filled with the
 * quote's, and the wizard asks only for the product and then confirms. The quote is loaded first, with its own loading,
 * error and empty (the quote cannot start one) states.
 */
type StepKey = 'setup' | 'confirm'

/** Where each field the API may refuse is shown. */
const STEP_OF: Readonly<Record<(typeof FIELD_STEPS)[string], StepKey>> = {
  type: 'setup',
  provider: 'setup',
  policy: 'setup',
  servicing: 'setup',
  details: 'confirm',
}

const STEPS: readonly StepKey[] = ['setup', 'confirm']

const STEP_LABELS: Record<StepKey, string> = {
  setup: 'Case type and policy',
  confirm: 'Confirm',
}

const props = defineProps<{ debounceMs?: number }>()

const router = useRouter()
const route = useRoute()

/** The quote a New Business case is started from (E07-R03); empty for the ordinary wizard. Fixed for the life of the view. */
const quoteId = route.name === 'case-new-business' && typeof route.params['id'] === 'string' ? route.params['id'] : ''
const quote = quoteId === '' ? null : useApiQuery((signal) => getCase(quoteId, signal), { isEmpty: (value) => !canStartNewBusinessFrom(value) })
const quoteState = computed<ViewStateName>(() => quote?.state.value ?? 'data')
const quoteNumber = computed(() => quote?.data.value?.caseNumber ?? '')

const draft = ref<CaseDraft>(emptyDraft())
/** The draft as it opened (or as the quote filled it), to tell whether anything has been entered. */
let baseline = JSON.stringify(draft.value)
/** Set once the case is created, so that opening it is not held back by the warning. */
let created = false
useUnsavedChanges(() => !created && JSON.stringify(draft.value) !== baseline)
/**
 * ADR-0067: the unsaved changes kept in the tab's session, per wizard ("new", or the quote a New Business case starts from).
 * A title the user has not edited follows the choices, so it is not kept: it is worked out again after a restore.
 */
const formDraft = useFormDraft<CaseDraft>({
  form: quoteId === '' ? 'case-create' : 'case-new-business',
  record: () => (quoteId === '' ? 'new' : quoteId),
  values: () => (draft.value.titleEdited ? draft.value : { ...draft.value, title: '' }),
  apply: (changes) => {
    draft.value = { ...draft.value, ...changes }
  },
  excluded: CASE_CREATE_DRAFT_EXCLUDED,
})
const step = ref<StepKey>('setup')
const local = ref<FieldErrors>({})
const server = ref<FieldErrors>({})
const failure = ref<ApiError | null>(null)
const submitting = ref(false)
const heading = ref<HTMLElement | null>(null)

const lookups = useLookupOptions(() => (quote === null ? ['providers', 'brokers', 'servicing-types', 'products'] : ['providers', 'brokers', 'products']))

// OI-42: the wizard opens pre-filled with the quote's broker, provider and product.
if (quote !== null) {
  watch(
    () => quote.data.value,
    (value) => {
      if (value !== null && canStartNewBusinessFrom(value)) {
        const clean = JSON.stringify(draft.value) === baseline
        draft.value = {
          ...draft.value,
          caseType: 'NewBusiness',
          brokerId: value.brokerId ?? '',
          productProviderId: value.productProviderId ?? '',
          productId: value.productId ?? '',
        }
        if (clean) {
          baseline = JSON.stringify(draft.value)
        }
        formDraft.begin()
      }
    },
    { immediate: true },
  )
}

const index = computed(() => Math.max(STEPS.indexOf(step.value), 0))
const isLast = computed(() => index.value === STEPS.length - 1)

const errors = computed<FieldErrors>(() => ({ ...server.value, ...local.value }))

function errorsOf(...fields: string[]): string[] {
  return fields.flatMap((field) => errors.value[field] ?? [])
}

const provider = computed(() => effectiveProvider(draft.value))

const who = computed(() => {
  const current = draft.value
  if (current.policy !== null && needsPolicy(current)) {
    return current.policy.ownerSurname ?? undefined
  }
  return current.brokerId === '' ? undefined : lookups.nameOf('brokers', current.brokerId)
})
const productName = computed(() => (provider.value.productId === '' ? undefined : lookups.nameOf('products', provider.value.productId)))
const providerName = computed(() => lookups.nameOf('providers', provider.value.productProviderId === '' ? null : provider.value.productProviderId))
const suggestedTitle = computed(() => defaultTitle(draft.value.caseType, who.value, providerName.value))

watch(
  suggestedTitle,
  (value) => {
    if (!draft.value.titleEdited) {
      draft.value = { ...draft.value, title: value.slice(0, TITLE_MAX_LENGTH) }
    }
  },
  { immediate: true },
)
if (quote === null) {
  formDraft.begin()
}

/**
 * The draft's value behind each field the errors name: a change clears that field's errors, local or from the API, and
 * leaves every other field's errors in place, so fixing one problem does not hide the rest.
 */
const FIELD_VALUES: Readonly<Record<string, (current: typeof draft.value) => unknown>> = {
  policyId: (current) => current.policy?.policyId ?? null,
  assigneeUserId: (current) => current.assignee,
}

function changedFields(errors: FieldErrors, now: typeof draft.value, before: typeof draft.value): string[] {
  return Object.keys(errors).filter((name) => {
    const read = FIELD_VALUES[name] ?? ((current: typeof draft.value) => (current as unknown as Record<string, unknown>)[name])
    return JSON.stringify(read(now)) !== JSON.stringify(read(before))
  })
}

function without(errors: FieldErrors, names: readonly string[]): FieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([name]) => !names.includes(name)))
}

watch(draft, (now, before) => {
  local.value = without(local.value, changedFields(local.value, now, before))
  server.value = without(server.value, changedFields(server.value, now, before))
})

const problemSummary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const showProblems = ref(false)

/** After a refused step or create: the summary lists what to correct, each linked to its field, and takes focus. */
async function showSummary(): Promise<void> {
  showProblems.value = true
  await nextTick()
  await problemSummary.value?.focus()
}

/** The checks the API repeats (E04-R05, E04-R03, FR04.9), for immediate feedback on one step. */
function validate(key: StepKey): FieldErrors {
  const current = draft.value
  const found: FieldErrors = {}
  if (key === 'setup') {
    if (current.caseType === '') {
      found['caseType'] = ['Choose a case type.']
      return found
    }
    if ((current.caseType === 'NewBusiness' || current.caseType === 'Quotes') && current.productProviderId === '') {
      found['productProviderId'] = ['Choose a provider.']
    }
    if (current.caseType === 'NewBusiness' && current.productProviderId !== '' && current.productId === '') {
      found['productId'] = ['Choose the product type.']
    }
    if (quote === null) {
      if (needsPolicy(current) && current.policy === null) {
        found['policyId'] = ['Choose the policy this case is for.']
      }
      if ((current.caseType === 'NewBusiness' || (current.caseType === 'Quotes' && current.withoutPolicy)) && current.brokerId === '') {
        found['brokerId'] = ['Choose the requesting broker.']
      }
      if (current.caseType === 'Servicing' && current.servicingTypeId === '') {
        found['servicingTypeId'] = ['Choose the servicing type.']
      }
    }
  }
  if (key === 'confirm') {
    if (current.assignee === null) {
      found['assigneeUserId'] = ['Select an assignee to create the case.']
    }
    if (current.initiatedByStaffId === '') {
      found['initiatedByStaffId'] = ['Choose who initiated the case.']
    }
    if (current.title.trim() === '') {
      found['title'] = ['Title is required.']
    } else if (current.title.trim().length > TITLE_MAX_LENGTH) {
      found['title'] = [`Title must be at most ${String(TITLE_MAX_LENGTH)} characters.`]
    }
  }
  return found
}

async function show(key: StepKey): Promise<void> {
  step.value = key
  await nextTick()
  heading.value?.focus()
}

async function next(): Promise<void> {
  const found = validate(step.value)
  local.value = found
  if (Object.keys(found).length > 0) {
    await showSummary()
    return
  }
  showProblems.value = false
  const target = STEPS[index.value + 1]
  if (target !== undefined) {
    await show(target)
  }
}

async function back(): Promise<void> {
  local.value = {}
  showProblems.value = false
  const target = STEPS[index.value - 1]
  if (target !== undefined) {
    await show(target)
  }
}

async function submit(): Promise<void> {
  for (const key of STEPS) {
    const found = validate(key)
    if (Object.keys(found).length > 0) {
      local.value = found
      if (key !== step.value) {
        await show(key)
      }
      await showSummary()
      return
    }
  }
  submitting.value = true
  failure.value = null
  server.value = {}
  try {
    const made = quote === null ? await createCase(createBody(draft.value)) : await startNewBusiness(quoteId, startNewBusinessBody(draft.value))
    created = true
    formDraft.clear()
    // E08: a Membership case opens on its capture; every other case on its detail.
    await router.push(made.caseType === 'Membership' ? { name: 'membership-capture', params: { id: made.id } } : { name: 'case', params: { id: made.id } })
  } catch (caught) {
    const error = asApiError(caught)
    failure.value = error
    server.value = error.status === 400 ? error.fieldErrors : {}
    const field = Object.keys(server.value).find((name) => FIELD_STEPS[name] !== undefined)
    const target = field === undefined ? undefined : STEP_OF[FIELD_STEPS[field] ?? 'details']
    if (target !== undefined && target !== step.value) {
      await show(target)
    }
    if (Object.keys(server.value).length > 0) {
      await showSummary()
    }
  } finally {
    submitting.value = false
  }
}

const pageTitle = computed(() => (quote === null ? 'New case' : `New Business from quote ${quoteNumber.value}`.trim()))

/** Why the quote cannot start a New Business case (the empty state): only a Completed quote without a policy, once. */
const quoteRefusal = computed(() => {
  const value = quote?.data.value
  if (value === null || value === undefined) {
    return 'This quote cannot start a New Business case.'
  }
  if (value.caseType !== 'Quotes' || value.policyId !== null) {
    return 'Only a quote without a policy starts a New Business case.'
  }
  if ((value.newBusinessCaseId ?? null) !== null) {
    return `A New Business case (${value.newBusinessCaseNumber ?? 'already started'}) has been started from this quote.`
  }
  return value.status === 'Cancelled'
    ? 'This quote is Cancelled, so it cannot start a New Business case.'
    : 'A New Business case is started from a quote once the quote is Completed.'
})

/** Frame 11c: the case is never left unassigned, so a missing assignee is announced above the form. */
const unassigned = computed(() => step.value === 'confirm' && (local.value['assigneeUserId'] ?? []).length > 0)

/** What the refusal means for the user; field errors are shown on the fields themselves. */
const message = computed(() => {
  const error = failure.value
  if (error === null || error.handled) {
    return null
  }
  if (error.status === 403) {
    return 'You are not permitted to create this case, or to assign it to the person chosen.'
  }
  if (error.status === 409) {
    return quote === null ? `${error.title} Check the policy and assignee and try again.` : error.title
  }
  if (error.status === 400) {
    // Field errors are listed by the error summary, each with a link to its field.
    return Object.keys(error.fieldErrors).length > 0 ? null : error.title
  }
  return error.title
})

/** The right-hand card of step 1, named for what the chosen case type asks for. */
const contextTitle = computed(() => {
  if (quote !== null) {
    return 'Provider and product'
  }
  switch (draft.value.caseType) {
    case 'NewBusiness':
      return 'Provider and product'
    case 'Servicing':
      return 'Policy and servicing type'
    case 'Quotes':
      return 'Quote details'
    case 'Membership':
      return 'Broker'
    case 'Increase':
      return 'Policy'
    default:
      return 'Policy'
  }
})

const summary = computed(() => {
  const current = draft.value
  const items: { label: string; value: string }[] = []
  if (quote !== null) {
    items.push({ label: 'From quote', value: quoteNumber.value })
  }
  items.push({ label: 'Case type', value: typeLabel(current.caseType) })
  if (provider.value.productProviderId !== '') {
    items.push({ label: 'Provider', value: providerName.value ?? 'Selected provider' })
  }
  if (provider.value.productId !== '') {
    items.push({ label: 'Product type', value: productName.value ?? 'Selected product' })
  }
  if (current.caseType === 'NewBusiness') {
    items.push({ label: 'Policy', value: 'Created with the case; policy number blank until issued' })
  } else if (current.policy !== null && needsPolicy(current)) {
    items.push({ label: 'Policy', value: current.policy.policyNumber ?? `ID ${formatPolicyId(current.policy.policyId)}` })
  }
  if (current.servicingTypeId !== '') {
    items.push({ label: 'Servicing type', value: lookups.nameOf('servicing-types', current.servicingTypeId) ?? 'Selected type' })
  }
  if (current.brokerId !== '') {
    items.push({ label: 'Broker', value: lookups.nameOf('brokers', current.brokerId) ?? 'Selected broker' })
  }
  items.push({ label: 'Tasks', value: 'The mandatory tasks of the task set' })
  items.push({ label: 'Case number', value: 'Allocated when the case is created' })
  return items
})

const formId = 'case-create-form'
useShortcuts([
  {
    keys: 'Mod+S',
    description: 'Save',
    handler: () => {
      requestFormSubmit(document.querySelector<HTMLFormElement>('#case-create-form'))
    },
    when: () => isLast.value,
  },
])
</script>

<template>
  <PageHeader
    :title="pageTitle"
    show-back
    :back-fallback="quote === null ? '/cases' : `/cases/${quoteId}`"
    :breadcrumb="
      quote === null
        ? [{ label: 'Cases', to: '/cases' }, { label: 'New case' }]
        : [{ label: 'Cases', to: '/cases' }, { label: quoteNumber || 'Quote', to: `/cases/${quoteId}` }, { label: 'New Business' }]
    "
  >
    <template
      v-if="quoteState === 'data'"
      #actions
    >
      <RouterLink
        v-if="index === 0"
        class="button wizard__quiet"
        :to="quote === null ? '/cases' : `/cases/${quoteId}`"
      >
        Cancel
      </RouterLink>
      <button
        v-else
        type="button"
        class="button wizard__quiet"
        :disabled="submitting"
        @click="back"
      >
        Back to step {{ index }}
      </button>
      <button
        type="submit"
        class="button button--primary"
        :form="formId"
        :disabled="submitting"
      >
        {{ isLast ? (submitting ? 'Creating case' : 'Create case') : 'Next: confirm' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="quoteState"
      :error-message="quote?.error.value?.status === 404 ? 'Quote not found' : quote?.error.value?.title"
      :correlation-id="quote?.error.value?.correlationId ?? undefined"
      :empty-message="quoteRefusal"
      @retry="quote?.reload()"
    >
      <form
        :id="formId"
        class="stack"
        novalidate
        @submit.prevent="isLast ? submit() : next()"
      >
        <ol
          class="wizard__steps"
          aria-label="Steps"
        >
          <li
            v-for="(key, position) in STEPS"
            :key="key"
            :class="['wizard__step', { 'wizard__step--current': key === step, 'wizard__step--done': position < index }]"
            :aria-current="key === step ? 'step' : undefined"
          >
            <span class="wizard__number">
              <AppIcon
                v-if="position < index"
                name="check"
                :size="16"
              />
              <template v-else>{{ position + 1 }}</template>
            </span>
            <span class="wizard__step-text">
              <span class="wizard__step-number">Step {{ position + 1 }}<span
                v-if="position < index"
                class="sr-only"
              > (done)</span></span>
              <span class="wizard__step-label">{{ STEP_LABELS[key] }}</span>
            </span>
          </li>
        </ol>
        <h2
          ref="heading"
          class="sr-only"
          tabindex="-1"
        >
          Step {{ index + 1 }} of {{ STEPS.length }}: {{ STEP_LABELS[step] }}
        </h2>
        <div
          v-if="unassigned"
          class="wizard__banner"
          role="alert"
        >
          <AppIcon name="warning" />
          <span>The case was not created. Choose an assignee: a case is never left unassigned.</span>
        </div>
        <FormDraftNotice
          :offer="formDraft.offer.value"
          :reenter="formDraft.reenter.value"
          @restore="formDraft.restore"
          @discard="formDraft.discard"
          @dismiss="formDraft.dismissReenter"
        />
        <FormErrorSummary
          v-if="showProblems"
          ref="problemSummary"
          :errors="errors"
          @dismiss="showProblems = false"
        />
        <ToastMessage
          v-if="message !== null"
          tone="danger"
          @dismiss="failure = null"
        >
          {{ message }}
        </ToastMessage>
        <div
          v-if="step === 'setup'"
          class="wizard__columns"
        >
          <section
            v-if="quote === null"
            class="card wizard__narrow"
          >
            <CaseTypeStep
              v-model="draft"
              :errors="errorsOf('caseType')"
            />
          </section>
          <section
            class="card wizard__wide"
            aria-labelledby="case-create-context"
          >
            <h3
              id="case-create-context"
              class="wizard__card-title"
            >
              {{ contextTitle }}
            </h3>
            <p
              v-if="draft.caseType === ''"
              class="wizard__muted"
            >
              Choose a case type. The provider, policy or broker the case needs is asked for here.
            </p>
            <template v-else>
              <CaseProviderStep
                v-if="draft.caseType !== 'Membership'"
                v-model="draft"
                :errors="errors"
                :provider-locked="quote !== null"
              />
              <CasePolicyStep
                v-if="quote === null"
                v-model="draft"
                :errors="errors"
              />
              <CaseServicingStep
                v-if="quote === null && draft.caseType === 'Servicing'"
                v-model="draft"
                :errors="errors"
              />
            </template>
          </section>
        </div>
        <div
          v-else
          class="wizard__columns wizard__columns--assign"
        >
          <section
            class="card wizard__wide"
            aria-labelledby="case-create-assign"
          >
            <h3
              id="case-create-assign"
              class="wizard__card-title"
            >
              Assignment
            </h3>
            <CaseDetailsStep
              v-model="draft"
              :errors="errors"
              :debounce-ms="props.debounceMs"
              @assigned="draft = { ...draft, assignee: $event }"
            />
          </section>
          <section
            class="card wizard__narrow"
            aria-labelledby="case-create-summary"
          >
            <h3
              id="case-create-summary"
              class="wizard__card-title"
            >
              Summary
            </h3>
            <dl class="wizard__summary">
              <div
                v-for="item in summary"
                :key="item.label"
              >
                <dt>{{ item.label }}</dt>
                <dd>{{ item.value }}</dd>
              </div>
            </dl>
            <p class="wizard__note">
              The assignee receives an in-system notification. The case is created with the mandatory tasks of its task set,
              Not Yet Started; each SLA starts when its task moves to In Progress. The application form and the optional
              tasks are added on the case.
            </p>
          </section>
        </div>
      </form>
    </ViewState>
  </div>
</template>

<style scoped>
.wizard__steps {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2.5rem;
  margin: 0;
  padding: 0.875rem 1.25rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  list-style: none;
}

.wizard__step {
  display: flex;
  gap: 0.625rem;
  align-items: center;
  color: var(--text-secondary);
}

.wizard__number {
  display: inline-flex;
  width: 1.75rem;
  height: 1.75rem;
  flex: none;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  font-size: 0.75rem;
  font-weight: 600;
}

.wizard__step--current .wizard__number,
.wizard__step--done .wizard__number {
  border-color: var(--accent-primary);
  background: var(--accent-primary);
  color: var(--text-on-accent);
}

.wizard__step-text {
  display: flex;
  flex-direction: column;
}

.wizard__step-number {
  font-size: 0.75rem;
}

.wizard__step-label {
  color: var(--text-primary);
  font-size: 0.875rem;
}

.wizard__step--current .wizard__step-label,
.wizard__step--done .wizard__step-label {
  font-weight: 600;
}

.wizard__banner {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--status-danger);
  font-weight: 600;
}

.wizard__columns {
  display: grid;
  gap: 1.25rem;
  align-items: start;
  grid-template-columns: minmax(0, 600fr) minmax(0, 756fr);
}

.wizard__columns--assign {
  grid-template-columns: minmax(0, 7fr) minmax(0, 4fr);
}

.wizard__columns > .wizard__wide:only-child {
  grid-column: 1 / -1;
}

@media (max-width: 64rem) {
  .wizard__columns,
  .wizard__columns--assign {
    grid-template-columns: minmax(0, 1fr);
  }
}

.wizard__card-title {
  margin: 0;
  font-size: 1rem;
}

.wizard__muted {
  margin: 0;
  color: var(--text-secondary);
}

.wizard__summary {
  display: flex;
  flex-direction: column;
  margin: 0;
}

.wizard__summary div {
  display: grid;
  gap: 1rem;
  grid-template-columns: 8rem minmax(0, 1fr);
  padding: 0.75rem 0;
  border-bottom: 1px solid var(--border-default);
}

.wizard__summary dt {
  color: var(--text-secondary);
}

.wizard__summary dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.wizard__note {
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.wizard__quiet {
  border-color: transparent;
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
}

h2:focus,
.wizard__card-title:focus {
  outline: none;
}
</style>
