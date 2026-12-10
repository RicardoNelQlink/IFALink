import type { MaBcBranchReport, TaskCompletionReport, MaBrokerContractsReport, WhtobMonth, WhtobReport, ReportCase, ReportFreshness, ReportMenu, TasksNewBusinessReport } from './reportsApi'

/** A menu the Operational Manager sees: every report permitted. */
export function reportMenu(permitted = true): ReportMenu {
  return {
    reports: ['ma-broker-contracts', 'tasks-new-business-servicing', 'ma-bc-branch', 'whtob', 'task-completion'].map((code) => ({ code, permitted })),
    figuresAsAt: '2026-11-20T00:35:00Z',
  }
}

/** Report 1 with two Marketing Assistants, two active providers and the brokers with no Marketing Assistant. */
export function maBrokerContracts(): MaBrokerContractsReport {
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    tenantWide: true,
    providers: [
      { productProviderId: 'p1', name: 'Provider One' },
      { productProviderId: 'p2', name: 'Provider Two' },
    ],
    rows: [
      { maStaffId: 'm1', maName: 'Mary Example', contractsByProvider: [3, 1], otherProviderContracts: 0, totalContracts: 4, brokers: 2 },
      { maStaffId: 'm2', maName: 'Neil Example', contractsByProvider: [0, 2], otherProviderContracts: 0, totalContracts: 2, brokers: 1 },
      { maStaffId: null, maName: null, contractsByProvider: [1, 0], otherProviderContracts: 0, totalContracts: 1, brokers: 1 },
    ],
    totals: { maStaffId: null, maName: null, contractsByProvider: [4, 3], otherProviderContracts: 0, totalContracts: 7, brokers: 4 },
  }
}

export function reportCase(overrides: Partial<ReportCase> = {}): ReportCase {
  return {
    caseId: '11111111-1111-4111-8111-111111111111',
    caseNumber: 'NB-26-00418',
    title: 'Life cover',
    description: 'Life cover application',
    productProvider: 'Provider One',
    broker: 'B Example',
    brokerConsultant: 'Cindy Example',
    marketingAssistant: 'Mary Example',
    submittedOn: '2026-10-05',
    policyNumber: 'SL-7781204',
    policyNo: 4102,
    status: 'Completed',
    caseType: 'NewBusiness',
    createdAt: '2026-10-02T08:00:00Z',
    completedAt: '2026-10-09T08:00:00Z',
    ...overrides,
  }
}

/** Report 2 with the example figures of Appendix C (33.48%). */
export function tasksNewBusiness(overrides: Partial<TasksNewBusinessReport> = {}): TasksNewBusinessReport {
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    tenantWide: false,
    from: '2025-11-01',
    to: '2026-10-31',
    categories: [
      { caseType: 'Servicing', completed: 690, open: 36, total: 726 },
      { caseType: 'Increase', completed: 58, open: 4, total: 62 },
      { caseType: 'NewBusiness', completed: 280, open: 31, total: 311 },
      { caseType: 'Quotes', completed: 12, open: 3, total: 15 },
    ],
    totals: { caseType: 'Total', completed: 1040, open: 74, total: 1114 },
    newBusinessActivity: 373,
    newBusinessPercentage: 33.48,
    cases: [reportCase(), reportCase({ caseId: '22222222-2222-4222-8222-222222222222', caseNumber: 'IN-26-00092', status: 'InProgress', caseType: 'Increase', completedAt: null })],
    caseCount: 1114,
    page: 1,
    pageSize: 25,
    ...overrides,
  }
}

/** Report 3 with a Marketing Assistant linked to two Broker Consultants, and a second linked to one. */
export function maBcBranch(): MaBcBranchReport {
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    tenantWide: false,
    rows: [
      { maStaffId: 'm1', maName: 'Karen Example', bcStaffId: 'c1', bcName: 'Cindy Example', branchId: 'b1', branchName: 'Durban', brokers: 14 },
      { maStaffId: 'm1', maName: 'Karen Example', bcStaffId: 'c2', bcName: 'Sipho Example', branchId: 'b2', branchName: 'Pietermaritzburg', brokers: 9 },
      { maStaffId: 'm2', maName: 'Lerato Example', bcStaffId: 'c1', bcName: 'Cindy Example', branchId: 'b1', branchName: 'Durban', brokers: 3 },
    ],
  }
}

