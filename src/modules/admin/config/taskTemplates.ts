import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KeysetPage } from '../../../composables/useKeysetList'

/** A task template set as `GET /api/admin/task-template-sets` serves it (E02-R11). */
export interface TaskTemplateSet {
  id: string
  name: string
  caseType: string
  /** The provider the set belongs to; null is the case type's provider-default set. */
  productProviderId: string | null
  /** The case-level SLA of a Servicing or Quotes set (OI-26). */
  caseSlaRuleId: string | null
  /** The servicing type a Servicing set applies to (E02-R16); null for a set that names none. */
  servicingTypeId: string | null
  isActive: boolean
  version: number
}

/** A task template as `GET /api/admin/task-templates` serves it. */
export interface TaskTemplate {
  id: string
  taskTemplateSetId: string
  sequence: number
  title: string
  description: string | null
  slaRuleId: string | null
  defaultPriority: string
  isMandatory: boolean
  pausesCaseSla: boolean
  /** The documents check, completed with a Yes/No answer (E07-R05): Servicing and Quotes sets only, one active per set. */
  isDocumentsCheck: boolean
  isActive: boolean
  /** Raised on every change; tasks already made keep the revision they were made from. */
  revision: number
  version: number
}

/** The task priorities (BRS v1.6: Low, Medium, High; Normal before). */
export const PRIORITIES = ['Low', 'Medium', 'High'] as const
export const PRIORITY_OPTIONS = PRIORITIES.map((value) => ({ value, label: value }))

/**
 * Whether a set of this case type may name a servicing type (E02-R16): a Servicing set may name a servicing type, a
 * provider, both or neither, and the most specific active one is used for a new case.
 */
export function hasServicingType(caseType: string): boolean {
  return caseType === 'Servicing'
}

/** Whether a set of this case type may carry a case-level SLA and templates that pause it (OI-26). */
export function hasCaseSla(caseType: string): boolean {
  return caseType === 'Servicing' || caseType === 'Quotes'
}

const SETS = '/api/admin/task-template-sets'
const TEMPLATES = '/api/admin/task-templates'
const PAGE = 200

export interface SetQuery {
  search: string
  caseType: string
  /** `Active`, `Inactive` or empty for both. */
  status: string
}

