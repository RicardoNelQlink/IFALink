import { TENANT_A } from './fixtures'
import type { ReportingReconciliation, ReportingRebuild, TenantReporting } from './tenantReportingApi'

/** Obviously fake reporting for tests: round figures, low-entropy identifiers. */
export const SUPER_USER_ID = '00000000-0000-4000-8000-0000000000e1'

/** A nightly reconciliation that found the policy table three rows short and its annual premium R 2 150.00 apart. */
export function sampleReconciliation(overrides: Partial<ReportingReconciliation> = {}): ReportingReconciliation {
  return {
    reconciledAt: '2026-11-24T23:42:00Z',
    upTo: '2026-11-24T23:30:00Z',
    differs: true,
    tables: [
      {
        table: 'policy_fact',
        sourceRows: 3412,
        reportingRows: 3409,
        missing: 3,
        mismatched: 0,
        orphaned: 0,
        totals: [
          { column: 'annual_premium', source: 1284050, reporting: 1281900, difference: 2150 },
          { column: 'final_ifanet_revenue_paid', source: 412300, reporting: 412300, difference: 0 },
        ],
        differs: true,
      },
      { table: 'case_fact', sourceRows: 1284, reportingRows: 1284, missing: 0, mismatched: 0, orphaned: 0, totals: [], differs: false },
    ],
    ...overrides,
  }
}

const NO_REBUILD: ReportingRebuild = {
  state: 'None',
  id: null,
  reason: null,
  requestedByPlatformUserId: null,
  requestedAt: null,
  startedAt: null,
  completedAt: null,
  failureReason: null,
  reconciliation: null,
}

export function sampleRebuild(overrides: Partial<ReportingRebuild> = {}): ReportingRebuild {
  return {
    ...NO_REBUILD,
    state: 'Pending',
    id: '00000000-0000-4000-8000-0000000000f1',
    reason: 'Nightly reconciliation found a commission difference.',
    requestedByPlatformUserId: SUPER_USER_ID,
    requestedAt: '2026-11-25T12:20:00Z',
    ...overrides,
  }
}

export function sampleReporting(overrides: Partial<TenantReporting> = {}): TenantReporting {
  return {
    tenantId: TENANT_A.id,
    figuresAsAt: '2026-11-25T12:15:00Z',
    lastReconciliation: sampleReconciliation(),
    rebuild: NO_REBUILD,
    ...overrides,
  }
}
