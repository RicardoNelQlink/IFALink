import { installFakeApi, type FakeApi } from '../../test/api'
import type { UserView } from './usersApi'

/** Obviously fake users for tests: low-entropy identifiers and example.org addresses. */
export function sampleUser(overrides: Partial<UserView> = {}): UserView {
  return {
    id: '00000000-0000-4000-8000-0000000000a1',
    email: 'ada.example@example.org',
    firstName: 'Ada',
    surname: 'Example',
    displayName: 'Ada Example',
    status: 'Active',
    roles: ['GeneralUser'],
    isNational: false,
    scopes: [{ scopeType: 'Branch', scopeTargetId: '00000000-0000-4000-8000-000000000b01' }],
    version: 3,
    lastSignInAt: '2026-10-26T08:00:00Z',
    createdAt: '2026-10-01T08:00:00Z',
    invitation: null,
    staffRecordId: null,
    ...overrides,
  }
}

export const USER_A = sampleUser()
export const USER_B = sampleUser({
  id: '00000000-0000-4000-8000-0000000000a2',
  email: 'ben.example@example.org',
  firstName: 'Ben',
  surname: 'Example',
  displayName: 'Ben Example',
  status: 'Invited',
  roles: ['OperationalManager'],
  // E02-C08: an Operational Manager is linked to an Administration Manager or Broker Sales Desk Manager staff record.
  staffRecordId: '00000000-0000-4000-8000-000000000c01',
  lastSignInAt: null,
  invitation: { state: 'Pending', expiresAt: '2026-11-03T08:00:00Z' },
})
export const USER_C = sampleUser({
  id: '00000000-0000-4000-8000-0000000000a3',
  email: 'cleo.example@example.org',
  firstName: 'Cleo',
  surname: 'Example',
  displayName: 'Cleo Example',
  status: 'Inactive',
  roles: ['GeneralManager', 'ExecutiveAssistant'],
  scopes: [],
})

export const BRANCH_ID = '00000000-0000-4000-8000-000000000b01'
export const STAFF_ID = '00000000-0000-4000-8000-000000000c01'

/** Like installFakeApi, and answers the master data lookups the scope and staff record pickers read. */
export function installAdminApi(handler: (path: string, body?: unknown) => unknown): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      if (path.startsWith('/api/lookups/branches')) {
        return { items: [{ id: BRANCH_ID, code: 'B1', name: 'Example Branch' }], nextCursor: null }
      }
      return path.startsWith('/api/lookups/staff')
        ? { items: [{ id: STAFF_ID, code: 'STF0001', name: 'Ben Example' }], nextCursor: null }
        : { items: [], nextCursor: null }
    }
    return handler(path, body)
  })
}