function whtobMonth(month: string, overrides: Partial<WhtobMonth> = {}): WhtobMonth {
  return { month, submitted: 0, issued: 0, issuedPercentage: null, unissued: 0, ntuOther: 0, ntuDeclined: 0, ntuFallOff: 0, lapsed: 0, ...overrides }
}

/** Report 4 for the twelve months to October 2026, with business submitted in June only (the example of E12-AC12). */
export function whtob(): WhtobReport {
  const june = { submitted: 100000, issued: 60000, issuedPercentage: 60, unissued: 20000, ntuOther: 4000, ntuDeclined: 3000, ntuFallOff: 2000, lapsed: 8000 }
  const starts = ['2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01']
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    tenantWide: false,
    from: '2025-11-01',
    to: '2026-10-31',
    months: starts.map((month) => whtobMonth(month, month === '2026-06-01' ? june : {})),
    totals: whtobMonth('2025-11-01', june),
    businessLost: [
      { code: 'FinalOffer', value: 10000, percentage: 10 },
      { code: 'OutstandingParked', value: 5000, percentage: 5 },
      { code: 'Outstanding', value: 5000, percentage: 5 },
      { code: 'Unissued', value: 20000, percentage: 20 },
      { code: 'NtuOther', value: 4000, percentage: 4 },
      { code: 'NtuDeclined', value: 3000, percentage: 3 },
      { code: 'NtuFallOff', value: 2000, percentage: 2 },
      { code: 'TotalBusinessLost', value: 29000, percentage: 29 },
      { code: 'Lapsed', value: 8000, percentage: 8 },
    ],
    issuedByMonth: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((monthValue) => ({
      monthValue,
      value: monthValue === 1 ? 40000 : monthValue === 3 ? 20000 : 0,
      percentage: monthValue === 1 ? 66.67 : monthValue === 3 ? 33.33 : 0,
    })),
  }
}

/** Report 5 with two groups and the two cases of E12-AC08. */
export function taskCompletion(overrides: Partial<TaskCompletionReport> = {}): TaskCompletionReport {
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    tenantWide: false,
    from: '2025-11-01',
    to: '2026-10-31',
    groups: [
      { productProviderId: 'p1', productProvider: 'Provider One', caseType: 'NewBusiness', completed: 214, averageDays: 6.2 },
      { productProviderId: null, productProvider: null, caseType: 'Quotes', completed: 12, averageDays: 1.3 },
    ],
    byCaseType: [
      { caseType: 'NewBusiness', completed: 214, averageDays: 6.2 },
      { caseType: 'Quotes', completed: 12, averageDays: 1.3 },
    ],
    completed: 226,
    averageDays: 5.9,
    cases: [
      { case: reportCase({ createdAt: '2026-11-13T13:00:00Z', completedAt: '2026-11-16T08:00:00Z' }), daysToComplete: 1 },
      { case: reportCase({ caseId: '22222222-2222-4222-8222-222222222222', caseNumber: 'SV-26-01169', caseType: 'Servicing', policyNo: null, policyNumber: null, createdAt: '2026-11-17T07:00:00Z', completedAt: '2026-11-17T14:00:00Z' }), daysToComplete: 0 },
    ],
    caseCount: 226,
    page: 1,
    pageSize: 25,
    ...overrides,
  }
}

/** The path the report screens read "Data as at" and the out-of-date flag from (ADR-0060 decision 2). */
export const FRESHNESS_PATH = '/api/reports/freshness'

/** The reports menu, also read by the reports side menu on every report screen to list only the reports the user may open. */
export const REPORT_MENU_PATH = '/api/reports'

/** `GET /api/reports/freshness` as the API answers it: refreshed and up to date unless overridden. */
export function reportFreshness(overrides: Partial<ReportFreshness> = {}): ReportFreshness {
  return { figuresAsAt: '2026-11-24T12:15:00Z', mayBeOutOfDate: false, refreshIntervalMinutes: 15, ...overrides }
}
