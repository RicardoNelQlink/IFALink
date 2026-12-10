import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import type { Component } from 'vue'
import { createAppRouter } from '../../../router'
import { installRealApi, type Respond } from '../../../test/realApi'
import { sampleMe, seedSession } from '../../../test/session'
import type { AuditEvent } from './audit'
import type { BusinessCalendar, Holiday } from './calendars'
import type { NumberingRule } from './numbering'
import type { ConfigurationChange } from './history'
import type { CardinalityRule, CaseAssignmentRule, MatrixCell } from './rolePermissions'
import type { ProviderConfig } from './providerConfigs'
import type { SlaRule } from './slaRules'
import type { TaskTemplate, TaskTemplateSet } from './taskTemplates'
import type { ValidationRule } from './validationRules'

/** Obviously fake identifiers and records for tests: low-entropy GUIDs and example names. */
export const CELL_1 = '00000000-0000-4000-8000-000000000101'
export const CELL_2 = '00000000-0000-4000-8000-000000000102'
export const CELL_3 = '00000000-0000-4000-8000-000000000103'
export const CELL_4 = '00000000-0000-4000-8000-000000000104'
export const RULE_ID = '00000000-0000-4000-8000-000000000201'
export const MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000202'
export const CALENDAR_ID = '00000000-0000-4000-8000-000000000301'
export const HOLIDAY_ID = '00000000-0000-4000-8000-000000000302'
export const SLA_ID = '00000000-0000-4000-8000-000000000401'
export const SLA_AD_HOC_ID = '00000000-0000-4000-8000-000000000402'
export const SLA_CASE_ID = '00000000-0000-4000-8000-000000000403'
export const EVENT_ID = '00000000-0000-4000-8000-000000000501'
export const ENTITY_ID = '00000000-0000-4000-8000-000000000502'
export const ACTOR_ID = '00000000-0000-4000-8000-000000000503'

export const MATRIX: MatrixCell[] = [
  { id: CELL_1, systemRole: 'SystemAdministrator', permissionCode: 'admin.users', granted: true, qualifier: null, version: 2 },
  { id: CELL_2, systemRole: 'SystemAdministrator', permissionCode: 'audit.view', granted: true, qualifier: null, version: 3 },
  { id: CELL_3, systemRole: 'OperationalManager', permissionCode: 'admin.users', granted: false, qualifier: null, version: 4 },
  { id: CELL_4, systemRole: 'OperationalManager', permissionCode: 'audit.view', granted: false, qualifier: 'AdministrationManager', version: 5 },
]

export const CARDINALITY: CardinalityRule[] = [
  { id: '00000000-0000-4000-8000-000000000111', systemRole: 'SystemAdministrator', scopeType: 'Tenant', allowed: true, minimum: 1, maximum: null, version: 1 },
  { id: '00000000-0000-4000-8000-000000000112', systemRole: 'OperationalManager', scopeType: 'Branch', allowed: true, minimum: 0, maximum: 2, version: 6 },
]

/** The v1.7 defaults for four of the assigning roles (project owner, 28 November 2026), in landing precedence as the API lists them. */
export const CASE_ASSIGNMENT_RULES: CaseAssignmentRule[] = [
  {
    id: '00000000-0000-4000-8000-000000000121',
    assigningRole: 'SystemAdministrator',
    assignableRoles: ['SystemAdministrator', 'ExecutiveAssistant', 'OperationalManager', 'OperationalAdministrator'],
    version: 3,
  },
  { id: '00000000-0000-4000-8000-000000000124', assigningRole: 'ExecutiveAssistant', assignableRoles: [], version: 1 },
  { id: '00000000-0000-4000-8000-000000000122', assigningRole: 'OperationalManager', assignableRoles: ['OperationalAdministrator'], version: 7 },
  { id: '00000000-0000-4000-8000-000000000123', assigningRole: 'OperationalAdministrator', assignableRoles: [], version: 2 },
]

export const AUDIT_EVENT: AuditEvent = {
  id: EVENT_ID,
  occurredAt: '2026-10-26T08:30:15Z',
  actorUserId: ACTOR_ID,
  actorName: 'Thandi Nkosi',
  actorPlatformUserId: null,
  isCrossTenant: false,
  entityType: 'Branch',
  entityId: ENTITY_ID,
  action: 'Updated',
  beforeValues: '{"name":"Example Branch","legacyReference":"CPT01","version":1}',
  afterValues: '{"name":"Example Branch North","legacyReference":"CPT01","isActive":true,"version":2}',
  reason: null,
  correlationId: 'corr-0001',
}

export const NUMBERING_RULE: NumberingRule = {
  id: RULE_ID,
  entityType: 'Branch',
  prefix: 'BR',
  padding: 4,
  nextValue: 12,
  startingValue: null,
  isLocked: false,
  nextNumber: 'BR0012',
  version: 3,
}

export const MEMBERSHIP_RULE: NumberingRule = {
  id: MEMBERSHIP_ID,
  entityType: 'MembershipNumber',
  prefix: 'MEM',
  padding: 4,
  nextValue: 100,
  startingValue: 100,
  isLocked: false,
  nextNumber: 'MEM0100',
  version: 2,
}

export const POLICY_RULE_ID = '00000000-0000-4000-8000-000000000203'

export const POLICY_RULE: NumberingRule = {
  id: POLICY_RULE_ID,
  entityType: 'Policy',
  prefix: null,
  padding: 6,
  nextValue: 123,
  startingValue: null,
  isLocked: false,
  nextNumber: '000123',
  version: 5,
}

export const CALENDAR: BusinessCalendar = {
  id: CALENDAR_ID,
  name: 'Default',
  isDefault: true,
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  version: 4,
}

