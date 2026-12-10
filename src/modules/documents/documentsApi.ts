import { useApi, type ApiError, type DownloadedFile } from '../../api/client'
import { apiPath } from '../../api/path'

/** A document as the API returns it (E10-R03 to R06). */
export interface DocumentView {
  id: string
  caseId: string | null
  taskId: string | null
  policyId: string | null
  brokerId: string | null
  documentTypeId: string
  documentTypeName: string
  fileName: string
  contentType: string
  description: string | null
  currentVersion: number
  /** The concurrency token sent back when a new version is uploaded; not the version number. */
  version: number
  sizeBytes: number
  /** `Pending`, `Clean` or `Infected`. */
  scanStatus: string
  isOriginalImmutable: boolean
  uploadedByUserId: string
  uploadedByName: string | null
  uploadedAt: string
  /** True while the document itself is on legal hold (E10-R11). */
  legalHold: boolean
  /** True while the document, its case or its policy is on legal hold. */
  underLegalHold: boolean
}

export interface DocumentPage {
  items: DocumentView[]
  nextCursor: string | null
}

/** One entry of a document's version history (E10-R07). */
export interface DocumentVersionView {
  id: string
  versionNumber: number
  fileName: string
  contentType: string
  sizeBytes: number
  scanStatus: string
  scannedAt: string | null
  uploadedByUserId: string
  uploadedByName: string | null
  uploadedAt: string
}

export interface DocumentVersionPage {
  items: DocumentVersionView[]
  nextCursor: string | null
}

export const DOCUMENT_PAGE_SIZE = 25
export const MAX_FILE_BYTES = 25 * 1024 * 1024
export const MAX_DESCRIPTION_LENGTH = 500

/** The file types the API accepts (E10-R04); it checks the content again. */
export const ACCEPTED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx', 'xls', 'xlsx', 'msg', 'txt'] as const
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((extension) => `.${extension}`).join(',')

const CASES = '/api/cases'
const TASKS = '/api/tasks'
const DOCUMENTS = '/api/documents'

/** `GET /api/documents/{id}` (`content.view`): one document the caller can see, with its current version and scan status. */
export function getDocument(id: string, signal?: AbortSignal): Promise<DocumentView> {
  return useApi().get<DocumentView>(apiPath(DOCUMENTS, id), signal === undefined ? undefined : { signal })
}

export function listCaseDocuments(caseId: string, cursor: string | null, signal?: AbortSignal): Promise<DocumentPage> {
  return useApi().get<DocumentPage>(`${apiPath(CASES, caseId, 'documents')}?${pageQuery(cursor)}`, signal === undefined ? undefined : { signal })
}

/** `GET /api/policies/{id}/documents` (E03-R11): the policy's documents and those of its cases and tasks, newest first. */
export function listPolicyDocuments(policyId: string, cursor: string | null, signal?: AbortSignal): Promise<DocumentPage> {
  return useApi().get<DocumentPage>(`${apiPath('/api/policies', policyId, 'documents')}?${pageQuery(cursor)}`, signal === undefined ? undefined : { signal })
}

/** `GET /api/brokers/{id}/documents` (E09-R01): the documents of the broker's linked cases, and its own for a tenant-wide user. */
export function listBrokerDocuments(brokerId: string, cursor: string | null, signal?: AbortSignal): Promise<DocumentPage> {
  return useApi().get<DocumentPage>(`${apiPath('/api/brokers', brokerId, 'documents')}?${pageQuery(cursor)}`, signal === undefined ? undefined : { signal })
}

/**
 * A reference to a historical document held outside the system, from the client's document index (BA rulings 5 to 7 of
 * 11 November 2026): read-only, and the location is plain text, never a link.
 */
export interface LegacyDocumentView {
  id: string
  legacyReference: string
  policyId: string | null
  caseId: string | null
  /** Set when the index gave the reference for a task of the case. */
  taskId: string | null
  brokerId: string | null
  documentTypeId: string | null
  documentTypeName: string | null
  fileName: string
  description: string | null
  location: string
  /** The document's date in the legacy store, `yyyy-MM-dd`. */
  documentDate: string | null
  /** True once the record retention job cleared its personal fields. */
  isAnonymised: boolean
}

export interface LegacyDocumentPage {
  items: LegacyDocumentView[]
  nextCursor: string | null
}

/** The record whose legacy document references are listed: a case (its tasks' included), a policy or a broker. */
export type LegacyDocumentSubject = 'case' | 'policy' | 'broker'

