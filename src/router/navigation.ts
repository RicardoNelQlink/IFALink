import type { IconName } from '../components/AppIcon.vue'

export interface MenuItem {
  name: string
  label: string
  to: string
  icon: IconName
  /**
   * The item shows when the user holds any of these codes (docs/spec/02-roles-and-permissions.md):
   * the permissions that grant the screens of the area. Presentation only; the API enforces them.
   */
  permissions: readonly string[]
}

/** Codes that grant an Administration screen (E01, E02, E06 and E10 screen tables). */
export const ADMINISTRATION_PERMISSIONS = [
  'admin.users',
  'admin.roles',
  'admin.permissions',
  'audit.view',
  'config.branding.manage',
  'config.masterdata.manage',
  'config.tasklibrary.manage',
  'config.sla.manage',
  'config.calendar.manage',
  'config.pdftemplate.manage',
  'config.validation.manage',
  'config.numbering.manage',
  'config.workflow.manage',
  'config.retention.manage',
  'config.notifications.manage',
  'document.legalhold.manage',
  'brokerage.manage',
  'broker.manage',
  'groupscheme.manage',
] as const

/** The main menu, in banner order. Each entry is a lazy-loaded placeholder route until its module arrives. */
export const mainMenu: readonly MenuItem[] = [
  /**
   * Shown with either dashboard (E11-R06, E11-R09): the General User and the Finance Manager have none (02-roles-and-permissions
   * section 3, OI-99), so their menu has no Dashboard (frame 59l).
   */
  { name: 'dashboard', label: 'Dashboard', to: '/', icon: 'dashboard', permissions: ['dashboard.progress.view', 'dashboard.executive.view'] },
  { name: 'cases', label: 'Cases', to: '/cases', icon: 'cases', permissions: ['content.view'] },
  { name: 'tasks', label: 'Tasks', to: '/tasks', icon: 'tasks', permissions: ['content.view'] },
  { name: 'policies', label: 'Policies', to: '/policies', icon: 'policies', permissions: ['content.view'] },
  { name: 'brokers', label: 'Brokers', to: '/brokers', icon: 'brokers', permissions: ['content.view'] },
  {
    name: 'commissions',
    label: 'Commissions',
    to: '/commissions',
    icon: 'commissions',
    permissions: ['commission.reference.manage', 'commission.calculate'],
  },
  { name: 'reports', label: 'Reports', to: '/reports', icon: 'reports', permissions: ['reports.view'] },
  {
    name: 'administration',
    label: 'Administration',
    to: '/admin',
    icon: 'administration',
    permissions: ADMINISTRATION_PERMISSIONS,
  },
  /** The Admin Portal: shown to the platform super user only (`tenant.manage`). */
  { name: 'platform', label: 'Platform', to: '/platform', icon: 'administration', permissions: ['tenant.manage'] },
]
