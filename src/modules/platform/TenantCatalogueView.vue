<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError, type FieldErrors } from '../../api/client'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import TenantHistoryCard from './TenantHistoryCard.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import {
  CATALOGUE_KEY_MAX_LENGTH,
  CATALOGUE_KEY_PATTERN,
  INVITATION_EXPIRY_MAX_DAYS,
  listTenants,
  loadTenantCatalogue,
  PROBLEM_PLACEMENT_REQUIRES_SUSPENSION,
  PROBLEM_TENANT_NOT_FOUND,
  refusalMessage,
  saveTenantCatalogue,
  type TenantCatalogue,
  type TenantCatalogueBody,
  type TenantView,
} from './platformApi'

/**
 * A tenant's catalogue entry (ADR-0047 decision 5, ADR-0053): the Super User reads and changes its data placement, region,
 * invitation expiry period and request limits (`tenant.manage`; ADR-0053 as amended on 26 November 2026: no quotas). A placement value is a key configured for the
 * environment, never a host name or a connection string. The placement changes only while the tenant is Suspended; the API
 * refuses otherwise and the refusal is shown with the way back. Every change is recorded in the tenant's audit trail as a
 * cross-tenant change with the values before and after. The API checks everything again.
 */
const route = useRoute()
const id = computed(() => String(route.params['id'] ?? ''))

interface Loaded {
  catalogue: TenantCatalogue
  /** The tenant's name and sign-in host name from the tenant list; null when the list could not be read. */
  tenant: TenantView | null
}

const query = useApiQuery<Loaded | null>(
  async (signal) => {
    const [catalogue, tenants] = await Promise.all([
      loadTenantCatalogue(id.value, signal).catch((caught: unknown) => {
        // A tenant that is gone is the empty state, not a failure to retry.
        if (caught instanceof ApiError && caught.status === 404 && caught.code === PROBLEM_TENANT_NOT_FOUND) {
          return null
        }
        throw caught
      }),
      // The name is a courtesy: the entry is shown by its code when the list cannot be read.
      listTenants(signal).catch(() => [] as TenantView[]),
    ])
    return catalogue === null ? null : { catalogue, tenant: tenants.find((item) => item.id === id.value) ?? null }
  },
  { watch: [id] },
)

const FIELDS = ['databasePlacement', 'storageAccount', 'dataKeyReference', 'region', 'invitationExpiryDays', 'rateLimitPerMinute', 'rateLimitBurst'] as const
type Field = (typeof FIELDS)[number]
const PLACEMENT_FIELDS: readonly Field[] = ['databasePlacement', 'storageAccount', 'dataKeyReference']
const KEY_FIELDS: readonly Field[] = ['databasePlacement', 'storageAccount', 'dataKeyReference', 'region']
const OPTIONAL_NUMBERS: readonly Field[] = ['rateLimitPerMinute', 'rateLimitBurst']

function blank(): Record<Field, string> {
  return Object.fromEntries(FIELDS.map((field) => [field, ''])) as Record<Field, string>
}

function textOf(entry: TenantCatalogue): Record<Field, string> {
  return Object.fromEntries(FIELDS.map((field) => [field, entry[field] === null ? '' : String(entry[field])])) as Record<Field, string>
}

const entry = ref<TenantCatalogue | null>(null)
const tenant = ref<TenantView | null>(null)
const form = ref<Record<Field, string>>(blank())
const baseline = ref<Record<Field, string>>(blank())

function show(loaded: TenantCatalogue): void {
  entry.value = loaded
  form.value = textOf(loaded)
  baseline.value = textOf(loaded)
}

watch(
  query.data,
  (loaded) => {
    tenant.value = loaded?.tenant ?? null
    if (loaded === null) {
      entry.value = null
    } else {
      show(loaded.catalogue)
    }
  },
  { immediate: true },
)

function changedOf(field: Field): boolean {
  return form.value[field].trim() !== baseline.value[field]
}

const edited = computed(() => entry.value !== null && FIELDS.some(changedOf))
useUnsavedChanges(() => edited.value)

/** The tenant by the name the list gives, else by its code. */
const tenantName = computed(() => tenant.value?.name ?? entry.value?.code ?? '')

const submitting = ref(false)
/** What the last save did, when it did not fail. */
const saved = ref<string | null>(null)
/** Bumped after a save, so the change history reads the new change. */
const historyKey = ref(0)
const failure = ref<string | null>(null)
/** The API's refusal of a placement change on a tenant that is not Suspended, as the API words it. */
const placementRefusal = ref<string | null>(null)
const apiErrors = ref<FieldErrors>({})
const localErrors = ref<FieldErrors>({})

