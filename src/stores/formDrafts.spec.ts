import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectTenantContext } from '../modules/platform/platformApi'
import { createAppRouter } from '../router'
import { createSessionActions, type SessionActions } from '../session/signOut'
import { installFakeApi, problem } from '../test/api'
import { installCachedApi, SUPER_USER_ID, TENANT_ALPHA_ID, TENANT_BETA_ID, viewingTenant } from '../test/cachedApi'
import { FAKE_TENANT_ID, FAKE_USER_ID, fakeAuth, sampleMe, seedSession } from '../test/session'
import {
  clearFormDrafts,
  FORM_DRAFT_MAX_AGE_MS,
  FORM_DRAFT_MAX_ENTRIES,
  FORM_DRAFT_PREFIX,
  formDraftKey,
  formDraftOwner,
  pruneFormDrafts,
  readFormDraft,
  writeFormDraft,
} from './formDrafts'
import { endTenantSelection, useSessionStore, type MeView } from './session'

const OTHER_USER_ID = '00000000-0000-4000-8000-000000000002'
const RECORD_ID = '00000000-0000-4000-8000-000000000e01'
const HOUR_MS = 60 * 60_000
const NOW = Date.parse('2026-12-06T08:00:00Z')

function draftKeys(): string[] {
  const keys: string[] = []
  for (let index = 0; index < window.sessionStorage.length; index += 1) {
    const key = window.sessionStorage.key(index)
    if (key?.startsWith(FORM_DRAFT_PREFIX) === true) {
      keys.push(key)
    }
  }
  return keys
}

/** Keeps a draft of the policy edit form for the profile, saved at the time given. */
function keep(me: MeView, record = RECORD_ID, savedAt = Date.now()): string {
  const owner = formDraftOwner(me)
  if (owner === null) {
    throw new Error('No owner.')
  }
  const key = formDraftKey(owner, 'policy-edit', record)
  writeFormDraft(key, { savedAt, version: 1, fields: { comments: 'Call the client back' }, excluded: [] })
  return key
}

