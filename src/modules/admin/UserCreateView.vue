<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, type FieldErrors } from '../../api/client'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import PageHeader from '../../components/PageHeader.vue'
import TextInput from '../../components/TextInput.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError } from '../../composables/useApiQuery'
import RoleSelector from './RoleSelector.vue'
import ScopeEditor from './ScopeEditor.vue'
import { useIssuedLinkStore } from './issuedLink'
import { STAFF_RECORD_HINT } from './roles'
import { createUser, refusalMessage, type ScopeAssignment } from './usersApi'

/**
 * Invites a user (E01-R13, E01-R14): the record is created in the Invited state with its roles and
 * data scope, and the single-use activation link is shown once on the user's page.
 */
const router = useRouter()
const issued = useIssuedLinkStore()

const email = ref('')
const firstName = ref('')
const surname = ref('')
const displayName = ref('')
const roles = ref<string[]>([])
const scopes = ref<ScopeAssignment[]>([])
const national = ref(false)
/** The linked staff record (its identifier, or empty for none): the user's business role (E02-C08). */
const staffRecordId = ref('')

const submitting = ref(false)
const failure = ref<ApiError | null>(null)
/** The address refused as already holding an account (frame 29d): Send invitation waits until it is changed. */
const refusedEmail = ref<string | null>(null)
const emailUncorrected = computed(() => refusedEmail.value !== null && email.value.trim().toLowerCase() === refusedEmail.value)

const snapshot = (): string => JSON.stringify([email.value, firstName.value, surname.value, displayName.value, roles.value, scopes.value, national.value, staffRecordId.value])
const baseline = snapshot()
/** Set once the user is created, so that opening the user's page is not held back by the warning. */
let saved = false
useUnsavedChanges(() => !saved && snapshot() !== baseline)

const fieldErrors = computed<FieldErrors>(() => {
  const errors: FieldErrors = { ...(failure.value?.fieldErrors ?? {}) }
  // The API names the email in use as the email field's error (400), or, when the address is taken at the moment of
  // saving, in the problem's title (409): the field's own message is kept, the title used only without one.
  if (failure.value?.code === 'user.email-in-use' && errors['email'] === undefined) {
    errors['email'] = [failure.value.title]
  }
  return errors
})
const hasFieldErrors = computed(() => Object.keys(fieldErrors.value).length > 0)
/** A refusal that no field explains, such as a permission. */
const generalMessage = computed(() => {
  if (failure.value === null || failure.value.code === 'user.email-in-use') {
    return null
  }
  return failure.value.status === 400 && hasFieldErrors.value ? null : refusalMessage(failure.value)
})
/** Set after a refused invitation: the summary lists each field error with a link to its field, and any other refusal. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

function errorsFor(field: string): string[] {
  return fieldErrors.value[field] ?? []
}

const scopeErrors = computed(() =>
  Object.fromEntries(Object.entries(fieldErrors.value).filter(([field]) => field.startsWith('scopes') || field === 'isNational')),
)

async function submit(): Promise<void> {
  if (emailUncorrected.value) {
    return
  }
  submitting.value = true
  failure.value = null
  try {
    const created = await createUser({
      email: email.value.trim(),
      firstName: firstName.value.trim(),
      surname: surname.value.trim(),
      displayName: displayName.value.trim(),
      roles: roles.value,
      scopes: scopes.value.map((scope) => ({ scopeType: scope.scopeType, scopeTargetId: scope.scopeTargetId.trim() })),
      isNational: national.value && roles.value.includes('GeneralManager'),
      staffRecordId: staffRecordId.value === '' ? null : staffRecordId.value,
    })
    saved = true
    issued.set({ userId: created.id, activationLink: created.activationLink, expiresAt: created.activationLinkExpiresAt })
    await router.push({ name: 'admin-user', params: { id: created.id } })
  } catch (caught) {
    failure.value = asApiError(caught)
    refusedEmail.value = failure.value.code === 'user.email-in-use' ? email.value.trim().toLowerCase() : null
    showSummary.value = true
    await nextTick()
    await summary.value?.focus()
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <PageHeader
    title="Invite user"
    show-back
    back-fallback="/admin/users"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Users', to: '/admin/users' }, { label: 'Invite user' }]"
  />
  <div class="page-body">
    <form
      class="stack"
      novalidate
      @submit.prevent="submit"
    >
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="fieldErrors"
        :message="generalMessage"
        @dismiss="showSummary = false"
      />
      <section class="card">
        <h2>Details</h2>
        <div class="form-grid">
          <TextInput
            v-model="firstName"
            label="First name"
            required
            :maxlength="100"
            name="firstName"
            :errors="errorsFor('firstName')"
          />
          <TextInput
            v-model="surname"
            label="Surname"
            required
            :maxlength="100"
            name="surname"
            :errors="errorsFor('surname')"
          />
          <TextInput
            v-model="displayName"
            label="Display name"
            hint="How the name appears in lists, for example first name and surname."
            required
            :maxlength="150"
            name="displayName"
            :errors="errorsFor('displayName')"
          />
          <TextInput
            v-model="email"
            label="E-mail address"
            type="email"
            autocomplete="off"
            hint="The address the user signs in with."
            required
            :maxlength="254"
            name="email"
            :errors="errorsFor('email')"
          />
          <LookupSelect
            v-model="staffRecordId"
            list="staff"
            label="Staff record (business role)"
            :hint="STAFF_RECORD_HINT"
            name="staffRecordId"
            :errors="errorsFor('staffRecordId')"
          />
        </div>
      </section>
      <section class="card">
        <h2>Roles and data scope</h2>
        <RoleSelector
          v-model="roles"
          :errors="errorsFor('roles')"
        />
        <ScopeEditor
          v-model:scopes="scopes"
          v-model:national="national"
          :allow-national="roles.includes('GeneralManager')"
          :errors="scopeErrors"
        />
      </section>
      <p class="create-note">
        The user is created as Invited and cannot sign in until they activate.
      </p>
      <div class="button-row">
        <RouterLink
          class="button"
          to="/admin/users"
        >
          Cancel
        </RouterLink>
        <button
          type="submit"
          class="button button--primary"
          :disabled="submitting || emailUncorrected"
          aria-describedby="send-invitation-note"
        >
          {{ submitting ? 'Sending invitation' : 'Send invitation' }}
        </button>
      </div>
      <p
        id="send-invitation-note"
        class="create-note"
      >
        <template v-if="emailUncorrected">
          Send invitation stays unavailable until the email is corrected.
        </template>
        After sending, the activation link is shown once for you to pass on; it can be used once and expires after the
        tenant's invitation period.
      </p>
    </form>
  </div>
</template>

<style scoped>
.create-note {
  margin: 0;
  color: var(--text-secondary);
}
</style>
