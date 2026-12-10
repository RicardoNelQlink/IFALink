import { useApi } from '../../../api/client'
import { humanise } from './common'

/** One cell of the Role Permission Matrix as `GET /api/admin/role-permissions` serves it. */
export interface MatrixCell {
  id: string
  systemRole: string
  permissionCode: string
  granted: boolean
  /** The staff role type a qualified cell needs; the cell applies only to users whose staff record carries it. */
  qualifier: string | null
  version: number
  /**
   * Why the tenant cannot change the cell, when it is locked: the System Administrator keeps system access, the
   * administration permissions and config.notifications.manage, which no other role may be granted. Null or absent otherwise.
   */
  lockedReason?: string | null
}

/** True for a cell the API locks; the screen shows it disabled with its reason, and the API refuses a change to it anyway. */
export function isLocked(cell: Pick<MatrixCell, 'lockedReason'> | undefined): boolean {
  return typeof cell?.lockedReason === 'string' && cell.lockedReason !== ''
}

export interface CardinalityRule {
  id: string
  systemRole: string
  scopeType: string
  allowed: boolean
  minimum: number
  maximum: number | null
  version: number
}

/**
 * One case assignment rule (`GET /api/admin/case-assignment-rules`; project owner, 28 November 2026): the roles a holder of the
 * assigning role may assign a case to, in landing precedence order.
 */
export interface CaseAssignmentRule {
  id: string
  assigningRole: string
  assignableRoles: string[]
  version: number
}

export interface MatrixArea {
  area: string
  label: string
  codes: string[]
}

export interface MatrixModel {
  roles: string[]
  areas: MatrixArea[]
  cells: ReadonlyMap<string, MatrixCell>
}

const AREA_LABELS: Readonly<Record<string, string>> = {
  admin: 'Administration',
  audit: 'Audit',
  brokerage: 'Brokerages',
  broker: 'Brokers',
  case: 'Cases',
  commission: 'Commissions',
  config: 'Configuration',
  content: 'Content',
  contract: 'Contracts',
  dashboard: 'Dashboards',
  dataset: 'Datasets',
  document: 'Documents',
  groupscheme: 'Group schemes',
  membership: 'Membership',
  notification: 'Notifications',
  payment: 'Payments',
  policy: 'Policies',
  relationship: 'Relationships',
  reports: 'Reports',
  system: 'System',
  task: 'Tasks',
}

export function cellKey(role: string, code: string): string {
  return `${role}|${code}`
}

export function areaOf(code: string): string {
  return code.split('.')[0] ?? code
}

export function areaLabel(area: string): string {
  return AREA_LABELS[area] ?? `${area.charAt(0).toUpperCase()}${area.slice(1)}`
}

/** Roles in the order the API gives them, permission codes grouped by area in catalogue order. */
export function buildMatrix(cells: readonly MatrixCell[]): MatrixModel {
  const roles: string[] = []
  const areas: MatrixArea[] = []
  const byKey = new Map<string, MatrixCell>()
  for (const cell of cells) {
    byKey.set(cellKey(cell.systemRole, cell.permissionCode), cell)
    if (!roles.includes(cell.systemRole)) {
      roles.push(cell.systemRole)
    }
    const area = areaOf(cell.permissionCode)
    let group = areas.find((candidate) => candidate.area === area)
    if (group === undefined) {
      group = { area, label: areaLabel(area), codes: [] }
      areas.push(group)
    }
    if (!group.codes.includes(cell.permissionCode)) {
      group.codes.push(cell.permissionCode)
    }
  }
  return { roles, areas, cells: byKey }
}

export function roleLabel(role: string): string {
  return humanise(role)
}

/** The body of one cell change; the version is the one read with the matrix. */
export function changeOf(cell: MatrixCell, granted: boolean): { systemRole: string; permissionCode: string; granted: boolean; version: number } {
  return { systemRole: cell.systemRole, permissionCode: cell.permissionCode, granted, version: cell.version }
}

export function loadMatrix(signal?: AbortSignal): Promise<{ items: MatrixCell[] }> {
  return useApi().get('/api/admin/role-permissions', signal === undefined ? undefined : { signal })
}

/** Sends every pending change, all or none, with the reason for them (BA ruling 2 November 2026). */
export function saveMatrix(changes: ReturnType<typeof changeOf>[], reason: string): Promise<{ items: MatrixCell[] }> {
  return useApi().put('/api/admin/role-permissions', { changes, reason: reason.trim() })
}

export function loadCardinality(signal?: AbortSignal): Promise<{ items: CardinalityRule[] }> {
  return useApi().get('/api/admin/role-cardinality', signal === undefined ? undefined : { signal })
}

/** Sends the changed rules, all or none, with the reason for them (BA ruling 2 November 2026, IFALink-k7b). */
export function saveCardinality(rules: CardinalityRule[], reason: string): Promise<{ items: CardinalityRule[] }> {
  return useApi().put('/api/admin/role-cardinality', {
    changes: rules.map((rule) => ({ systemRole: rule.systemRole, scopeType: rule.scopeType, allowed: rule.allowed, minimum: rule.minimum, maximum: rule.maximum, version: rule.version })),
    reason: reason.trim(),
  })
}

export function loadCaseAssignmentRules(signal?: AbortSignal): Promise<{ items: CaseAssignmentRule[] }> {
  return useApi().get('/api/admin/case-assignment-rules', signal === undefined ? undefined : { signal })
}

/** Sends the changed rules, all or none, each with the whole list of roles it assigns to, and the reason for them. */
export function saveCaseAssignmentRules(rules: CaseAssignmentRule[], reason: string): Promise<{ items: CaseAssignmentRule[] }> {
  return useApi().put('/api/admin/case-assignment-rules', {
    changes: rules.map((rule) => ({ assigningRole: rule.assigningRole, assignableRoles: rule.assignableRoles, version: rule.version })),
    reason: reason.trim(),
  })
}
