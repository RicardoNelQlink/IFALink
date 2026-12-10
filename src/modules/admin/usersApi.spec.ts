import { beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import {
  deactivateUser,
  getUser,
  reactivateUser,
  resendInvitation,
  revokeInvitation,
  setUserRoles,
  setUserScopes,
  updateUser,
} from './usersApi'

const ID = '00000000-0000-4000-8000-0000000000a1'

describe('usersApi paths', () => {
  let api: ReturnType<typeof installFakeApi>

  beforeEach(() => {
    api = installFakeApi(() => ({}))
  })

  it('UsersApi_GuidId_BuildsExpectedPaths', async () => {
    await getUser(ID)
    await deactivateUser(ID, '  Left the firm  ')
    await resendInvitation(ID)
    await revokeInvitation(ID)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/users/${ID}`, undefined)
    expect(api.post).toHaveBeenCalledWith(`/api/admin/users/${ID}/deactivate`, { reason: 'Left the firm' })
    expect(api.post).toHaveBeenCalledWith(`/api/admin/users/${ID}/invitations`)
    expect(api.delete).toHaveBeenCalledWith(`/api/admin/users/${ID}/invitations/current`)
  })

  it.each(['../../other/endpoint', '..%2F..%2Fother', '..', '%2e%2e', 'a/b', ''])('UsersApi_CraftedId_%s_NeverReachesTheApi', async (id) => {
    const calls: (() => Promise<unknown>)[] = [
      () => getUser(id),
      () => updateUser(id, { version: 1, firstName: 'A', surname: 'B', displayName: 'C', staffRecordId: null }),
      () => setUserRoles(id, { roles: [], scopes: [], isNational: false }),
      () => setUserScopes(id, { scopes: [], isNational: false }),
      () => deactivateUser(id, 'Left the firm'),
      () => reactivateUser(id),
      () => resendInvitation(id),
      () => revokeInvitation(id),
    ]
    for (const call of calls) {
      await expect(Promise.resolve().then(call)).rejects.toThrow('not valid')
    }

    expect(api.get).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
    expect(api.put).not.toHaveBeenCalled()
    expect(api.delete).not.toHaveBeenCalled()
  })
})
