import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'

/**
 * One notification type as `GET /api/admin/notification-preferences` serves it (BRS v1.7, Configuration and Master Data,
 * "Notifications"): whether it is mandatory and why, whether it is generated in the tenant, and the version to send back with
 * a change (null for a mandatory type, which has no row; every optional type has its row from onboarding).
 */
export interface NotificationPreference {
  type: string
  name: string
  description: string
  mandatory: boolean
  mandatoryReason: string | null
  enabled: boolean
  version: number | null
  /** The preference's record, which the change history names; null for a mandatory type. */
  id: string | null
}

/** The tenant's preferences: every notification type, the mandatory ones first. */
export interface NotificationPreferences {
  items: NotificationPreference[]
}

/** One optional type to set, with the version it was read at. */
export interface NotificationPreferenceChange {
  type: string
  enabled: boolean
  version: number | null
}

const ROUTE = '/api/admin/notification-preferences'

export function loadNotificationPreferences(signal?: AbortSignal): Promise<NotificationPreferences> {
  return useApi().get(ROUTE, signal === undefined ? undefined : { signal })
}

/**
 * Switches optional types on or off. Every change carries the version each type was read at and the reason for it; the API
 * audits each type changed with its values before and after, and refuses a mandatory type.
 */
export function saveNotificationPreferences(changes: NotificationPreferenceChange[], reason: string): Promise<NotificationPreferences> {
  return useApi().put(ROUTE, { preferences: changes, reason: reason.trim() })
}

/** A tenant's preferences for the Super User in the Admin Portal (`tenant.manage`): read only. */
export function loadTenantNotificationPreferences(tenantId: string, signal?: AbortSignal): Promise<NotificationPreferences> {
  return useApi().get(apiPath('/api/platform/tenants', tenantId, 'notification-preferences'), signal === undefined ? undefined : { signal })
}

/** The optional types whose draft differs from what is stored, as the API takes them. */
export function changedPreferences(items: readonly NotificationPreference[], draft: Readonly<Record<string, boolean>>): NotificationPreferenceChange[] {
  return items
    .filter((item) => !item.mandatory && draft[item.type] !== undefined && draft[item.type] !== item.enabled)
    .map((item) => ({ type: item.type, enabled: draft[item.type] === true, version: item.version }))
}

/** The draft a screen starts from: every type as stored, a mandatory type always on. */
export function draftOf(items: readonly NotificationPreference[]): Record<string, boolean> {
  return Object.fromEntries(items.map((item) => [item.type, item.mandatory || item.enabled]))
}

/** True only for a response that lists types; anything else shows the empty state rather than a guess. */
export function hasPreferences(data: unknown): boolean {
  const items = (data as { items?: unknown } | null)?.items
  return Array.isArray(items) && items.length > 0
}
