import { inlineRefusal, useApi } from './client'
import { apiPath } from './path'

/** An entry of a picker list (`GET /api/lookups/{list}`): active records the caller's scope allows. */
export interface LookupItem {
  id: string
  code: string
  name: string
}

export interface LookupPage {
  items: LookupItem[]
  nextCursor: string | null
}

export const LOOKUP_PAGE_SIZE = 50
const RESOLVE_PAGE_SIZE = 200
const RESOLVE_MAX_PAGES = 10

/**
 * Narrows a lookup list to the records under a parent (E02 section 10): products by provider, brokerages by branch, brokers by
 * brokerage or branch. An empty value narrows nothing.
 */
export interface LookupNarrowing {
  providerId?: string
  branchId?: string
  brokerageId?: string
}

const NARROWING_KEYS = ['providerId', 'branchId', 'brokerageId'] as const

export function fetchLookup(list: string, query: { search?: string; cursor?: string | null; limit?: number; roleType?: string } & LookupNarrowing, signal?: AbortSignal, refusal?: 'inline'): Promise<LookupPage> {
  const params = new URLSearchParams({ limit: String(query.limit ?? LOOKUP_PAGE_SIZE) })
  if (query.search !== undefined && query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  for (const key of NARROWING_KEYS) {
    const value = query[key]
    if (value !== undefined && value !== '') {
      params.set(key, value)
    }
  }
  if (query.roleType !== undefined && query.roleType !== '') {
    params.set('roleType', query.roleType)
  }
  if (query.cursor !== undefined && query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return useApi().get<LookupPage>(`${apiPath('/api/lookups', list)}?${params.toString()}`, refusal === 'inline' ? inlineRefusal(signal) : signal === undefined ? undefined : { signal })
}

/**
 * The API has no read by identifier, so the names of records already chosen are found by reading the
 * list in large pages until every identifier has turned up (or the list, or the page limit, ends).
 * An identifier that never turns up (a deactivated record, or one outside the caller's scope) is absent.
 */
export async function resolveLookupNames(list: string, ids: readonly string[], signal?: AbortSignal, roleType?: string): Promise<Map<string, LookupItem>> {
  const wanted = new Set(ids)
  const found = new Map<string, LookupItem>()
  let cursor: string | null = null
  for (let page = 0; page < RESOLVE_MAX_PAGES && found.size < wanted.size; page += 1) {
    const result: LookupPage = await fetchLookup(list, { cursor, limit: RESOLVE_PAGE_SIZE, ...(roleType === undefined ? {} : { roleType }) }, signal)
    for (const item of result.items) {
      if (wanted.has(item.id)) {
        found.set(item.id, item)
      }
    }
    if (result.nextCursor === null) {
      break
    }
    cursor = result.nextCursor
  }
  return found
}
