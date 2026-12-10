<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import AppIcon from '../../../components/AppIcon.vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import PageHeader from '../../../components/PageHeader.vue'
import ViewState from '../../../components/ViewState.vue'
import WideTableContainer from '../../../components/WideTableContainer.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import { useSessionStore } from '../../../stores/session'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import { fieldId } from '../../../components/fieldId'
import ActionNotice from './ActionNotice.vue'
import CaseAssignmentRulesSection from './CaseAssignmentRulesSection.vue'
import ChangeHistory from './ChangeHistory.vue'
import { humanise, useAction, type ActionRunner } from './common'
import { HISTORY_PATHS, REASON_MAX_LENGTH, type ConfigurationChange } from './history'
import {
  buildMatrix,
  cellKey,
  isLocked,
  changeOf,
  loadCardinality,
  loadMatrix,
  roleLabel,
  saveCardinality,
  saveMatrix,
  type CardinalityRule,
} from './rolePermissions'

/**
 * The Role Permission Matrix (E01 section 8, E02-AC04): roles across, permission codes down, grouped
 * by area. Switching a cell only marks it pending; one save sends every pending change, all or none,
 * with the version read with the matrix and the reason the user gives (BA ruling 2 November 2026), and
 * the matrix's change history lists every change with its reason. Role cardinality (E02-C07) is
 * maintained below, under admin.roles (BA ruling 3 November 2026, IFALink-kau), its save asking for the reason in the same way, with
 * its own change history (IFALink-k7b); and below it the case assignment rules (28 November 2026), under admin.roles too.
 */
const session = useSessionStore()
const canViewAudit = computed(() => session.hasAnyPermission('audit.view'))
// The matrix is maintained under admin.permissions and the role cardinality under admin.roles (BA ruling 3 November 2026,
// IFALink-kau): each section is shown, and loaded, only for the holder of its permission.
const canMatrix = computed(() => session.hasAnyPermission('admin.permissions'))
const canRoles = computed(() => session.hasAnyPermission('admin.roles'))

const matrixQuery = useApiQuery(async (signal) => (canMatrix.value ? (await loadMatrix(signal)).items : []), { isEmpty: (items) => items.length === 0 })
const model = computed(() => buildMatrix(matrixQuery.data.value ?? []))

/** Cells switched away from the stored value, by key. */
const pending = ref(new Map<string, boolean>())
const matrixAction = useAction(() => 'role permission matrix')
const confirming = ref(false)

watch(matrixQuery.data, () => {
  pending.value = new Map()
})

function granted(role: string, code: string): boolean {
  const key = cellKey(role, code)
  return pending.value.get(key) ?? model.value.cells.get(key)?.granted ?? false
}

/** The id of a locked cell's reason, which its checkbox is described by. */
function lockedId(role: string, code: string): string {
  return `locked-${role}-${code.replaceAll('.', '-')}`
}

function toggle(role: string, code: string, event: Event): void {
  const cell = model.value.cells.get(cellKey(role, code))
  if (cell === undefined || !(event.target instanceof HTMLInputElement)) {
    return
  }
  if (isLocked(cell)) {
    event.target.checked = cell.granted
    return
  }
  const next = new Map(pending.value)
  if (event.target.checked === cell.granted) {
    next.delete(cellKey(role, code))
  } else {
    next.set(cellKey(role, code), event.target.checked)
  }
  pending.value = next
}

const pendingCount = computed(() => pending.value.size)
const pendingNoun = computed(() => (pendingCount.value === 1 ? 'change' : 'changes'))
/** Each pending cell as the banner says it (frame 30): the role, the permission, and on or off. */
const pendingLines = computed(() =>
  [...pending.value.entries()].flatMap(([key, value]) => {
    const cell = model.value.cells.get(key)
    return cell === undefined ? [] : [{ key, text: `${roleLabel(cell.systemRole)}: ${cell.permissionCode} switched ${value ? 'on' : 'off'}.` }]
  }),
)
const pendingRoles = computed(() => [...new Set([...pending.value.keys()].map((key) => key.split('|')[0] ?? ''))].map(roleLabel))

/** The permission search (frame 30): narrows the rows to the codes that contain the text. */
const permissionSearch = ref('')
const shownAreas = computed(() => {
  const needle = permissionSearch.value.trim().toLowerCase()
  return needle === ''
    ? model.value.areas
    : model.value.areas.map((group) => ({ ...group, codes: group.codes.filter((code) => code.toLowerCase().includes(needle)) })).filter((group) => group.codes.length > 0)
})

