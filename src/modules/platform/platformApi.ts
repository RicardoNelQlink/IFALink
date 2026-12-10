import { ApiError, useApi } from '../../api/client'
import { apiPath } from '../../api/path'
import { clearFormDrafts } from '../../stores/formDrafts'
import { useListCacheStore } from '../../stores/listCache'

/** The shapes of `/api/platform` (E01 section 10, Admin Portal), as the API returns and accepts them. */
export interface TenantView {
  id: string
  code: string
  name: string
  hostname: string
  /** Active, Suspended or Deactivated (E01-R33). */
  status: string
  timeZone: string
  createdAt: string
}

/** The invited first System Administrator with the one-time activation link. */
export interface InvitedAdministrator {
  userId: string
  email: string
  activationLink: string
  activationLinkExpiresAt: string
}

export interface OnboardedTenant {
  tenant: TenantView
  administrator: InvitedAdministrator
}

export interface CreateTenantBody {
  code: string
  name: string
  hostname: string
  timeZone: string
  administrator: { email: string; firstName: string; surname: string; displayName: string }
  /** Omitted for the generic defaults only. */
  seedProfile?: string
}

/** The permission that grants the Admin Portal (platform super user only). */
export const TENANT_MANAGE = 'tenant.manage'

/** The longest reason the API is told of; it is required for suspension, deactivation, activation and a new invitation. */
export const REASON_MAX_LENGTH = 1000

export const PROBLEM_CODE_IN_USE = 'tenant.code-in-use'
export const PROBLEM_HOSTNAME_IN_USE = 'tenant.hostname-in-use'

const TENANTS = '/api/platform/tenants'

export async function listTenants(signal?: AbortSignal): Promise<TenantView[]> {
  const page = await useApi().get<{ items: TenantView[] }>(TENANTS, signal === undefined ? undefined : { signal })
  return page.items
}

export function createTenant(body: CreateTenantBody): Promise<OnboardedTenant> {
  return useApi().post<OnboardedTenant>(TENANTS, body)
}

export interface TenantSettingsBody {
  name: string
  hostname: string
  timeZone: string
}

/** `PUT /api/platform/tenants/{id}`: a tenant's name, sign-in host name and time zone; the code never changes. */
export function updateTenantSettings(id: string, body: TenantSettingsBody): Promise<TenantView> {
  return useApi().put<TenantView>(apiPath(TENANTS, id), body)
}

/** E01-R05: an Active tenant becomes Suspended, with a required reason recorded on its audit event (frame 27d). */
export function suspendTenant(id: string, reason: string): Promise<TenantView> {
  return useApi().post<TenantView>(apiPath(TENANTS, id, 'suspend'), { reason: reason.trim() })
}

/** E01-R33: an Active or Suspended tenant becomes Deactivated, with a required reason; nothing is deleted. */
export function deactivateTenant(id: string, reason: string): Promise<TenantView> {
  return useApi().post<TenantView>(apiPath(TENANTS, id, 'deactivate'), { reason: reason.trim() })
}

/** E01-R33: a Suspended or Deactivated tenant returns to Active, with a required reason. */
export function activateTenant(id: string, reason: string): Promise<TenantView> {
  return useApi().post<TenantView>(apiPath(TENANTS, id, 'activate'), { reason: reason.trim() })
}

export function reissueAdministratorInvitation(id: string, reason: string): Promise<InvitedAdministrator> {
  return useApi().post<InvitedAdministrator>(apiPath(TENANTS, id, 'administrator-invitation'), { reason: reason.trim() })
}

/**
 * A tenant's catalogue entry (ADR-0047) as `GET /api/platform/tenants/{id}/catalogue` serves it: its code and current status,
 * its data placement (keys configured for the environment, never a host name or a connection string), its region and
 * invitation expiry period, and the request limits of ADR-0053 (null for the platform default).
 */
export interface TenantCatalogue {
  tenantId: string
  code: string
  /** Active, Suspended or Deactivated, read from the database on every request. */
  status: string
  databasePlacement: string
  storageAccount: string
  dataKeyReference: string
  region: string
  invitationExpiryDays: number
  rateLimitPerMinute: number | null
  rateLimitBurst: number | null
}

