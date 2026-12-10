<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import ViewState from '../../../components/ViewState.vue'
import WideTableContainer from '../../../components/WideTableContainer.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import { useAction, type ActionRunner } from './common'
import { HISTORY_PATHS, REASON_MAX_LENGTH, type ConfigurationChange } from './history'
import { loadCaseAssignmentRules, roleLabel, saveCaseAssignmentRules, type CaseAssignmentRule } from './rolePermissions'

/**
 * The case assignment rules (project owner, 28 November 2026; BRS v1.7 FR04.9), on the Role permissions screen below role
 * cardinality and maintained like it under `admin.roles`: for each assigning role, the roles its holders may assign a case to
 * when they choose the assignee (at creation, with `case.assign`) and on reassignment (with `case.reassign`). The assignee
 * also needs `case.hold` and a scope that admits the case; a Membership case goes to a holder of `membership.review` and is not
 * governed by these rules. Ticking a box only marks the rule changed; one save sends every changed rule, all or none, with the
 * reason the user gives, and the change history lists every change. The API checks it again (a System Administrator only).
 */
const query = useApiQuery(async (signal) => (await loadCaseAssignmentRules(signal)).items, { isEmpty: (items) => items.length === 0 })
const drafts = ref<CaseAssignmentRule[]>([])
const action = useAction(() => 'case assignment rule')
const confirming = ref(false)

watch(
  query.data,
  (rules) => {
    drafts.value = (rules ?? []).map((rule) => ({ ...rule, assignableRoles: [...rule.assignableRoles] }))
  },
  { immediate: true },
)

/** The roles a rule may name, in the order the API gives the assigning roles (landing precedence). */
const roles = computed(() => (query.data.value ?? []).map((rule) => rule.assigningRole))

function sameRoles(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((role) => right.includes(role))
}

const changed = computed(() =>
  drafts.value.filter((draft) => {
    const stored = query.data.value?.find((rule) => rule.id === draft.id)
    return stored !== undefined && !sameRoles(stored.assignableRoles, draft.assignableRoles)
  }),
)

useUnsavedChanges(() => changed.value.length > 0)

function assigns(rule: CaseAssignmentRule, role: string): boolean {
  return rule.assignableRoles.includes(role)
}

/** Ticks or clears one target role of a rule, keeping the roles in the order the screen shows them. */
function toggle(rule: CaseAssignmentRule, role: string, event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) {
    return
  }
  const wanted = new Set(rule.assignableRoles)
  if (event.target.checked) {
    wanted.add(role)
  } else {
    wanted.delete(role)
  }
  rule.assignableRoles = roles.value.filter((candidate) => wanted.has(candidate))
}

async function save(reason: string | undefined): Promise<void> {
  const result = await action.run(() => saveCaseAssignmentRules(changed.value, reason ?? ''), 'The case assignment rules were saved. They apply to the next assignment; cases already assigned are not moved.')
  // As for the matrix: a refusal naming fields keeps the dialog open; any other outcome closes it.
  if (result === undefined && action.notice.value?.fieldErrors !== undefined) {
    return
  }
  confirming.value = false
  if (result !== undefined) {
    query.data.value = result.value.items
  }
}

/** Why the last save was refused, for the dialog that asked for it: each field's message, or the refusal itself. */
function dialogError(runner: ActionRunner): string | undefined {
  const notice = runner.notice.value
  if (notice === null || notice.tone !== 'danger') {
    return undefined
  }
  const messages = Object.values(notice.fieldErrors ?? {}).flat()
  return messages.length > 0 ? messages.join(' ') : notice.text
}

/** A rule of the history named by its assigning role. */
function ruleLabel(change: ConfigurationChange): string | undefined {
  const rule = (query.data.value ?? []).find((item) => item.id === change.entityId)
  return rule === undefined ? undefined : roleLabel(rule.assigningRole)
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="assignment-rules-heading"
  >
    <h2 id="assignment-rules-heading">
      Case assignment
    </h2>
    <p class="hint">
      Whom a holder of each role may assign a case to, at creation (with Assign case) and on reassignment (with Reassign case). The person assigned also needs Be assigned cases and a scope that admits the case. A Membership case goes to a holder of Review membership applications instead.
      A change applies to the next assignment; cases already assigned are not moved. Saving asks for the reason for the changes.
    </p>
    <ActionNotice
      :notice="confirming ? null : action.notice.value"
      @dismiss="action.reset"
      @reload="reload"
    />
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This tenant has no case assignment rules yet."
      @retry="query.reload"
    >
      <WideTableContainer label="Case assignment rules">
        <table>
          <caption class="sr-only">
            Case assignment rules: the roles each role may assign a case to
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Assigning role
              </th>
              <th
                v-for="role in roles"
                :key="role"
                scope="col"
                class="rule__target"
              >
                {{ roleLabel(role) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="rule in drafts"
              :key="rule.id"
              :class="{ 'rule__row--changed': changed.includes(rule) }"
            >
              <th scope="row">
                {{ roleLabel(rule.assigningRole) }}
              </th>
              <td
                v-for="role in roles"
                :key="role"
                class="rule__target"
              >
                <input
                  type="checkbox"
                  :checked="assigns(rule, role)"
                  :aria-label="`${roleLabel(rule.assigningRole)} may assign to ${roleLabel(role)}`"
                  @change="toggle(rule, role, $event)"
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
          :disabled="changed.length === 0 || action.busy.value"
          @click="confirming = true"
        >
          {{ action.busy.value ? 'Saving' : 'Save assignment rules' }}
        </button>
      </div>
    </ViewState>
  </section>

  <ChangeHistory
    :path="HISTORY_PATHS.caseAssignmentRules"
    subject="the case assignment rules"
    heading="Case assignment change history"
    :record-label="ruleLabel"
  />

  <ConfirmDialog
    v-if="confirming"
    title="Save the case assignment changes?"
    :message="`${changed.length} ${changed.length === 1 ? 'rule changes' : 'rules change'}, all or none. They apply to the next assignment; cases already assigned are not moved.`"
    confirm-label="Save assignment rules"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="dialogError(action)"
    @confirm="save"
    @cancel="confirming = false"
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

tbody th[scope='row'] {
  font-weight: 400;
}

.rule__target {
  text-align: center;
}

.rule__row--changed {
  background: var(--status-warning-soft);
}
</style>
