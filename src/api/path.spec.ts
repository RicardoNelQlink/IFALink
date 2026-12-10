import { describe, expect, it } from 'vitest'
import { apiPath } from './path'

describe('apiPath', () => {
  it('ApiPath_Segments_AreJoinedAndEncoded', () => {
    expect(apiPath('/api/admin/users', '00000000-0000-4000-8000-0000000000a1', 'roles')).toBe('/api/admin/users/00000000-0000-4000-8000-0000000000a1/roles')
    expect(apiPath('/api/admin/users/', 'a b')).toBe('/api/admin/users/a%20b')
  })

  it.each(['', '.', '..', '%2e%2e', '..%2F', '../', '../../other', 'a/b', 'a%2Fb', 'a\\b'])('ApiPath_BadSegment_%s_IsRefused', (segment) => {
    expect(() => apiPath('/api/admin/users', segment)).toThrow('not valid')
  })
})
