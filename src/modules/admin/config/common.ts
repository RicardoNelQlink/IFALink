import { ref, type Ref } from 'vue'
import type { ApiError, FieldErrors } from '../../../api/client'
import { asApiError } from '../../../composables/useApiQuery'
import { STALE_VERSION } from '../masterdata/api'

/** What a save or an action tells the user: the outcome, and whether the record must be reloaded. */
export interface Notice {
  tone: 'success' | 'danger'
  text: string
  /** Someone else changed the record first (409 `concurrency.stale`): the notice offers a reload. */
  stale: boolean
  /** The fields the API refused, by field name: the notice is then the error summary that lists and links them. */
  fieldErrors?: FieldErrors
}

export function isStale(error: ApiError): boolean {
  return error.status === 409 && error.code === STALE_VERSION
}

/** What a refusal means for the user, then the API's own explanation where it gives one. */
export function failureText(error: ApiError, subject: string): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return `This ${subject} no longer exists or is outside your scope.`
  }
  if (isStale(error)) {
    return `This ${subject} was changed by someone else since you opened it. Reload to see the latest details, then try again.`
  }
  if (error.status === 409 && error.code === 'pdf-template.fields-pending') {
    return 'The form fields are still being read from the PDF. Try again in a moment.'
  }
  if (error.status === 409 && error.code === 'pdf-template.discovery-failed') {
    return 'The form fields could not be read from this PDF, so it cannot be used. Register the template again with a fillable PDF.'
  }
  if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
    return 'Some details need attention. Check the fields marked below.'
  }
  return error.title
}

export interface ActionRunner {
  busy: Ref<boolean>
  notice: Ref<Notice | null>
  fieldErrors: Ref<FieldErrors>
  /** Runs an API action; the outcome is shown as the notice. Returns the result, or undefined when it failed. */
  run: <T>(action: () => Promise<T>, success: string) => Promise<{ value: T } | undefined>
  /** The messages the API gave for one field. */
  errorsOf: (field: string) => string[]
  reset: () => void
}

/** The busy flag, outcome notice and field errors every configuration screen needs around its API calls. */
export function useAction(subject: () => string): ActionRunner {
  const busy = ref(false)
  const notice = ref<Notice | null>(null)
  const fieldErrors = ref<FieldErrors>({})

  async function run<T>(action: () => Promise<T>, success: string): Promise<{ value: T } | undefined> {
    busy.value = true
    notice.value = null
    fieldErrors.value = {}
    try {
      const value = await action()
      notice.value = { tone: 'success', text: success, stale: false }
      return { value }
    } catch (caught) {
      const error = asApiError(caught)
      fieldErrors.value = error.fieldErrors
      const fields = Object.keys(error.fieldErrors).length > 0 ? { fieldErrors: error.fieldErrors } : {}
      notice.value = { tone: 'danger', text: failureText(error, subject()), stale: isStale(error), ...fields }
      return undefined
    } finally {
      busy.value = false
    }
  }

  function reset(): void {
    notice.value = null
    fieldErrors.value = {}
  }

  return { busy, notice, fieldErrors, run, errorsOf: (field) => fieldErrors.value[field] ?? [], reset }
}

/** "NewBusiness" becomes "New Business"; "SystemAdministrator" becomes "System Administrator". */
export function humanise(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
}

/** The query value of a route parameter that may be repeated. */
export function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

export const CASE_TYPES = ['NewBusiness', 'Increase', 'Servicing', 'Quotes', 'Membership'] as const

export const CASE_TYPE_OPTIONS = CASE_TYPES.map((value) => ({ value, label: humanise(value) }))