const LEGACY_SUBJECT_PATHS: Record<LegacyDocumentSubject, string> = { case: CASES, policy: '/api/policies', broker: '/api/brokers' }

/** `GET /api/{cases|policies|brokers}/{id}/legacy-documents`: the record's legacy document references, newest document date first. */
export function listLegacyDocuments(subject: LegacyDocumentSubject, id: string, cursor: string | null, signal?: AbortSignal): Promise<LegacyDocumentPage> {
  return useApi().get<LegacyDocumentPage>(`${apiPath(LEGACY_SUBJECT_PATHS[subject], id, 'legacy-documents')}?${pageQuery(cursor)}`, signal === undefined ? undefined : { signal })
}

function pageQuery(cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(DOCUMENT_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return params.toString()
}

export interface UploadInput {
  file: File
  documentTypeId: string
  description: string
}

/** Uploads against the case, or against one of its tasks when `taskId` is given. */
export function uploadDocument(caseId: string, taskId: string | null, input: UploadInput): Promise<DocumentView> {
  const form = new FormData()
  form.append('file', input.file, input.file.name)
  form.append('documentTypeId', input.documentTypeId)
  if (input.description.trim() !== '') {
    form.append('description', input.description.trim())
  }
  const path = taskId === null ? apiPath(CASES, caseId, 'documents') : apiPath(TASKS, taskId, 'documents')
  return useApi().postForm<DocumentView>(path, form)
}

/**
 * `GET /api/documents/{id}/content`: the current version's file, streamed by the API after it records the view (E10-R03,
 * ADR-0063), with the file name from its Content-Disposition. No storage link is involved.
 */
export function readDocumentContent(id: string): Promise<DownloadedFile> {
  return useApi().download(apiPath(DOCUMENTS, id, 'content'))
}

/** Uploads a new version of a document; `version` is the document's concurrency token as last read. */
export function uploadNewVersion(document: DocumentView, file: File): Promise<DocumentView> {
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('version', String(document.version))
  return useApi().postForm<DocumentView>(apiPath(DOCUMENTS, document.id, 'versions'), form)
}

export function listDocumentVersions(id: string, cursor: string | null, signal?: AbortSignal): Promise<DocumentVersionPage> {
  return useApi().get<DocumentVersionPage>(`${apiPath(DOCUMENTS, id, 'versions')}?${pageQuery(cursor)}`, signal === undefined ? undefined : { signal })
}

/** `GET /api/documents/{id}/versions/{versionNumber}/content`: that version's file, as for the current one (E10-R07). */
export function readDocumentVersionContent(id: string, versionNumber: number): Promise<DownloadedFile> {
  return useApi().download(apiPath(DOCUMENTS, id, 'versions', String(versionNumber), 'content'))
}

/** The extension of a file name, lower case, without the dot; empty when there is none. */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase()
}