/** What a catalogue change sends: every field, as on the form; a request limit may be empty. */
export type TenantCatalogueBody = Omit<TenantCatalogue, 'tenantId' | 'code' | 'status'>

/** ADR-0047 decision 5: the data placement changes only while the tenant is Suspended (409). */
export const PROBLEM_PLACEMENT_REQUIRES_SUSPENSION = 'tenant.placement-requires-suspension'
export const PROBLEM_TENANT_NOT_FOUND = 'tenant.not-found'

/** The bounds the API states for a catalogue entry (`UpdateTenantCatalogueValidator`); it checks them again. */
export const CATALOGUE_KEY_MAX_LENGTH = 40
export const CATALOGUE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,39}$/
export const INVITATION_EXPIRY_MAX_DAYS = 90

export function loadTenantCatalogue(id: string, signal?: AbortSignal): Promise<TenantCatalogue> {
  return useApi().get<TenantCatalogue>(apiPath(TENANTS, id, 'catalogue'), signal === undefined ? undefined : { signal })
}

/**
 * `PUT /api/platform/tenants/{id}/catalogue`: audited inside the tenant as a cross-tenant change with the values before and
 * after. The API takes no reason and no version for this change.
 */
export function saveTenantCatalogue(id: string, body: TenantCatalogueBody): Promise<TenantCatalogue> {
  return useApi().put<TenantCatalogue>(apiPath(TENANTS, id, 'catalogue'), body)
}

/** ADR-0037: the reason for viewing a tenant, such as a support ticket reference, is 10 to 500 characters. */
export const VIEW_REASON_MIN_LENGTH = 10
export const VIEW_REASON_MAX_LENGTH = 500

/**
 * ADR-0037: selects a tenant to view read-only for 60 minutes, with a required reason. Audited inside the tenant as a
 * cross-tenant action; every screen opened while it lasts is recorded too.
 */
export async function selectTenantContext(tenantId: string, reason: string): Promise<TenantView> {
  // ADR-0064: the lists kept for the tenant viewed before go at once, before the API acts for the new one, and again once it has.
  const lists = useListCacheStore()
  lists.clear()
  // ADR-0067: and every unsaved form draft, kept for the tenant viewed before.
  clearFormDrafts()
  try {
    return await useApi().post<TenantView>(apiPath('/api/platform/context', tenantId), { reason: reason.trim() })
  } finally {
    lists.clear()
    clearFormDrafts()
  }
}

/**
 * E01-R32: a signed-in user without `tenant.manage` who opens an Admin Portal screen. The browser has already
 * decided to show the not-permitted view; this asks the API for the Admin Portal profile so that the API refuses
 * the attempt and writes the AccessRefused event naming the user, the tenant and the route. The answer is ignored.
 */
export async function reportAdminPortalRefusal(): Promise<void> {
  try {
    await useApi().get('/api/platform/me')
  } catch {
    // Refused, as expected: the API has recorded it.
  }
}

/** The message a refused action shows: the API's own explanation, with a reading of the status first where it helps. */
export function refusalMessage(error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return 'This tenant no longer exists.'
  }
  const reasonErrors = error.status === 400 ? (error.fieldErrors['reason'] ?? []) : []
  return reasonErrors.length === 0 ? error.title : `${error.title} ${reasonErrors.join(' ')}`
}

/**
 * One change to a tenant record (frames 27d and 61) as `GET /api/platform/tenants/{id}/history` lists it: the creation, a
 * settings or catalogue change, or a status change, with the values before and after as JSON keyed by column.
 */
export interface TenantHistoryEntry {
  id: string
  occurredAt: string
  /** A platform super user made it; their name is not readable inside the tenant. */
  bySuperUser: boolean
  /** Created, Updated or StatusChanged. */
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

export interface TenantHistoryPage {
  items: TenantHistoryEntry[]
  nextCursor: string | null
}

/** The tenant record's changes, newest first, keyset paged. */
export function listTenantHistory(id: string, cursor: string | null, signal?: AbortSignal): Promise<TenantHistoryPage> {
  const path = cursor === null ? apiPath(TENANTS, id, 'history') : `${apiPath(TENANTS, id, 'history')}?cursor=${encodeURIComponent(cursor)}`
  return useApi().get<TenantHistoryPage>(path, signal === undefined ? undefined : { signal })
}
