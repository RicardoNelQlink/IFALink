import { percentFromValue } from '../../format/percent'
import { useApi, type DownloadedFile } from '../../api/client'

/** The five standard reports (FR12.2, E12 section 2), as the API's routes name them. */
export const REPORT_CODES = ['ma-broker-contracts', 'tasks-new-business-servicing', 'ma-bc-branch', 'whtob', 'task-completion'] as const
export type ReportCode = (typeof REPORT_CODES)[number]

export interface ReportInfo {
  code: ReportCode
  /** "Report 1" to "Report 5". */
  number: string
  title: string
  description: string
  /** The route of the report's screen; null until the screen is built. */
  to: string | null
}

/** The reports of the menu (frame 59), in the order of the specification. */
export const REPORTS: readonly ReportInfo[] = [
  {
    code: 'ma-broker-contracts',
    number: 'Report 1',
    title: 'MA vs Broker Contracts vs Brokers',
    description: 'Broker contracts per Marketing Assistant under each product provider, and the brokers each MA supports.',
    to: '/reports/ma-broker-contracts',
  },
  {
    code: 'tasks-new-business-servicing',
    number: 'Report 2',
    title: 'Tasks, New Business vs Servicing',
    description: 'Cases in the period by category (Existing Business, Increase, New Business, Quotes), completed and open, with the New Business percentage.',
    to: '/reports/tasks-new-business-servicing',
  },
  {
    code: 'ma-bc-branch',
    number: 'Report 3',
    title: 'MA vs BC vs Branch',
    description: "Each Marketing Assistant, the Broker Consultants linked to them through active brokers, and each BC's branch.",
    to: '/reports/ma-bc-branch',
  },
  {
    code: 'whtob',
    number: 'Report 4',
    title: 'WHTOB',
    description: 'What happened to our business: submitted, issued, business lost and lapsed by submission month, over 12 months.',
    to: '/reports/whtob',
  },
  {
    code: 'task-completion',
    number: 'Report 5',
    title: 'Task Completion',
    description: 'Completed cases and tasks in the period with the business days to complete, by provider and case type.',
    to: '/reports/task-completion',
  },
]

export function reportTitle(report: ReportInfo): string {
  return `${report.number}: ${report.title}`
}

/** `GET /api/reports`: the menu, with whether the caller may open each report (E12-R05) and how fresh the figures are. */
export interface ReportMenu {
  reports: { code: string; permitted: boolean }[]
  /** The instant the organisation's figures are as at; null before the first refresh. */
  figuresAsAt: string | null
}

export function fetchReportMenu(signal?: AbortSignal): Promise<ReportMenu> {
  return useApi().get<ReportMenu>('/api/reports', signal === undefined ? undefined : { signal })
}

export interface ReportProvider {
  productProviderId: string
  name: string
}

export interface MaBrokerContractsRow {
  maStaffId: string | null
  /** Null for brokers with no Marketing Assistant, and for the totals row. */
  maName: string | null
  /** In the order of the report's providers. */
  contractsByProvider: number[]
  otherProviderContracts: number
  totalContracts: number
  brokers: number
}

/** Report 1 (E12 section 2.1) as `GET /api/reports/ma-broker-contracts` returns it. */
export interface MaBrokerContractsReport {
  figuresAsAt: string | null
  tenantWide: boolean
  providers: ReportProvider[]
  rows: MaBrokerContractsRow[]
  totals: MaBrokerContractsRow
}

/** The filters of Report 1, as the route query holds them; an empty string is "not chosen". */
export interface MaBrokerContractsFilters {
  asAt: string
  branchId: string
  maStaffId: string
}

function withQuery(path: string, params: URLSearchParams): string {
  const text = params.toString()
  return text === '' ? path : `${path}?${text}`
}

function maBrokerContractsParams(filters: MaBrokerContractsFilters): URLSearchParams {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) {
    if (value !== '') {
      params.set(name, value)
    }
  }
  return params
}

export function maBrokerContractsPath(filters: MaBrokerContractsFilters): string {
  return withQuery('/api/reports/ma-broker-contracts', maBrokerContractsParams(filters))
}

export function maBrokerContractsExportPath(filters: MaBrokerContractsFilters): string {
  return withQuery('/api/reports/ma-broker-contracts/export', maBrokerContractsParams(filters))
}

export function fetchMaBrokerContracts(filters: MaBrokerContractsFilters, signal?: AbortSignal): Promise<MaBrokerContractsReport> {
  return useApi().get<MaBrokerContractsReport>(maBrokerContractsPath(filters), signal === undefined ? undefined : { signal })
}