/** A role's short form for the column header, from its words (System Administrator: SA); the legend spells each out. */
function roleShort(role: string): string {
  return roleLabel(role)
    .split(' ')
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
}

function rowChanged(code: string): boolean {
  return model.value.roles.some((role) => pending.value.has(cellKey(role, code)))
}

const pendingList = computed(() =>
  [...pending.value.entries()].flatMap(([key, value]) => {
    const cell = model.value.cells.get(key)
    return cell === undefined ? [] : [{ key, text: `${value ? 'Grant' : 'Withdraw'} ${cell.permissionCode} ${value ? 'to' : 'from'} ${roleLabel(cell.systemRole)}` }]
  }),
)

async function saveMatrixChanges(reason: string | undefined): Promise<void> {
  const changes = [...pending.value.entries()].flatMap(([key, value]) => {
    const cell = model.value.cells.get(key)
    return cell === undefined ? [] : [changeOf(cell, value)]
  })
  const result = await matrixAction.run(() => saveMatrix(changes, reason ?? ''), 'The role permissions were saved. They apply to the next request each user makes.')
  // A refusal the user can correct in the dialog (one that names fields, such as the reason) keeps it open, with the refusal
  // in it and the reason as typed; any other outcome closes it and shows on the page.
  if (result === undefined && matrixAction.notice.value?.fieldErrors !== undefined) {
    return
  }
  confirming.value = false
  if (result !== undefined) {
    matrixQuery.data.value = result.value.items
  }
}

/** Why the last save was refused, for the dialog that asked for it: each field's message, or the refusal itself. */
function dialogError(action: ActionRunner): string | undefined {
  const notice = action.notice.value
  if (notice === null || notice.tone !== 'danger') {
    return undefined
  }
  const messages = Object.values(notice.fieldErrors ?? {}).flat()
  return messages.length > 0 ? messages.join(' ') : notice.text
}

/** A cell of the history named as the matrix shows it: the permission and the role. */
function cellLabel(change: ConfigurationChange): string | undefined {
  const cell = (matrixQuery.data.value ?? []).find((item) => item.id === change.entityId)
  return cell === undefined ? undefined : `${cell.permissionCode} for ${roleLabel(cell.systemRole)}`
}

async function reloadMatrix(): Promise<void> {
  matrixAction.reset()
  await matrixQuery.reload()
}

// Role cardinality.
const cardinalityQuery = useApiQuery(async (signal) => (canRoles.value ? (await loadCardinality(signal)).items : []), { isEmpty: (items) => items.length === 0 })
const drafts = ref<CardinalityRule[]>([])
const cardinalityAction = useAction(() => 'role cardinality rule')
const confirmingRules = ref(false)

watch(
  cardinalityQuery.data,
  (rules) => {
    drafts.value = (rules ?? []).map((rule) => ({ ...rule }))
  },
  { immediate: true },
)

const changedRules = computed(() =>
  drafts.value.filter((draft) => {
    const stored = cardinalityQuery.data.value?.find((rule) => rule.id === draft.id)
    return stored !== undefined && (stored.allowed !== draft.allowed || stored.minimum !== draft.minimum || stored.maximum !== draft.maximum)
  }),
)

// A switched cell or an edited cardinality rule is unsaved, but only to the holder of the permission that maintains it.
useUnsavedChanges(() => (canMatrix.value && pendingCount.value > 0) || (canRoles.value && changedRules.value.length > 0))

/**
 * A minimum or maximum the browser cannot take as a whole number of users is marked on its field and held back: it is
 * never sent as 0. A maximum left empty means no maximum.
 */
const numberProblems = ref<Record<string, string[]>>({})
const WHOLE_NUMBER = /^\d+$/

function ruleField(rule: CardinalityRule, bound: 'minimum' | 'maximum'): string {
  return `cardinality.${rule.id}.${bound}`
}

function setBound(rule: CardinalityRule, bound: 'minimum' | 'maximum', event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) {
    return
  }
  const text = event.target.value.trim()
  const key = ruleField(rule, bound)
  const others = Object.fromEntries(Object.entries(numberProblems.value).filter(([name]) => name !== key))
  const label = `${bound === 'minimum' ? 'Minimum' : 'Maximum'} for ${roleLabel(rule.systemRole)} in ${humanise(rule.scopeType)}`
  if (bound === 'maximum' && text === '') {
    rule.maximum = null
    numberProblems.value = others
  } else if (WHOLE_NUMBER.test(text)) {
    rule[bound] = Number(text)
    numberProblems.value = others
  } else {
    numberProblems.value = { ...others, [key]: [`${label}: enter a whole number, 0 or more${bound === 'maximum' ? ', or leave it empty for no maximum' : ''}.`] }
  }
}

