import type { TenantCatalogue, TenantHistoryPage, TenantView } from './platformApi'

/** Obviously fake tenants for tests: low-entropy identifiers and example.org host names. */
export function sampleTenant(overrides: Partial<TenantView> = {}): TenantView {
  return {
    id: '00000000-0000-4000-8000-0000000000c1',
    code: 'ALPHA',
    name: 'Alpha Brokers',
    hostname: 'alpha.example.org',
    status: 'Active',
    timeZone: 'Africa/Johannesburg',
    createdAt: '2026-10-01T08:00:00Z',
    ...overrides,
  }
}

export const TENANT_A = sampleTenant()
export const TENANT_B = sampleTenant({
  id: '00000000-0000-4000-8000-0000000000c2',
  code: 'BETA',
  name: 'Beta Advisers',
  hostname: 'beta.example.org',
  status: 'Suspended',
})

export const TENANT_C = sampleTenant({
  id: '00000000-0000-4000-8000-0000000000c3',
  code: 'GAMMA',
  name: 'Gamma Planners',
  hostname: 'gamma.example.org',
  status: 'Deactivated',
})

export const INVITED = {
  userId: '00000000-0000-4000-8000-0000000000d1',
  email: 'first.admin@example.org',
  activationLink: 'https://alpha.example.org/activate?token=EXAMPLE-ONLY',
  activationLinkExpiresAt: '2026-11-05T08:00:00Z',
}

/** The catalogue entry of {@link TENANT_A}: the single placement of Phase 1, with two limits not yet set. */
export function sampleCatalogue(overrides: Partial<TenantCatalogue> = {}): TenantCatalogue {
  return {
    tenantId: TENANT_A.id,
    code: TENANT_A.code,
    status: 'Active',
    databasePlacement: 'primary',
    storageAccount: 'primary',
    dataKeyReference: 'tenant-keys-primary',
    region: 'south-africa-north',
    invitationExpiryDays: 7,
    rateLimitPerMinute: 600,
    rateLimitBurst: null,
    ...overrides,
  }
}

/** A tenant record's change history as the API lists it, newest first (frames 27d and 61). */
export function sampleHistory(): TenantHistoryPage {
  return {
    items: [
      {
        id: '00000000-0000-4000-8000-0000000000e2',
        occurredAt: '2026-11-12T12:05:00Z',
        bySuperUser: true,
        action: 'Updated',
        beforeValues: JSON.stringify({ rate_limit_per_minute: null }),
        afterValues: JSON.stringify({ rate_limit_per_minute: 600 }),
        reason: null,
      },
      {
        id: '00000000-0000-4000-8000-0000000000e1',
        occurredAt: '2026-10-01T08:00:00Z',
        bySuperUser: true,
        action: 'Created',
        beforeValues: null,
        afterValues: JSON.stringify({ code: 'ALPHA', hostname: 'alpha.example.org', status: 'Active' }),
        reason: null,
      },
    ],
    nextCursor: null,
  }
}
