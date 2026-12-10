import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useApi } from '../api/client'
import { selectTenantContext } from '../modules/platform/platformApi'
import { createAppRouter } from '../router'
import { createSessionActions, type SessionActions } from '../session/signOut'
import { installFakeApi, problem } from '../test/api'
import { installCachedApi, TENANT_ALPHA_ID, TENANT_BETA_ID, viewingTenant } from '../test/cachedApi'
import { fakeAuth, sampleMe, seedSession } from '../test/session'
import { useListCacheStore } from './listCache'
import { endTenantSelection, useSessionStore, type MeView } from './session'

const MINUTE_MS = 60_000
const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002'
const RECORD_ID = '00000000-0000-4000-8000-000000000c11'
const LISTS = ['cases', 'tasks', 'policies', 'brokers'] as const

/** Stores a first page of the list, requested and answered now. */
function keep(list: string, filters: object, ...items: string[]): void {
  const cache = useListCacheStore()
  cache.write(cache.ticket(list, filters), { items, nextCursor: null })
}

/** The rows a list opened now would show at once, or null when it would load. */
function kept(list: string, filters: object = {}): unknown[] | null {
  const cache = useListCacheStore()
  return cache.read(cache.ticket(list, filters))?.items ?? null
}

function keepEveryList(): void {
  for (const list of LISTS) {
    keep(list, {}, `row of ${list}`)
  }
  if (useSessionStore().me?.isCrossTenant === true) {
    // Nothing is kept while a Super User views a tenant.
    expect(LISTS.map((list) => kept(list))).toEqual([null, null, null, null])
  } else {
    expect(LISTS.map((list) => kept(list))).not.toContain(null)
  }
}

/** Signs the same user in again, so that only clearing, and not the key, can hide the entries. */
function expectNothingKeptFor(me: MeView): void {
  seedSession(me)
  expect(LISTS.map((list) => kept(list))).toEqual([null, null, null, null])
}

