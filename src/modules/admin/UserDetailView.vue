<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { type FieldErrors } from '../../api/client'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import ActivationLinkPanel from './ActivationLinkPanel.vue'
import RoleSelector from './RoleSelector.vue'
import ScopeEditor from './ScopeEditor.vue'
import { formatDateTime } from './format'
import { roleLabel, STAFF_RECORD_HINT } from './roles'
import { useIssuedLinkStore } from './issuedLink'
import {
  STALE_VERSION,
  DEACTIVATION_REASON_MAX_LENGTH,
  deactivateUser,
  getUser,
  reactivateUser,
  refusalMessage,
  resendInvitation,
  revokeInvitation,
  setUserRoles,
  setUserScopes,
  updateUser,
  type InvitedUserView,
  type UserView,
} from './usersApi'

/**
 * One user (`admin.users`): details, roles, data scope, invitation, deactivation and reactivation.
 * Buttons show only with the permission; the API decides every request again, and each refusal
 * is shown in place (403 not permitted, 409 changed since read). The Users list shows it as a panel beside the
 * list (frame 29, `embedded`): the name, e-mail and status head the panel, the refusal of a role rule (E02-C02,
 * E02-C08) is the banner at its top, and Deactivate or Reactivate sits at its foot.
 */
const props = withDefaults(defineProps<{ userId?: string; embedded?: boolean }>(), { userId: undefined, embedded: false })
/** A saved change, so the list beside the panel shows the user as they now are. */
const emit = defineEmits<{ updated: [user: UserView]; close: [] }>()
const route = useRoute()
const session = useSessionStore()
const issued = useIssuedLinkStore()

