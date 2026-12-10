import { onBeforeUnmount, ref } from 'vue'
import { useSessionStore } from '../../stores/session'
import { getUser } from '../admin/usersApi'

export interface UserNames {
  /** "You" for the signed-in user, the user's name when it could be read, otherwise "Another user". */
  nameOf: (id: string | null | undefined) => string
  /** Starts reading the names of the users not yet known. */
  want: (ids: readonly (string | null | undefined)[]) => void
}

/**
 * The case endpoints return user identifiers, not names, and there is no picker list of users. A
 * holder of `admin.users` can read a user by identifier, so the names are read for them; for anyone
 * else a person other than the signed-in user is shown as "Another user".
 */
export function useUserNames(): UserNames {
  const session = useSessionStore()
  const names = ref(new Map<string, string>())
  const requested = new Set<string>()
  const controller = new AbortController()

  function want(ids: readonly (string | null | undefined)[]): void {
    if (!session.hasAnyPermission('admin.users')) {
      return
    }
    for (const id of ids) {
      if (id === null || id === undefined || id === session.me?.userId || requested.has(id)) {
        continue
      }
      requested.add(id)
      getUser(id, controller.signal)
        .then((user) => {
          names.value = new Map(names.value).set(id, user.displayName)
        })
        .catch(() => {
          // The name stays "Another user"; the case itself still works.
        })
    }
  }

  onBeforeUnmount(() => {
    controller.abort()
  })

  return {
    nameOf: (id) => (id === null || id === undefined ? '–' : id === session.me?.userId ? 'You' : (names.value.get(id) ?? 'Another user')),
    want,
  }
}
