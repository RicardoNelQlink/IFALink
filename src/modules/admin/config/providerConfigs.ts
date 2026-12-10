import { ApiError, inlineRefusal, useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KeysetPage } from '../../../composables/useKeysetList'
import { CASE_TYPES } from './common'

/** A provider and product configuration as `GET /api/admin/provider-product-configurations` serves it (E02-R06). */
export interface ProviderConfig {
  id: string
  productProviderId: string
  /** Null is the provider-wide default for the case type. */
  productId: string | null
  caseType: string
  captureScreenCode: string
  taskTemplateSetId: string
  pdfTemplateId: string | null
  /** The application routes whose submissions need the policy number (OI-41). */
  policyNumberRequiredRoutes: string[]
  isActive: boolean
  version: number
}

/** The configuration case creation follows, as `GET /api/provider-configuration/resolve` serves it. */
export interface ResolvedConfig {
  id: string
  productProviderId: string
  productId: string | null
  caseType: string
  captureScreenCode: string
  taskTemplateSetId: string
  pdfTemplateId: string | null
  policyNumberRequiredRoutes: string[]
}

export const ROUTES = ['Hand', 'Portal'] as const
const ROUTE_LABELS = new Map([
  ['Hand', 'By hand'],
  ['Portal', 'Through a provider portal'],
])

export function routeLabel(name: string): string {
  return ROUTE_LABELS.get(name) ?? name
}

const BASE = '/api/admin/provider-product-configurations'

export interface ConfigQuery {
  search: string
  caseType: string
  status: string
  productProviderId: string
}

export function listConfigs(query: ConfigQuery, cursor: string | null, signal: AbortSignal): Promise<KeysetPage<ProviderConfig>> {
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
  if (query.productProviderId !== '') {
    params.set('productProviderId', query.productProviderId)
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get(`${BASE}?${params.toString()}`, { signal })
}

export function loadConfig(id: string, signal?: AbortSignal): Promise<ProviderConfig> {
  return useApi().get(apiPath(BASE, id), signal === undefined ? undefined : { signal })
}

export interface ConfigDraft {
  productProviderId: string
  productId: string
  caseType: string
  captureScreenCode: string
  taskTemplateSetId: string
  routes: string[]
}

export function configDraftOf(config: ProviderConfig | null): ConfigDraft {
  return {
    productProviderId: config?.productProviderId ?? '',
    productId: config?.productId ?? '',
    caseType: config?.caseType ?? 'NewBusiness',
    captureScreenCode: config?.captureScreenCode ?? '',
    taskTemplateSetId: config?.taskTemplateSetId ?? '',
    routes: config === null ? [] : [...config.policyNumberRequiredRoutes],
  }
}

/** The PDF template has no picker yet: an existing link is sent back unchanged. */
function body(draft: ConfigDraft, pdfTemplateId: string | null): Record<string, unknown> {
  return {
    productProviderId: draft.productProviderId === '' ? null : draft.productProviderId,
    productId: draft.productId === '' ? null : draft.productId,
    caseType: draft.caseType,
    captureScreenCode: draft.captureScreenCode.trim(),
    taskTemplateSetId: draft.taskTemplateSetId === '' ? null : draft.taskTemplateSetId,
    pdfTemplateId,
    policyNumberRequiredRoutes: ROUTES.filter((route) => draft.routes.includes(route)),
  }
}

/** Every write of the provider configuration carries the reason for the change (BA ruling 2 November 2026); the API refuses one without. */
export function createConfig(draft: ConfigDraft, reason: string): Promise<ProviderConfig> {
  return useApi().post(BASE, { ...body(draft, null), reason: reason.trim() })
}

/** The provider, product and case type identify a configuration: an update sends the ones it already has. */
export function updateConfig(config: ProviderConfig, draft: ConfigDraft, reason: string): Promise<ProviderConfig> {
  const identity = { ...draft, productProviderId: config.productProviderId, productId: config.productId ?? '', caseType: config.caseType }
  return useApi().put(apiPath(BASE, config.id), { ...body(identity, config.pdfTemplateId), version: config.version, reason: reason.trim() })
}

export function setConfigActive(id: string, activate: boolean, reason: string): Promise<ProviderConfig> {
  return useApi().post(`${apiPath(BASE, id)}/${activate ? 'reactivate' : 'deactivate'}`, { reason: reason.trim() })
}

/**
 * The resolve endpoint serialises the case type and the routes as their numbers (declaration order),
 * the administration endpoints as names; both are read as names.
 */
function nameOf(value: unknown, names: readonly string[]): string {
  if (typeof value === 'number') {
    return names[value] ?? String(value)
  }
  return typeof value === 'string' ? value : ''
}

export async function resolveConfig(query: { productProviderId: string; productId: string; caseType: string }, signal?: AbortSignal): Promise<ResolvedConfig | null> {
  const params = new URLSearchParams({ productProviderId: query.productProviderId, caseType: query.caseType })
  if (query.productId !== '') {
    params.set('productId', query.productId)
  }
  try {
    const raw = await useApi().get<Record<string, unknown> & ResolvedConfig>(`/api/provider-configuration/resolve?${params.toString()}`, signal === undefined ? undefined : { signal })
    const routes: unknown = raw.policyNumberRequiredRoutes
    return {
      ...raw,
      caseType: nameOf(raw.caseType, CASE_TYPES),
      policyNumberRequiredRoutes: Array.isArray(routes) ? routes.map((route: unknown) => nameOf(route, ROUTES)) : [],
    }
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) {
      return null
    }
    throw caught
  }
}

/** The active task template sets of a case type, for choosing the set a configuration follows; a refusal is left to the caller (a choice read from a screen without the task library permission). */
export function loadActiveSets(caseType: string, signal?: AbortSignal): Promise<KeysetPage<{ id: string; name: string; productProviderId: string | null }>> {
  const params = new URLSearchParams({ caseType, isActive: 'true', limit: '200' })
  return useApi().get(`/api/admin/task-template-sets?${params.toString()}`, inlineRefusal(signal))
}
