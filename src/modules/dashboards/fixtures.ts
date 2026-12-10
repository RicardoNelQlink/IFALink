import type { CaseTaskDashboard, ExecutiveDashboard, InitiatedCase, OpenWorkSummary, OwnWorkView, WorkloadSection } from './dashboardsApi'

const STATES = ['Breached', 'DueToday', 'DueThisWeek', 'Later', 'NoSla'] as const

/** Low-entropy dashboard fixtures for the component tests (E11). */
export function workload(total: number, counts: [number, number, number, number, number]): WorkloadSection {
  return {
    total,
    byDueState: STATES.map((dueState, index) => ({ dueState, count: counts[index] ?? 0 })),
    byBranch: [{ branchId: 'b1', branchName: 'Durban', count: total }],
    byProvider: [{ productProviderId: null, providerName: null, count: total }],
  }
}

export function openWork(total: number): OpenWorkSummary {
  return {
    total,
    byStatus: [
      { status: 'NotYetStarted', count: 1 },
      { status: 'InProgress', count: Math.max(0, total - 1) },
    ],
    byDueState: STATES.map((dueState, index) => ({ dueState, count: index === 0 ? total : 0 })),
  }
}

export function initiatedCase(id: string, caseNumber: string): InitiatedCase {
  return {
    id,
    caseNumber,
    caseType: 'NewBusiness',
    status: 'InProgress',
    title: `Case ${caseNumber}`,
    policyId: null,
    branchId: null,
    branchName: 'Durban',
    productProviderId: null,
    providerName: 'Example Provider',
    assigneeUserId: null,
    assigneeName: 'Pat Example',
    createdAt: '2026-10-01T08:00:00Z',
    membershipOutcome: null,
    tasks: [
      { id: `${id}-t1`, taskNumber: 'T-0001', title: 'Capture', status: 'InProgress', dueDate: '2026-10-30', isSlaBreached: true, assigneeUserId: null, assigneeName: null },
    ],
  }
}

export function ownView(overrides: Partial<OwnWorkView['initiated']> = {}): OwnWorkView {
  return {
    openCases: workload(7, [1, 2, 0, 3, 1]),
    openTasks: workload(4, [0, 1, 1, 2, 0]),
    initiated: {
      staffRecordId: 'staff-1',
      caseCount: 1,
      limit: 25,
      nextCursor: null,
      openCases: openWork(2),
      openTasks: openWork(3),
      cases: [initiatedCase('c1', 'NB-26-00001')],
      policies: [{ id: 'p1', policyId: 1001, policyNumber: 'P-100', clientSurname: 'Example', status: 'Submitted', dateSubmitted: '2026-10-02', caseIds: ['c1'] }],
      ...overrides,
    },
    caseStates: { notYetStarted: 1, inProgress: 2, slaBreached: 1, completed: 9 },
  }
}

const FILTERS = { from: '2026-10-28', to: '2026-10-28', branchId: null, branchName: null, productProviderId: null, providerName: null, caseType: null, status: null }

export function managerDashboard(overrides: Partial<CaseTaskDashboard> = {}): CaseTaskDashboard {
  return {
    view: 'Manager',
    views: ['Manager'],
    asOn: '2026-10-28',
    filters: FILTERS,
    manager: {
      tenantWide: false,
      newCases: [{ branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', count: 5 }],
      tasks: [{ branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', created: 3, completed: 2, outstanding: 4 }],
      slaBreaches: [{ assigneeUserId: 'u1', assigneeName: 'Karen Example', tasks: 3, cases: 1 }],
      caseStates: { notYetStarted: 6, inProgress: 11, slaBreached: 2, completed: 4 },
    },
    own: null,
    ...overrides,
  }
}

export function ownDashboard(overrides: Partial<CaseTaskDashboard> = {}): CaseTaskDashboard {
  return {
    view: 'Own',
    views: ['Own'],
    asOn: '2026-10-28',
    filters: { ...FILTERS, from: '2026-09-29' },
    manager: null,
    own: ownView(),
    ...overrides,
  }
}

export function executiveDashboard(overrides: Partial<ExecutiveDashboard> = {}): ExecutiveDashboard {
  return {
    asOn: '2026-10-28',
    filters: { ...FILTERS, from: '2026-01-01', to: '2026-02-28' },
    tenantWide: true,
    months: [
      { index: 0, start: '2026-01-01', end: '2026-01-31' },
      { index: 1, start: '2026-02-01', end: '2026-02-28' },
    ],
    businessActivity: [
      { month: 1, caseType: 'NewBusiness', branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', submitted: 2, submittedValue: 24000, issued: 1, issuedValue: 12000 },
    ],
    servicing: [{ month: 0, servicingTypeId: 's1', servicingTypeName: 'Beneficiary change', productProviderId: 'p1', providerName: 'Sanlam', opened: 1, completed: 0 }],
    cases: [{ caseType: 'Servicing', branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', opened: 3, completed: 1 }],
    tasks: [{ branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', created: 4, completed: 4, outstanding: 0 }],
    slaPerformance: [
      { branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', tasksCompleted: 4, tasksWithinSla: 3, tasksWithinSlaPercent: 75, taskBreaches: 1, casesCompleted: 0, casesWithinSla: 0, casesWithinSlaPercent: null, caseBreaches: 0 },
    ],
    trends: [
      { month: 0, submitted: 0, submittedValue: 0, issued: 0, issuedValue: 0, servicingOpened: 1, servicingCompleted: 0, casesOpened: 1, casesCompleted: 0, tasksCreated: 0, tasksCompleted: 0, tasksOutstanding: 0, tasksWithinSlaPercent: null, taskBreaches: 0, casesWithinSlaPercent: null, caseBreaches: 0 },
      { month: 1, submitted: 2, submittedValue: 24000, issued: 1, issuedValue: 12000, servicingOpened: 0, servicingCompleted: 0, casesOpened: 2, casesCompleted: 1, tasksCreated: 4, tasksCompleted: 4, tasksOutstanding: 0, tasksWithinSlaPercent: 75, taskBreaches: 1, casesWithinSlaPercent: null, caseBreaches: 0 },
    ],
    ...overrides,
  }
}
