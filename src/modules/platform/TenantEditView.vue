<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { timeZoneOptions } from './timeZones'
import { listTenants, PROBLEM_HOSTNAME_IN_USE, refusalMessage, updateTenantSettings, type TenantView } from './platformApi'

/**
 * Edits a tenant's name, sign-in host name and time zone (`tenant.manage`). The code cannot be changed. The tenant is
 * read from the tenant list, as the platform API has no read of a single tenant. The API checks everything again.
 */
const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params['id'] ?? ''))

const query = useApiQuery(async (signal) => (await listTenants(signal)).find((tenant) => tenant.id === id.value) ?? null, { watch: [id] })

const name = ref('')
const hostname = ref('')
const timeZone = ref('')
let baseline = ''
const tenant = ref<TenantView | null>(null)
/** The zones offered, with the tenant's own zone kept even where the browser does not list it. */
const timeZones = computed(() => timeZoneOptions(tenant.value?.timeZone))

watch(
  query.data,
  (loaded) => {
    tenant.value = loaded
    if (loaded !== null) {
      name.value = loaded.name
      hostname.value = loaded.hostname
      timeZone.value = loaded.timeZone
      baseline = snapshot()
    }
  },
  { immediate: true },
)

function snapshot(): string {
  return JSON.stringify([name.value, hostname.value, timeZone.value])
}

let finished = false
useUnsavedChanges(() => !finished && tenant.value !== null && snapshot() !== baseline)

const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i

const submitting = ref(false)
const failure = ref<string | null>(null)
const apiErrors = ref<FieldErrors>({})
const localErrors = ref<FieldErrors>({})

function validate(): FieldErrors {
  const errors: FieldErrors = {}
  if (name.value.trim() === '' || name.value.trim().length > 100) {
    errors['name'] = ['Name is required and must be at most 100 characters.']
  }
  if (!HOSTNAME_PATTERN.test(hostname.value.trim())) {
    errors['hostname'] = ["Enter the tenant's sign-in host name, for example admin.example.org."]
  }
  if (!timeZones.value.some((option) => option.value === timeZone.value)) {
    errors['timeZone'] = ['Choose the time zone.']
  }
  return errors
}

function errorsFor(field: string): string[] {
  return [...(localErrors.value[field] ?? []), ...(apiErrors.value[field] ?? [])]
}

/** The errors beside the fields, listed by the error summary after a refused save. */
const fieldErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = {}
  for (const field of new Set([...Object.keys(localErrors.value), ...Object.keys(apiErrors.value)])) {
    errors[field] = errorsFor(field)
  }
  return errors
})
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

async function save(): Promise<void> {
  failure.value = null
  apiErrors.value = {}
  localErrors.value = validate()
  if (Object.keys(localErrors.value).length > 0) {
    await showProblems()
    return
  }
  showSummary.value = false
  submitting.value = true
  try {
    await updateTenantSettings(id.value, { name: name.value.trim(), hostname: hostname.value.trim().toLowerCase(), timeZone: timeZone.value.trim() })
    finished = true
    await router.push({ name: 'platform' })
  } catch (caught) {
    const error = asApiError(caught)
    if (error.handled) {
      return
    }
    if (error.code === PROBLEM_HOSTNAME_IN_USE) {
      apiErrors.value = { hostname: [error.title] }
      await showProblems()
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
</script>

<template>
  <PageHeader
    :title="tenant === null ? 'Edit tenant' : `Edit ${tenant.name}`"
    show-back
    back-fallback="/platform"
    :breadcrumb="[{ label: 'Platform', to: '/platform' }, { label: 'Edit tenant' }]"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This tenant no longer exists."
      @retry="query.reload"
    >
      <form
        class="stack"
        novalidate
        @submit.prevent="save"
      >
        <FormErrorSummary
          v-if="showSummary"
          ref="summary"
          :errors="fieldErrors"
          @dismiss="showSummary = false"
        />
        <ToastMessage
          v-if="failure !== null"
          tone="danger"
          @dismiss="failure = null"
        >
          {{ failure }}
        </ToastMessage>
        <section class="card">
          <h2>Settings</h2>
          <div class="form-grid">
            <TextInput
              :model-value="tenant?.code ?? ''"
              label="Code"
              hint="The code cannot be changed."
              disabled
            />
            <TextInput
              v-model="name"
              name="name"
              label="Name"
              required
              :maxlength="100"
              :errors="errorsFor('name')"
            />
            <TextInput
              v-model="hostname"
              name="hostname"
              label="Sign-in host name"
              hint="The host name the tenant's people sign in on; activation links are built on it."
              required
              :maxlength="253"
              :errors="errorsFor('hostname')"
            />
            <SelectInput
              v-model="timeZone"
              name="timeZone"
              label="Time zone"
              hint="Dates, due dates and reports are shown in this time zone."
              required
              :options="timeZones"
              :errors="errorsFor('timeZone')"
            />
          </div>
        </section>
        <div class="button-row">
          <button
            type="submit"
            class="button button--primary"
            :disabled="submitting"
          >
            {{ submitting ? 'Saving' : 'Save settings' }}
          </button>
          <RouterLink
            class="button"
            to="/platform"
            @click="finished = true"
          >
            Cancel
          </RouterLink>
        </div>
      </form>
    </ViewState>
  </div>
</template>
