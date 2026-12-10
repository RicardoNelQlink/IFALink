import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KeysetPage } from '../../../composables/useKeysetList'
import type { ReferenceEntry } from './referenceTables'

const ROUTE = '/api/commissions/rate-sets'
const PAGE_SIZE = 100

function tablePath(rateSetId: string, table: string, ...rest: string[]): string {
  return apiPath(ROUTE, rateSetId, 'tables', table, ...rest)
}

/** One page of a table's entries, active and inactive, in the API's order. */
export function loadEntries(rateSetId: string, table: string, cursor: string | null, signal?: AbortSignal): Promise<KeysetPage<ReferenceEntry>> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<KeysetPage<ReferenceEntry>>(`${tablePath(rateSetId, table)}?${params.toString()}`, signal === undefined ? undefined : { signal })
}

export function createEntry(rateSetId: string, table: string, body: Record<string, unknown>): Promise<ReferenceEntry> {
  return useApi().post<ReferenceEntry>(tablePath(rateSetId, table), body)
}

export function updateEntry(rateSetId: string, table: string, entryId: string, body: Record<string, unknown>): Promise<ReferenceEntry> {
  return useApi().put<ReferenceEntry>(tablePath(rateSetId, table, entryId), body)
}

/** An entry is never deleted: it is deactivated, and may be activated again unless that would duplicate an active entry. */
export function setEntryActive(rateSetId: string, table: string, entryId: string, active: boolean): Promise<ReferenceEntry> {
  return useApi().post<ReferenceEntry>(tablePath(rateSetId, table, entryId, active ? 'activate' : 'deactivate'))
}

/** Every entry of a table, read page by page: for the lists that are filtered here and the choices a form offers. */
export async function loadAllEntries(rateSetId: string, table: string, signal?: AbortSignal): Promise<ReferenceEntry[]> {
  const entries: ReferenceEntry[] = []
  let cursor: string | null = null
  do {
    const page: KeysetPage<ReferenceEntry> = await loadEntries(rateSetId, table, cursor, signal)
    entries.push(...page.items)
    cursor = page.nextCursor
  } while (cursor !== null)
  return entries
}
