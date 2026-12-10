import { computed, ref, watch, type Ref } from 'vue'
import type { ApiError, FieldErrors } from '../../api/client'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError } from '../../composables/useApiQuery'
import { duplicateWarningOf, listCaptureFields, type DuplicateConfirmation, type DuplicateWarning, type PolicyCaptureField, type PolicyFieldsInput, type PolicyView } from './policiesApi'
import { fieldsFromForm, type PolicyFormState } from './policyForm'

/**
 * The save of the policy edit and direct creation screens: the provider's capture sections, read again whenever the
 * provider changes (E03-R19), the field errors of the form and the API, and the duplicate warning (E03-R08), which the
 * user confirms with a reason before the same save is sent again with the confirmation. The form is registered for the warning
 * on unsaved changes: dirty once it differs from `resetBaseline`'s state (taken at the start), clean once a save succeeds.
 * `extra` names any value outside the form state that the screen also asks for, such as a reason.
 * <p>
 * A save that fails sets `showSummary`: the screen then shows the error summary, which lists every field error (those of
 * a capture field the form does not draw too, without a link) and takes focus. A refusal that names no field is `message`.
 */
export function usePolicySave(
  state: Ref<PolicyFormState>,
  base: Ref<PolicyFieldsInput>,
  send: (fields: PolicyFieldsInput, confirmation?: DuplicateConfirmation) => Promise<PolicyView>,
  initialCaptureFields: readonly PolicyCaptureField[] = [],
  extra: () => unknown = () => null,
) {
  const captureFields = ref<PolicyCaptureField[]>([...initialCaptureFields])
  const failure = ref<ApiError | null>(null)
  const localErrors = ref<FieldErrors>({})
  const submitting = ref(false)
  const warning = ref<DuplicateWarning | null>(null)
  let pending: PolicyFieldsInput | null = null
  const snapshot = (): string => JSON.stringify([state.value, extra()])
  let baseline = snapshot()
  let saved = false
  useUnsavedChanges(() => !saved && snapshot() !== baseline)

  /** Takes the form as it stands as the state to compare with, once it has been filled from the record. */
  function resetBaseline(): void {
    baseline = snapshot()
  }
  let lookup: AbortController | null = null
  /** The provider's capture fields could not be read: its required fields would be missing, so the save is held back. */
  const captureFieldsFailed = ref(false)

  async function loadCaptureFields(provider: string): Promise<void> {
    lookup?.abort()
    captureFieldsFailed.value = false
    if (provider === '') {
      captureFields.value = []
      return
    }
    const mine = new AbortController()
    lookup = mine
    try {
      captureFields.value = await listCaptureFields(provider, mine.signal)
    } catch {
      if (!mine.signal.aborted) {
        captureFields.value = []
        captureFieldsFailed.value = true
      }
    }
  }

  watch(
    () => state.value.productProviderId,
    async (provider, previous) => {
      if (provider !== previous) {
        await loadCaptureFields(provider)
      }
    },
  )

  /** Reads the provider's capture fields again after a failure. */
  function retryCaptureFields(): Promise<void> {
    return loadCaptureFields(state.value.productProviderId)
  }

  const errors = computed<FieldErrors>(() => ({ ...(failure.value?.fieldErrors ?? {}), ...localErrors.value }))
  /** A refusal that no field explains; the field errors are listed by the error summary. */
  const message = computed(() => {
    if (Object.keys(localErrors.value).length > 0 || (failure.value?.status === 400 && Object.keys(failure.value.fieldErrors).length > 0)) {
      return null
    }
    return failure.value === null || warning.value !== null ? null : failure.value.title
  })
  /** Set after a save that failed (other than with a duplicate warning), cleared when the summary is dismissed. */
  const showSummary = ref(false)

  async function attempt(fields: PolicyFieldsInput, confirmation?: DuplicateConfirmation): Promise<PolicyView | null> {
    submitting.value = true
    failure.value = null
    try {
      const result = await send(fields, confirmation)
      warning.value = null
      pending = null
      saved = true
      return result
    } catch (caught) {
      const found = duplicateWarningOf(caught)
      if (found !== null) {
        warning.value = found
        pending = fields
      } else {
        failure.value = asApiError(caught)
      }
      return null
    } finally {
      submitting.value = false
    }
  }

  /** Saves the form; null when it was refused or a duplicate warning is to be confirmed. */
  async function save(): Promise<PolicyView | null> {
    const { fields, errors: found } = fieldsFromForm(state.value, base.value, captureFields.value)
    if (captureFieldsFailed.value) {
      found['productProviderId'] = ["The provider's own fields could not be loaded. Try again before saving."]
    }
    localErrors.value = found
    if (Object.keys(found).length > 0) {
      failure.value = null
      showSummary.value = true
      return null
    }
    const result = await attempt(fields)
    showSummary.value = result === null && warning.value === null
    return result
  }

  function dismissSummary(): void {
    showSummary.value = false
  }

  /** Sends the warned save again with the user's reason. */
  async function confirm(reason: string): Promise<PolicyView | null> {
    if (pending === null || warning.value === null) {
      return null
    }
    return attempt(pending, { reason, candidateFingerprint: warning.value.candidateFingerprint })
  }

  function dismiss(): void {
    warning.value = null
    pending = null
  }

  return { captureFields, captureFieldsFailed, retryCaptureFields, errors, message, showSummary, submitting, warning, failure, save, confirm, dismiss, dismissSummary, resetBaseline }
}
