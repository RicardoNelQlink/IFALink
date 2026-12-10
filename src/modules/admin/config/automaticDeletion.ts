import { useApi } from '../../../api/client'

/** What the screens show at the end of retention while the tenant has not enabled automatic deletion (FR08.4). */
export const RETAINED_INDEFINITELY = 'Retained indefinitely (automatic deletion is not enabled)'

/** What the switch says while it is off (Figma frames 42b, 42d). */
export const SWITCH_OFF_TEXT = 'Off: nothing is deleted or anonymised at the end of a retention period.'

/** What the retention periods say happens at the end of a period while automatic deletion is off (Figma frames 42b, 42d). */
export const NOTHING_DELETED_WHILE_OFF = 'nothing is deleted or anonymised while automatic deletion is off'

/** The tenant's automatic deletion setting as `GET /api/admin/retention/automatic-deletion` serves it (FR08.4). */
export interface AutomaticDeletionSetting {
  enabled: boolean
  isDefault: boolean
  /** Null while the default (not enabled) applies and nothing has been stored. */
  version: number | null
  retainedIndefinitely: boolean
  retention: string | null
}

const ROUTE = '/api/admin/retention/automatic-deletion'

export function loadAutomaticDeletion(signal?: AbortSignal): Promise<AutomaticDeletionSetting> {
  return useApi().get(ROUTE, signal === undefined ? undefined : { signal })
}

/** Every change carries the version it was read at and the reason for it; the API audits both values and the reason. */
export function saveAutomaticDeletion(enabled: boolean, version: number | null, reason: string): Promise<AutomaticDeletionSetting> {
  return useApi().put(ROUTE, { enabled, version, reason: reason.trim() })
}

/** True only when the API said so: anything else is treated as not enabled, the safe reading. */
export function isEnabled(setting: { enabled?: unknown } | null | undefined): boolean {
  return setting?.enabled === true
}
