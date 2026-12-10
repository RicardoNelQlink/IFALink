import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KeysetPage } from '../../../composables/useKeysetList'
import { humanise } from './common'

/** A PDF application template as `GET /api/admin/pdf-templates` serves it (E06-R01 to R03). */
export interface PdfTemplate {
  id: string
  productProviderId: string | null
  productProviderName: string | null
  productId: string | null
  caseType: string
  name: string
  versionNumber: number
  isActive: boolean
  screenCode: string
  fingerprintHash: string
  pageCount: number
  fieldCount: number
  formCodeField: string | null
  formCode: string | null
  mappedFieldCount: number
  createdAt: string
  version: number
  /** Whether the form fields have been read from the PDF yet (W064); they are read in the background after registration. */
  discoveryStatus: DiscoveryStatus
  discoveryMessage: string | null
}

export type DiscoveryStatus = 'Pending' | 'Discovered' | 'Failed'

export interface PdfField {
  name: string
  type: string
  isMapped: boolean
}

export interface PdfMapping {
  id: string
  pdfFieldName: string
  captureFieldCode: string
  transform: string
  validationRuleId: string | null
}

export interface PdfTemplateDetail {
  template: PdfTemplate
  fields: PdfField[]
  mappings: PdfMapping[]
}

/** A capture field of the template's screen with the mapping it has, if any (E06-R02). */
export interface CaptureFieldMapping {
  code: string
  label: string
  kind: string
  isMapped: boolean
  pdfFieldName: string | null
  transform: string | null
  validationRuleId: string | null
}

export interface CaptureFields {
  screenCode: string
  items: CaptureFieldMapping[]
}

/** The result for one capture field in a test extraction (E06-R05). */
export interface TestFieldResult {
  captureFieldCode: string
  pdfFieldName: string
  value: string | null
  status: 'Extracted' | 'NotFound' | 'Invalid'
  message: string | null
}

export type TestStatus = 'Pending' | 'Extracted' | 'TemplateNotMatched' | 'Failed'

/** A test extraction of a sample PDF against one template. */
export interface TestExtraction {
  id: string
  pdfTemplateId: string
  fileName: string
  status: TestStatus
  message: string | null
  fields: TestFieldResult[]
  requestedByUserId: string
  requestedAt: string
  completedAt: string | null
}

/** What one mapping row sends. */
export interface MappingInput {
  pdfFieldName: string
  captureFieldCode: string
  transform: string
  validationRuleId: string | null
}

/** The case types a PDF template can be registered for. */
export const PDF_CASE_TYPES = ['NewBusiness', 'Increase', 'Membership'] as const
export const PDF_CASE_TYPE_OPTIONS = PDF_CASE_TYPES.map((value) => ({ value, label: humanise(value) }))

export const TRANSFORMS = [
  { value: 'None', label: 'None' },
  { value: 'Date', label: 'Date' },
  { value: 'Currency', label: 'Currency' },
  { value: 'YesNo', label: 'Yes/No' },
  { value: 'Percent', label: 'Percent' },
] as const

/** The largest PDF the API accepts (E06-R01); it checks the size again. */
export const MAX_PDF_BYTES = 25 * 1024 * 1024

export const TOO_LARGE_MESSAGE = 'The file is larger than 25 MB.'

const BASE = '/api/admin/pdf-templates'

export interface PdfTemplateQuery {
  /** `Active`, `Inactive` or empty for both. */
  status: string
  caseType: string
  productProviderId: string
  search: string
}

export function listPdfTemplates(query: PdfTemplateQuery, cursor: string | null, signal: AbortSignal): Promise<KeysetPage<PdfTemplate>> {
  const params = new URLSearchParams({ limit: '50' })
  if (query.status !== '') {
    params.set('isActive', query.status === 'Active' ? 'true' : 'false')
  }
  if (query.caseType !== '') {
    params.set('caseType', query.caseType)
  }
  if (query.productProviderId !== '') {
    params.set('productProviderId', query.productProviderId)
  }
  if (query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get(`${BASE}?${params.toString()}`, { signal })
}

export function loadPdfTemplate(id: string, signal?: AbortSignal): Promise<PdfTemplateDetail> {
  return useApi().get(apiPath(BASE, id), signal === undefined ? undefined : { signal })
}

export function loadCaptureFields(id: string, signal?: AbortSignal): Promise<CaptureFields> {
  return useApi().get(`${apiPath(BASE, id)}/capture-fields`, signal === undefined ? undefined : { signal })
}

/** Uploads a sample PDF; the API answers 202 and the result is read back until it is no longer Pending. */
export function startTestExtraction(id: string, file: File): Promise<TestExtraction> {
  const form = new FormData()
  form.append('file', file, file.name)
  return useApi().postForm(`${apiPath(BASE, id)}/test`, form)
}

export function loadTestExtraction(id: string, testId: string, signal?: AbortSignal): Promise<TestExtraction> {
  return useApi().get(`${apiPath(BASE, id)}/tests/${testId}`, signal === undefined ? undefined : { signal })
}

export interface RegisterDraft {
  file: File | null
  name: string
  caseType: string
  productProviderId: string
  productId: string
  formCodeField: string
}

export function emptyRegisterDraft(): RegisterDraft {
  return { file: null, name: '', caseType: 'NewBusiness', productProviderId: '', productId: '', formCodeField: '' }
}

/** A Membership form belongs to no provider or product (E06-R01). */
export function hasProvider(caseType: string): boolean {
  return caseType !== 'Membership'
}

/** The multipart body of a registration. Every write carries the reason for the change (BA ruling 2 November 2026). */
export function registerForm(draft: RegisterDraft, reason: string): FormData {
  const form = new FormData()
  if (draft.file !== null) {
    form.append('file', draft.file, draft.file.name)
  }
  form.append('name', draft.name.trim())
  form.append('caseType', draft.caseType)
  if (hasProvider(draft.caseType)) {
    if (draft.productProviderId !== '') {
      form.append('productProviderId', draft.productProviderId)
    }
    if (draft.productId !== '') {
      form.append('productId', draft.productId)
    }
  }
  if (draft.formCodeField.trim() !== '') {
    form.append('formCodeField', draft.formCodeField.trim())
  }
  form.append('reason', reason.trim())
  return form
}

export function registerPdfTemplate(draft: RegisterDraft, reason: string): Promise<PdfTemplateDetail> {
  return useApi().postForm(BASE, registerForm(draft, reason))
}

export function saveMappings(id: string, mappings: readonly MappingInput[], reason: string): Promise<PdfTemplateDetail> {
  return useApi().put(`${apiPath(BASE, id)}/mappings`, { mappings, reason: reason.trim() })
}

export function setPdfTemplateActive(id: string, activate: boolean, reason: string): Promise<PdfTemplateDetail> {
  return useApi().post(`${apiPath(BASE, id)}/${activate ? 'reactivate' : 'deactivate'}`, { reason: reason.trim() })
}

/** The first characters of the fingerprint, enough to tell two templates apart on screen. */
export function shortFingerprint(hash: string): string {
  return hash.length > 12 ? `${hash.slice(0, 12)}…` : hash
}

/** The file checks that give immediate feedback; the API checks the content again. */
export function pdfFileProblem(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return 'Choose a PDF file.'
  }
  if (file.size === 0) {
    return 'The file is empty.'
  }
  if (file.size > MAX_PDF_BYTES) {
    return TOO_LARGE_MESSAGE
  }
  return null
}