/** Loads the profile the API answers with (null: the read fails), as the application does. */
async function loadProfile(me: MeView | null): Promise<void> {
  installFakeApi((path) => {
    if (me === null) {
      throw problem(500, '', 'Failed.')
    }
    return path === '/api/platform/me' ? { userId: me.userId, permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' } : me
  })
  await useSessionStore().load()
}

describe('list cache (IFALink-qe01)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('key', () => {
    it('Read_SameUserTenantListAndFilters_ReturnsTheWholePage', () => {
      const cache = useListCacheStore()
      const page = { items: ['a', 'b'], nextCursor: 'c1', side: 12 }

      cache.write(cache.ticket('policies', { status: 'Accepted' }), page)

      expect(cache.read(cache.ticket('policies', { status: 'Accepted' }))).toEqual(page)
    })

    it.each<[string, MeView, MeView]>([
      ['AnotherUserOfTheSameTenant', sampleMe(), sampleMe({ userId: OTHER_USER_ID })],
      ['TheSameUserIdentifierInAnotherTenant', sampleMe({ tenantId: TENANT_ALPHA_ID }), sampleMe({ tenantId: TENANT_BETA_ID })],
      ['ASuperUserViewingAnotherTenant', viewingTenant(TENANT_ALPHA_ID), viewingTenant(TENANT_BETA_ID)],
    ])('Read_%s_SeesNothing', (_name, first, second) => {
      const session = seedSession(first)
      keep('cases', {}, 'row of the first')
      expect(kept('cases')).toEqual(first.isCrossTenant === true ? null : ['row of the first'])

      session.me = second

      expect(kept('cases')).toBeNull()
    })

    it.each<[string, string, object]>([
      ['AnotherList', 'tasks', { search: 'smit', sort: 'created' }],
      ['AnotherFilter', 'cases', { search: 'smith', sort: 'created' }],
      ['AnotherSort', 'cases', { search: 'smit', sort: '-created' }],
      ['ValuesSwappedBetweenFilters', 'cases', { search: 'created', sort: 'smit' }],
      ['TextThatLooksLikeTwoFilters', 'cases', { search: 'smit","sort":"created' }],
    ])('Read_%s_SeesNothing', (_name, list, filters) => {
      keep('cases', { search: 'smit', sort: 'created' }, 'a')
      expect(kept('cases', { search: 'smit', sort: 'created' })).toEqual(['a'])

      expect(kept(list, filters)).toBeNull()
    })

    it('Read_SameFiltersInAnotherOrder_FindsTheEntry', () => {
      keep('cases', { status: 'InProgress', sort: 'created' }, 'a')

      expect(kept('cases', { sort: 'created', status: 'InProgress' })).toEqual(['a'])
    })

    it.each<[string, MeView]>([
      ['ViewingATenant', viewingTenant(TENANT_ALPHA_ID)],
      ['ViewingTheirOwnTenantsIdentifier', viewingTenant(sampleMe().tenantId)],
    ])('SuperUser_%s_NeitherReadsNorWrites', (_name, me) => {
      // The API answers for the one selection open on the server, which another tab can change.
      const session = seedSession(me)
      const cache = useListCacheStore()
      const requested = cache.ticket('cases', {})

      cache.write(requested, { items: ['row of another tab'], nextCursor: null })

      expect(cache.read(requested)).toBeNull()
      expect(kept('cases')).toBeNull()
      // Not even once the view has ended in this tab.
      session.me = sampleMe({ userId: me.userId })
      cache.write(requested, { items: ['row of another tab'], nextCursor: null })
      expect(kept('cases')).toBeNull()
    })

    it('Write_RequestedWithNobodySignedIn_KeepsNothingForTheNextUser', () => {
      useSessionStore().clear()
      const cache = useListCacheStore()
      const signedOut = cache.ticket('cases', {})

      cache.write(signedOut, { items: ['a'], nextCursor: null })
      expect(cache.read(signedOut)).toBeNull()
      seedSession()
      cache.write(signedOut, { items: ['a'], nextCursor: null })

      expect(kept('cases')).toBeNull()
    })
  })

  describe('age and size', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    it('Read_UpToFiveMinutes_ReturnsTheEntryAndNeverAfter', () => {
      keep('cases', {}, 'a')

      vi.advanceTimersByTime(5 * MINUTE_MS - 1000)
      expect(kept('cases')).toEqual(['a'])

      vi.advanceTimersByTime(1001)
      expect(kept('cases')).toBeNull()
    })

    it('Read_DoesNotMakeTheEntryYounger', () => {
      keep('cases', {}, 'a')
      vi.advanceTimersByTime(4 * MINUTE_MS)
      expect(kept('cases')).toEqual(['a'])

      vi.advanceTimersByTime(MINUTE_MS + 1)

      expect(kept('cases')).toBeNull()
    })

    it('Write_NewAnswer_ReplacesTheEntryAndStartsItsAgeAgain', () => {
      keep('cases', {}, 'old')
      vi.advanceTimersByTime(4 * MINUTE_MS)
      keep('cases', {}, 'new')
      vi.advanceTimersByTime(4 * MINUTE_MS)

      expect(kept('cases')).toEqual(['new'])
    })

    it('Write_MoreThanTwentyEntries_DropsTheLeastRecentlyUsedFirst', () => {
      for (let entry = 1; entry <= 20; entry += 1) {
        keep('cases', { search: String(entry) }, String(entry))
        vi.advanceTimersByTime(1)
      }
      // Reading is a use: the first entry is now the most recently used, and the second the least.
      expect(kept('cases', { search: '1' })).toEqual(['1'])
      vi.advanceTimersByTime(1)

      keep('cases', { search: '21' }, '21')

      const left = Array.from({ length: 21 }, (_, index) => String(index + 1)).filter((search) => kept('cases', { search }) !== null)
      expect(left).toHaveLength(20)
      expect(left).not.toContain('2')
    })
  })

  describe('clearing', () => {
    it('SessionCleared_SameUserSignsInAgain_NothingIsKept', () => {
      keepEveryList()

      useSessionStore().clear()

      expectNothingKeptFor(sampleMe())
    })

    it.each<[string, (actions: SessionActions) => Promise<void>]>([
      ['SignedOut', (actions) => actions.signOut('signed-out')],
      ['SignedOutWhenIdle', (actions) => actions.signOut('idle')],
      ['Expired', (actions) => actions.endLocally('expired')],
      ['SignedOutInAnotherTab', (actions) => actions.endLocally('signed-out')],
      ['AccountMadeInactive', (actions) => actions.onRefusal(problem(403, 'user.inactive', 'Refused.'), { method: 'GET', path: '/api/cases' })],
      ['TenantSuspended', (actions) => actions.onRefusal(problem(403, 'tenant.suspended', 'Refused.'), { method: 'GET', path: '/api/cases' })],
    ])('Session_%s_NothingIsKept', async (_name, end) => {
      const router = createAppRouter(createMemoryHistory())
      const actions = createSessionActions({ auth: fakeAuth(), router, session: useSessionStore(), announceSignOut: vi.fn(), currentPath: () => '/cases' })
      keepEveryList()

      await end(actions)

      expectNothingKeptFor(sampleMe())
    })

    it.each<[string, MeView, MeView]>([
      ['AnotherUser', sampleMe(), sampleMe({ userId: OTHER_USER_ID })],
      ['AnotherTenant', sampleMe(), sampleMe({ tenantId: TENANT_BETA_ID })],
      ['AnotherViewedTenant', viewingTenant(TENANT_ALPHA_ID), viewingTenant(TENANT_BETA_ID)],
    ])('ProfileLoaded_%s_NothingIsKeptEvenWhenTheFirstReturns', async (_name, first, second) => {
      await loadProfile(first)
      keepEveryList()

      await loadProfile(second)
      await loadProfile(first)

      expectNothingKeptFor(first)
    })

    it('ProfileLoaded_AnotherUserAfterAFailedRead_NothingIsKeptEvenWhenTheFirstReturns', async () => {
      await loadProfile(sampleMe())
      keepEveryList()

      await loadProfile(null)
      await loadProfile(sampleMe({ userId: OTHER_USER_ID }))
      await loadProfile(sampleMe())

      expectNothingKeptFor(sampleMe())
    })

    it('ProfileLoaded_SameUserAndTenant_KeepsTheEntries', async () => {
      await loadProfile(sampleMe())
      keepEveryList()

      await loadProfile(sampleMe({ displayName: 'Ada Renamed' }))

      expect(LISTS.map((list) => kept(list))).not.toContain(null)
    })

    it.each<[string, () => Promise<unknown>]>([
      ['SelectsATenant', () => selectTenantContext(TENANT_BETA_ID, 'Support ticket SUP-1234')],
      ['EndsTheSelection', () => endTenantSelection('Ended')],
    ])('SuperUser_%s_NothingIsKeptBeforeTheProfileIsReadAgain', async (_name, change) => {
      // The API already acts for the other tenant; the profile in the browser still names the first.
      installCachedApi(() => ({ status: 200, body: {} }))
      seedSession(viewingTenant(TENANT_ALPHA_ID))
      keepEveryList()
      const cache = useListCacheStore()
      const requestedBefore = cache.ticket('cases', {})

      await change()
      cache.write(requestedBefore, { items: ['late row'], nextCursor: null })

      expectNothingKeptFor(viewingTenant(TENANT_ALPHA_ID))
    })

    it.each<[string, () => Promise<unknown>]>([
      ['CaseCreated', () => useApi().post('/api/cases', {})],
      ['CaseSaved', () => useApi().put(`/api/cases/${RECORD_ID}`, {})],
      ['CaseCommented', () => useApi().post(`/api/cases/${RECORD_ID}/comments`, {})],
      ['ApplicationUploaded', () => useApi().postForm(`/api/cases/${RECORD_ID}/application/upload`, new FormData())],
      ['MembershipApproved', () => useApi().post(`/api/cases/${RECORD_ID}/membership/approve`, {})],
      ['TasksStartedInBulk', () => useApi().post('/api/tasks/bulk/start', {})],
      ['PolicySaved', () => useApi().put(`/api/policies/${RECORD_ID}`, {})],
      ['BrokerChildDeleted', () => useApi().delete(`/api/brokers/${RECORD_ID}/children/${RECORD_ID}`)],
    ])('OwnChange_%s_ClearsEveryList', async (_name, change) => {
      installCachedApi(() => ({ status: 200, body: {} }))
      keepEveryList()

      await change()

      expect(LISTS.map((list) => kept(list))).toEqual([null, null, null, null])
    })

    it.each<[string, () => Promise<unknown>]>([
      ['Read', () => useApi().get('/api/cases?limit=50')],
      ['NotificationMarkedRead', () => useApi().post(`/api/notifications/${RECORD_ID}/read`)],
    ])('NoBusinessRecordChanged_%s_KeepsTheEntries', async (_name, request) => {
      installCachedApi(() => ({ status: 200, body: {} }))
      keepEveryList()

      await request()

      expect(LISTS.map((list) => kept(list))).not.toContain(null)
    })

    it('Remove_OneList_DropsEveryFilterOfThatListOnly', () => {
      const cache = useListCacheStore()
      keep('cases', {}, 'a')
      keep('cases', { status: 'InProgress' }, 'b')
      keep('tasks', {}, 'c')

      cache.remove(cache.ticket('cases', {}))

      expect(kept('cases')).toBeNull()
      expect(kept('cases', { status: 'InProgress' })).toBeNull()
      expect(kept('tasks')).toEqual(['c'])
    })
  })

  describe('answers that arrive late', () => {
    it.each<[string, () => Promise<void>]>([
      [
        'ASignOut',
        () => {
          useSessionStore().clear()
          seedSession()
          return Promise.resolve()
        },
      ],
      [
        'ATenantChangeAndBack',
        async () => {
          await loadProfile(sampleMe({ tenantId: TENANT_BETA_ID }))
          await loadProfile(sampleMe())
        },
      ],
      [
        'AWrite',
        async () => {
          installCachedApi(() => ({ status: 200, body: {} }))
          await useApi().put(`/api/cases/${RECORD_ID}`, {})
        },
      ],
    ])('Write_RequestedBefore%s_IsNotStored', async (_name, change) => {
      const cache = useListCacheStore()
      const requestedBefore = cache.ticket('cases', {})

      await change()
      cache.write(requestedBefore, { items: ['late row'], nextCursor: null })

      expect(kept('cases')).toBeNull()
      // A request made after the change is kept as usual.
      keep('cases', {}, 'fresh row')
      expect(kept('cases')).toEqual(['fresh row'])
    })

    it('Write_IdentityChangedSinceTheRequest_IsNotStoredUnderTheNewOne', () => {
      const session = seedSession(viewingTenant(TENANT_ALPHA_ID))
      const cache = useListCacheStore()
      const requestedInAlpha = cache.ticket('cases', {})

      session.me = viewingTenant(TENANT_BETA_ID)
      cache.write(requestedInAlpha, { items: ['row of alpha'], nextCursor: null })

      expect(kept('cases')).toBeNull()
    })
  })
})
