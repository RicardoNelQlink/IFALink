import { inlineRefusal, useApi } from '../../api/client'

/**
 * An active validation rule of a screen as `GET /api/validation-rules?screen=` serves it for immediate feedback
 * (E04-R14). `parameters` is the rule type's parameters object; `appliesOnDraft` says whether a draft save checks the
 * rule (OI-36). The API re-evaluates every rule on save and submission; what it answers is final.
 */
export interface ScreenValidationRule {
  id: string
  fieldCode: string
  ruleType: string
  severity: string
  message: string
  requiresConfirmation: boolean
  appliesOnDraft: boolean
  parameters: Record<string, unknown>
}

export interface ScreenValidationRules {
  screenCode: string
  items: ScreenValidationRule[]
}

/**
 * Reads a screen's rules. A refusal is left to the caller (a screen without its rules still works, as the API checks
 * everything on save), so the read never replaces the page.
 */
export function loadScreenRules(screenCode: string, signal?: AbortSignal): Promise<ScreenValidationRules> {
  return useApi().get<ScreenValidationRules>(`/api/validation-rules?${new URLSearchParams({ screen: screenCode }).toString()}`, inlineRefusal(signal))
}