/** The client-side checks on a chosen file; the API checks again. Returns a message, or null when fine. */
export function fileProblem(file: File): string | null {
  if (!(ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
    return 'This file type is not accepted. Use PDF, PNG, JPG, DOC, DOCX, XLS, XLSX, MSG or TXT.'
  }
  if (file.size === 0) {
    return 'The file is empty.'
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'The file is larger than 25 MB.'
  }
  return null
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** What a scan state reads as in the list (E10-AC08, AC09). */
export function scanLabel(status: string): string {
  return status === 'Pending' ? 'Scanning' : status === 'Infected' ? 'Infected — cannot be opened' : status === 'Clean' ? 'Clean' : status
}

/** The message for a refused upload, with the field errors that belong to the form fields kept apart. */
export function uploadFailure(error: ApiError): { message: string | null; fields: Record<'file' | 'documentTypeId' | 'description', string[]> } {
  const fields = {
    file: error.fieldErrors['file'] ?? [],
    documentTypeId: error.fieldErrors['documentTypeId'] ?? [],
    description: error.fieldErrors['description'] ?? [],
  }
  const body = error.fieldErrors['body'] ?? []
  if (error.status === 413 || error.code === 'document.too-large') {
    return { message: 'The file is larger than 25 MB.', fields }
  }
  if (error.code === 'document.type-not-accepted') {
    return { message: 'This file type is not accepted. Use PDF, PNG, JPG, DOC, DOCX, XLS, XLSX, MSG or TXT.', fields }
  }
  if (error.code === 'document.content-mismatch') {
    return { message: 'The content of the file does not match its type. Check that it is the right file.', fields }
  }
  if (error.code === 'document.empty') {
    return { message: 'The file is empty.', fields }
  }
  if (error.status === 403) {
    return { message: `You are not permitted to upload documents. ${error.title}`, fields }
  }
  if (error.status === 404) {
    return { message: 'This case or task no longer exists or is outside your scope.', fields }
  }
  const hasFieldErrors = fields.file.length + fields.documentTypeId.length + fields.description.length > 0
  if (hasFieldErrors && body.length === 0) {
    return { message: null, fields }
  }
  return { message: body.length === 0 ? error.title : `${error.title} ${body.join(' ')}`, fields }
}

/** What a refused new version says; `stale` and `immutable` tell the caller to reload the list. */
export function newVersionFailure(error: ApiError): { message: string; reload: boolean } {
  if (error.code === 'concurrency.stale') {
    return { message: 'This document was changed by someone else. The list has been reloaded; try again.', reload: true }
  }
  if (error.code === 'document.original-immutable') {
    return { message: 'An original document cannot receive a new version. Upload the revised form as a new document.', reload: true }
  }
  if (error.code === 'document.not-found' || error.status === 404) {
    return { message: 'This document no longer exists or is outside your scope.', reload: true }
  }
  const upload = uploadFailure(error)
  const fileMessages = upload.fields.file.join(' ')
  return { message: upload.message ?? (fileMessages === '' ? error.title : fileMessages), reload: false }
}

/** What a refused open says. */
export function openFailure(error: ApiError): string {
  if (error.code === 'document.scan-pending') {
    return 'This document is still being scanned. Try again in a moment.'
  }
  if (error.code === 'document.infected') {
    return 'This document failed the malware scan and cannot be opened.'
  }
  if (error.code === 'document.version-not-found') {
    return 'This version no longer exists.'
  }
  if (error.status === 404) {
    return 'This document no longer exists or is outside your scope.'
  }
  return error.status === 403 ? `You are not permitted to open this document. ${error.title}` : error.title
}

/** Where a legal hold applies (E10-R11): one document, a case and with it all its documents, or a policy and with it all documents of all its cases. */
export type LegalHoldSubject = 'document' | 'case' | 'policy'

function legalHoldPath(subject: LegalHoldSubject, id: string): string {
  return apiPath(subject === 'document' ? DOCUMENTS : subject === 'case' ? CASES : '/api/policies', id, 'legal-hold')
}

/**
 * `POST …/legal-hold` (`document.legalhold.manage`, E10-R11): places a hold, with a reason; retention deletes nothing held.
 * A Super User in a selected Suspended tenant also gives the reference to the authorised request (ADR-0037 as amended on
 * 18 November 2026); it is sent only when given.
 */
export function placeLegalHold(subject: LegalHoldSubject, id: string, reason: string, requestReference?: string): Promise<unknown> {
  return useApi().post<unknown>(legalHoldPath(subject, id), requestReference === undefined ? { reason } : { reason, requestReference })
}

/** The longest reference to the authorised request the API accepts with a legal hold. */
export const LEGAL_HOLD_REQUEST_REFERENCE_MAX_LENGTH = 200

/**
 * `DELETE …/legal-hold` (`document.legalhold.manage`, E10-R11): releases a hold; automated deletion may resume. A Super User
 * in a selected Suspended tenant gives the reference to the authorised request, sent in the body only when given.
 */
export function releaseLegalHold(subject: LegalHoldSubject, id: string, requestReference?: string): Promise<unknown> {
  return requestReference === undefined
    ? useApi().delete<unknown>(legalHoldPath(subject, id))
    : useApi().delete<unknown>(legalHoldPath(subject, id), { body: { requestReference } })
}

/** What a refused legal hold request says. */
export function legalHoldFailure(error: ApiError): string {
  if (error.code === 'legal-hold.already-held') {
    return 'It is already on legal hold.'
  }
  if (error.code === 'legal-hold.not-held') {
    return 'It is not on legal hold, so there is nothing to release.'
  }
  if (error.status === 403) {
    return 'You are not permitted to manage legal holds.'
  }
  if (error.status === 404) {
    return 'It no longer exists or is outside your scope.'
  }
  if (error.status === 400) {
    return Object.values(error.fieldErrors).flat().join(' ') || error.title
  }
  return error.title
}