const rulesSummary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const showRulesProblems = ref(false)

/** Opens the save, or, while a minimum or maximum is not a whole number, lists what to correct and takes focus there. */
async function openRulesSave(): Promise<void> {
  if (Object.keys(numberProblems.value).length > 0) {
    showRulesProblems.value = true
    await nextTick()
    await rulesSummary.value?.focus()
    return
  }
  showRulesProblems.value = false
  confirmingRules.value = true
}

async function saveRules(reason: string | undefined): Promise<void> {
  const result = await cardinalityAction.run(() => saveCardinality(changedRules.value, reason ?? ''), 'The role cardinality rules were saved. They apply to the next assignment of each user.')
  // As for the matrix: a refusal naming fields keeps the dialog open; any other outcome closes it.
  if (result === undefined && cardinalityAction.notice.value?.fieldErrors !== undefined) {
    return
  }
  confirmingRules.value = false
  if (result !== undefined) {
    cardinalityQuery.data.value = result.value.items
  }
}

/** A rule of the history named as the table shows it: the role and the scope type. */
function ruleLabel(change: ConfigurationChange): string | undefined {
  const rule = (cardinalityQuery.data.value ?? []).find((item) => item.id === change.entityId)
  return rule === undefined ? undefined : `${roleLabel(rule.systemRole)} in ${humanise(rule.scopeType)}`
}

async function reloadRules(): Promise<void> {
  cardinalityAction.reset()
  await cardinalityQuery.reload()
}
</script>

