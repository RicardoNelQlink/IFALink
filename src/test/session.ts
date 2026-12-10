import { ref } from 'vue'
import { vi, type Mock } from 'vitest'
import type { AuthService } from '../auth/auth'
import type { IdleMonitor } from '../session/idle'
import type { SessionRuntime } from '../session/runtime'
import type { SessionActions } from '../session/signOut'
import { useSessionStore, type MeView } from '../stores/session'

/** Obviously fake identifiers: never a real tenant, user or application. */
export const FAKE_USER_ID = '00000000-0000-4000-8000-000000000001'
export const FAKE_TENANT_ID = '00000000-0000-4000-8000-0000000000aa'

/** Every code the main menu checks, for a user who sees the whole banner. */
export const ALL_MENU_PERMISSIONS = [
  'system.access',
  'content.view',
  'reports.view',
  'commission.reference.manage',
  'admin.users',
]

export function sampleMe(overrides: Partial<MeView> = {}): MeView {
  return {
    userId: FAKE_USER_ID,
    tenantId: FAKE_TENANT_ID,
    email: 'ada.example@example.org',
    displayName: 'Ada Example',
    roles: ['SystemAdministrator'],
    permissions: ALL_MENU_PERMISSIONS,
    scope: {
      tenantWide: true,
      tenantWideForAdministration: true,
      national: false,
      tenantWideForReporting: true,
      branchIds: [],
      regionIds: [],
      brokerageIds: [],
      providerIds: [],
      teamBranchIds: [],
    },
    landingScreen: 'home',
    landingScreenPreference: null,
    landingScreenOptions: ['home'],
    branding: null,
    ...overrides,
  }
}

/** Puts a loaded profile in the active Pinia's session store. */
export function seedSession(me: MeView = sampleMe()): ReturnType<typeof useSessionStore> {
  const session = useSessionStore()
  session.me = me
  session.status = 'ready'
  return session
}

/** Every method a mock, as properties, so tests can assert on them directly. */
export type Mocked<T> = { [K in keyof T]: T[K] extends (...args: never[]) => unknown ? Mock<T[K]> : T[K] }

export function fakeAuth(overrides: Partial<AuthService> = {}): Mocked<AuthService> {
  return {
    isSignedIn: vi.fn(() => true),
    account: vi.fn(() => ({ name: 'Ada Example', username: 'ada.example@example.org' })),
    signIn: vi.fn(() => Promise.resolve()),
    acquireToken: vi.fn(() => Promise.resolve('fake-access-token')),
    signOut: vi.fn(() => Promise.resolve()),
    forget: vi.fn(() => Promise.resolve()),
    ...Object.fromEntries(Object.entries(overrides).map(([name, value]) => [name, vi.fn(value as (...args: never[]) => unknown)])),
  }
}

export interface FakeRuntime extends SessionRuntime {
  monitor: Mocked<IdleMonitor>
  actions: Mocked<SessionActions>
}

export function fakeRuntime(): FakeRuntime {
  const monitor: Mocked<IdleMonitor> = {
    start: vi.fn(),
    stop: vi.fn(),
    recordActivity: vi.fn(),
    stayActive: vi.fn(),
    announceSignOut: vi.fn(),
    isWarning: vi.fn(() => false),
  }
  const actions: Mocked<SessionActions> = {
    signOut: vi.fn(() => Promise.resolve()),
    endLocally: vi.fn(() => Promise.resolve()),
    onRefusal: vi.fn(() => Promise.resolve()),
  }
  return { monitor, actions, warningEndsAt: ref<number | null>(null) }
}
