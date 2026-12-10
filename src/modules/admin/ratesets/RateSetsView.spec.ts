import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, openAt, unmountAll } from '../config/fixtures'
import RateSetsView from './RateSetsView.vue'
import type { RateSetVersion } from './rateSets'
import { nextNavigation, preloadRoutes } from '../../../test/router'

const PERMISSIONS = ['commission.reference.manage']
const DRAFT: RateSetVersion = { id: '00000000-0000-4000-8000-000000001003', versionNo: 3, status: 'Draft', effectiveFrom: null, createdByUserId: '00000000-0000-4000-8000-0000000000ac', createdByName: 'Lindiwe Dube', publishedByUserId: null, publishedByName: null, publishedAt: null, createdAt: '2026-06-01T08:00:00Z', version: 7 }
const PUBLISHED: RateSetVersion = { ...DRAFT, id: '00000000-0000-4000-8000-000000001002', versionNo: 2, status: 'Published', effectiveFrom: '2026-07-01', publishedByUserId: '00000000-0000-4000-8000-0000000000ab', publishedByName: 'Thandi Mokoena', publishedAt: '2026-06-20T08:00:00Z' }

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/admin/rate-sets/${DRAFT.id}`))

describe('RateSetsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('RateSets_Loaded_ListsVersionsWithStatusAndEffectiveDate', async () => {
    installFakeApi(() => ({ items: [DRAFT, PUBLISHED], nextCursor: null }))

    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Version 3')
    expect(rows[0]).toContain('Draft')
    expect(rows[1]).toContain('Published')
    expect(rows[1]).toContain('01 Jul 2026')
    expect(rows[0]).toContain('Lindiwe Dube')
    expect(rows[1]).toContain('Thandi Mokoena')
    expect(rows[1]).not.toContain('00000000')
  })

  it('IFALink_kc12_AUserTheApiCouldNotName_IsAnUnknownUser_AndTheSeededVersionHasNone', async () => {
    const seeded: RateSetVersion = { ...PUBLISHED, id: '00000000-0000-4000-8000-000000001001', versionNo: 1, createdByUserId: null, createdByName: null, publishedByUserId: null, publishedByName: null }
    installFakeApi(() => ({ items: [{ ...PUBLISHED, publishedByName: null }, seeded], nextCursor: null }))

    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Unknown user')
    expect(rows[1]).not.toContain('Unknown user')
  })

  it('IFALink_kc12_TheChangeHistory_ListsTheRateSetChangesWithWhoMadeThem', async () => {
    const fake = installFakeApi((path) =>
      path.startsWith('/api/commissions/rate-sets/history')
        ? {
            items: [
              {
                id: 'e1',
                occurredAt: '2026-06-02T09:00:00Z',
                actorUserId: '00000000-0000-4000-8000-0000000000ac',
                actorName: 'Lindiwe Dube',
                isCrossTenant: false,
                entityType: 'BcCommissionRate',
                entityId: '00000000-0000-4000-8000-000000005001',
                action: 'Update',
                beforeValues: '{"rate":0.30}',
                afterValues: '{"rate":0.32}',
                reason: null,
              },
            ],
            nextCursor: null,
          }
        : { items: [DRAFT, PUBLISHED], nextCursor: null },
    )
    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.some(([path]) => path.startsWith('/api/commissions/rate-sets/history?limit='))).toBe(true)
    const table = wrapper.get('[aria-label="Change history of the rate sets"]')
    expect(table.text()).toContain('Lindiwe Dube')
    expect(table.text()).toContain('BC commission rate')
  })

  it('RateSets_NoVersions_ShowsTheEmptyStateAndStillOffersCreateDraft', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))

    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    expect(wrapper.text()).toContain('This tenant has no rate set versions yet.')
    expect(buttonNamed(wrapper, 'Create draft')).toBeDefined()
  })

  it('RateSets_CreateDraftWhileOneExists_ShowsTheApisRefusalAndLinksToTheDraft', async () => {
    const fake = installFakeApi((_path, body) => {
      if (body === undefined && fake.post.mock.calls.length > 0) {
        throw problem(409, 'rateset.open-version-exists', 'A draft rate set version already exists; it is published before another draft is created.')
      }
      return { items: [DRAFT, PUBLISHED], nextCursor: null }
    })
    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    await buttonNamed(wrapper, 'Create draft')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('A draft rate set version already exists')
    expect(wrapper.text()).toContain('Open draft version 3')
  })

  it('RateSets_CreateDraft_OpensTheNewDraft', async () => {
    const fake = installFakeApi(() => (fake.post.mock.calls.length > 0 ? DRAFT : { items: [PUBLISHED], nextCursor: null }))
    const { wrapper, router } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    const navigated = nextNavigation(router)
    await buttonNamed(wrapper, 'Create draft')?.trigger('click')
    await flushPromises()

    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/rate-sets/${DRAFT.id}`)
  })

  it('RateSets_LoadFails_ShowsTheErrorWithTheReference', async () => {
    installFakeApi(() => {
      throw problem(500, '', 'Something failed.')
    })

    const { wrapper } = await openAt(RateSetsView, '/admin/rate-sets', PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('Reference: corr-0001')
  })
})