export const HOLIDAY: Holiday = { id: HOLIDAY_ID, calendarId: CALENDAR_ID, date: '2027-01-01', name: 'New Year' }

export const SLA_RULE: SlaRule = { id: SLA_ID, name: 'Standard', businessDays: 3, appliesTo: 'TaskTemplate', isActive: true, version: 5 }
export const SLA_AD_HOC: SlaRule = { id: SLA_AD_HOC_ID, name: 'Ad hoc default', businessDays: 5, appliesTo: 'AdHocDefault', isActive: true, version: 1 }
export const SLA_CASE: SlaRule = { id: SLA_CASE_ID, name: 'Servicing case', businessDays: 2, appliesTo: 'Case', isActive: true, version: 2 }

export const SET_ID = '00000000-0000-4000-8000-000000000601'
export const TEMPLATE_ID = '00000000-0000-4000-8000-000000000602'
export const TEMPLATE_2_ID = '00000000-0000-4000-8000-000000000603'
export const PROVIDER_ID = '00000000-0000-4000-8000-000000000701'
export const PRODUCT_ID = '00000000-0000-4000-8000-000000000702'
export const CONFIG_ID = '00000000-0000-4000-8000-000000000703'
export const PDF_ID = '00000000-0000-4000-8000-000000000704'
export const RULE_ONE_ID = '00000000-0000-4000-8000-000000000801'
export const RULE_TWO_ID = '00000000-0000-4000-8000-000000000802'

export const TEMPLATE_SET: TaskTemplateSet = { id: SET_ID, name: 'New Business', caseType: 'NewBusiness', productProviderId: PROVIDER_ID, caseSlaRuleId: null, servicingTypeId: null, isActive: true, version: 3 }
export const SERVICING_SET: TaskTemplateSet = { id: '00000000-0000-4000-8000-000000000604', name: 'Servicing', caseType: 'Servicing', productProviderId: null, caseSlaRuleId: SLA_CASE_ID, servicingTypeId: null, isActive: true, version: 1 }

export const TEMPLATE: TaskTemplate = {
  id: TEMPLATE_ID,
  taskTemplateSetId: SET_ID,
  sequence: 1,
  title: 'Check the application',
  description: null,
  slaRuleId: SLA_ID,
  defaultPriority: 'Medium',
  isMandatory: true,
  pausesCaseSla: false,
  isDocumentsCheck: false,
  isActive: true,
  revision: 2,
  version: 4,
}
export const TEMPLATE_TWO: TaskTemplate = { ...TEMPLATE, id: TEMPLATE_2_ID, sequence: 2, title: 'Request missing details', isMandatory: false, isActive: false, slaRuleId: null, version: 1 }

export const PROVIDER_CONFIG: ProviderConfig = {
  id: CONFIG_ID,
  productProviderId: PROVIDER_ID,
  productId: null,
  caseType: 'NewBusiness',
  captureScreenCode: 'NB-STD',
  taskTemplateSetId: SET_ID,
  pdfTemplateId: PDF_ID,
  policyNumberRequiredRoutes: ['Hand'],
  isActive: true,
  version: 6,
}

export const RULE_MANDATORY: ValidationRule = {
  id: RULE_ONE_ID,
  screenCode: 'NB-STD',
  fieldCode: 'surname',
  ruleType: 'Mandatory',
  severity: 'Blocking',
  message: 'Surname is required.',
  requiresConfirmation: false,
  parameters: {},
  isActive: true,
  version: 2,
}
export const RULE_RANGE: ValidationRule = {
  id: RULE_TWO_ID,
  screenCode: 'NB-STD',
  fieldCode: 'dateAccepted',
  ruleType: 'Range',
  severity: 'Warning',
  message: 'Date accepted looks wrong.',
  requiresConfirmation: true,
  parameters: { valueType: 'Date', min: '2020-01-01', max: 'today', maxInclusive: false },
  isActive: false,
  version: 5,
}

export const HISTORY_ENTRY: ConfigurationChange = {
  id: '00000000-0000-4000-8000-000000000901',
  occurredAt: '2026-11-02T08:30:00Z',
  actorUserId: ACTOR_ID,
  actorName: 'Nomsa Dlamini',
  isCrossTenant: false,
  entityType: 'RolePermissionEntry',
  entityId: CELL_1,
  action: 'Updated',
  beforeValues: '{"granted":false}',
  afterValues: '{"granted":true}',
  reason: 'Grant for audit support',
}

export const mounted: VueWrapper[] = []

/** Signs in with the permissions, opens the route and mounts the view the way the router would. */
export async function openAt(component: Component, url: string, permissions: string[]) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(component, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

/** As {@link openAt}, with the real API client and refusal handler and only the network answered by `respond`. */
export async function openAtThroughClient(component: Component, url: string, permissions: string[], respond: Respond) {
  const session = seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  const fetch = installRealApi(router, session, respond)
  await router.push(url)
  const wrapper = mount(component, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router, fetch }
}

export function unmountAll(): void {
  for (const wrapper of mounted.splice(0)) {
    wrapper.unmount()
  }
  document.body.innerHTML = ''
}

export function buttonNamed(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label || item.attributes('aria-label') === label)
}

/** Writes the reason in the open dialog, as the user does before confirming a configuration change (BA ruling 2 November 2026). */
export async function giveDialogReason(reason: string): Promise<void> {
  const box = document.querySelector<HTMLTextAreaElement>('dialog textarea')
  if (box === null) {
    throw new Error('The dialog asks for no reason.')
  }
  box.value = reason
  box.dispatchEvent(new Event('input'))
  await flushPromises()
}
