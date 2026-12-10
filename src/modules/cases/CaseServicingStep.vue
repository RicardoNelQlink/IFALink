<script setup lang="ts">
import LookupSelect from '../../components/LookupSelect.vue'
import type { CaseDraft } from './caseCreateApi'

/**
 * The servicing type of a Servicing case (E07-R04): one of the 15 values of the servicing type list (E02 section 8.2),
 * read from the picker list. The tasks and the case SLA the type brings are shown on the tasks step.
 */
const props = defineProps<{ errors?: Readonly<Record<string, readonly string[]>> }>()

const draft = defineModel<CaseDraft>({ required: true })

function setType(value: string): void {
  draft.value = { ...draft.value, servicingTypeId: value }
}
</script>

<template>
  <div class="stack">
    <p class="servicing-step__intro">
      Choose the kind of service request. The next step shows the tasks and the case SLA that apply.
    </p>
    <LookupSelect
      :model-value="draft.servicingTypeId"
      list="servicing-types"
      label="Servicing type (required)"
      name="servicingTypeId"
      :errors="props.errors?.['servicingTypeId'] ?? []"
      @update:model-value="setType"
    />
  </div>
</template>

<style scoped>
.servicing-step__intro {
  margin: 0;
  color: var(--text-secondary);
}
</style>
