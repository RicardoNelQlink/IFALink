import { describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { createRecord, getRecord, listPath, refusalMessage, setRecordActive, updateRecord, type ListQuery } from './api'
import { BRANCH_ID, PROVIDER_ID, page, REGION } from './fixtures'
import { findKind } from './kinds'
import type { KindConfig } from './types'

function kindOf(id: string): KindConfig {
  const kind = findKind(id)
  if (kind === undefined) {
    throw new Error(`No kind ${id}`)
  }
  return kind
}

const base: ListQuery = { search: '', status: '', sort: '', descending: false, filters: {}, cursor: null }

describe('master data api', () => {
  it('ListPath_NoFilters_AsksForPageSizeAndDefaultSort', () => {
    expect(listPath(kindOf('regions'), {}, base)).toBe('/api/admin/regions?limit=50&sort=name')
  })

  it('ListPath_AllFilters_MapsStatusToIsActiveAndAddsSortSearchFiltersAndCursor', () => {
    const query: ListQuery = { search: ' Cape ', status: 'Inactive', sort: 'code', descending: true, filters: { regionId: BRANCH_ID, other: '' }, cursor: 'c1' }

    expect(listPath(kindOf('branches'), {}, query)).toBe(`/api/admin/branches?limit=50&search=Cape&isActive=false&sort=-code&regionId=${BRANCH_ID}&cursor=c1`)
    expect(listPath(kindOf('branches'), {}, { ...base, status: 'Active' })).toContain('isActive=true')
  })

  it('ListPath_ReferenceValues_UsesTheListAndItsSortOrderDefault', () => {
    expect(listPath(kindOf('reference-values'), { list: 'priorities' }, base)).toBe('/api/admin/reference-lists/priorities?limit=50&sort=sortOrder')
  })

  it('Calls_EachVerb_UsesTheRouteAndMethodTheApiMaps', async () => {
    const api = installFakeApi(() => page(REGION))
    const regions = kindOf('regions')
    const products = kindOf('products')

    await getRecord(regions, {}, REGION.id)
    await createRecord(regions, {}, { name: 'A' })
    await updateRecord(regions, {}, REGION.id, { name: 'A', version: 1 })
    await setRecordActive(regions, {}, REGION.id, false)
    await setRecordActive(products, { providerId: PROVIDER_ID }, REGION.id, true)

    expect(api.get.mock.calls[0]?.[0]).toBe(`/api/admin/regions/${REGION.id}`)
    expect(api.post.mock.calls.map(([path]) => path)).toEqual([
      '/api/admin/regions',
      `/api/admin/regions/${REGION.id}/deactivate`,
      `/api/admin/providers/${PROVIDER_ID}/products/${REGION.id}/reactivate`,
    ])
    expect(api.put.mock.calls[0]?.[0]).toBe(`/api/admin/regions/${REGION.id}`)
  })

  it('RefusalMessage_ByStatus_ExplainsWhatTheRefusalMeans', () => {
    const kind = kindOf('branches')

    expect(refusalMessage(kind, problem(403, 'permission.beyond-own', 'Beyond your own.'))).toBe('You are not permitted to do this. Beyond your own.')
    expect(refusalMessage(kind, problem(404, 'branch.not-found', 'x'))).toBe('This branch no longer exists or is outside your scope.')
    expect(refusalMessage(kind, problem(409, 'concurrency.stale', 'x'))).toContain('changed by someone else')
    expect(refusalMessage(kind, problem(409, 'branch.code-exists', 'Another branch already has this code.'))).toBe('Another branch already has this code.')
  })
})