/** A report's filters as query parameters: the chosen ones only. */
export function reportQuery(path: string, filters: Readonly<Record<string, string>>): string {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) {
    if (value !== '') {
      params.set(name, value)
    }
  }
  return withQuery(path, params)
}

/** A report's export: its filters without the page of the detail list. */
export function reportExportPath(path: string, filters: Readonly<Record<string, string>>): string {
  return reportQuery(`${path}/export`, { ...filters, page: '' })
}

export function fetchReport<T>(path: string, filters: Readonly<Record<string, string>>, signal?: AbortSignal): Promise<T> {
  return useApi().get<T>(reportQuery(path, filters), signal === undefined ? undefined : { signal })
}

/** The four categories of Report 2 as the report names them (E12 section 2.2). */
export function categoryLabel(caseType: string): string {
  switch (caseType) {
    case 'Servicing':
      return 'Existing Business (Servicing)'
    case 'NewBusiness':
      return 'New Business'
    default:
      return caseType
  }
}

export interface CaseCategory {
  caseType: string
  completed: number
  open: number
  total: number
}

/** One case of a report's detail list. */
export interface ReportCase {
  caseId: string
  caseNumber: string
  title: string
  description: string | null
  productProvider: string | null
  broker: string | null
  brokerConsultant: string | null
  marketingAssistant: string | null
  submittedOn: string | null
  policyNumber: string | null
  policyNo: number | null
  status: string
  caseType: string
  createdAt: string
  completedAt: string | null
}

/** Report 2 (E12 section 2.2) as `GET /api/reports/tasks-new-business-servicing` returns it. */
export interface TasksNewBusinessReport {
  figuresAsAt: string | null
  tenantWide: boolean
  from: string
  to: string
  categories: CaseCategory[]
  totals: CaseCategory
  newBusinessActivity: number
  /** A percentage to two decimals; null when there is no case. */
  newBusinessPercentage: number | null
  cases: ReportCase[]
  caseCount: number
  page: number
  pageSize: number
}

export const TASKS_NEW_BUSINESS_PATH = '/api/reports/tasks-new-business-servicing'

export interface MaBcBranchRow {
  maStaffId: string
  maName: string
  bcStaffId: string
  bcName: string
  branchId: string | null
  branchName: string | null
  brokers: number
}

/** Report 3 (E12 section 2.3) as `GET /api/reports/ma-bc-branch` returns it: the links, by Marketing Assistant and then Broker Consultant. */
export interface MaBcBranchReport {
  figuresAsAt: string | null
  tenantWide: boolean
  rows: MaBcBranchRow[]
}

export const MA_BC_BRANCH_PATH = '/api/reports/ma-bc-branch'

/** One submission month of WHTOB, or the totals. Values are annualised premiums in rand. */
export interface WhtobMonth {
  month: string
  submitted: number
  issued: number
  /** B/A as a percentage; null when nothing was submitted. */
  issuedPercentage: number | null
  unissued: number
  ntuOther: number
  ntuDeclined: number
  ntuFallOff: number
  lapsed: number
}

export interface WhtobCategory {
  code: string
  value: number
  percentage: number | null
}

export interface WhtobIssueMonth {
  monthValue: number
  value: number
  percentage: number | null
}

/** Report 4 (E12 section 2.4) as `GET /api/reports/whtob` returns it. */
export interface WhtobReport {
  figuresAsAt: string | null
  tenantWide: boolean
  from: string
  to: string
  months: WhtobMonth[]
  totals: WhtobMonth
  businessLost: WhtobCategory[]
  issuedByMonth: WhtobIssueMonth[]
  /** Drill-down (E12 section 2.6): the applications behind the figure asked for; absent or null when none was. */
  drill?: WhtobApplications | null
}

/**
 * One application behind a WHTOB figure: a submitted policy with its annualised value, or an Increase (`isIncrease`, client
 * ruling 12) with the value of its increase, the day it was captured as `dateSubmitted` and the day its case was completed as
 * `dateAccepted`. Either opens the policy.
 */
export interface WhtobApplication {
  policyId: string
  policyNo: number
  policyNumber: string | null
  productProvider: string | null
  broker: string | null
  dateSubmitted: string
  dateAccepted: string | null
  status: string | null
  value: number
  isIncrease: boolean
}

