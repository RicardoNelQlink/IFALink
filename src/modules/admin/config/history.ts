import { useApi } from '../../../api/client'
import type { KeysetPage } from '../../../composables/useKeysetList'
import { recordedText, type AuditEvent } from './audit'

/**
 * One change of a configuration area's history (BA ruling 2 November 2026) as the area's `/history` endpoint serves it: who,
 * when, the record and action, the before and after values as JSON text, and the reason given.
 */
export interface ConfigurationChange {
  id: string
  occurredAt: string
  actorUserId: string | null
  /** The acting user's display name; null for a platform user's change or a user no longer found. */
  actorName: string | null
  isCrossTenant: boolean
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

/** The change history endpoints, one per configuration area, each under the permission that manages the area. */
export const HISTORY_PATHS = {
  rolePermissions: '/api/admin/role-permissions/history',
  slaRules: '/api/admin/sla-rules/history',
  taskLibrary: '/api/admin/task-library/history',
  roleCardinality: '/api/admin/role-cardinality/history',
  caseAssignmentRules: '/api/admin/case-assignment-rules/history',
  branding: '/api/admin/branding/history',
  calendars: '/api/admin/calendars/history',
  validationRules: '/api/admin/validation-rules/history',
  numberingRules: '/api/admin/numbering-rules/history',
  providerConfiguration: '/api/admin/provider-configuration/history',
  documents: '/api/admin/retention/history',
  referenceLists: '/api/admin/reference-lists/history',
  pdfTemplates: '/api/admin/pdf-templates/history',
  notificationPreferences: '/api/admin/notification-preferences/history',
} as const

/** The longest reason the API accepts for a configuration change. */
export const REASON_MAX_LENGTH = 1000

export const HISTORY_PAGE_SIZE = 50

export function historyPath(base: string, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(HISTORY_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `${base}?${params.toString()}`
}

export function fetchHistory(base: string, cursor: string | null, signal: AbortSignal): Promise<KeysetPage<ConfigurationChange>> {
  return useApi().get(historyPath(base, cursor), { signal })
}

/** The change in the shape the audit event detail shows. */
export function asAuditEvent(change: ConfigurationChange): AuditEvent {
  return { ...change, actorPlatformUserId: null, correlationId: null }
}

/** Who made the change, as the history lists it. */
export function actorLabel(change: ConfigurationChange): string {
  if (change.actorName !== null) {
    return change.actorName
  }
  if (change.isCrossTenant) {
    return 'Platform user'
  }
  return change.actorUserId === null ? 'System' : 'Unknown user'
}

/**
 * A value the change recorded for a column, after the change or, for a deletion, before it; undefined when the change did
 * not record it. Lets a history name a record the screen no longer lists (a removed public holiday).
 */
export function recordedValue(change: ConfigurationChange, column: string): string | undefined {
  return recordedText(change.afterValues, change.beforeValues, column)
}
