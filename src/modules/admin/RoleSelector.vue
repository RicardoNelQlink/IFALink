<script setup lang="ts">
import { computed } from 'vue'
import CheckboxInput from '../../components/CheckboxInput.vue'
import { ROLES } from './roles'

/**
 * The system roles as a checkbox group, each with how its data scope is set. The API checks
 * the combination and the scope against the organisation's role cardinality rules.
 */
withDefaults(
  defineProps<{
    errors?: readonly string[]
    disabled?: boolean
  }>(),
  { errors: () => [], disabled: false },
)

const model = defineModel<string[]>({ required: true })

const selected = computed(() => new Set(model.value))

function toggle(role: string, checked: boolean): void {
  const next = new Set(model.value)
  if (checked) {
    next.add(role)
  } else {
    next.delete(role)
  }
  model.value = ROLES.map((item) => item.value).filter((value) => next.has(value))
}
</script>

<template>
  <fieldset class="role-selector">
    <legend>Roles</legend>
    <p class="role-selector__hint">
      A user holds one or more of the seven system roles. Each role limits the data scope it takes: the
      scope you set must meet the organisation's role cardinality rules, and the system explains any rule it is not meeting.
    </p>
    <CheckboxInput
      v-for="role in ROLES"
      :key="role.value"
      :label="role.label"
      :hint="role.scopeNote"
      :disabled="disabled"
      :model-value="selected.has(role.value)"
      @update:model-value="toggle(role.value, $event)"
    />
    <p
      v-if="errors.length > 0"
      class="role-selector__error"
    >
      <span class="sr-only">Error: </span>{{ errors.join(' ') }}
    </p>
  </fieldset>
</template>

<style scoped>
.role-selector {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.role-selector legend {
  padding: 0;
  font-weight: 600;
}

.role-selector__hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.role-selector__error {
  margin: 0;
  color: var(--status-danger);
  font-size: 0.875rem;
}
</style>
