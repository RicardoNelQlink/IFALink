<script setup lang="ts">
import CheckboxInput from '../../components/CheckboxInput.vue'
import LookupMultiSelect from '../../components/LookupMultiSelect.vue'
import type { ScopeAssignment } from './usersApi'

/**
 * The user's data scope: the branches, regions, brokerages and product providers they may see
 * (02-roles-and-permissions section 4), chosen by name from the master data lists, and the
 * National flag of a General Manager.
 */
interface ScopeKind {
  type: string
  list: string
  label: string
}

const KINDS: readonly ScopeKind[] = [
  { type: 'Branch', list: 'branches', label: 'Branches' },
  { type: 'Region', list: 'regions', label: 'Regions' },
  { type: 'Brokerage', list: 'brokerages', label: 'Brokerages' },
  { type: 'Provider', list: 'providers', label: 'Product providers' },
]

withDefaults(
  defineProps<{
    /** Shows the National flag: only a General Manager can hold it. */
    allowNational?: boolean
    /** Messages for the scope as a whole (`scopes`, `scopes[0].scopeType`) and the flag (`isNational`). */
    errors?: Readonly<Record<string, string[]>>
    disabled?: boolean
  }>(),
  { allowNational: false, errors: () => ({}), disabled: false },
)

const scopes = defineModel<ScopeAssignment[]>('scopes', { required: true })
const national = defineModel<boolean>('national', { required: true })

function idsOf(type: string): string[] {
  return scopes.value.filter((scope) => scope.scopeType === type).map((scope) => scope.scopeTargetId)
}

function setIds(type: string, ids: string[]): void {
  scopes.value = [
    ...scopes.value.filter((scope) => scope.scopeType !== type),
    ...ids.map((scopeTargetId) => ({ scopeType: type, scopeTargetId })),
  ]
}

function scopeMessages(errors: Readonly<Record<string, string[]>>): string[] {
  return Object.entries(errors)
    .filter(([field]) => field.startsWith('scopes'))
    .flatMap(([, messages]) => messages)
}
</script>

<template>
  <fieldset class="scope-editor">
    <legend>Data scope</legend>
    <p class="scope-editor__hint">
      The branches, regions, brokerages or product providers this user may see. Search by name; the system checks
      the choices against the role cardinality rules for the user's roles.
    </p>
    <CheckboxInput
      v-if="allowNational"
      v-model="national"
      label="National"
      hint="Full visibility for reports and dashboards. Only a System Administrator can set this."
      :errors="errors['isNational'] ?? []"
      :disabled="disabled"
    />
    <LookupMultiSelect
      v-for="kind in KINDS"
      :key="kind.type"
      :list="kind.list"
      :label="kind.label"
      :disabled="disabled"
      :model-value="idsOf(kind.type)"
      @update:model-value="setIds(kind.type, $event)"
    />
    <p
      v-if="scopeMessages(errors).length > 0"
      class="scope-editor__error"
    >
      <span class="sr-only">Error: </span>{{ scopeMessages(errors).join(' ') }}
    </p>
  </fieldset>
</template>

<style scoped>
.scope-editor {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.scope-editor legend {
  padding: 0;
  font-weight: 600;
}

.scope-editor__hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.scope-editor__error {
  margin: 0;
  color: var(--status-danger);
  font-size: 0.875rem;
}
</style>
