import type { FieldDefinition, KindConfig, MasterRecord } from './types'

/** What the form holds for each field: text, a lookup identifier or a number as text, or a flag. */
export type DraftValue = string | boolean
export type Draft = Readonly<Record<string, DraftValue>>

export function emptyDraft(kind: KindConfig): Draft {
  return Object.fromEntries(kind.fields.map((field) => [field.key, field.type === 'checkbox' ? false : '']))
}

export function draftOf(kind: KindConfig, record: MasterRecord): Draft {
  return Object.fromEntries(
    kind.fields.map((field): [string, DraftValue] => {
      const value = record[field.key]
      if (field.type === 'checkbox') {
        return [field.key, value === true]
      }
      return [field.key, typeof value === 'string' || typeof value === 'number' ? String(value) : '']
    }),
  )
}

/** Whether a field shows now: it always does, unless it depends on another field's value. */
export function isShown(field: FieldDefinition, draft: Draft): boolean {
  return field.showWhen === undefined || draft[field.showWhen.field] === field.showWhen.value
}

function valueOf(field: FieldDefinition, draft: Draft): string | number | boolean | null {
  const raw = draft[field.key]
  if (!isShown(field, draft)) {
    return null
  }
  if (field.type === 'checkbox') {
    return raw === true
  }
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text === '') {
    return null
  }
  if (field.type === 'number') {
    const number = Number(text)
    return Number.isFinite(number) ? number : null
  }
  return text
}

/**
 * The request body: every shown field, trimmed, with an empty one sent as null. The code is never
 * sent (E02-R02), nor is a field the system sets (E02-R19); on update the version read with the
 * record goes back so a stale write is refused.
 */
export function bodyOf(kind: KindConfig, draft: Draft, version?: number): Record<string, unknown> {
  const body: Record<string, unknown> = Object.fromEntries(kind.fields.filter((field) => field.readonly !== true).map((field) => [field.key, valueOf(field, draft)]))
  if (version !== undefined) {
    body['version'] = version
  }
  return body
}
