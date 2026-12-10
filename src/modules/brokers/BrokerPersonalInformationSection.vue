<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { FieldErrors } from '../../api/client'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, type ApiQuery } from '../../composables/useApiQuery'
import { THIRD_PARTY_STATEMENT, demographicsInput, fieldErrors, optional } from './additionalDetails'
import { saveBrokerDemographics, type BrokerDemographics } from './brokersApi'

/**
 * The Personal Information and spouse or partner fields of the Additional Details tab (E09-R04, domain model 4.6; W078), all
 * optional. The spouse or partner fields carry the third-party statement (E09-R09). The form is read-only without
 * `relationship.manage`. The details are read once by the tab and shared with the other scalar sections (W083): a save sends
 * this form's fields over the others as last read, with the version read, and the tab keeps what the API returns; when someone
 * else saved meanwhile the API refuses it and the form offers to reload. A save of another section refreshes this form only
 * while it holds no unsaved change.
 */
const props = defineProps<{ brokerId: string; canManage: boolean; query: ApiQuery<BrokerDemographics> }>()
const emit = defineEmits<{ saved: [details: BrokerDemographics] }>()

const SMOKER_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Not recorded' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
]

const form = reactive({
  preferredLanguage: '',
  dietaryRequirements: '',
  drinksPreference: '',
  smoker: '',
  qualifications: '',
  maritalStatus: '',
  spousePartnerName: '',
  partnerDateOfBirth: '',
  partnerOccupation: '',
  weddingAnniversary: '',
})
const errors = ref<FieldErrors>({})
const saving = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const stale = ref(false)

function fill(details: BrokerDemographics): void {
  form.preferredLanguage = details.preferredLanguage ?? ''
  form.dietaryRequirements = details.dietaryRequirements ?? ''
  form.drinksPreference = details.drinksPreference ?? ''
  form.smoker = details.isSmoker === null ? '' : details.isSmoker ? 'yes' : 'no'
  form.qualifications = details.qualifications ?? ''
  form.maritalStatus = details.maritalStatus ?? ''
  form.spousePartnerName = details.spousePartnerName ?? ''
  form.partnerDateOfBirth = details.partnerDateOfBirth ?? ''
  form.partnerOccupation = details.partnerOccupation ?? ''
  form.weddingAnniversary = details.weddingAnniversary ?? ''
}

/** The form as last filled, to tell whether it holds unsaved changes; and whether the next read must refill it regardless. */
let filled = ''
let refill = true

watch(
  () => props.query.data.value,
  (details) => {
    if (details !== null && (refill || JSON.stringify(form) === filled)) {
      fill(details)
      filled = JSON.stringify(form)
      refill = false
    }
  },
  { immediate: true },
)

useUnsavedChanges(() => props.canManage && JSON.stringify(form) !== filled)

const nothingRecorded = computed(() => props.query.data.value?.version === null)

async function save(): Promise<void> {
  const current = props.query.data.value
  if (current === null || !props.canManage) {
    return
  }
  saving.value = true
  errors.value = {}
  notice.value = null
  stale.value = false
  try {
    const saved = await saveBrokerDemographics(props.brokerId, {
      ...demographicsInput(current),
      preferredLanguage: optional(form.preferredLanguage),
      dietaryRequirements: optional(form.dietaryRequirements),
      drinksPreference: optional(form.drinksPreference),
      isSmoker: form.smoker === '' ? null : form.smoker === 'yes',
      qualifications: optional(form.qualifications),
      maritalStatus: optional(form.maritalStatus),
      spousePartnerName: optional(form.spousePartnerName),
      partnerDateOfBirth: optional(form.partnerDateOfBirth),
      partnerOccupation: optional(form.partnerOccupation),
      weddingAnniversary: optional(form.weddingAnniversary),
      version: current.version,
    })
    refill = true
    emit('saved', saved)
    notice.value = { tone: 'success', text: 'The personal information was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    stale.value = error.code === 'concurrency.stale'
    notice.value = { tone: 'danger', text: stale.value ? 'Someone else changed these details since you opened them. Reload to see their changes.' : error.title }
  } finally {
    saving.value = false
  }
}

async function reload(): Promise<void> {
  notice.value = null
  stale.value = false
  errors.value = {}
  refill = true
  await props.query.reload()
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="broker-personal-title"
  >
    <h3
      id="broker-personal-title"
      class="section-title"
    >
      Personal Information and spouse or partner
    </h3>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      @retry="reload"
    >
      <ToastMessage
        v-if="notice !== null"
        :tone="notice.tone"
        @dismiss="notice = null"
      >
        {{ notice.text }}
        <button
          v-if="stale"
          type="button"
          class="button"
          @click="reload"
        >
          Reload
        </button>
      </ToastMessage>
      <p
        v-if="nothingRecorded"
        class="note"
      >
        No personal information has been recorded for this broker yet.{{ canManage ? ' Every field is optional.' : '' }}
      </p>
      <form
        class="stack"
        novalidate
        aria-label="Personal information and spouse or partner"
        @submit.prevent="save"
      >
        <fieldset class="group">
          <legend>Personal Information</legend>
          <div class="form-grid">
            <TextInput
              v-model="form.preferredLanguage"
              label="Preferred language"
              :maxlength="1000"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'preferredLanguage')"
            />
            <TextInput
              v-model="form.dietaryRequirements"
              label="Dietary requirements"
              :maxlength="1000"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'dietaryRequirements')"
            />
            <TextInput
              v-model="form.drinksPreference"
              label="Drinks preference"
              :maxlength="1000"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'drinksPreference')"
            />
            <SelectInput
              v-model="form.smoker"
              label="Smoker"
              :options="SMOKER_OPTIONS"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'isSmoker')"
            />
            <TextInput
              v-model="form.qualifications"
              label="Qualifications"
              :maxlength="1000"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'qualifications')"
            />
            <TextInput
              v-model="form.maritalStatus"
              label="Marital status"
              :maxlength="1000"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'maritalStatus')"
            />
          </div>
        </fieldset>
        <fieldset class="group">
          <legend>Spouse or partner</legend>
          <p class="statement">
            {{ THIRD_PARTY_STATEMENT }}
          </p>
          <div class="form-grid">
            <TextInput
              v-model="form.spousePartnerName"
              label="Spouse or partner name"
              :maxlength="150"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'spousePartnerName')"
            />
            <TextInput
              v-model="form.partnerDateOfBirth"
              label="Partner date of birth"
              type="date"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'partnerDateOfBirth')"
            />
            <TextInput
              v-model="form.partnerOccupation"
              label="Partner occupation"
              :maxlength="150"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'partnerOccupation')"
            />
            <TextInput
              v-model="form.weddingAnniversary"
              label="Wedding anniversary"
              type="date"
              :disabled="!canManage"
              :errors="fieldErrors(errors, 'weddingAnniversary')"
            />
          </div>
        </fieldset>
        <div
          v-if="canManage"
          class="button-row"
        >
          <button
            type="submit"
            class="button button--primary"
            :disabled="saving"
          >
            Save personal information
          </button>
        </div>
      </form>
    </ViewState>
  </section>
</template>

<style scoped>
.section-title {
  margin: 0;
  font-size: 1.0625rem;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.group legend {
  margin-bottom: 0.5rem;
  padding: 0;
  font-weight: 700;
}

.note,
.statement {
  margin: 0;
  color: var(--text-secondary);
}

.statement {
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--status-info);
  background: var(--status-info-soft);
  color: var(--text-primary);
  font-size: 0.875rem;
}
</style>
