import { inlineRefusal, useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'

export interface SlaRule {
  id: string
  name: string
  businessDays: number
  /**
   * `AdHocDefault` for the default of ad hoc tasks, `Case` for the SLA of a whole Servicing or Quotes case (domain
   * model 3.8), `TaskTemplate` for the others. The screen creates task template and case rules (BA ruling 3 November 2026).
   */
  appliesTo: string
  isActive: boolean
  version: number
}

export const AD_HOC_DEFAULT = 'AdHocDefault'
export const TASK_TEMPLATE_RULE = 'TaskTemplate'
export const CASE_RULE = 'Case'

/** `inline` leaves a refusal to the caller: the choice lists read the rules from screens that do not hold the SLA rules permission. */
export function loadSlaRules(signal?: AbortSignal, refusal?: 'inline'): Promise<{ items: SlaRule[] }> {
  return useApi().get('/api/admin/sla-rules', refusal === 'inline' ? inlineRefusal(signal) : signal === undefined ? undefined : { signal })
}

/** Every change carries the reason for it (BA ruling 2 November 2026); the API refuses one without. */
export function createSlaRule(name: string, businessDays: number | null, appliesTo: string, reason: string): Promise<SlaRule> {
  return useApi().post('/api/admin/sla-rules', { name: name.trim(), businessDays, appliesTo, reason: reason.trim() })
}

export function updateSlaRule(rule: SlaRule, change: { name: string; businessDays: number | null; isActive: boolean; reason: string }): Promise<SlaRule> {
  return useApi().put(apiPath('/api/admin/sla-rules', rule.id), {
    version: rule.version,
    name: change.name.trim(),
    businessDays: change.businessDays,
    isActive: change.isActive,
    reason: change.reason.trim(),
  })
}

/** A whole number of business days, or null when the text is not one (the API then names the field). */
export function parseDays(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null
}
