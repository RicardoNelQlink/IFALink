<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { ApiError } from '../../../api/client'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import PageHeader from '../../../components/PageHeader.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError } from '../../../composables/useApiQuery'
import ChangeReasonField from '../config/ChangeReasonField.vue'
import { createRecord, refusalMessage } from './api'
import { bodyOf, emptyDraft, type Draft } from './form'
import MasterDataForm from './MasterDataForm.vue'
import { useKindRoute } from './useKind'

/**
 * Adds a record of a master data kind. The code is not asked for: the API generates it from the
 * organisation's numbering rule (E02-R02) and refuses a request that carries one. A kind kept as configuration under
 * `config.masterdata.manage` asks for the reason for the change (BA ruling 2 November 2026, IFALink-k8a).
 */
const props = defineProps<{ kindId: string }>()

const router = useRouter()
const { kind, context, recordCrumbs } = useKindRoute(() => props.kindId)

const draft = ref<Draft>(emptyDraft(kind.value))
const reason = ref('')
const submitting = ref(false)
const failure = ref<ApiError | null>(null)

const snapshot = (): string => JSON.stringify([draft.value, reason.value])
const baseline = snapshot()
/** Set once the record is created, so that opening it is not held back by the warning. */
let saved = false
useUnsavedChanges(() => !saved && snapshot() !== baseline)

const noun = computed(() => (kind.value.id === 'reference-values' ? 'value' : kind.value.singular))
const title = computed(() => `Add ${noun.value}`)
const back = computed(() => (kind.value.parent !== undefined && kind.value.id === 'products' ? kind.value.parent.to(context.value) : kind.value.uiPath(context.value)))
const fieldErrors = computed(() => failure.value?.fieldErrors ?? {})
const hasFieldErrors = computed(() => Object.keys(fieldErrors.value).length > 0)
const message = computed(() => {
  if (failure.value === null) {
    return null
  }
  return failure.value.status === 400 && hasFieldErrors.value ? null : refusalMessage(kind.value, failure.value)
})
/** Set after a refused save: the summary lists each field error with a link to its field, and any other refusal. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

async function submit(): Promise<void> {
  submitting.value = true
  failure.value = null
  try {
    const body = bodyOf(kind.value, draft.value)
    const created = await createRecord(kind.value, context.value, kind.value.history === undefined ? body : { ...body, reason: reason.value.trim() })
    saved = true
    await router.replace(kind.value.recordPath(context.value, created.id))
  } catch (caught) {
    failure.value = asApiError(caught)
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
    :title="title"
    show-back
    :back-fallback="back"
    :breadcrumb="recordCrumbs(title)"
  />
  <div class="page-body">
    <form
      class="stack"
      novalidate
      :aria-label="title"
      @submit.prevent="submit"
    >
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="fieldErrors"
        :message="message"
        @dismiss="showSummary = false"
      />
      <p class="code-note">
        {{ kind.codeNote }}
      </p>
      <MasterDataForm
        v-model:draft="draft"
        :kind="kind"
        :errors="fieldErrors"
      />
      <ChangeReasonField
        v-if="kind.history !== undefined"
        v-model="reason"
        :errors="fieldErrors['reason'] ?? []"
      />
      <div class="button-row">
        <RouterLink
          class="button"
          :to="back"
        >
          Cancel
        </RouterLink>
        <button
          type="submit"
          class="button button--primary"
          :disabled="submitting"
        >
          {{ submitting ? 'Saving' : `Add ${noun}` }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.code-note {
  margin: 0;
  color: var(--text-secondary);
}
</style>
