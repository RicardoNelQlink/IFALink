import { useApi } from '../../../api/client'

/** What the screens show at the end of retention while the tenant's retention setting is Indefinite (ADR-0056). */
export const RETAINED_INDEFINITELY_BY_SETTING = 'Retained indefinitely'

/**
 * The tenant's retention setting as `GET /api/admin/retention/setting` serves it (ADR-0056): a period in whole years or
 * Indefinite, with the bounds a period may be set within.
 */
export interface TenantRetentionSetting {
  indefinite: boolean
  /** Null while the setting is Indefinite. */
  periodYears: number | null
  /** True while the tenant has never changed the period recorded when it was onboarded. */
  isDefault: boolean
  version: number | null
  defaultPeriodYears: number
  minimumPeriodYears: number
  maximumPeriodYears: number
  retention: string | null
}

const ROUTE = '/api/admin/retention/setting'

export function loadTenantRetention(signal?: AbortSignal): Promise<TenantRetentionSetting> {
  return useApi().get(ROUTE, signal === undefined ? undefined : { signal })
}

/**
 * Sets a period (`periodYears` a whole number) or Indefinite (`periodYears` null). Every change carries the version it was
 * read at and the reason for it; the API audits the values before and after with the reason.
 */
export function saveTenantRetention(periodYears: number | null, version: number | null, reason: string): Promise<TenantRetentionSetting> {
  return useApi().put(ROUTE, { indefinite: periodYears === null, periodYears, version, reason: reason.trim() })
}

/** True only when the API said so: anything else is treated as a period, the reading under which the dates are shown. */
export function isIndefinite(setting: { indefinite?: unknown } | null | undefined): boolean {
  return setting?.indefinite === true
}

/** The whole number of years the text gives, or null when it is not a whole number within the bounds. */
export function periodOf(text: string, minimum: number, maximum: number): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) {
    return null
  }
  const years = Number(trimmed)
  return years >= minimum && years <= maximum ? years : null
}

/** The setting in words: "Indefinite", or "7 years". */
export function settingLabel(setting: Pick<TenantRetentionSetting, 'indefinite' | 'periodYears'>): string {
  if (setting.indefinite || setting.periodYears === null) {
    return 'Indefinite'
  }
  return setting.periodYears === 1 ? '1 year' : `${String(setting.periodYears)} years`
}
