import { describe, expect, it } from 'vitest'
import { installFakeApi } from '../test/api'
import { fetchLookup, resolveLookupNames } from './lookups'

describe('lookups', () => {
  it.each(['..', '../x', '..%2Fx', 'a/b'])('FetchLookup_CraftedList_%s_NeverReachesTheApi', async (list) => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))

    await expect(Promise.resolve().then(() => fetchLookup(list, {}))).rejects.toThrow('not valid')

    expect(api.get).not.toHaveBeenCalled()
  })

  it('ResolveLookupNames_AcrossPages_StopsWhenAllFound', async () => {
    const api = installFakeApi((path) =>
      path.includes('cursor=c1')
        ? { items: [{ id: 'id-2', code: 'B2', name: 'Two' }], nextCursor: 'c2' }
        : { items: [{ id: 'id-1', code: 'B1', name: 'One' }], nextCursor: 'c1' },
    )

    const found = await resolveLookupNames('branches', ['id-1', 'id-2'])

    expect([...found.keys()]).toEqual(['id-1', 'id-2'])
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('FetchLookup_WithProvider_SendsProviderIdForTheProductList', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))

    await fetchLookup('products', { providerId: 'provider-1', limit: 200 })

    expect(api.get).toHaveBeenCalledWith('/api/lookups/products?limit=200&providerId=provider-1', undefined)
  })

  it('FetchLookup_WithRoleType_SendsRoleTypeForTheStaffList', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))

    await fetchLookup('staff', { roleType: 'MarketingAssistant' })

    expect(api.get).toHaveBeenCalledWith('/api/lookups/staff?limit=50&roleType=MarketingAssistant', undefined)
  })
})
