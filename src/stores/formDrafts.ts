import type { MeView } from './session'

/**
 * ADR-0067 (IFALink-qe05): the unsaved changes of a long form, kept in this tab's `sessionStorage` only (never `localStorage`,
 * IndexedDB, a cookie or the server), so that a reload or leaving the screen does not lose them. A draft is kept per user, the
 * tenant the session acts in, form and record; it holds only the fields the user changed, never a high-sensitivity field, and
 * it is removed on save, on discard, after 24 hours and on every session boundary (sign-out, expiry, a tenant selected or its
 * view ended, another user or tenant from `GET /api/me`). Nothing here decides anything: a restored draft is typed input.
 */

/** Every draft is kept under this prefix, so that all of them can be removed at once. */
export const FORM_DRAFT_PREFIX = 'ifalink.draft.'

/** A draft older than this is never offered, and is removed when read and at start-up. */
export const FORM_DRAFT_MAX_AGE_MS = 24 * 60 * 60_000

/** The most drafts kept; the oldest goes first. */
export const FORM_DRAFT_MAX_ENTRIES = 10

/**
 * The fields classified high sensitivity in the domain model, encrypted at column level (E14-R02): the broker's and the
 * membership application's identity numbers and their assistants'. Never written to a draft, whatever the form says.
 */
export const HIGH_SENSITIVITY_FIELDS: ReadonlySet<string> = new Set(['identityNumber', 'assistantIdNumber', 'assistantIdentityNumber'])

/** Whose drafts they are: the signed-in user and the tenant the session acts in. */
export interface FormDraftOwner {
  userId: string
  tenantId: string
}

/** A draft as it is kept. */
export interface StoredFormDraft {
  /** When it was written, in milliseconds since the epoch. */
  savedAt: number
  /** The version of the record the draft started from; null for a create form. */
  version: number | null
  /** The fields the user changed, by name, without any high-sensitivity field. */
  fields: Record<string, unknown>
  /** The names (never the values) of the excluded fields the user had changed, to say they must be entered again. */
  excluded: string[]
}

/** Bumped whenever every draft is removed: a form that began before writes nothing more until it begins again. */
let generation = 0

export function formDraftGeneration(): number {
  return generation
}

/**
 * The owner of the drafts for the profile: the user and the tenant the session acts in, which for a Super User viewing a
 * tenant (ADR-0037) is that tenant. Null, so that nothing is kept, when nobody is signed in or the profile names no tenant.
 */
export function formDraftOwner(me: MeView | null): FormDraftOwner | null {
  if (me === null || me.userId === '') {
    return null
  }
  const tenantId = me.isCrossTenant === true ? (me.crossTenant?.tenantId ?? '') : me.tenantId
  return tenantId === '' ? null : { userId: me.userId, tenantId }
}

/** The key of a form's draft: the user, the tenant, the form's name and the record's identifier ("new" for a create form). */
export function formDraftKey(owner: FormDraftOwner, form: string, record: string): string {
  return FORM_DRAFT_PREFIX + JSON.stringify([owner.userId, owner.tenantId, form, record])
}

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function remove(key: string): void {
  try {
    storage()?.removeItem(key)
  } catch {
    // Nothing to remove.
  }
}

/** The keys of every draft kept. */
function draftKeys(): string[] {
  const store = storage()
  const keys: string[] = []
  if (store === null) {
    return keys
  }
  try {
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index)
      if (key?.startsWith(FORM_DRAFT_PREFIX) === true) {
        keys.push(key)
      }
    }
  } catch {
    // Storage that cannot be read keeps nothing that could be offered.
  }
  return keys
}

/** The owner a key was written for, or null for a key not in the expected form. */
function ownerOfKey(key: string): FormDraftOwner | null {
  try {
    const parts: unknown = JSON.parse(key.slice(FORM_DRAFT_PREFIX.length))
    if (Array.isArray(parts) && parts.length === 4 && parts.every((part) => typeof part === 'string')) {
      return { userId: parts[0] as string, tenantId: parts[1] as string }
    }
  } catch {
    // Not a key written here.
  }
  return null
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** The fields without any high-sensitivity field and without any file. */
function withoutExcluded(fields: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name, value]) => !HIGH_SENSITIVITY_FIELDS.has(name) && !(value instanceof Blob)))
}

/** The draft kept under the key as written, or null when it is missing, corrupt or not in the expected form. */
function parse(key: string): StoredFormDraft | null {
  if (ownerOfKey(key) === null) {
    return null
  }
  let text: string | null
  try {
    text = storage()?.getItem(key) ?? null
  } catch {
    return null
  }
  if (text === null) {
    return null
  }
  try {
    const value: unknown = JSON.parse(text)
    if (!isPlainObject(value)) {
      return null
    }
    const { savedAt, version, fields, excluded } = value
    if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || !isPlainObject(fields)) {
      return null
    }
    if (version !== null && (typeof version !== 'number' || !Number.isFinite(version))) {
      return null
    }
    if (!Array.isArray(excluded) || !excluded.every((name) => typeof name === 'string')) {
      return null
    }
    return { savedAt, version, fields: withoutExcluded(fields), excluded }
  } catch {
    return null
  }
}

function expired(draft: StoredFormDraft, now: number): boolean {
  return now - draft.savedAt >= FORM_DRAFT_MAX_AGE_MS
}

/** The draft kept under the key; a corrupt or expired one is removed and null is returned. */
export function readFormDraft(key: string, now: number = Date.now()): StoredFormDraft | null {
  const draft = parse(key)
  if (draft === null || expired(draft, now)) {
    remove(key)
    return null
  }
  return draft
}

/**
 * Keeps the draft under the key, without any high-sensitivity field or file, then removes the oldest drafts beyond the
 * limit. Storage that refuses (full, or disabled) keeps nothing; the form goes on as before.
 */
export function writeFormDraft(key: string, draft: StoredFormDraft): void {
  const store = storage()
  if (store === null) {
    return
  }
  try {
    store.setItem(key, JSON.stringify({ savedAt: draft.savedAt, version: draft.version, fields: withoutExcluded(draft.fields), excluded: [...draft.excluded] }))
  } catch {
    return
  }
  const kept = draftKeys()
    .map((name) => ({ name, draft: parse(name) }))
    .sort((first, second) => (first.draft?.savedAt ?? Number.NEGATIVE_INFINITY) - (second.draft?.savedAt ?? Number.NEGATIVE_INFINITY))
  for (const entry of kept.slice(0, Math.max(kept.length - FORM_DRAFT_MAX_ENTRIES, 0))) {
    remove(entry.name)
  }
}

export function removeFormDraft(key: string): void {
  remove(key)
}

/** Removes every draft kept in this tab, whoever kept it (sign-out, expiry, a tenant change). */
export function clearFormDrafts(): void {
  generation += 1
  for (const key of draftKeys()) {
    remove(key)
  }
}

/** Removes every draft that is corrupt or older than 24 hours (at start-up). */
export function pruneFormDrafts(now: number = Date.now()): void {
  for (const key of draftKeys()) {
    readFormDraft(key, now)
  }
}

/**
 * `GET /api/me` has answered: if any draft was kept for another user or tenant than the one it names, every draft goes. A
 * reload starts with no profile in memory, so this compares with the owner written in each key, not with the profile before.
 */
export function keepFormDraftsOnlyFor(owner: FormDraftOwner | null): void {
  const others = draftKeys().some((key) => {
    const kept = ownerOfKey(key)
    return owner === null || kept === null || kept.userId !== owner.userId || kept.tenantId !== owner.tenantId
  })
  if (others) {
    clearFormDrafts()
  }
}