export interface WhtobApplications {
  month: string
  issued: boolean
  applications: WhtobApplication[]
  count: number
  page: number
  pageSize: number
}

export const WHTOB_PATH = '/api/reports/whtob'

const WHTOB_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  FinalOffer: 'Final Offer (FO)',
  OutstandingParked: 'Outstanding Parked (OP)',
  Outstanding: 'Outstanding (O)',
  Unissued: 'Un-issued (FO + OP + O)',
  NtuOther: 'NTU Other',
  NtuDeclined: 'NTU Declined',
  NtuFallOff: 'NTU Fall-Off',
  TotalBusinessLost: 'Total business lost',
  Lapsed: 'Lapsed (L), not in the total',
}

export function whtobCategoryLabel(code: string): string {
  return WHTOB_CATEGORY_LABELS[code] ?? code
}

/** A percentage of a report to one decimal; empty when there is none. */
export function formatPercentage(value: number | null): string {
  return percentFromValue(value, { decimals: 1 }) ?? ''
}

export interface TaskCompletionGroup {
  productProviderId: string | null
  productProvider: string | null
  caseType: string
  completed: number
  /** Average business days to complete, to one decimal. */
  averageDays: number
}

export interface TaskCompletionCaseType {
  caseType: string
  completed: number
  averageDays: number
}

export interface CompletedCase {
  case: ReportCase
  /** Whole business days from the creation date to the completion date; the creation date is not counted. */
  daysToComplete: number
}

/** Report 5 (E12 section 2.5) as `GET /api/reports/task-completion` returns it. */
export interface TaskCompletionReport {
  figuresAsAt: string | null
  tenantWide: boolean
  from: string
  to: string
  groups: TaskCompletionGroup[]
  byCaseType: TaskCompletionCaseType[]
  completed: number
  averageDays: number | null
  cases: CompletedCase[]
  caseCount: number
  page: number
  pageSize: number
}

export const TASK_COMPLETION_PATH = '/api/reports/task-completion'

/** A background export as its requesting user sees it (ADR-0057 decision 9). */
export interface ReportExport {
  id: string
  reportCode: string
  fileName: string
  status: 'Pending' | 'Running' | 'Ready' | 'Failed'
  failureReason: string | null
  sizeBytes: number | null
  requestedAt: string
  completedAt: string | null
  expiresAt: string
}

export function fetchReportExports(signal?: AbortSignal): Promise<{ exports: ReportExport[] }> {
  return useApi().get<{ exports: ReportExport[] }>('/api/reports/exports', signal === undefined ? undefined : { signal })
}

/** A Ready export's file, streamed by the API after it logs the download (E12-R04, ADR-0063); no storage link is involved. */
export function downloadReportExport(id: string): Promise<DownloadedFile> {
  return useApi().download(`/api/reports/exports/${encodeURIComponent(id)}/content`)
}

const EXPORT_STATUS_LABELS: Readonly<Record<ReportExport['status'], string>> = {
  Pending: 'Waiting to start',
  Running: 'Being prepared',
  Ready: 'Ready',
  Failed: 'Failed',
}

export function exportStatusLabel(status: ReportExport['status']): string {
  return EXPORT_STATUS_LABELS[status]
}

/** `GET /api/reports/freshness` (ADR-0060 decision 2): "Data as at" and whether the figures may be out of date. */
export interface ReportFreshness {
  /** The time of the organisation's last completed refresh; null before the first. */
  figuresAsAt: string | null
  /** True when the refresh that should have run has not, so the screen shows the out-of-date notice. */
  mayBeOutOfDate: boolean
  /** The business-hours refresh interval, in minutes. */
  refreshIntervalMinutes: number
}

export function fetchReportFreshness(signal?: AbortSignal): Promise<ReportFreshness> {
  return useApi().get<ReportFreshness>('/api/reports/freshness', signal === undefined ? undefined : { signal })
}

/** `POST /api/reports/refresh` (ADR-0060 decision 3): asks for the organisation's figures to be refreshed; 202 with when it was asked. */
export function requestReportRefresh(): Promise<{ requestedAt: string }> {
  return useApi().post<{ requestedAt: string }>('/api/reports/refresh')
}

/** The permission that offers "Refresh report" (ADR-0060 decision 3; its holders are confirmed with OI-97). The API enforces it. */
export const REPORTS_REFRESH_PERMISSION = 'reports.refresh'

/** The problem code of a refresh over the organisation's hourly limit. */
export const REFRESH_LIMITED_CODE = 'report.refresh-limited'