const KEY_MESSAGE = `Enter a key of 1 to ${String(CATALOGUE_KEY_MAX_LENGTH)} lower-case letters, digits and hyphens, starting with a letter.`
const DAYS_MESSAGE = `Enter a whole number of days from 1 to ${String(INVITATION_EXPIRY_MAX_DAYS)}.`
const LIMIT_MESSAGE = 'Enter a whole number greater than zero, or leave it empty.'

/** A whole number above zero the browser holds exactly, or null. */
function wholeNumber(text: string): number | null {
  if (!/^\d+$/.test(text)) {
    return null
  }
  const value = Number(text)
  return value > 0 && Number.isSafeInteger(value) ? value : null
}

function validate(): FieldErrors {
  const errors: FieldErrors = {}
  for (const field of KEY_FIELDS) {
    if (!CATALOGUE_KEY_PATTERN.test(form.value[field].trim())) {
      errors[field] = [KEY_MESSAGE]
    }
  }
  const days = wholeNumber(form.value.invitationExpiryDays.trim())
  if (days === null || days > INVITATION_EXPIRY_MAX_DAYS) {
    errors['invitationExpiryDays'] = [DAYS_MESSAGE]
  }
  for (const field of OPTIONAL_NUMBERS) {
    const text = form.value[field].trim()
    if (text !== '' && wholeNumber(text) === null) {
      errors[field] = [LIMIT_MESSAGE]
    }
  }
  return errors
}

function optional(field: Field): number | null {
  const text = form.value[field].trim()
  return text === '' ? null : Number(text)
}

function body(): TenantCatalogueBody {
  return {
    databasePlacement: form.value.databasePlacement.trim(),
    storageAccount: form.value.storageAccount.trim(),
    dataKeyReference: form.value.dataKeyReference.trim(),
    region: form.value.region.trim(),
    invitationExpiryDays: Number(form.value.invitationExpiryDays.trim()),
    rateLimitPerMinute: optional('rateLimitPerMinute'),
    rateLimitBurst: optional('rateLimitBurst'),
  }
}

function errorsFor(field: Field): string[] {
  const refused = placementRefusal.value !== null && PLACEMENT_FIELDS.includes(field) && changedOf(field) ? [placementRefusal.value] : []
  return [...(localErrors.value[field] ?? []), ...(apiErrors.value[field] ?? []), ...refused]
}

/** The field errors found here and by the API, listed by the error summary after a refused save. */
const fieldErrors = computed<FieldErrors>(() => ({ ...apiErrors.value, ...localErrors.value }))
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

function clearOutcome(): void {
  showSummary.value = false
  saved.value = null
  failure.value = null
  placementRefusal.value = null
  apiErrors.value = {}
  localErrors.value = {}
}

async function save(): Promise<void> {
  clearOutcome()
  if (!edited.value) {
    saved.value = 'The catalogue entry was not changed.'
    return
  }
  localErrors.value = validate()
  if (Object.keys(localErrors.value).length > 0) {
    await showProblems()
    return
  }
  submitting.value = true
  try {
    show(await saveTenantCatalogue(id.value, body()))
    saved.value = 'The catalogue entry was saved.'
    historyKey.value += 1
  } catch (caught) {
    const error = asApiError(caught)
    if (error.handled) {
      return
    }
    if (error.status === 409 && error.code === PROBLEM_PLACEMENT_REQUIRES_SUSPENSION) {
      placementRefusal.value = error.title
    } else if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      apiErrors.value = error.fieldErrors
      await showProblems()
    } else {
      failure.value = refusalMessage(error)
    }
  } finally {
    submitting.value = false
  }
}

/** Puts the data placement back as it was read, keeping the other changes for another save. */
function resetPlacement(): void {
  form.value = { ...form.value, ...Object.fromEntries(PLACEMENT_FIELDS.map((field) => [field, baseline.value[field]])) }
  placementRefusal.value = null
}

</script>

