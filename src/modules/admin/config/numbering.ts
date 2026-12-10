import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'

/** A numbering rule as `GET /api/admin/numbering-rules` serves it (E02-R14). */
export interface NumberingRule {
  id: string
  entityType: string
  prefix: string | null
  padding: number
  nextValue: number
  startingValue: number | null
  /** Numbers have been issued from this rule: its next value moves only by allocation and its prefix stays; its padding may change. */
  isLocked: boolean
  /** The number the next allocation would produce. */
  nextNumber: string | null
  version: number
  /** When and by whom the membership starting value was last set (Figma frame 38); null for every other rule and until it is set. */
  startingValueSetAt?: string | null
  startingValueSetByUserId?: string | null
  startingValueSetByName?: string | null
}

export const MEMBERSHIP = 'MembershipNumber'

export const POLICY = 'Policy'

/**
 * The policy ID (six digits, no prefix) and the membership number (MEM and at least four digits) have a fixed format, which their
 * rules hold and the API refuses to change (E02-R14; BA ruling 3 November 2026, IFALink-kav).
 */
export function hasFixedFormat(rule: NumberingRule): boolean {
  return rule.entityType === POLICY || rule.entityType === MEMBERSHIP
}

/** A plain description of a fixed format, for the rule's screen. */
export function fixedFormatOf(rule: NumberingRule): string {
  return rule.entityType === MEMBERSHIP
    ? `${rule.prefix ?? ''} followed by at least ${String(rule.padding)} digits`
    : `${String(rule.padding)} digits, zero-padded, with no prefix`
}

/** Whether the screen offers a change: any change while no number has been issued; afterwards only the padding of a configurable rule. */
export function isEditable(rule: NumberingRule): boolean {
  return !rule.isLocked || !hasFixedFormat(rule)
}

export const LOCKED_CODE = 'numbering.locked'

export function loadRules(signal?: AbortSignal): Promise<{ items: NumberingRule[] }> {
  return useApi().get('/api/admin/numbering-rules', signal === undefined ? undefined : { signal })
}

export function loadRule(id: string, signal?: AbortSignal): Promise<NumberingRule> {
  return useApi().get(apiPath('/api/admin/numbering-rules', id), signal === undefined ? undefined : { signal })
}

export interface RuleDraft {
  prefix: string
  padding: string
  nextValue: string
  startingValue: string
}

export function draftOf(rule: NumberingRule): RuleDraft {
  return { prefix: rule.prefix ?? '', padding: String(rule.padding), nextValue: String(rule.nextValue), startingValue: rule.startingValue === null ? '' : String(rule.startingValue) }
}

function whole(text: string): number | null {
  return text.trim() === '' || !/^-?\d+$/.test(text.trim()) ? null : Number(text.trim())
}

/**
 * The membership rule takes its starting value only; the policy rule its next value with its fixed format; every other rule takes
 * prefix, padding and next value.
 */
export function bodyOf(rule: NumberingRule, draft: RuleDraft): Record<string, unknown> {
  if (rule.entityType === MEMBERSHIP) {
    return { version: rule.version, startingValue: whole(draft.startingValue) }
  }
  if (rule.entityType === POLICY) {
    return { version: rule.version, prefix: null, padding: rule.padding, nextValue: whole(draft.nextValue) }
  }
  return { version: rule.version, prefix: draft.prefix.trim() === '' ? null : draft.prefix.trim(), padding: whole(draft.padding), nextValue: whole(draft.nextValue) }
}

/** Every change carries the reason for it (BA ruling 2 November 2026, IFALink-k7b); the API refuses one without. */
export function saveRule(rule: NumberingRule, draft: RuleDraft, reason: string): Promise<NumberingRule> {
  return useApi().put(apiPath('/api/admin/numbering-rules', rule.id), { ...bodyOf(rule, draft), reason: reason.trim() })
}