<template>
  <PageHeader
    title="Role permissions"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Role permissions' }]"
  >
    <template
      v-if="canMatrix"
      #actions
    >
      <div class="permission-search">
        <AppIcon
          name="search"
          :size="18"
        />
        <label
          for="permission-search"
          class="sr-only"
        >Search permissions</label>
        <input
          id="permission-search"
          v-model="permissionSearch"
          class="permission-search__input"
          type="search"
          placeholder="Search permissions"
          autocomplete="off"
        >
      </div>
      <button
        type="button"
        class="button button--primary"
        :disabled="pendingCount === 0 || matrixAction.busy.value"
        @click="confirming = true"
      >
        {{ pendingCount === 0 ? 'Save changes' : `Save ${pendingCount} ${pendingNoun}` }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <section
      v-if="canMatrix"
      class="stack"
      aria-labelledby="matrix-heading"
    >
      <h2 id="matrix-heading">
        Permission matrix
      </h2>
      <p class="hint">
        A grant applies to every user who holds the role. You can grant only permissions you hold yourself, and the System Administrator keeps system access, the administration permissions and the notification preferences permission, which no other role may hold. Locked cells cannot be changed.
        Saving asks for the reason for the changes; the change history below lists every change with its reason.
        <template v-if="canViewAudit">
          The <RouterLink to="/admin/audit?entityType=RolePermissionEntry">
            audit viewer
          </RouterLink> also lists them with every other audit event.
        </template>
      </p>
      <ActionNotice
        :notice="confirming ? null : matrixAction.notice.value"
        @dismiss="matrixAction.reset"
        @reload="reloadMatrix"
      />
      <ViewState
        :state="matrixQuery.state.value"
        :error-message="matrixQuery.error.value?.title"
        :correlation-id="matrixQuery.error.value?.correlationId ?? undefined"
        empty-message="This tenant has no role permissions yet."
        @retry="matrixQuery.reload"
      >
        <p
          role="status"
          class="sr-only matrix-status"
        >
          {{ pendingCount === 0 ? 'No unsaved changes.' : `${pendingCount} unsaved ${pendingNoun}.` }}
        </p>
        <div
          v-if="pendingCount > 0"
          class="unsaved"
        >
          <p class="unsaved__count">
            <span aria-hidden="true">●</span> {{ pendingCount }} unsaved {{ pendingNoun }}
          </p>
          <div class="unsaved__text">
            <p
              v-for="line in pendingLines"
              :key="line.key"
            >
              {{ line.text }}
            </p>
            <p>Saving changes what every {{ pendingRoles.join(', ') }} can do from their next request.</p>
          </div>
          <button
            type="button"
            class="button"
            :disabled="matrixAction.busy.value"
            @click="pending = new Map()"
          >
            Discard changes
          </button>
        </div>
        <WideTableContainer label="Role permission matrix">
          <table class="matrix">
            <caption class="sr-only">
              Role permission matrix: a checkbox for each permission and role
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  Permission
                </th>
                <th
                  v-for="role in model.roles"
                  :key="role"
                  scope="col"
                  class="matrix__role"
                >
                  <abbr
                    :title="roleLabel(role)"
                    aria-hidden="true"
                  >{{ roleShort(role) }}</abbr>
                  <span class="sr-only">{{ roleLabel(role) }}</span>
                </th>
              </tr>
            </thead>
            <tbody
              v-for="group in shownAreas"
              :key="group.area"
            >
              <tr class="matrix__area">
                <th
                  :colspan="model.roles.length + 1"
                  scope="colgroup"
                >
                  {{ group.label }}
                </th>
              </tr>
              <tr
                v-for="code in group.codes"
                :key="code"
                :class="{ 'matrix__row--changed': rowChanged(code) }"
              >
                <th scope="row">
                  {{ code }}
                </th>
                <td
                  v-for="role in model.roles"
                  :key="role"
                  class="matrix__cell"
                >
                  <template v-if="model.cells.get(cellKey(role, code)) !== undefined">
                    <input
                      type="checkbox"
                      :checked="granted(role, code)"
                      :disabled="matrixAction.busy.value || isLocked(model.cells.get(cellKey(role, code)))"
                      :aria-label="`${code} for ${roleLabel(role)}`"
                      :aria-describedby="isLocked(model.cells.get(cellKey(role, code))) ? lockedId(role, code) : undefined"
                      @change="toggle(role, code, $event)"
                    >
                    <span
                      v-if="isLocked(model.cells.get(cellKey(role, code)))"
                      :id="lockedId(role, code)"
                      class="matrix__locked"
                      :title="model.cells.get(cellKey(role, code))?.lockedReason ?? undefined"
                    >Locked<span class="sr-only">: {{ model.cells.get(cellKey(role, code))?.lockedReason }}</span></span>
                    <span
                      v-if="pending.has(cellKey(role, code))"
                      class="matrix__changed"
                    >Changed<span class="sr-only"> from {{ pending.get(cellKey(role, code)) === true ? 'not granted to granted' : 'granted to not granted' }}</span></span>
                    <span
                      v-if="model.cells.get(cellKey(role, code))?.qualifier"
                      class="matrix__qualifier"
                    >{{ humanise(model.cells.get(cellKey(role, code))?.qualifier ?? '') }} only</span>
                  </template>
                  <span
                    v-else
                    aria-label="Not applicable"
                  >–</span>
                </td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <p
          v-if="shownAreas.length === 0"
          class="hint"
        >
          No permission contains "{{ permissionSearch.trim() }}".
        </p>
        <p class="legend">
          <template
            v-for="(role, index) in model.roles"
            :key="role"
          >
            <template v-if="index > 0">
              ·
            </template>
            {{ roleShort(role) }} {{ roleLabel(role) }}
          </template>
        </p>
      </ViewState>
    </section>

    <ChangeHistory
      v-if="canMatrix"
      :path="HISTORY_PATHS.rolePermissions"
      subject="the role permission matrix"
      heading="Permission matrix change history"
      :record-label="cellLabel"
    />

    <section
      v-if="canRoles"
      class="stack"
      aria-labelledby="cardinality-heading"
    >
      <h2 id="cardinality-heading">
        Role cardinality
      </h2>
      <p class="hint">
        Whether a role may be assigned within a scope type, and how many users must or may hold it. A change applies to the next assignment; existing assignments are not re-checked until a user's roles or scopes change.
        Saving asks for the reason for the changes.
      </p>
      <ActionNotice
        :notice="confirmingRules ? null : cardinalityAction.notice.value"
        @dismiss="cardinalityAction.reset"
        @reload="reloadRules"
      />
      <FormErrorSummary
        v-if="showRulesProblems"
        ref="rulesSummary"
        :errors="numberProblems"
        @dismiss="showRulesProblems = false"
      />
      <ViewState
        :state="cardinalityQuery.state.value"
        :error-message="cardinalityQuery.error.value?.title"
        :correlation-id="cardinalityQuery.error.value?.correlationId ?? undefined"
        empty-message="This tenant has no role cardinality rules yet."
        @retry="cardinalityQuery.reload"
      >
        <WideTableContainer label="Role cardinality rules">
          <table>
            <caption class="sr-only">
              Role cardinality rules
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  Role
                </th>
                <th scope="col">
                  Scope type
                </th>
                <th scope="col">
                  Allowed
                </th>
                <th scope="col">
                  Minimum
                </th>
                <th scope="col">
                  Maximum
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="rule in drafts"
                :key="rule.id"
              >
                <th scope="row">
                  {{ roleLabel(rule.systemRole) }}
                </th>
                <td>{{ humanise(rule.scopeType) }}</td>
                <td>
                  <input
                    v-model="rule.allowed"
                    type="checkbox"
                    :aria-label="`${roleLabel(rule.systemRole)} allowed for ${humanise(rule.scopeType)}`"
                  >
                </td>
                <td>
                  <input
                    :id="fieldId(ruleField(rule, 'minimum'))"
                    class="form-control rule-number"
                    type="number"
                    min="0"
                    :value="rule.minimum"
                    :aria-label="`Minimum for ${roleLabel(rule.systemRole)} in ${humanise(rule.scopeType)}`"
                    :aria-invalid="numberProblems[ruleField(rule, 'minimum')] === undefined ? undefined : 'true'"
                    @input="setBound(rule, 'minimum', $event)"
                  >
                </td>
                <td>
                  <input
                    :id="fieldId(ruleField(rule, 'maximum'))"
                    class="form-control rule-number"
                    type="number"
                    min="0"
                    :value="rule.maximum ?? ''"
                    placeholder="No maximum"
                    :aria-label="`Maximum for ${roleLabel(rule.systemRole)} in ${humanise(rule.scopeType)}`"
                    :aria-invalid="numberProblems[ruleField(rule, 'maximum')] === undefined ? undefined : 'true'"
                    @input="setBound(rule, 'maximum', $event)"
                  >
                </td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <div class="button-row">
          <button
            type="button"
            class="button button--primary"
            :disabled="changedRules.length === 0 || cardinalityAction.busy.value"
            @click="openRulesSave"
          >
            {{ cardinalityAction.busy.value ? 'Saving' : 'Save rules' }}
          </button>
        </div>
      </ViewState>
    </section>

    <ChangeHistory
      v-if="canRoles"
      :path="HISTORY_PATHS.roleCardinality"
      subject="the role cardinality"
      heading="Role cardinality change history"
      :record-label="ruleLabel"
    />

    <CaseAssignmentRulesSection v-if="canRoles" />
  </div>

  <ConfirmDialog
    v-if="confirming"
    title="Save the permission changes?"
    :message="`${pendingCount} ${pendingCount === 1 ? 'cell changes' : 'cells change'}, all or none: ${pendingList.map((item) => item.text).join('; ')}.`"
    confirm-label="Save changes"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="matrixAction.busy.value"
    :error-message="dialogError(matrixAction)"
    @confirm="saveMatrixChanges"
    @cancel="confirming = false"
  />

  <ConfirmDialog
    v-if="confirmingRules"
    title="Save the role cardinality changes?"
    :message="`${changedRules.length} ${changedRules.length === 1 ? 'rule changes' : 'rules change'}, all or none. They apply to the next assignment of each user.`"
    confirm-label="Save rules"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="cardinalityAction.busy.value"
    :error-message="dialogError(cardinalityAction)"
    @confirm="saveRules"
    @cancel="confirmingRules = false"
  />
</template>

<style scoped>
h2 {
  margin: 0;
  font-size: 1.125rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}

.permission-search {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  padding: 0 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  color: var(--text-secondary);
}

.permission-search__input {
  width: 13rem;
  padding: 0.5rem 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
}

.unsaved {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.5rem;
  align-items: center;
  margin-bottom: 0.75rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  background: var(--status-warning-soft);
}

.unsaved p {
  margin: 0;
}

.unsaved__count {
  color: var(--status-warning);
  font-size: 0.875rem;
  font-weight: 600;
}

.unsaved__text {
  flex: 1 1 20rem;
  color: var(--text-primary);
  font-size: 0.875rem;
}

.matrix__row--changed {
  background: var(--status-warning-soft);
}

.matrix__role abbr {
  text-decoration: none;
}

.legend {
  margin: 0.75rem 0 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

th,
td {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: middle;
}

thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.matrix__role,
.matrix__cell {
  text-align: center;
}

.matrix__area th {
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-size: 0.75rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.matrix tbody th[scope='row'] {
  font-weight: 400;
}

.matrix__changed {
  display: block;
  color: var(--status-warning);
  font-size: 0.75rem;
  font-weight: 600;
}

.matrix__locked {
  display: block;
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.matrix__qualifier {
  display: block;
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.rule-number {
  width: 8rem;
}
</style>
