<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, type FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError } from '../../composables/useApiQuery'
import { useIssuedAdministratorLinkStore } from './issuedAdministratorLink'
import { createTenant, PROBLEM_CODE_IN_USE, PROBLEM_HOSTNAME_IN_USE, refusalMessage } from './platformApi'
import { DEFAULT_TIME_ZONE, timeZoneOptions } from './timeZones'

/**
 * Creates a tenant (E01-R06a, `tenant.manage`): its code, name, sign-in host name, time zone and seed profile, and its
 * first System Administrator, who is invited. The administrator's single-use activation link is shown once, on the
 * tenant list, for the platform super user to pass on outside the system.
 * <p>
 * A page of its own, in two groups (frame 27 updated 25 November 2026): nine fields do not fit the panel beside the list.
 * A field is checked when it is left; a save that fails is answered by the error summary at the top, which lists each
 * problem with a link to its field and takes focus. The API checks everything again.
 */
const router = useRouter()
const issued = useIssuedAdministratorLinkStore()

const SEED_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Generic defaults only' },
  { value: 'ifalink', label: 'IFALink' },
]
const TIME_ZONES = timeZoneOptions()

/** The fields in the order they appear, with the labels the error summary names them by. */
const FIELDS = [
  { name: 'code', label: 'Tenant code' },
  { name: 'name', label: 'Tenant name' },
  { name: 'hostname', label: 'Sign-in host name' },
  { name: 'timeZone', label: 'Time zone' },
  { name: 'seedProfile', label: 'Seed profile' },
  { name: 'administrator.firstName', label: 'First name' },
  { name: 'administrator.surname', label: 'Surname' },
  { name: 'administrator.displayName', label: 'Display name' },
  { name: 'administrator.email', label: 'Email address' },
] as const

const code = ref('')
const name = ref('')
const hostname = ref('')
const timeZone = ref(DEFAULT_TIME_ZONE)
const seedProfile = ref('')
const adminEmail = ref('')
const adminFirstName = ref('')
const adminSurname = ref('')
const adminDisplayName = ref('')

/** The display name follows the first name and surname until it is typed over. */
const suggestedDisplayName = computed(() => `${adminFirstName.value.trim()} ${adminSurname.value.trim()}`.trim())
let displayNameEdited = false
watch(suggestedDisplayName, (suggested, previous) => {
  if (!displayNameEdited || adminDisplayName.value.trim() === previous) {
    displayNameEdited = false
    adminDisplayName.value = suggested
  }
})
function displayNameTyped(): void {
  displayNameEdited = adminDisplayName.value.trim() !== suggestedDisplayName.value
}

const snapshot = (): string =>
  JSON.stringify([code.value, name.value, hostname.value, timeZone.value, seedProfile.value, adminEmail.value, adminFirstName.value, adminSurname.value, adminDisplayName.value])
const baseline = snapshot()
/** Set once the tenant is created or the form is left on purpose, so that leaving is not held back by the warning. */
let finished = false
useUnsavedChanges(() => !finished && snapshot() !== baseline)

const submitting = ref(false)
const failure = ref<ApiError | null>(null)
/** Messages found in the browser before anything is sent; the API checks everything again. */
const localErrors = ref<FieldErrors>({})
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

const CODE_PATTERN = /^[A-Za-z][A-Za-z0-9]{1,19}$/
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(): FieldErrors {
  const errors: FieldErrors = {}
  const required = (field: string, value: string, label: string, maximum: number): void => {
    const trimmed = value.trim()
    if (trimmed === '') {
      errors[field] = [`Enter the ${label}.`]
    } else if (trimmed.length > maximum) {
      errors[field] = [`The ${label} must be at most ${String(maximum)} characters.`]
    }
  }
  if (code.value.trim() === '') {
    errors['code'] = ['Enter the tenant code.']
  } else if (!CODE_PATTERN.test(code.value.trim())) {
    errors['code'] = ['The tenant code must be 2 to 20 letters or digits, starting with a letter.']
  }
  required('name', name.value, 'tenant name', 100)
  if (hostname.value.trim() === '') {
    errors['hostname'] = ['Enter the sign-in host name.']
  } else if (!HOSTNAME_PATTERN.test(hostname.value.trim())) {
    errors['hostname'] = ['Enter the sign-in host name as a full host name, such as portal.ifanet.co.za, without https:// or a path.']
  }
  if (!TIME_ZONES.some((option) => option.value === timeZone.value)) {
    errors['timeZone'] = ['Choose the time zone.']
  }
  required('administrator.firstName', adminFirstName.value, 'first name', 100)
  required('administrator.surname', adminSurname.value, 'surname', 100)
  required('administrator.displayName', adminDisplayName.value, 'display name', 150)
  const email = adminEmail.value.trim()
  if (email === '') {
    errors['administrator.email'] = ['Enter the email address.']
  } else if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    errors['administrator.email'] = ['Enter the email address in the form name@example.co.za.']
  }
  return errors
}

/**
 * Checks one field as it is left, once it has a value or an error: an empty field the user has not reached yet is not
 * marked, and a field already marked is cleared as soon as it is right.
 */
function checkField(field: string, value: string): void {
  const found = validate()[field]
  const others = Object.fromEntries(Object.entries(localErrors.value).filter(([name]) => name !== field))
  const marked = localErrors.value[field] !== undefined
  localErrors.value = found !== undefined && (value.trim() !== '' || marked) ? { ...others, [field]: found } : others
}

const fieldErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = { ...(failure.value?.fieldErrors ?? {}), ...localErrors.value }
  if (failure.value?.code === PROBLEM_CODE_IN_USE) {
    errors['code'] = [failure.value.title]
  } else if (failure.value?.code === PROBLEM_HOSTNAME_IN_USE) {
    errors['hostname'] = [failure.value.title]
  }
  return errors
})
/** A refusal that no field explains. */
const generalMessage = computed(() => {
  const error = failure.value
  if (error === null || error.code === PROBLEM_CODE_IN_USE || error.code === PROBLEM_HOSTNAME_IN_USE) {
    return null
  }
  return error.status === 400 && Object.keys(error.fieldErrors).length > 0 ? null : refusalMessage(error)
})
const showSummary = ref(false)

function errorsFor(field: string): string[] {
  return fieldErrors.value[field] ?? []
}

/** Shows the summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

function dismissSummary(): void {
  showSummary.value = false
}

async function submit(): Promise<void> {
  failure.value = null
  localErrors.value = validate()
  if (Object.keys(localErrors.value).length > 0) {
    await showProblems()
    return
  }
  submitting.value = true
  try {
    const onboarded = await createTenant({
      code: code.value.trim().toUpperCase(),
      name: name.value.trim(),
      hostname: hostname.value.trim().toLowerCase(),
      timeZone: timeZone.value,
      administrator: {
        email: adminEmail.value.trim(),
        firstName: adminFirstName.value.trim(),
        surname: adminSurname.value.trim(),
        displayName: adminDisplayName.value.trim(),
      },
      ...(seedProfile.value === '' ? {} : { seedProfile: seedProfile.value }),
    })
    finished = true
    issued.set({
      tenantId: onboarded.tenant.id,
      tenantName: onboarded.tenant.name,
      email: onboarded.administrator.email,
      activationLink: onboarded.administrator.activationLink,
      expiresAt: onboarded.administrator.activationLinkExpiresAt,
    })
    await router.push({ name: 'platform' })
  } catch (caught) {
    failure.value = asApiError(caught)
    await showProblems()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <PageHeader
    title="Create tenant"
    show-back
    back-fallback="/platform"
    :breadcrumb="[{ label: 'Admin Portal', to: '/platform' }, { label: 'Create tenant' }]"
  />
  <div class="page-body">
    <form
      class="stack create-tenant"
      novalidate
      @submit.prevent="submit"
    >
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="fieldErrors"
        :fields="FIELDS"
        :message="generalMessage"
        @dismiss="dismissSummary"
      />
      <section
        class="card stack"
        aria-labelledby="create-tenant-tenant"
      >
        <h2 id="create-tenant-tenant">
          Tenant
        </h2>
        <div class="form-grid">
          <TextInput
            v-model="code"
            name="code"
            label="Tenant code"
            hint="2 to 20 letters or digits, starting with a letter, such as QLINK. It cannot be changed later."
            required
            :maxlength="20"
            :errors="errorsFor('code')"
            @blur="checkField('code', code)"
          />
          <TextInput
            v-model="name"
            name="name"
            label="Tenant name"
            required
            :maxlength="100"
            :errors="errorsFor('name')"
            @blur="checkField('name', name)"
          />
          <TextInput
            v-model="hostname"
            name="hostname"
            label="Sign-in host name"
            hint="Where the tenant's people sign in, such as portal.ifanet.co.za. Activation links are built on it."
            required
            :maxlength="253"
            :errors="errorsFor('hostname')"
            @blur="checkField('hostname', hostname)"
          />
          <SelectInput
            v-model="timeZone"
            name="timeZone"
            label="Time zone"
            hint="Dates, due dates and reports are shown in this time zone."
            required
            :options="TIME_ZONES"
            :errors="errorsFor('timeZone')"
          />
          <SelectInput
            v-model="seedProfile"
            name="seedProfile"
            label="Seed profile"
            hint="The configuration applied on top of the generic defaults."
            :options="SEED_OPTIONS"
            :errors="errorsFor('seedProfile')"
          />
        </div>
      </section>
      <section
        class="card stack"
        aria-labelledby="create-tenant-administrator"
      >
        <h2 id="create-tenant-administrator">
          First System Administrator
        </h2>
        <div class="form-grid">
          <TextInput
            v-model="adminFirstName"
            name="administrator.firstName"
            label="First name"
            required
            :maxlength="100"
            :errors="errorsFor('administrator.firstName')"
            @blur="checkField('administrator.firstName', adminFirstName)"
          />
          <TextInput
            v-model="adminSurname"
            name="administrator.surname"
            label="Surname"
            required
            :maxlength="100"
            :errors="errorsFor('administrator.surname')"
            @blur="checkField('administrator.surname', adminSurname)"
          />
          <TextInput
            v-model="adminDisplayName"
            name="administrator.displayName"
            label="Display name"
            hint="Filled in from the first name and surname; change it if they prefer another."
            required
            :maxlength="150"
            :errors="errorsFor('administrator.displayName')"
            @blur="displayNameTyped(); checkField('administrator.displayName', adminDisplayName)"
          />
          <TextInput
            v-model="adminEmail"
            name="administrator.email"
            label="Email address"
            type="email"
            hint="The address the administrator signs in with."
            required
            :maxlength="254"
            :errors="errorsFor('administrator.email')"
            @blur="checkField('administrator.email', adminEmail)"
          />
        </div>
        <p class="create-tenant__note">
          The administrator is created as Invited and cannot sign in until they open the activation link.
          The link is shown once, on the tenant list, for you to send to them.
        </p>
      </section>
      <div class="button-row">
        <button
          type="submit"
          class="button button--primary"
          :disabled="submitting"
        >
          {{ submitting ? 'Creating' : 'Create and invite' }}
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
  </div>
</template>

<style scoped>
.create-tenant {
  max-width: 56rem;
}

.create-tenant h2 {
  margin: 0;
  font-size: 1.0625rem;
}

.create-tenant__note {
  margin: 0;
  color: var(--text-secondary);
}
</style>
