import { ApiError, useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KindConfig, KindContext, MasterPage, MasterRecord } from './types'

/** The page size of every master data list. */
export const PAGE_SIZE = 50

/** The problem code the API gives a stale version. */
export const STALE_VERSION = 'concurrency.stale'

export interface ListQuery {
  search: string
  /** `Active`, `Inactive` or empty for both. */
  status: string
  /** The API sort field; empty for the kind's default. */
  sort: string
  descending: boolean
  /** Lookup and option filters by their query parameter. */
  filters: Readonly<Record<string, string>>
  cursor: string | null
}

export function listPath(kind: KindConfig, context: KindContext, query: ListQuery): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
  if (query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  if (query.status !== '') {
    params.set('isActive', query.status === 'Active' ? 'true' : 'false')
  }
  const sort = query.sort === '' ? kind.defaultSort : query.sort
  params.set('sort', `${query.descending ? '-' : ''}${sort}`)
  for (const [key, value] of Object.entries(query.filters)) {
    if (value !== '') {
      params.set(key, value)
    }
  }
  if (query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return `${kind.apiPath(context)}?${params.toString()}`
}

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function listRecords(kind: KindConfig, context: KindContext, query: ListQuery, signal?: AbortSignal): Promise<MasterPage> {
  return useApi().get<MasterPage>(listPath(kind, context, query), options(signal))
}

export function getRecord(kind: KindConfig, context: KindContext, id: string, signal?: AbortSignal): Promise<MasterRecord> {
  return useApi().get<MasterRecord>(apiPath(kind.apiPath(context), id), options(signal))
}

export function createRecord(kind: KindConfig, context: KindContext, body: Record<string, unknown>): Promise<MasterRecord> {
  return useApi().post<MasterRecord>(kind.apiPath(context), body)
}

export function updateRecord(kind: KindConfig, context: KindContext, id: string, body: Record<string, unknown>): Promise<MasterRecord> {
  return useApi().put<MasterRecord>(apiPath(kind.apiPath(context), id), body)
}

/**
 * Deactivation and reactivation are verbs, never a delete (E02-R04). A kind with a change history carries the reason for the
 * change (BA ruling 2 November 2026, IFALink-k8a); the others send no body.
 */
export function setRecordActive(kind: KindConfig, context: KindContext, id: string, active: boolean, reason?: string): Promise<MasterRecord> {
  const path = apiPath(kind.apiPath(context), id, active ? 'reactivate' : 'deactivate')
  return reason === undefined ? useApi().post<MasterRecord>(path) : useApi().post<MasterRecord>(path, { reason: reason.trim() })
}

/** The message a refused action shows: what the refusal means, then the API's own explanation. */
export function refusalMessage(kind: KindConfig, error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return `This ${kind.singular} no longer exists or is outside your scope.`
  }
  if (error.status === 409 && error.code === STALE_VERSION) {
    return `This ${kind.singular} was changed by someone else since you opened it. Reload to see the latest details, then try again.`
  }
  return error.title
}
