import { useApi } from '../../../api/client'
import { tenantDayBound } from '../format'

/** One audit event as `GET /api/admin/audit` serves it (E01-R25). Before and after values are JSON text. */
export interface AuditEvent {
  id: string
  occurredAt: string
  actorUserId: string | null
  /** The acting user's display name; null for a system event or a user no longer found. */
  actorName?: string | null
  actorPlatformUserId: string | null
  isCrossTenant: boolean
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
  correlationId: string | null
}

export interface AuditPage {
  items: AuditEvent[]
  nextCursor: string | null
  /** How many events the filters select; set only when asked for (`includeTotal=true`, the first page of the list). */
  totalCount?: number | null
}

export interface AuditFilters {
  entityType: string
  entityId: string
  /** The acting user's identifier, chosen with the actor lookup. */
  actor: string
  /** The chosen user's display name, kept beside the identifier so the filter can show who it is. */
  actorName: string
  action: string
  /** `yyyy-MM-dd`, a South Africa Standard Time day. */
  from: string
  to: string
  crossTenant: boolean
}

export const AUDIT_PAGE_SIZE = 50

/** The actions the audit trail records (domain model 13.1). */
export const AUDIT_ACTIONS = [
  'Created',
  'Updated',
  'StatusChanged',
  'Deleted',
  'AccessRefused',
  'LoginSucceeded',
  'LoginRefused',
  'InvitationExpired',
  'AuditArchived',
  'TenantContextSelected',
  'TenantContextEnded',
  'CrossTenantView',
  'CaseCompletionOverridden',
  'AuditExported',
] as const

const GUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/

export function isGuid(value: string): boolean {
  return GUID.test(value.trim())
}

/** The path of one page. Dates are whole days in the tenant's time zone. */
export function auditPath(filters: AuditFilters, cursor: string | null): string {
  const params = new URLSearchParams()
  if (!filters.crossTenant) {
    for (const [key, value] of [
      ['entityType', filters.entityType.trim()],
      ['entityId', filters.entityId.trim()],
      ['actorUserId', filters.actor.trim()],
      ['action', filters.action],
    ] as const) {
      if (value !== '') {
        params.set(key, value)
      }
    }
  }
  if (filters.from !== '') {
    params.set('from', tenantDayBound(filters.from, 'start'))
  }
  if (filters.to !== '') {
    params.set('to', tenantDayBound(filters.to, 'end'))
  }
  params.set('limit', String(AUDIT_PAGE_SIZE))
  if (cursor !== null) {
    params.set('cursor', cursor)
  } else if (!filters.crossTenant) {
    // The count is over the filters, not the page, so the first page asks for it once; the cross-tenant report has none.
    params.set('includeTotal', 'true')
  }
  return `${filters.crossTenant ? '/api/admin/audit/cross-tenant-actions' : '/api/admin/audit'}?${params.toString()}`
}

/** The CSV export of the events the filters select (BA ruling 2 November 2026): the list's filters, without paging. */
export function auditExportPath(filters: AuditFilters): string {
  const path = auditPath({ ...filters, crossTenant: false }, null)
  const query = new URLSearchParams(path.slice(path.indexOf('?') + 1))
  query.delete('limit')
  query.delete('includeTotal')
  const text = query.toString()
  return text === '' ? '/api/admin/audit/export' : `/api/admin/audit/export?${text}`
}

/** A user of the tenant as the actor lookup lists them, whatever their status. */
export interface AuditActor {
  userId: string
  displayName: string
  email: string
  status: string
}

