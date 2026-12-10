<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import FormField from '../../components/FormField.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import AssigneePicker from './AssigneePicker.vue'
import InitiatorPicker from './InitiatorPicker.vue'
import { TITLE_MAX_LENGTH, type CaseDraft } from './caseCreateApi'
import { PRIORITY_OPTIONS } from './caseDetailApi'
import { fetchCreationCandidates, type AssigneeCandidatePage, type AssigneeTarget } from './casesApi'

/**
 * The Confirm step of the case creation wizard (E04-R05, E04-R06, E04-R11, FR04.9; frame 11c as redrawn for client rulings 4
 * and 4b of 25 November 2026): who holds the case, who initiated it, the title (defaulted from the case type, client or broker
 * and provider, and editable) and an optional description (the case's "description/instructions", ABR02). A case is never
 * created unassigned. The API decides who chooses: for a creator who chooses the assignee (a holder of `case.assign` in the
 * tenant's matrix, by default the Operational Manager and the System Administrator) the assignee is a person chosen from those
 * the API says the case may be assigned to (the tenant's case assignment rules), judged against the policy or broker linked
 * on the first step; no case goes to a queue (BRS v1.7, Q LINK 28 November 2026). Any other creator is assigned the case
 * themselves: the creation picker answers with only them (`assignsCaller`), and their own name is shown, not editable. The API
 * enforces both again.
 */
const props = defineProps<{
  errors?: Readonly<Record<string, readonly string[]>>
  debounceMs?: number
}>()

const draft = defineModel<CaseDraft>({ required: true })

/**
 * The assignee the API gives the case (the creator, or nobody when they may not hold it), for the wizard to set on its own
 * draft: a write of the whole draft from here, after the candidates load, could overwrite the initiator the initiator picker
 * set meanwhile.
 */
const emit = defineEmits<{ assigned: [assignee: AssigneeTarget | null] }>()

function load(query: { search: string; cursor: string | null }, signal: AbortSignal): Promise<AssigneeCandidatePage> {
  const current = draft.value
  return fetchCreationCandidates(
    {
      caseType: current.caseType,
      ...(current.policy !== null && !current.withoutPolicy && current.caseType !== 'NewBusiness' ? { policyId: current.policy.id } : {}),
      ...(current.brokerId !== '' ? { brokerId: current.brokerId } : {}),
      ...(current.caseType === 'NewBusiness' || (current.caseType === 'Quotes' && current.withoutPolicy) ? { productProviderId: current.productProviderId } : {}),
      ...(current.caseType === 'NewBusiness' && current.productId !== '' ? { productId: current.productId } : {}),
      search: query.search,
      cursor: query.cursor,
    },
    signal,
  )
}

/**
 * Who chooses the assignee, as the API answers: `choose` for a creator who picks the person, `self` once the case is assigned
 * to the creator, `refused` when the creator may not hold it (their scope does not admit it), and `loading` or `failed` while
 * that is being found out.
 */
type Assignment = 'loading' | 'choose' | 'self' | 'refused' | 'failed'
const assignment = ref<Assignment>('loading')
/** The creator's own name, once the case is assigned to them. */
const selfName = ref('')
let controller: AbortController | null = null

async function findAssignment(): Promise<void> {
  controller?.abort()
  controller = new AbortController()
  assignment.value = 'loading'
  try {
    const page = await load({ search: '', cursor: null }, controller.signal)
    if (page.assignsCaller !== true) {
      assignment.value = 'choose'
      return
    }
    const me = page.items[0]
    if (me === undefined) {
      emit('assigned', null)
      assignment.value = 'refused'
      return
    }
    selfName.value = me.displayName
    emit('assigned', { id: me.userId, name: me.displayName })
    assignment.value = 'self'
  } catch {
    if (!controller.signal.aborted) {
      assignment.value = 'failed'
    }
  }
}

onMounted(() => {
  void findAssignment()
})

onBeforeUnmount(() => {
  controller?.abort()
})

function messages(...fields: string[]): readonly string[] {
  return fields.flatMap((field) => props.errors?.[field] ?? [])
}
</script>

<template>
  <div class="stack">
    <p
      v-if="assignment === 'loading'"
      class="details-step__muted"
      role="status"
    >
      Finding who the case is assigned to.
    </p>
    <div
      v-else-if="assignment === 'failed'"
      class="details-step__problem"
      role="alert"
    >
      <span>Who the case is assigned to could not be found.</span>
      <button
        type="button"
        class="button"
        @click="findAssignment"
      >
        Try again
      </button>
    </div>
    <TextInput
      v-else-if="assignment === 'self'"
      :model-value="`${selfName} (you)`"
      label="Assignee"
      disabled
      hint="You are assigned the cases you create. A manager assigns cases to others."
      name="assigneeUserId"
      :errors="messages('assigneeUserId')"
    />
    <div
      v-else-if="assignment === 'refused'"
      class="details-step__problem"
      role="alert"
    >
      <span>You cannot be assigned this case: it is outside your data scope. Ask a manager to create it.</span>
    </div>
    <AssigneePicker
      v-else
      :model-value="draft.assignee"
      label="Assignee (required)"
      :load="load"
      name="assigneeUserId"
      :errors="messages('assigneeUserId')"
      :debounce-ms="props.debounceMs"
      @update:model-value="draft = { ...draft, assignee: $event }"
    />
    <InitiatorPicker
      v-model="draft"
      name="initiatedByStaffId"
      :errors="messages('initiatedByStaffId')"
      :debounce-ms="props.debounceMs"
    />
    <TextInput
      :model-value="draft.title"
      label="Case title"
      required
      :maxlength="TITLE_MAX_LENGTH"
      hint="Suggested from the case type, client or broker, and provider. You can change it."
      name="title"
      :errors="messages('title')"
      @update:model-value="draft = { ...draft, title: $event, titleEdited: true }"
    />
    <SelectInput
      :model-value="draft.priority"
      label="Priority"
      required
      :options="PRIORITY_OPTIONS"
      name="priority"
      :errors="messages('priority')"
      @update:model-value="draft = { ...draft, priority: $event }"
    />
    <FormField
      v-slot="{ id, describedby, invalid }"
      label="Description"
      name="description"
      :errors="messages('description')"
    >
      <textarea
        :id="id"
        class="form-control"
        rows="4"
        :value="draft.description"
        :aria-describedby="describedby"
        :aria-invalid="invalid ? 'true' : undefined"
        @input="draft = { ...draft, description: ($event.target as HTMLTextAreaElement).value }"
      />
    </FormField>
  </div>
</template>

<style scoped>
.details-step__muted {
  margin: 0;
  color: var(--text-secondary);
}

.details-step__problem {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--status-danger);
}
</style>
