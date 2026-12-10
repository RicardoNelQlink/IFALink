import type { SelectOption } from '../../components/SelectInput.vue'

/** The seven fixed system roles (02-roles-and-permissions section 1) as the API names them. */
export interface RoleInfo {
  value: string
  label: string
  /** How the role's data scope is set, from the default role cardinality (E02-C01 to E02-C06). */
  scopeNote: string
}

export const ROLES: readonly RoleInfo[] = [
  { value: 'SystemAdministrator', label: 'System Administrator', scopeNote: 'Tenant-wide. Takes no scope assignments.' },
  { value: 'ExecutiveViewer', label: 'Executive Viewer', scopeNote: 'Tenant-wide. Takes no scope assignments.' },
  { value: 'ExecutiveAssistant', label: 'Executive Assistant', scopeNote: 'Any number of branches.' },
  {
    value: 'OperationalManager',
    label: 'Operational Manager',
    scopeNote: 'Any number of branches. Linked to an Administration Manager or Broker Sales Desk Manager staff record.',
  },
  {
    value: 'OperationalAdministrator',
    label: 'Operational Administrator',
    scopeNote:
      'Linked to a Marketing Assistant (any number of branches) or Broker Sales Desk Consultant (exactly one branch) staff record.',
  },
  { value: 'GeneralManager', label: 'General Manager', scopeNote: 'At least one branch or region, unless flagged National.' },
  { value: 'GeneralUser', label: 'General User', scopeNote: 'At most one branch.' },
]

export function roleLabel(value: string): string {
  return ROLES.find((role) => role.value === value)?.label ?? value
}

export const ROLE_OPTIONS: readonly SelectOption[] = [{ value: '', label: 'All roles' }, ...ROLES.map((role) => ({ value: role.value, label: role.label }))]

export const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'All statuses' },
  { value: 'Invited', label: 'Invited' },
  { value: 'Active', label: 'Active' },
  { value: 'Inactive', label: 'Inactive' },
]

export const SCOPE_TYPES: readonly SelectOption[] = [
  { value: 'Branch', label: 'Branch' },
  { value: 'Region', label: 'Region' },
  { value: 'Brokerage', label: 'Brokerage' },
  { value: 'Provider', label: 'Product provider' },
]

export function scopeTypeLabel(value: string): string {
  return SCOPE_TYPES.find((type) => type.value === value)?.label ?? value
}

/** What the staff record link of a user means (02-roles-and-permissions section 2, E02-C02, E02-C08). */
export const STAFF_RECORD_HINT =
  "The staff record's role type is the user's business role. Required for an Operational Administrator (Marketing Assistant or Broker Sales Desk Consultant) and an Operational Manager (Administration Manager or Broker Sales Desk Manager)."