/** The tenant's users whose name or email starts with the search, at most 20 a page (`audit.view`). */
export function lookUpActors(search: string, cursor: string | null, signal: AbortSignal): Promise<{ items: AuditActor[]; nextCursor: string | null }> {
  const params = new URLSearchParams()
  if (search.trim() !== '') {
    params.set('search', search.trim())
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  const text = params.toString()
  return useApi().get(text === '' ? '/api/admin/audit/actors' : `/api/admin/audit/actors?${text}`, { signal })
}

export function fetchAudit(filters: AuditFilters, cursor: string | null, signal?: AbortSignal): Promise<AuditPage> {
  return useApi().get<AuditPage>(auditPath(filters, cursor), signal === undefined ? undefined : { signal })
}

export interface DiffRow {
  field: string
  before: string
  after: string
  kind: 'added' | 'removed' | 'changed' | 'same'
}

function parseObject(text: string | null): Record<string, unknown> | null {
  if (text === null || text.trim() === '') {
    return {}
  }
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function show(value: unknown): string {
  if (value === undefined) {
    return ''
  }
  return typeof value === 'string' ? value : JSON.stringify(value)
}

/**
 * Compares the before and after values field by field, changed fields first. Returns null when
 * either is not a JSON object, so the detail panel can show the raw text instead.
 */
export function diffValues(beforeText: string | null, afterText: string | null): DiffRow[] | null {
  const before = parseObject(beforeText)
  const after = parseObject(afterText)
  if (before === null || after === null) {
    return null
  }
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort((a, b) => a.localeCompare(b))
  const rows = fields.map((field): DiffRow => {
    const was = show(before[field])
    const now = show(after[field])
    const kind = !(field in before) ? 'added' : !(field in after) ? 'removed' : was === now ? 'same' : 'changed'
    return { field, before: was, after: now, kind }
  })
  return [...rows.filter((row) => row.kind !== 'same'), ...rows.filter((row) => row.kind === 'same')]
}

export function shortId(id: string | null): string {
  return id === null ? '–' : id.slice(0, 8)
}

/**
 * A text or number a change recorded for a column, from the values after the change or, for a deletion, before it; undefined
 * when neither recorded it.
 */
export function recordedText(afterValues: string | null, beforeValues: string | null, column: string): string | undefined {
  for (const text of [afterValues, beforeValues]) {
    if (text === null) {
      continue
    }
    try {
      const values: unknown = JSON.parse(text)
      if (typeof values === 'object' && values !== null && column in values) {
        const value: unknown = (values as Record<string, unknown>)[column]
        if ((typeof value === 'string' && value.trim() !== '') || typeof value === 'number') {
          return String(value)
        }
      }
    } catch {
      return undefined
    }
  }
  return undefined
}

/** The columns an audited record is named by, most specific first. */
const NAME_COLUMNS = ['title', 'name', 'display_name'] as const

/** The record's own name (a template's title, a rule's name) as the event recorded it; undefined when it recorded none. */
export function recordName(event: { beforeValues: string | null; afterValues: string | null }): string | undefined {
  for (const column of NAME_COLUMNS) {
    const found = recordedText(event.afterValues, event.beforeValues, column)
    if (found !== undefined) {
      return found
    }
  }
  return undefined
}

/** Who took the action: the user's name, a platform user (cross-tenant), or the system. */
export function actorLabel(event: AuditEvent): string {
  if (event.actorPlatformUserId !== null) {
    return `Platform user ${shortId(event.actorPlatformUserId)}`
  }
  if (event.actorUserId === null) {
    return 'System'
  }
  return event.actorName ?? 'Unknown user'
}

function words(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
}

/** The audited record as a reader names it: its type, then its recorded name or short identifier. */
export function recordLabel(event: AuditEvent): string {
  const name = recordName(event) ?? (event.entityId === null ? undefined : shortId(event.entityId))
  return name === undefined ? words(event.entityType) : `${words(event.entityType)} ${name}`
}

/** A blank value as the change summary shows it. */
function shown(value: string): string {
  return value === '' ? '(none)' : value
}

/**
 * One line saying what the event changed (frame 31's Change column): a status change as "before → after", a single
 * changed field with its values, a creation or deletion, or how many fields changed.
 */
export function changeSummary(event: AuditEvent): string {
  const record = recordLabel(event)
  if (event.action === 'Created') {
    return `${record} created`
  }
  if (event.action === 'Deleted') {
    return `${record} deleted`
  }
  const changed = (diffValues(event.beforeValues, event.afterValues) ?? []).filter((row) => row.kind !== 'same' && row.field !== 'version')
  const status = changed.find((row) => /(^|_)status$/i.test(row.field))
  if (status !== undefined) {
    return `${record}: ${shown(status.before)} → ${shown(status.after)}`
  }
  const only = changed.length === 1 ? changed[0] : undefined
  if (only !== undefined) {
    return `${record}: ${only.field} ${shown(only.before)} → ${shown(only.after)}`
  }
  return changed.length > 1 ? `${record}: ${String(changed.length)} fields changed` : record
}