const id = computed(() => props.userId ?? (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getUser(id.value, signal), { watch: [id] })
const user = computed(() => query.data.value)
const canAdminister = computed(() => session.hasAnyPermission('admin.users'))
const isSelf = computed(() => user.value?.id === session.me?.userId)

const firstName = ref('')
const surname = ref('')
const displayName = ref('')
const roles = ref<string[]>([])
const scopes = ref<{ scopeType: string; scopeTargetId: string }[]>([])
const national = ref(false)
/** The linked staff record (its identifier, or empty for none): the user's business role (E02-C08). */
const staffRecordId = ref('')

function resetDrafts(value: UserView): void {
  firstName.value = value.firstName
  surname.value = value.surname
  displayName.value = value.displayName
  roles.value = [...value.roles]
  scopes.value = value.scopes.map((scope) => ({ ...scope }))
  national.value = value.isNational
  staffRecordId.value = value.staffRecordId ?? ''
}

watch(user, (value) => {
  if (value !== null) {
    resetDrafts(value)
  }
})

function draftsOf(value: UserView): string {
  return JSON.stringify([value.firstName, value.surname, value.displayName, [...value.roles].sort(), value.scopes.map((scope) => ({ ...scope })), value.isNational, value.staffRecordId ?? ''])
}

useUnsavedChanges(
  () =>
    canAdminister.value &&
    user.value !== null &&
    JSON.stringify([firstName.value, surname.value, displayName.value, [...roles.value].sort(), scopes.value, national.value, staffRecordId.value]) !== draftsOf(user.value),
)

type Section = 'details' | 'roles' | 'scope' | 'invitation' | 'status'
const busy = ref<Section | null>(null)
const notice = ref<{ tone: 'success' | 'danger' | 'warning'; text: string; stale: boolean } | null>(null)
const sectionErrors = ref<{ section: Section; errors: FieldErrors } | null>(null)
const dialog = ref<'deactivate' | 'revoke' | 'reactivate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

const link = computed(() => (issued.link !== null && issued.link.userId === id.value ? issued.link : null))
onBeforeUnmount(() => {
  issued.clear()
})

function errorsFor(section: Section): FieldErrors {
  return sectionErrors.value?.section === section ? sectionErrors.value.errors : {}
}

/** Set after a save refused for its fields: the summary at the top lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const summaryErrors = computed<FieldErrors>(() => sectionErrors.value?.errors ?? {})

async function failWith(section: Section, caught: unknown): Promise<void> {
  const error = asApiError(caught)
  sectionErrors.value = Object.keys(error.fieldErrors).length > 0 ? { section, errors: error.fieldErrors } : null
  if (error.status === 400 && sectionErrors.value !== null) {
    showSummary.value = true
    await nextTick()
    await summary.value?.focus()
    return
  }
  notice.value = { tone: 'danger', text: refusalMessage(error), stale: error.status === 409 && error.code === STALE_VERSION }
}

function applyUser(updated: UserView, text: string): void {
  query.data.value = updated
  emit('updated', updated)
  notice.value = { tone: 'success', text, stale: false }
}

async function run(section: Section, action: () => Promise<void>): Promise<void> {
  busy.value = section
  notice.value = null
  sectionErrors.value = null
  showSummary.value = false
  try {
    await action()
  } catch (caught) {
    await failWith(section, caught)
  } finally {
    busy.value = null
  }
}

function showLink(issuedUser: InvitedUserView): void {
  issued.set({ userId: issuedUser.id, activationLink: issuedUser.activationLink, expiresAt: issuedUser.activationLinkExpiresAt })
}

const saveDetails = () =>
  run('details', async () => {
    const current = user.value
    if (current === null) {
      return
    }
    applyUser(
      await updateUser(current.id, {
        version: current.version,
        firstName: firstName.value.trim(),
        surname: surname.value.trim(),
        displayName: displayName.value.trim(),
        // The update replaces the link; nobody changes their own, so their own is sent back as it is.
        staffRecordId: isSelf.value ? current.staffRecordId : staffRecordId.value === '' ? null : staffRecordId.value,
      }),
      'Details saved.',
    )
  })

const saveRoles = () =>
  run('roles', async () => {
    const current = user.value
    if (current === null) {
      return
    }
    applyUser(
      await setUserRoles(current.id, { roles: roles.value, scopes: scopeBody(), isNational: national.value && roles.value.includes('GeneralManager') }),
      'Roles saved.',
    )
  })

const saveScope = () =>
  run('scope', async () => {
    const current = user.value
    if (current === null) {
      return
    }
    applyUser(await setUserScopes(current.id, { scopes: scopeBody(), isNational: national.value && roles.value.includes('GeneralManager') }), 'Data scope saved.')
  })

function scopeBody() {
  return scopes.value.map((scope) => ({ scopeType: scope.scopeType, scopeTargetId: scope.scopeTargetId.trim() }))
}

const resend = () =>
  run('invitation', async () => {
    const current = user.value
    if (current === null) {
      return
    }
    const result = await resendInvitation(current.id)
    showLink(result)
    applyUser(result, 'A new activation link was issued. The previous link no longer works.')
  })

async function confirmRevoke(): Promise<void> {
  const current = user.value
  if (current === null) {
    return
  }
  await runDialog('invitation', async () => {
    await revokeInvitation(current.id)
    issued.clear()
    await query.reload()
    notice.value = { tone: 'success', text: 'The activation link was revoked. The user stays invited, with no usable link.', stale: false }
  })
}

async function confirmDeactivate(reason: string | undefined): Promise<void> {
  const current = user.value
  if (current === null || reason === undefined) {
    return
  }
  await runDialog('status', async () => {
    issued.clear()
    applyUser(await deactivateUser(current.id, reason), 'The user was deactivated. Their open invitation and sessions were revoked.')
  })
}

/** Frame 29g: reactivation is confirmed first; it is a new invitation on the same record (E01-R17). */
async function confirmReactivate(): Promise<void> {
  const current = user.value
  if (current === null) {
    return
  }
  await runDialog('status', async () => {
    const result = await reactivateUser(current.id)
    showLink(result)
    applyUser(result, 'The user was reactivated as a new invitation.')
  })
}

const reactivateMessage = computed(() => {
  const current = user.value
  if (current === null) {
    return ''
  }
  const roleNames = current.roles.map(roleLabel).join(', ')
  const keeps = roleNames === '' ? 'the data scope shown' : `the ${roleNames} ${current.roles.length === 1 ? 'role' : 'roles'} and the data scope shown`
  return `${current.displayName} is invited again on the same record, with ${keeps}. A new activation link is shown once for you to pass on; they can sign in once they activate it. This is recorded in the audit trail.`
})

/** A dialog's action closes it on success; a refusal stays inside it so the reason is read where it was asked. */
async function runDialog(section: Section, action: () => Promise<void>): Promise<void> {
  busy.value = section
  dialogError.value = undefined
  try {
    await action()
    dialog.value = null
  } catch (caught) {
    const error = asApiError(caught)
    dialogError.value = refusalMessage(error)
  } finally {
    busy.value = null
  }
}

function closeDialog(): void {
  dialog.value = null
  dialogError.value = undefined
}

async function reloadLatest(): Promise<void> {
  notice.value = null
  sectionErrors.value = null
  await query.reload()
}

const title = computed(() => user.value?.displayName ?? 'User')
/** Section headings sit under the panel's own heading when embedded. */
const sectionHeading = computed(() => (props.embedded ? 'h3' : 'h2'))
const scopeErrors = computed(() => ({ ...errorsFor('scope'), ...errorsFor('roles') }))
const rolesError = computed(() => errorsFor('roles')['roles'] ?? [])
/** E02-C08: a roles or scope change the business role refuses is explained at the staff record, wherever it was saved. */
const staffRecordErrors = computed(() => sectionErrors.value?.errors['staffRecordId'] ?? [])
</script>

<template>
  <PageHeader
    v-if="!embedded"
    :title="title"
    show-back
    back-fallback="/admin/users"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Users', to: '/admin/users' }, { label: title }]"
  >
    <template #actions>
      <StatusPill
        v-if="user !== null"
        :status="user.status"
      />
      <template v-if="user !== null && canAdminister">
        <button
          v-if="user.status === 'Inactive'"
          type="button"
          class="button button--primary"
          :disabled="busy !== null"
          @click="dialog = 'reactivate'"
        >
          Reactivate
        </button>
        <button
          v-else
          type="button"
          class="button"
          :disabled="busy !== null"
          @click="dialog = 'deactivate'"
        >
          Deactivate
        </button>
      </template>
    </template>
  </PageHeader>
  <div :class="embedded ? 'card user-panel' : 'page-body'">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This user does not exist or is outside your scope.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This user could not be found."
      @retry="query.reload"
    >
      <div
        v-if="user !== null"
        class="stack"
      >
        <div
          v-if="embedded"
          class="user-panel__head"
        >
          <div>
            <h2 class="user-panel__name">
              {{ user.displayName }}
            </h2>
            <p class="muted">
              {{ user.email }}
            </p>
          </div>
          <div class="user-panel__tools">
            <StatusPill :status="user.status" />
            <button
              type="button"
              class="button"
              @click="emit('close')"
            >
              Close
            </button>
          </div>
        </div>
        <FormErrorSummary
          v-if="showSummary"
          ref="summary"
          :errors="summaryErrors"
          @dismiss="showSummary = false"
        />
        <ToastMessage
          v-if="notice !== null"
          :tone="notice.tone"
          @dismiss="notice = null"
        >
          {{ notice.text }}
          <button
            v-if="notice.stale"
            type="button"
            class="button"
            @click="reloadLatest"
          >
            Reload latest details
          </button>
        </ToastMessage>

        <ActivationLinkPanel
          v-if="link !== null"
          :link="link.activationLink"
          :expires-at="link.expiresAt"
          :title="`Invitation sent to ${user.displayName}`"
          :recipient="user.displayName"
          resend-label="Resend invitation on the user's record"
          @dismiss="issued.clear()"
        />

        <section
          :class="{ card: !embedded, 'user-panel__section': embedded }"
          aria-labelledby="details-heading"
        >
          <component
            :is="sectionHeading"
            id="details-heading"
          >
            Details
          </component>
          <form
            class="stack"
            novalidate
            @submit.prevent="saveDetails"
          >
            <div class="form-grid">
              <TextInput
                v-model="firstName"
                name="firstName"
                label="First name"
                required
                :maxlength="100"
                :disabled="!canAdminister"
                :errors="errorsFor('details')['firstName'] ?? []"
              />
              <TextInput
                v-model="surname"
                name="surname"
                label="Surname"
                required
                :maxlength="100"
                :disabled="!canAdminister"
                :errors="errorsFor('details')['surname'] ?? []"
              />
              <TextInput
                v-model="displayName"
                name="displayName"
                label="Display name"
                required
                :maxlength="150"
                :disabled="!canAdminister"
                :errors="errorsFor('details')['displayName'] ?? []"
              />
              <LookupSelect
                v-model="staffRecordId"
                name="staffRecordId"
                list="staff"
                label="Staff record (business role)"
                :hint="STAFF_RECORD_HINT"
                :disabled="!canAdminister || isSelf"
                :errors="staffRecordErrors"
              />
            </div>
            <dl class="facts">
              <div>
                <dt>E-mail address</dt>
                <dd>{{ user.email }}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{{ formatDateTime(user.createdAt) }}</dd>
              </div>
              <div>
                <dt>Last sign-in</dt>
                <dd>{{ formatDateTime(user.lastSignInAt) }}</dd>
              </div>
            </dl>
            <div v-if="canAdminister">
              <button
                type="submit"
                class="button button--primary"
                :disabled="busy !== null"
              >
                {{ busy === 'details' ? 'Saving' : 'Save details' }}
              </button>
            </div>
          </form>
        </section>

        <section
          :class="{ card: !embedded, 'user-panel__section': embedded }"
          aria-labelledby="roles-heading"
        >
          <component
            :is="sectionHeading"
            id="roles-heading"
          >
            Roles
          </component>
          <p
            v-if="isSelf"
            class="muted"
          >
            You cannot change your own roles or data scope.
          </p>
          <p
            v-else
            class="muted"
          >
            Roles and data scope are checked together: saving roles also sends the scope shown below.
          </p>
          <RoleSelector
            v-model="roles"
            :disabled="!canAdminister || isSelf"
            :errors="rolesError"
          />
          <div v-if="canAdminister && !isSelf">
            <button
              type="button"
              class="button button--primary"
              :disabled="busy !== null"
              @click="saveRoles"
            >
              {{ busy === 'roles' ? 'Saving' : 'Save roles' }}
            </button>
          </div>
        </section>

        <section
          :class="{ card: !embedded, 'user-panel__section': embedded }"
          aria-labelledby="scope-heading"
        >
          <component
            :is="sectionHeading"
            id="scope-heading"
          >
            Data scope
          </component>
          <ScopeEditor
            v-model:scopes="scopes"
            v-model:national="national"
            :allow-national="roles.includes('GeneralManager')"
            :errors="scopeErrors"
            :disabled="!canAdminister || isSelf"
          />
          <div v-if="canAdminister && !isSelf">
            <button
              type="button"
              class="button button--primary"
              :disabled="busy !== null"
              @click="saveScope"
            >
              {{ busy === 'scope' ? 'Saving' : 'Save scope' }}
            </button>
          </div>
        </section>

        <section
          :class="{ card: !embedded, 'user-panel__section': embedded }"
          aria-labelledby="invitation-heading"
        >
          <component
            :is="sectionHeading"
            id="invitation-heading"
          >
            Invitation
          </component>
          <p v-if="user.invitation !== null">
            <StatusPill :status="user.invitation.state" />
            The activation link {{ user.invitation.state === 'Expired' ? 'expired' : 'expires' }} on {{ formatDateTime(user.invitation.expiresAt) }}.
          </p>
          <p
            v-else-if="user.status === 'Invited'"
            class="muted"
          >
            There is no usable activation link. Resend the invitation to issue a new one.
          </p>
          <p
            v-else
            class="muted"
          >
            {{ user.status === 'Active' ? 'The user has activated their account.' : 'A deactivated user has no invitation. Reactivating issues a new one.' }}
          </p>
          <div
            v-if="canAdminister && user.status === 'Invited'"
            class="button-row"
          >
            <button
              type="button"
              class="button"
              :disabled="busy !== null"
              @click="resend"
            >
              {{ busy === 'invitation' ? 'Working' : 'Resend invitation' }}
            </button>
            <button
              v-if="user.invitation !== null"
              type="button"
              class="button"
              :disabled="busy !== null"
              @click="dialog = 'revoke'"
            >
              Revoke invitation
            </button>
          </div>
        </section>

        <div
          v-if="embedded"
          class="user-panel__foot"
        >
          <div
            v-if="canAdminister"
            class="button-row"
          >
            <button
              v-if="user.status === 'Inactive'"
              type="button"
              class="button button--primary"
              :disabled="busy !== null"
              @click="dialog = 'reactivate'"
            >
              Reactivate
            </button>
            <button
              v-else
              type="button"
              class="button"
              :disabled="busy !== null"
              @click="dialog = 'deactivate'"
            >
              Deactivate
            </button>
            <RouterLink
              class="button"
              :to="{ name: 'admin-user', params: { id: user.id } }"
            >
              Open full page
            </RouterLink>
          </div>
          <p class="muted user-panel__note">
            Only the System Administrator manages users. Role and scope changes take effect on the user's next request and are audited.
          </p>
        </div>
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog === 'deactivate' && user !== null"
    title="Deactivate this user?"
    :message="`${user.displayName} will no longer be able to sign in, and any open invitation is revoked. Their records stay attributed to them.`"
    confirm-label="Deactivate"
    require-reason
    reason-label="Reason for deactivating"
    :reason-max-length="DEACTIVATION_REASON_MAX_LENGTH"
    danger
    :busy="busy === 'status'"
    :error-message="dialogError"
    @confirm="confirmDeactivate"
    @cancel="closeDialog"
  />
  <ConfirmDialog
    v-if="dialog === 'reactivate' && user !== null"
    :title="`Reactivate ${user.displayName}?`"
    :message="reactivateMessage"
    confirm-label="Reactivate"
    :busy="busy === 'status'"
    :error-message="dialogError"
    @confirm="confirmReactivate"
    @cancel="closeDialog"
  />
  <ConfirmDialog
    v-if="dialog === 'revoke' && user !== null"
    title="Revoke the activation link?"
    :message="`The current link stops working. ${user.displayName} stays invited until you issue a new link.`"
    confirm-label="Revoke invitation"
    danger
    :busy="busy === 'invitation'"
    :error-message="dialogError"
    @confirm="confirmRevoke"
    @cancel="closeDialog"
  />
</template>

<style scoped>
.user-panel {
  display: grid;
  gap: 1rem;
}

.user-panel__head {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  justify-content: space-between;
}

.user-panel__tools {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.user-panel__name {
  margin: 0;
  font-size: 1.0625rem;
}

.user-panel__section {
  display: grid;
  gap: 0.75rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-default);
}

.user-panel__section h3 {
  margin: 0;
  font-size: 0.9375rem;
}

.user-panel__foot {
  display: grid;
  gap: 0.75rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border-default);
}

.user-panel__note {
  font-size: 0.75rem;
}

.muted {
  margin: 0;
  color: var(--text-secondary);
}

.facts {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