/** Loads the profile the API answers with, as the application does. */
async function loadProfile(me: MeView): Promise<void> {
  installFakeApi((path) => (path === '/api/platform/me' ? { userId: me.userId, permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' } : me))
  await useSessionStore().load()
}

describe('form drafts (IFALink-qe05, ADR-0067)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('the key', () => {
    it('Key_IsTheUserTheTenantTheFormAndTheRecord_UnderThePrefix', () => {
      const owner = formDraftOwner(sampleMe())

      expect(owner).toEqual({ userId: FAKE_USER_ID, tenantId: FAKE_TENANT_ID })
      const key = formDraftKey(owner ?? { userId: '', tenantId: '' }, 'policy-edit', RECORD_ID)
      expect(key.startsWith(FORM_DRAFT_PREFIX)).toBe(true)
      expect(JSON.parse(key.slice(FORM_DRAFT_PREFIX.length))).toEqual([FAKE_USER_ID, FAKE_TENANT_ID, 'policy-edit', RECORD_ID])
    })

    it('Key_ACreateForm_UsesNew', () => {
      const owner = formDraftOwner(sampleMe())

      expect(JSON.parse(formDraftKey(owner ?? { userId: '', tenantId: '' }, 'policy-create', 'new').slice(FORM_DRAFT_PREFIX.length))).toEqual([FAKE_USER_ID, FAKE_TENANT_ID, 'policy-create', 'new'])
    })

    it('Key_ASuperUserViewingATenant_IsKeptUnderTheViewedTenant', () => {
      expect(formDraftOwner(viewingTenant(TENANT_BETA_ID))).toEqual({ userId: SUPER_USER_ID, tenantId: TENANT_BETA_ID })
    })

    it('Key_NobodySignedInOrNoTenant_KeepsNothing', () => {
      expect(formDraftOwner(null)).toBeNull()
      expect(formDraftOwner(sampleMe({ tenantId: '' }))).toBeNull()
      expect(formDraftOwner(sampleMe({ userId: '' }))).toBeNull()
    })

    it('Key_AnotherUserTenantOrRecord_ReadsNothing', () => {
      keep(sampleMe())
      const read = (me: MeView, record: string) => {
        const owner = formDraftOwner(me)
        return owner === null ? null : readFormDraft(formDraftKey(owner, 'policy-edit', record))
      }

      expect(read(sampleMe(), RECORD_ID)).not.toBeNull()
      expect(read(sampleMe({ userId: OTHER_USER_ID }), RECORD_ID)).toBeNull()
      expect(read(sampleMe({ tenantId: TENANT_BETA_ID }), RECORD_ID)).toBeNull()
      expect(read(sampleMe(), '00000000-0000-4000-8000-000000000e02')).toBeNull()
    })
  })

  describe('what is kept', () => {
    it('Write_OnlyInSessionStorage_NeverInLocalStorage', () => {
      keep(sampleMe())

      expect(draftKeys()).toHaveLength(1)
      expect(window.localStorage.length).toBe(0)
    })

    it('Write_AHighSensitivityField_IsNeverWritten', () => {
      const owner = formDraftOwner(sampleMe())
      const key = formDraftKey(owner ?? { userId: '', tenantId: '' }, 'membership-capture', RECORD_ID)

      writeFormDraft(key, {
        savedAt: Date.now(),
        version: null,
        fields: { surname: 'Example', identityNumber: '8001015009087', assistantIdNumber: '8001015009087', assistantIdentityNumber: '8001015009087' },
        excluded: ['identityNumber'],
      })

      const stored = window.sessionStorage.getItem(key) ?? ''
      expect(stored).not.toContain('8001015009087')
      expect(readFormDraft(key)?.fields).toEqual({ surname: 'Example' })
      expect(readFormDraft(key)?.excluded).toEqual(['identityNumber'])
    })

    it('Read_ACorruptEntry_IsDroppedWithoutAnError', () => {
      const owner = formDraftOwner(sampleMe())
      const key = formDraftKey(owner ?? { userId: '', tenantId: '' }, 'policy-edit', RECORD_ID)
      window.sessionStorage.setItem(key, '{not json')
      window.sessionStorage.setItem(`${FORM_DRAFT_PREFIX}["a"`, JSON.stringify({ savedAt: Date.now(), version: null, fields: {}, excluded: [] }))
      window.sessionStorage.setItem(formDraftKey(owner ?? { userId: '', tenantId: '' }, 'policy-edit', 'other'), JSON.stringify({ savedAt: 'yesterday', fields: [] }))

      expect(() => readFormDraft(key)).not.toThrow()
      expect(readFormDraft(key)).toBeNull()
      expect(window.sessionStorage.getItem(key)).toBeNull()
      pruneFormDrafts()
      expect(draftKeys()).toEqual([])
    })

    it('Read_OlderThan24Hours_IsRemoved', () => {
      const key = keep(sampleMe(), RECORD_ID, NOW - FORM_DRAFT_MAX_AGE_MS - 1)

      expect(readFormDraft(key)).toBeNull()
      expect(window.sessionStorage.getItem(key)).toBeNull()
    })

    it('Read_JustUnder24Hours_IsOffered', () => {
      const key = keep(sampleMe(), RECORD_ID, NOW - FORM_DRAFT_MAX_AGE_MS + HOUR_MS)

      expect(readFormDraft(key)?.fields).toEqual({ comments: 'Call the client back' })
    })

    it('StartUp_DraftsOlderThan24Hours_AreRemoved_AndTheRestKept', () => {
      const old = keep(sampleMe(), 'old', NOW - FORM_DRAFT_MAX_AGE_MS - 1)
      const recent = keep(sampleMe(), 'recent', NOW - HOUR_MS)
      window.sessionStorage.setItem('ifalink.signInNotice', 'idle')

      pruneFormDrafts()

      expect(window.sessionStorage.getItem(old)).toBeNull()
      expect(window.sessionStorage.getItem(recent)).not.toBeNull()
      expect(window.sessionStorage.getItem('ifalink.signInNotice')).toBe('idle')
    })

    it('Write_MoreThan10Drafts_TheOldestGoesFirst', () => {
      const keys = Array.from({ length: FORM_DRAFT_MAX_ENTRIES + 2 }, (_, index) => keep(sampleMe(), `record-${String(index)}`, NOW - (20 - index) * 60_000))

      expect(draftKeys()).toHaveLength(FORM_DRAFT_MAX_ENTRIES)
      expect(window.sessionStorage.getItem(keys[0] ?? '')).toBeNull()
      expect(window.sessionStorage.getItem(keys[1] ?? '')).toBeNull()
      expect(window.sessionStorage.getItem(keys[2] ?? '')).not.toBeNull()
      expect(window.sessionStorage.getItem(keys[11] ?? '')).not.toBeNull()
    })

    it('Write_StorageRefuses_NoErrorReachesTheForm', () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      })
      try {
        expect(() => keep(sampleMe())).not.toThrow()
      } finally {
        setItem.mockRestore()
      }
    })

    it('ClearAll_RemovesEveryDraft_AndNothingElse', () => {
      keep(sampleMe(), 'a')
      keep(sampleMe({ userId: OTHER_USER_ID }), 'b')
      window.sessionStorage.setItem('ifalink.signInNotice', 'idle')

      clearFormDrafts()

      expect(draftKeys()).toEqual([])
      expect(window.sessionStorage.getItem('ifalink.signInNotice')).toBe('idle')
    })
  })

  describe('every session boundary removes every draft', () => {
    it.each<[string, (actions: SessionActions) => Promise<void>]>([
      ['SignedOut', (actions) => actions.signOut('signed-out')],
      ['SignedOutWhenIdle', (actions) => actions.signOut('idle')],
      ['SignedOutInAnotherTab', (actions) => actions.endLocally('signed-out')],
      ['Expired', (actions) => actions.endLocally('expired')],
      ['SessionExpiredRefusal', (actions) => actions.onRefusal(problem(401, 'session.expired', 'Refused.'), { method: 'GET', path: '/api/cases' })],
      ['TokenRefused', (actions) => actions.onRefusal(problem(401, '', 'Refused.'), { method: 'GET', path: '/api/cases' })],
      ['AccountMadeInactive', (actions) => actions.onRefusal(problem(403, 'user.inactive', 'Refused.'), { method: 'GET', path: '/api/cases' })],
    ])('Session_%s_NoDraftIsLeft', async (_name, end) => {
      installFakeApi(() => undefined)
      seedSession()
      const router = createAppRouter(createMemoryHistory())
      const actions = createSessionActions({ auth: fakeAuth(), router, session: useSessionStore(), announceSignOut: vi.fn(), currentPath: () => '/cases' })
      keep(sampleMe(), 'a')
      keep(sampleMe(), 'b')

      await end(actions)

      expect(draftKeys()).toEqual([])
    })

    it('SessionStoreCleared_NoDraftIsLeft', () => {
      seedSession()
      keep(sampleMe())

      useSessionStore().clear()

      expect(draftKeys()).toEqual([])
    })

    it.each<[string, () => Promise<unknown>]>([
      ['SelectsATenant', () => selectTenantContext(TENANT_BETA_ID, 'Support ticket SUP-1234')],
      ['EndsTheSelection', () => endTenantSelection('Ended')],
    ])('SuperUser_%s_NoDraftIsLeft', async (_name, change) => {
      installCachedApi(() => ({ status: 200, body: {} }))
      seedSession(viewingTenant(TENANT_ALPHA_ID))
      keep(viewingTenant(TENANT_ALPHA_ID))

      await change()

      expect(draftKeys()).toEqual([])
    })

    it.each<[string, MeView, MeView]>([
      ['AnotherUser', sampleMe(), sampleMe({ userId: OTHER_USER_ID })],
      ['AnotherTenant', sampleMe(), sampleMe({ tenantId: TENANT_BETA_ID })],
      ['AnotherViewedTenant', viewingTenant(TENANT_ALPHA_ID), viewingTenant(TENANT_BETA_ID)],
      ['TheViewEnded', viewingTenant(TENANT_ALPHA_ID), sampleMe()],
    ])('ProfileLoaded_%s_NoDraftIsLeft', async (_name, first, second) => {
      keep(first, 'a')
      keep(first, 'b')

      await loadProfile(second)

      expect(draftKeys()).toEqual([])
    })

    it('ProfileLoaded_TheSameUserAndTenantAfterAReload_KeepsTheDrafts', async () => {
      // A reload starts with no profile in memory: the drafts were kept for the user the API names again.
      const key = keep(sampleMe())

      await loadProfile(sampleMe({ displayName: 'Ada Renamed' }))

      expect(draftKeys()).toEqual([key])
    })
  })
})