export function listSets(query: SetQuery, cursor: string | null, signal: AbortSignal): Promise<KeysetPage<TaskTemplateSet>> {
  const params = new URLSearchParams({ limit: '50' })
  if (query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  if (query.caseType !== '') {
    params.set('caseType', query.caseType)
  }
  if (query.status !== '') {
    params.set('isActive', query.status === 'Active' ? 'true' : 'false')
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get(`${SETS}?${params.toString()}`, { signal })
}

export function loadSet(id: string, signal?: AbortSignal): Promise<TaskTemplateSet> {
  return useApi().get(apiPath(SETS, id), signal === undefined ? undefined : { signal })
}

export interface SetDraft {
  name: string
  caseType: string
  productProviderId: string
  caseSlaRuleId: string
  servicingTypeId: string
}

export function setDraftOf(set: TaskTemplateSet | null): SetDraft {
  return {
    name: set?.name ?? '',
    caseType: set?.caseType ?? 'NewBusiness',
    productProviderId: set?.productProviderId ?? '',
    caseSlaRuleId: set?.caseSlaRuleId ?? '',
    servicingTypeId: set?.servicingTypeId ?? '',
  }
}

function setBody(draft: SetDraft): Record<string, unknown> {
  return {
    name: draft.name.trim(),
    caseType: draft.caseType,
    productProviderId: draft.productProviderId === '' ? null : draft.productProviderId,
    caseSlaRuleId: hasCaseSla(draft.caseType) && draft.caseSlaRuleId !== '' ? draft.caseSlaRuleId : null,
    servicingTypeId: hasServicingType(draft.caseType) && draft.servicingTypeId !== '' ? draft.servicingTypeId : null,
  }
}

/** Every write of the library carries the reason for the change (BA ruling 2 November 2026); the API refuses one without. */
export function createSet(draft: SetDraft, reason: string): Promise<TaskTemplateSet> {
  return useApi().post(SETS, { ...setBody(draft), reason: reason.trim() })
}

/** The case type, provider and servicing type of a set cannot change: the update sends the ones the set already has. */
export function updateSet(set: TaskTemplateSet, draft: SetDraft, reason: string): Promise<TaskTemplateSet> {
  return useApi().put(apiPath(SETS, set.id), {
    ...setBody({ ...draft, caseType: set.caseType, productProviderId: set.productProviderId ?? '', servicingTypeId: set.servicingTypeId ?? '' }),
    version: set.version,
    reason: reason.trim(),
  })
}

export function setSetActive(id: string, activate: boolean, reason: string): Promise<TaskTemplateSet> {
  return useApi().post(`${apiPath(SETS, id)}/${activate ? 'reactivate' : 'deactivate'}`, { reason: reason.trim() })
}

export function listTemplates(setId: string, cursor: string | null, signal: AbortSignal): Promise<KeysetPage<TaskTemplate>> {
  const params = new URLSearchParams({ taskTemplateSetId: setId, limit: String(PAGE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get(`${TEMPLATES}?${params.toString()}`, { signal })
}

export interface TemplateDraft {
  sequence: string
  title: string
  description: string
  slaRuleId: string
  defaultPriority: string
  isMandatory: boolean
  pausesCaseSla: boolean
  isDocumentsCheck: boolean
}

export function templateDraftOf(template: TaskTemplate | null, sequence: number): TemplateDraft {
  return {
    sequence: String(template?.sequence ?? sequence),
    title: template?.title ?? '',
    description: template?.description ?? '',
    slaRuleId: template?.slaRuleId ?? '',
    defaultPriority: template?.defaultPriority ?? 'Medium',
    isMandatory: template?.isMandatory ?? false,
    pausesCaseSla: template?.pausesCaseSla ?? false,
    isDocumentsCheck: template?.isDocumentsCheck ?? false,
  }
}

/** The next free position: after the highest sequence in the set. */
export function nextSequence(templates: readonly TaskTemplate[]): number {
  return templates.reduce((highest, template) => Math.max(highest, template.sequence), 0) + 1
}

/** A whole number, or the text itself so that the API names the field it cannot read. */
function wholeOrText(text: string): number | string {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : text.trim()
}

function templateBody(setId: string, draft: TemplateDraft, caseType: string): Record<string, unknown> {
  return {
    taskTemplateSetId: setId,
    sequence: wholeOrText(draft.sequence),
    title: draft.title.trim(),
    description: draft.description.trim() === '' ? null : draft.description.trim(),
    slaRuleId: draft.slaRuleId === '' ? null : draft.slaRuleId,
    defaultPriority: draft.defaultPriority,
    isMandatory: draft.isMandatory,
    pausesCaseSla: hasCaseSla(caseType) && draft.pausesCaseSla,
    isDocumentsCheck: hasCaseSla(caseType) && draft.isDocumentsCheck,
  }
}

export function createTemplate(set: TaskTemplateSet, draft: TemplateDraft, reason: string): Promise<TaskTemplate> {
  return useApi().post(TEMPLATES, { ...templateBody(set.id, draft, set.caseType), reason: reason.trim() })
}

export function updateTemplate(set: TaskTemplateSet, template: TaskTemplate, draft: TemplateDraft, reason: string): Promise<TaskTemplate> {
  return useApi().put(apiPath(TEMPLATES, template.id), { ...templateBody(set.id, draft, set.caseType), version: template.version, reason: reason.trim() })
}

export function setTemplateActive(id: string, activate: boolean, reason: string): Promise<TaskTemplate> {
  return useApi().post(`${apiPath(TEMPLATES, id)}/${activate ? 'reactivate' : 'deactivate'}`, { reason: reason.trim() })
}
