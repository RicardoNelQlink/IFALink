import { HUB_KINDS } from './masterdata/kinds'

/** One screen in an administration side menu, shown to the holders of its permission. */
export interface AdminMenuItem {
  to: string
  label: string
  permissions: readonly string[]
}

export interface AdminMenuGroup {
  id: 'master-data' | 'configuration'
  label: string
  items: readonly AdminMenuItem[]
}

/**
 * The side menus of the administration screens (frames 14, 33 to 38 and 42): one for the master data kinds and one for
 * the configuration screens. A screen under one of their paths (a list, a record, an add page) shows its group's menu.
 */
export const ADMIN_MENU_GROUPS: readonly AdminMenuGroup[] = [
  {
    id: 'master-data',
    label: 'Master data',
    items: HUB_KINDS.map((kind) => ({
      to: kind.uiPath({}),
      label: kind.heading ?? kind.plural.charAt(0).toUpperCase() + kind.plural.slice(1),
      permissions: [kind.permission],
    })),
  },
  {
    id: 'configuration',
    label: 'Configuration',
    items: [
      { to: '/admin/provider-configurations', label: 'Provider configuration', permissions: ['config.masterdata.manage'] },
      { to: '/admin/reference-lists', label: 'Reference lists', permissions: ['config.masterdata.manage'] },
      { to: '/admin/calendars', label: 'Business calendars', permissions: ['config.calendar.manage'] },
      { to: '/admin/task-templates', label: 'Task library', permissions: ['config.tasklibrary.manage'] },
      { to: '/admin/sla-rules', label: 'SLA rules', permissions: ['config.sla.manage'] },
      { to: '/admin/numbering', label: 'Numbering rules', permissions: ['config.numbering.manage'] },
      { to: '/admin/validation-rules', label: 'Validation rules', permissions: ['config.validation.manage'] },
      { to: '/admin/pdf-templates', label: 'PDF templates', permissions: ['config.pdftemplate.manage'] },
      { to: '/admin/retention', label: 'Retention configuration', permissions: ['config.retention.manage'] },
      { to: '/admin/notifications', label: 'Notifications', permissions: ['config.notifications.manage'] },
      { to: '/admin/rate-sets', label: 'Rate sets', permissions: ['commission.reference.manage'] },
    ],
  },
]

/** Whether a path is the item's screen or one below it (a record, an add page). */
export function isUnder(path: string, to: string): boolean {
  return path === to || path.startsWith(`${to}/`)
}

/** The menu a path belongs to; products sit under their product provider. */
export function menuGroupFor(path: string): AdminMenuGroup | undefined {
  return ADMIN_MENU_GROUPS.find((group) => group.items.some((item) => isUnder(path, item.to)))
}
