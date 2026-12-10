import { ApiError, useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/** The shapes of `/api/admin/users` (E01 section 10), as the API returns and accepts them. */
export interface ScopeAssignment {
  scopeType: string
  scopeTargetId: string
}

export interface InvitationView {
  /** Pending or Expired. */
  state: string
  expiresAt: string
}

export interface UserView {
  id: string
  email: string
  firstName: string
  surname: string
  displayName: string
  /** Invited, Active or Inactive. */
  status: string
  roles: string[]
  isNational: boolean
  scopes: ScopeAssignment[]
  /** Sent back on update; a stale one is refused with 409 `concurrency.stale`. */
  version: number
  lastSignInAt: string | null
  createdAt: string
  invitation: InvitationView | null
  /**
   * The staff record the user is linked to: its role type is the user's business role (02-roles-and-permissions
   * section 2). An Operational Administrator is a Marketing Assistant or Broker Sales Desk Consultant, an Operational
   * Manager an Administration Manager or Broker Sales Desk Manager (E02-C08).
   */
  staffRecordId: string | null
}

/** The user returned with the one-time activation link (create, reactivate, resend). */
export interface InvitedUserView extends UserView {
  activationLink: string
  activationLinkExpiresAt: string
}

export interface UserPageView {
  items: UserView[]
  nextCursor: string | null
}

export interface CreateUserBody {
  email: string
  firstName: string
  surname: string
  displayName: string
  roles: string[]
  scopes: ScopeAssignment[]
  isNational: boolean
  staffRecordId: string | null
}

/** The details of a user the update replaces: the names and the staff record link (null unlinks it). */
export interface UpdateUserBody {
  version: number
  firstName: string
  surname: string
  displayName: string
  staffRecordId: string | null
}

const USERS = '/api/admin/users'

export const PAGE_SIZE = 50

/** The problem code the API gives a stale version. */
export const STALE_VERSION = 'concurrency.stale'

export function listUsers(query: { status: string; cursor: string | null }, signal?: AbortSignal): Promise<UserPageView> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
  if (query.status !== '') {
    params.set('status', query.status)
  }
  if (query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return useApi().get<UserPageView>(`/api/admin/users?${params.toString()}`, signal === undefined ? undefined : { signal })
}

export function getUser(id: string, signal?: AbortSignal): Promise<UserView> {
  return useApi().get<UserView>(apiPath(USERS, id), signal === undefined ? undefined : { signal })
}

export function createUser(body: CreateUserBody): Promise<InvitedUserView> {
  return useApi().post<InvitedUserView>('/api/admin/users', body)
}

export function updateUser(id: string, body: UpdateUserBody): Promise<UserView> {
  return useApi().put<UserView>(apiPath(USERS, id), body)
}

export function setUserRoles(id: string, body: { roles: string[]; scopes: ScopeAssignment[]; isNational: boolean }): Promise<UserView> {
  return useApi().put<UserView>(apiPath(USERS, id, 'roles'), body)
}

export function setUserScopes(id: string, body: { scopes: ScopeAssignment[]; isNational: boolean }): Promise<UserView> {
  return useApi().put<UserView>(apiPath(USERS, id, 'scopes'), body)
}

/** The longest deactivation reason the API accepts. */
export const DEACTIVATION_REASON_MAX_LENGTH = 1000

/** Deactivates a user; the reason is required (1 to 1000 characters once trimmed) and goes to the audit trail. */
export function deactivateUser(id: string, reason: string): Promise<UserView> {
  return useApi().post<UserView>(apiPath(USERS, id, 'deactivate'), { reason: reason.trim() })
}

export function reactivateUser(id: string): Promise<InvitedUserView> {
  return useApi().post<InvitedUserView>(apiPath(USERS, id, 'reactivate'))
}

export function resendInvitation(id: string): Promise<InvitedUserView> {
  return useApi().post<InvitedUserView>(apiPath(USERS, id, 'invitations'))
}

export async function revokeInvitation(id: string): Promise<void> {
  await useApi().delete<undefined>(apiPath(USERS, id, 'invitations', 'current'))
}

/** The message a refused action shows: what the refusal means, then the API's own explanation. */
export function refusalMessage(error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return 'This user no longer exists or is outside your scope.'
  }
  if (error.status === 409 && error.code === STALE_VERSION) {
    return 'This user was changed by someone else since you opened it. Reload to see the latest details, then try again.'
  }
  const reasonErrors = error.status === 400 ? (error.fieldErrors['reason'] ?? []) : []
  return reasonErrors.length === 0 ? error.title : `${error.title} ${reasonErrors.join(' ')}`
}
