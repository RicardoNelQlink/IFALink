import { useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/**
 * A tenant's reporting as the Admin Portal reads and acts on it (ADR-0060 decision 5, frames 61l to 61o), in the shapes of
 * `GET /api/platform/tenants/{id}/reporting` and `POST .../reporting/rebuild` (`tenant.manage`, platform super users only).
 * Money arrives as a JSON number with two decimals; it is only shown, never calculated with.
 */

/** One money column's total over the rows compared: operational against reporting. */
export interface ReconciledTotal {
  column: string
  source: number
  reporting: number
  /** Operational less reporting. */
  difference: number
}

/** One reporting table compared with its operational source. */
export interface ReconciledTable {
  table: string
  sourceRows: number
  reportingRows: number
  missing: number
  mismatched: number
  orphaned: number
  totals: ReconciledTotal[]
  differs: boolean
}

/** A reconciliation of the tenant's reporting tables with the operational tables. */
export interface ReportingReconciliation {
  reconciledAt: string
  upTo: string
  /** True when any table differs ("Differences found"). */
  differs: boolean
  tables: ReconciledTable[]
}

/** None, Pending, Running, Finished or Failed. */
export type RebuildState = 'None' | 'Pending' | 'Running' | 'Finished' | 'Failed'

/** The tenant's last rebuild. The API gives the Super User's id, not a name. */
export interface ReportingRebuild {
  state: RebuildState
  id: string | null
  reason: string | null
  requestedByPlatformUserId: string | null
  requestedAt: string | null
  startedAt: string | null
  completedAt: string | null
  failureReason: string | null
  /** The reconciliation the rebuild ran once the tables were rebuilt; null until it finished. */
  reconciliation: ReportingReconciliation | null
}

export interface TenantReporting {
  tenantId: string
  /** "Data as at": null before the tenant's first complete refresh. */
  figuresAsAt: string | null
  /** The last nightly reconciliation; null before the first nightly run. */
  lastReconciliation: ReportingReconciliation | null
  rebuild: ReportingRebuild
}

/** The bounds of the rebuild reason the API states (10 to 500 characters); it checks them again. */
export const REBUILD_REASON_MIN_LENGTH = 10
export const REBUILD_REASON_MAX_LENGTH = 500

/** 409: another rebuild of the tenant is waiting or running. */
export const PROBLEM_REBUILD_IN_PROGRESS = 'reporting.rebuild-in-progress'
/** 409: the tenant is not Active, so no tenant job runs in it. */
export const PROBLEM_TENANT_NOT_ACTIVE = 'tenant.not-active'

/** True while the worker has the rebuild to do or is doing it. */
export function rebuildInProgress(rebuild: ReportingRebuild): boolean {
  return rebuild.state === 'Pending' || rebuild.state === 'Running'
}

const TENANTS = '/api/platform/tenants'

export function loadTenantReporting(id: string, signal?: AbortSignal): Promise<TenantReporting> {
  return useApi().get<TenantReporting>(apiPath(TENANTS, id, 'reporting'), signal === undefined ? undefined : { signal })
}

/** Asks for a full rebuild of the tenant's reporting tables; audited with the reason. Answers 202 with the panel. */
export function requestReportingRebuild(id: string, reason: string): Promise<TenantReporting> {
  return useApi().post<TenantReporting>(apiPath(TENANTS, id, 'reporting', 'rebuild'), { reason: reason.trim() })
}
