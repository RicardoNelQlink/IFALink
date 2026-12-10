import { defineStore } from 'pinia'
import type { ApiRequest } from '../api/client'
import { useSessionStore, type MeView } from './session'

/**
 * ADR-0064 (IFALink-qe01): each main list's last first page, kept in this tab's memory only, so that a list opened again
 * shows its rows at once while it is read again. Nothing here is written to browser storage, and nothing here decides what
 * a user may see: every list still reads from the API when it opens.
 */

/** An entry older than this is never returned. */
export const LIST_CACHE_MAX_AGE_MS = 5 * 60_000

/** The most entries kept; the least recently used goes first. */
export const LIST_CACHE_MAX_ENTRIES = 20

/** A first page as it is kept: its rows, its next cursor and the list's side data (a total, the view counts). */
export interface CachedPage {
  items: unknown[]
  nextCursor: string | null
  side?: unknown
}

/**
 * Taken when a request starts, and given back to store or read its answer. It fixes who asked (the user and their tenant; no
 * one while a Super User views a tenant), the list, its filters and sort, and how often the cache had been cleared, so that an answer is only ever
 * kept under the identity and filters it was requested with, and never after a sign-out, a tenant change or a write.
 * Callers treat it as opaque.
 */
export interface ListCacheTicket {
  readonly list: string
  /** The user and their tenant; null when nobody was signed in or a Super User was viewing a tenant. */
  readonly identity: string | null
  readonly key: string
  readonly generation: number
  readonly listGeneration: number
}

interface Entry {
  list: string
  page: CachedPage
  storedAt: number
}

/**
 * The user and their own tenant. Null, so that nothing is read or kept, when nobody is signed in, when the profile names no
 * tenant (a platform session, which has no business lists), and while a Super User is viewing a tenant (ADR-0037): the API
 * answers for the one selection open on the server, which another tab can change without this tab's profile knowing, so an
 * answer could belong to another tenant than the one this tab shows.
 */
export function listCacheIdentity(me: MeView | null): string | null {
  if (me === null || me.isCrossTenant === true || (me.crossTenant ?? null) !== null) {
    return null
  }
  if (me.userId === '' || me.tenantId === '') {
    return null
  }
  return JSON.stringify([me.userId, me.tenantId])
}

/**
 * The filters and sort in one form whatever their order: object keys are sorted, and every value is tagged with its kind,
 * so that no text, however it is written, can read as another filter or another value.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return ['a', value.map(canonical)]
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return ['o', Object.keys(record).sort().map((key) => [key, canonical(record[key])])]
  }
  return value === undefined ? ['u'] : ['p', value]
}

/** Business changes that do not change any list: marking a notification read. */
function changesNoList(path: string): boolean {
  const bare = path.split('?')[0] ?? ''
  return bare === '/api/notifications' || bare.startsWith('/api/notifications/')
}

function copyOf(page: CachedPage): CachedPage {
  return page.side === undefined ? { items: [...page.items], nextCursor: page.nextCursor } : { items: [...page.items], nextCursor: page.nextCursor, side: page.side }
}

export const useListCacheStore = defineStore('listCache', () => {
  // Kept out of the store's reactive state on purpose: no screen renders from it directly, and it is never serialised.
  const entries = new Map<string, Entry>()
  /** Bumped by clear(): a ticket taken before can no longer store or read. */
  let generation = 0
  /** Bumped per list by remove(): a ticket of that list taken before can no longer store. */
  const listGenerations = new Map<string, number>()

  function currentIdentity(): string | null {
    return listCacheIdentity(useSessionStore().me)
  }

  function ticket(list: string, filters: object): ListCacheTicket {
    const identity = currentIdentity()
    return {
      list,
      identity,
      key: JSON.stringify([identity, list, canonical(filters)]),
      generation,
      listGeneration: listGenerations.get(list) ?? 0,
    }
  }

  /** True while the ticket's identity still holds and nothing has been cleared since it was taken. */
  function valid(held: ListCacheTicket): boolean {
    return held.identity !== null && held.identity === currentIdentity() && held.generation === generation
  }

  /** The entry for the ticket, if it is younger than five minutes; reading makes it the most recently used. */
  function read(held: ListCacheTicket): CachedPage | null {
    if (!valid(held)) {
      return null
    }
    const entry = entries.get(held.key)
    if (entry === undefined) {
      return null
    }
    entries.delete(held.key)
    if (Date.now() - entry.storedAt >= LIST_CACHE_MAX_AGE_MS) {
      return null
    }
    entries.set(held.key, entry)
    return copyOf(entry.page)
  }

  /** Keeps the first page answered for the ticket, unless anything was cleared since it was taken or nobody was signed in. */
  function write(held: ListCacheTicket, page: CachedPage): void {
    if (!valid(held) || held.listGeneration !== (listGenerations.get(held.list) ?? 0)) {
      return
    }
    entries.delete(held.key)
    entries.set(held.key, { list: held.list, page: copyOf(page), storedAt: Date.now() })
    while (entries.size > LIST_CACHE_MAX_ENTRIES) {
      const oldest = entries.keys().next()
      if (oldest.done === true) {
        break
      }
      entries.delete(oldest.value)
    }
  }

  /** Drops every entry of the ticket's list, whatever its filters (and whoever kept it), and refuses answers requested before. */
  function remove(held: ListCacheTicket): void {
    listGenerations.set(held.list, (listGenerations.get(held.list) ?? 0) + 1)
    for (const [key, entry] of entries) {
      if (entry.list === held.list) {
        entries.delete(key)
      }
    }
  }

  /** Drops everything and refuses every answer requested before. */
  function clear(): void {
    generation += 1
    entries.clear()
  }

  /**
   * The API client's report of a change the user made, or may have made (a request whose outcome is unknown). A change to
   * one record can change several lists (a case changes its tasks and policies), so every entry goes.
   */
  function onWritten(request: ApiRequest): void {
    if (request.method !== 'GET' && !changesNoList(request.path)) {
      clear()
    }
  }

  return { ticket, read, write, remove, clear, onWritten }
})
