import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../../api/path'

/**
 * The configuration and governance routes: role permissions, audit viewer, branding, numbering
 * rules, business calendars and SLA rules. Every route is lazy-loaded and shows to the holders of
 * the screen's permission (presentation only; the API decides every request again).
 */
export const configRoutes: RouteRecordRaw[] = [
  {
    path: '/admin/role-permissions',
    name: 'admin-role-permissions',
    component: () => import('./RolePermissionsView.vue'),
    meta: { title: 'Role permissions', permission: ['admin.permissions', 'admin.roles'] },
  },
  {
    path: '/admin/audit',
    name: 'admin-audit',
    component: () => import('./AuditViewerView.vue'),
    meta: { title: 'Audit viewer', permission: ['audit.view'] },
  },
  {
    path: '/admin/data-subject-export',
    name: 'admin-data-subject-export',
    component: () => import('./DataSubjectExportView.vue'),
    meta: { title: 'Data-subject export', permission: ['audit.view'] },
  },
  {
    path: '/admin/import-batches',
    name: 'admin-import-batches',
    component: () => import('./ImportBatchesView.vue'),
    meta: { title: 'Import batches', permission: ['audit.view'] },
  },
  {
    path: '/admin/branding',
    name: 'admin-branding',
    component: () => import('./BrandingView.vue'),
    meta: { title: 'Branding', permission: ['config.branding.manage'] },
  },
  {
    path: '/admin/notifications',
    name: 'admin-notifications',
    component: () => import('./NotificationPreferencesView.vue'),
    meta: { title: 'Notifications', permission: ['config.notifications.manage'] },
  },
  {
    path: '/admin/numbering',
    name: 'admin-numbering',
    component: () => import('./NumberingRulesView.vue'),
    meta: { title: 'Numbering rules', permission: ['config.numbering.manage'] },
  },
  {
    path: `/admin/numbering/:id(${GUID_PARAM})`,
    name: 'admin-numbering-rule',
    component: () => import('./NumberingRuleDetailView.vue'),
    meta: { title: 'Numbering rule', permission: ['config.numbering.manage'] },
  },
  {
    path: '/admin/calendars',
    name: 'admin-calendars',
    component: () => import('./CalendarsView.vue'),
    meta: { title: 'Business calendars', permission: ['config.calendar.manage'] },
  },
  {
    path: `/admin/calendars/:id(${GUID_PARAM})`,
    name: 'admin-calendar',
    component: () => import('./CalendarDetailView.vue'),
    meta: { title: 'Business calendar', permission: ['config.calendar.manage'] },
  },
  {
    path: '/admin/sla-rules',
    name: 'admin-sla-rules',
    component: () => import('./SlaRulesView.vue'),
    meta: { title: 'SLA rules', permission: ['config.sla.manage'] },
  },
  {
    path: '/admin/retention',
    name: 'admin-retention',
    component: () => import('./RetentionView.vue'),
    meta: { title: 'Retention configuration', permission: ['config.retention.manage'] },
  },
  {
    path: '/admin/task-templates',
    name: 'admin-task-templates',
    component: () => import('./TaskTemplateSetsView.vue'),
    meta: { title: 'Task template library', permission: ['config.tasklibrary.manage'] },
  },
  {
    path: `/admin/task-templates/:id(${GUID_PARAM})`,
    name: 'admin-task-template-set',
    component: () => import('./TaskTemplateSetDetailView.vue'),
    meta: { title: 'Task template set', permission: ['config.tasklibrary.manage'] },
  },
  {
    path: '/admin/pdf-templates',
    name: 'admin-pdf-templates',
    component: () => import('./PdfTemplatesView.vue'),
    meta: { title: 'PDF templates', permission: ['config.pdftemplate.manage'] },
  },
  {
    path: `/admin/pdf-templates/:id(${GUID_PARAM})`,
    name: 'admin-pdf-template',
    component: () => import('./PdfTemplateDetailView.vue'),
    meta: { title: 'PDF template', permission: ['config.pdftemplate.manage'] },
  },
  {
    path: '/admin/provider-configurations',
    name: 'admin-provider-configurations',
    component: () => import('./ProviderConfigsView.vue'),
    meta: { title: 'Provider configuration', permission: ['config.masterdata.manage'] },
  },
  {
    path: '/admin/provider-configurations/new',
    name: 'admin-provider-configuration-new',
    component: () => import('./ProviderConfigFormView.vue'),
    meta: { title: 'Add configuration', permission: ['config.masterdata.manage'] },
  },
  {
    path: `/admin/provider-configurations/:id(${GUID_PARAM})`,
    name: 'admin-provider-configuration',
    component: () => import('./ProviderConfigFormView.vue'),
    meta: { title: 'Provider configuration', permission: ['config.masterdata.manage'] },
  },
  {
    path: '/admin/validation-rules',
    name: 'admin-validation-rules',
    component: () => import('./ValidationRulesView.vue'),
    meta: { title: 'Validation rules', permission: ['config.validation.manage'] },
  },
  {
    path: '/admin/validation-rules/new',
    name: 'admin-validation-rule-new',
    component: () => import('./ValidationRuleFormView.vue'),
    meta: { title: 'Add validation rule', permission: ['config.validation.manage'] },
  },
  {
    path: `/admin/validation-rules/:id(${GUID_PARAM})`,
    name: 'admin-validation-rule',
    component: () => import('./ValidationRuleFormView.vue'),
    meta: { title: 'Validation rule', permission: ['config.validation.manage'] },
  },
  {
    path: '/admin/rate-sets',
    name: 'admin-rate-sets',
    component: () => import('../ratesets/RateSetsView.vue'),
    meta: { title: 'Rate sets', permission: ['commission.reference.manage'] },
  },
  {
    path: `/admin/rate-sets/:id(${GUID_PARAM})`,
    name: 'admin-rate-set',
    component: () => import('../ratesets/RateSetDetailView.vue'),
    meta: { title: 'Rate set version', permission: ['commission.reference.manage'] },
  },
  {
    path: `/admin/rate-sets/:id(${GUID_PARAM})/compare`,
    name: 'admin-rate-set-compare',
    component: () => import('../ratesets/RateSetComparisonView.vue'),
    meta: { title: 'Compare rate set versions', permission: ['commission.reference.manage'] },
  },
]
