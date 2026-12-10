import { onScopeDispose, ref, watch, type Ref } from 'vue'
import {
  formDraftGeneration,
  formDraftKey,
  formDraftOwner,
  HIGH_SENSITIVITY_FIELDS,
  readFormDraft,
  removeFormDraft,
  writeFormDraft,
} from '../stores/formDrafts'
import { useSessionStore } from '../stores/session'

/** At most one write a second while the user types (ADR-0067 decision 3). */
export const FORM_DRAFT_WRITE_INTERVAL_MS = 1000

export interface FormDraftOptions<T extends object> {
  /** The form's name, part of the key. */
  form: string
  /** The record's identifier, or "new" for a create form. */
  record: () => string
  /** The form's values as they stand. */
  values: () => T
  /** Fills the form with the fields of a restored draft. */
  apply: (changes: Partial<T>) => void
  /** The form's high-sensitivity fields, never written (the domain model's classification, checked by a unit test). */
  excluded: readonly string[]
  /** What the notice calls each excluded field. */
  labels?: Readonly<Record<string, string>>
  /** The version of the record shown, on an edit form. */
  version?: () => number | null | undefined
  /** False while the form cannot be changed (an edit not started, a read-only screen): nothing is written. */
  active?: () => boolean
}

/** A draft found when the form opened, offered to the user. */
export interface FormDraftOffer {
  savedAt: number
  /** The record has a higher version than the one the draft started from. */
  changedSince: boolean
  /** What the notice calls the excluded fields the user had changed, to be entered again. */
  reenter: string[]
}

export interface FormDraft<T extends object> {
  offer: Readonly<Ref<FormDraftOffer | null>>
  /** After a restore: the excluded fields to enter again; empty otherwise. */
  reenter: Readonly<Ref<readonly string[]>>
  /** Takes the form as it stands (or the baseline given) as unchanged, and offers a draft kept for it. */
  begin(baseline?: T): void
  /** Takes the form as it stands as unchanged, without offering anything (values the API filled in). */
  rebase(): void
  restore(): void
  discard(): void
  /** After a successful save: the draft goes, and nothing more is written until the form begins again. */
  clear(): void
  dismissReenter(): void
}

function same(first: unknown, second: unknown): boolean {
  return JSON.stringify(first) === JSON.stringify(second)
}

/**
 * ADR-0067 (IFALink-qe05): keeps a long form's unsaved changes in the tab's session storage (see `stores/formDrafts`) and
 * offers them back when the form opens again. Only the fields the user changed are written, at most once a second and at once
 * when the page is hidden or the form is left; the excluded fields and files never are. A draft is offered, never applied:
 * nothing is filled until Restore. On an edit form, restoring keeps the version the screen read, so the API's version check
 * applies to the save as to any other. The warning on unsaved changes (`unsavedChanges`) is unchanged.
 */
export function useFormDraft<T extends object>(options: FormDraftOptions<T>): FormDraft<T> {
  const session = useSessionStore()
  const offer = ref<FormDraftOffer | null>(null)
  const reenter = ref<readonly string[]>([])
  const excluded = new Set([...options.excluded, ...HIGH_SENSITIVITY_FIELDS])

  /** The key the form began under; null while it has not begun or after a save. */
  let key: string | null = null
  /** The record the form began with: a form being left may already see the next route's parameters. */
  let record = ''
  let generation = 0
  let baseline: Record<string, unknown> = {}
  let timer: ReturnType<typeof setTimeout> | null = null

  function labelOf(name: string): string {
    return options.labels?.[name] ?? name
  }

  /** The key of the record for the signed-in user now, or null when nothing may be kept. */
  function keyFor(id: string): string | null {
    const owner = formDraftOwner(session.me)
    return owner === null ? null : formDraftKey(owner, options.form, id)
  }

  /** True while the form may write under the key it began with: the same user and tenant, and nothing cleared since. */
  function writable(): boolean {
    return key !== null && generation === formDraftGeneration() && key === keyFor(record) && (options.active?.() ?? true)
  }

  function cancelTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function write(): void {
    cancelTimer()
    if (!writable() || offer.value !== null || key === null) {
      return
    }
    const values = options.values() as Record<string, unknown>
    const fields: Record<string, unknown> = {}
    const names: string[] = []
    for (const [name, value] of Object.entries(values)) {
      if (same(value, baseline[name])) {
        continue
      }
      if (excluded.has(name)) {
        names.push(name)
      } else if (!(value instanceof Blob) && !(typeof FileList !== 'undefined' && value instanceof FileList)) {
        fields[name] = value
      }
    }
    if (Object.keys(fields).length === 0) {
      removeFormDraft(key)
      return
    }
    writeFormDraft(key, { savedAt: Date.now(), version: options.version?.() ?? null, fields, excluded: names })
  }

  /** A pending write is made now: the page is being hidden or the form left. */
  function flush(): void {
    if (timer !== null) {
      write()
    }
  }

  /** Writes within a second, unless a write is already waiting: at most one write a second however fast the user types. */
  function schedule(): void {
    if (timer === null && writable() && offer.value === null) {
      timer = setTimeout(write, FORM_DRAFT_WRITE_INTERVAL_MS)
    }
  }

  watch(() => JSON.stringify(options.values()), schedule)

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') {
      flush()
    }
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVisibility)
  onScopeDispose(() => {
    flush()
    cancelTimer()
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  function snapshot(values: T): Record<string, unknown> {
    return JSON.parse(JSON.stringify(values)) as Record<string, unknown>
  }

  function begin(start?: T): void {
    cancelTimer()
    offer.value = null
    reenter.value = []
    record = options.record()
    key = keyFor(record)
    generation = formDraftGeneration()
    baseline = snapshot(start ?? options.values())
    if (key === null) {
      return
    }
    const kept = readFormDraft(key)
    if (kept === null) {
      return
    }
    const version = options.version?.() ?? null
    offer.value = {
      savedAt: kept.savedAt,
      changedSince: kept.version !== null && version !== null && version > kept.version,
      reenter: kept.excluded.filter((name) => excluded.has(name)).map(labelOf),
    }
  }

  function rebase(): void {
    baseline = snapshot(options.values())
  }

  function restore(): void {
    const found = offer.value
    offer.value = null
    if (found === null || key === null) {
      return
    }
    const kept = readFormDraft(key)
    if (kept === null) {
      return
    }
    const known = options.values() as Record<string, unknown>
    const changes = Object.fromEntries(Object.entries(kept.fields).filter(([name]) => !excluded.has(name) && name in known)) as Partial<T>
    options.apply(changes)
    reenter.value = found.reenter
  }

  function discard(): void {
    offer.value = null
    cancelTimer()
    if (key !== null) {
      removeFormDraft(key)
    }
    // Anything typed while the draft was offered is kept from now on.
    schedule()
  }

  function clear(): void {
    offer.value = null
    reenter.value = []
    cancelTimer()
    if (key !== null) {
      removeFormDraft(key)
    }
    key = null
  }

  function dismissReenter(): void {
    reenter.value = []
  }

  return { offer, reenter, begin, rebase, restore, discard, clear, dismissReenter }
}