<template>
  <PageHeader
    :title="entry === null ? 'Tenant catalogue' : `Tenant catalogue: ${tenantName}`"
    show-back
    back-fallback="/platform"
    :breadcrumb="[{ label: 'Admin Portal', to: '/platform' }, { label: 'Tenant catalogue' }]"
  />
  <div class="page-body stack">
    <p class="super-user">
      <span class="super-user__label"><span aria-hidden="true">●</span> Super User</span>
      <span>You are in the platform Admin Portal. A change to a catalogue entry is recorded in that tenant's audit trail as a cross-tenant change.</span>
    </p>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This tenant no longer exists."
      @retry="query.reload"
    >
      <div
        v-if="entry !== null"
        class="catalogue"
      >
        <form
          class="stack"
          novalidate
          aria-label="Catalogue entry"
          @submit.prevent="save"
        >
          <FormErrorSummary
            v-if="showSummary"
            ref="summary"
            :errors="fieldErrors"
            @dismiss="showSummary = false"
          />
          <ToastMessage
            v-if="placementRefusal !== null"
            tone="danger"
            @dismiss="placementRefusal = null"
          >
            <div class="catalogue__refusal">
              <strong>Not saved. {{ placementRefusal }}</strong>
              <span>
                {{ tenantName }} is {{ entry.status }}. The other fields were not saved either.
              </span>
              <div>
                <button
                  type="button"
                  class="button"
                  @click="resetPlacement"
                >
                  Reset placement
                </button>
              </div>
            </div>
          </ToastMessage>
          <ToastMessage
            v-if="failure !== null"
            tone="danger"
            @dismiss="failure = null"
          >
            {{ failure }}
          </ToastMessage>
          <ToastMessage
            v-if="saved !== null"
            @dismiss="saved = null"
          >
            {{ saved }}
          </ToastMessage>
          <section
            class="card"
            aria-labelledby="catalogue-entry-heading"
          >
            <div class="catalogue__head">
              <h2 id="catalogue-entry-heading">
                Catalogue entry
              </h2>
              <StatusPill :status="entry.status" />
            </div>
            <p class="hint">
              Code {{ entry.code }}<template v-if="tenant !== null">
                · sign-in host {{ tenant.hostname }}
              </template>
              · Every change is recorded in the tenant's audit trail as a cross-tenant change, with the values before and after.
            </p>
            <fieldset class="catalogue__group">
              <legend>Data placement</legend>
              <p class="hint">
                Keys configured for the environment, never a host name or connection string. The placement can change only while the tenant is Suspended.
              </p>
              <div class="form-grid">
                <TextInput
                  v-model="form.databasePlacement"
                  name="databasePlacement"
                  label="Database placement"
                  required
                  :maxlength="CATALOGUE_KEY_MAX_LENGTH"
                  :errors="errorsFor('databasePlacement')"
                />
                <TextInput
                  v-model="form.storageAccount"
                  name="storageAccount"
                  label="Storage account"
                  required
                  :maxlength="CATALOGUE_KEY_MAX_LENGTH"
                  :errors="errorsFor('storageAccount')"
                />
                <TextInput
                  v-model="form.dataKeyReference"
                  name="dataKeyReference"
                  label="Data-key reference"
                  required
                  :maxlength="CATALOGUE_KEY_MAX_LENGTH"
                  :errors="errorsFor('dataKeyReference')"
                />
              </div>
            </fieldset>
            <fieldset class="catalogue__group">
              <legend>Region and plan</legend>
              <p class="hint">
                A request limit left empty uses the platform default.
              </p>
              <div class="form-grid">
                <TextInput
                  v-model="form.region"
                  name="region"
                  label="Region"
                  required
                  :maxlength="CATALOGUE_KEY_MAX_LENGTH"
                  :errors="errorsFor('region')"
                />
                <TextInput
                  v-model="form.invitationExpiryDays"
                  name="invitationExpiryDays"
                  :label="`Invitation expiry (days, 1 to ${INVITATION_EXPIRY_MAX_DAYS})`"
                  required
                  :maxlength="2"
                  :errors="errorsFor('invitationExpiryDays')"
                />
                <TextInput
                  v-model="form.rateLimitPerMinute"
                  name="rateLimitPerMinute"
                  label="Requests per minute"
                  :maxlength="10"
                  :errors="errorsFor('rateLimitPerMinute')"
                />
                <TextInput
                  v-model="form.rateLimitBurst"
                  name="rateLimitBurst"
                  label="Request burst"
                  :maxlength="10"
                  :errors="errorsFor('rateLimitBurst')"
                />
              </div>
            </fieldset>
            <div class="button-row">
              <RouterLink
                class="button"
                to="/platform"
              >
                Cancel
              </RouterLink>
              <button
                type="submit"
                class="button button--primary"
                :disabled="submitting"
              >
                {{ submitting ? 'Saving' : 'Save catalogue entry' }}
              </button>
            </div>
          </section>
        </form>
      </div>
      <TenantHistoryCard
        :tenant-id="id"
        :reload-key="historyKey"
      />
    </ViewState>
  </div>
</template>

<style scoped>
.super-user {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  background: var(--status-warning-soft);
  color: var(--text-primary);
}

.super-user__label {
  color: var(--status-warning);
  font-weight: 600;
}

.catalogue {
  display: grid;
  gap: 1.25rem;
  align-items: start;
  grid-template-columns: minmax(0, 1fr);
}

.catalogue__refusal {
  display: grid;
  gap: 0.375rem;
}

.catalogue__head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.catalogue__head h2 {
  margin: 0;
  font-size: 1.125rem;
}

.catalogue__group {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
  min-inline-size: 0;
}

.catalogue__group legend {
  padding: 0;
  font-weight: 600;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}
</style>
