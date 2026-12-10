import { createMemoryHistory, type RouteLocationNormalized } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { mainMenu } from './navigation'
import { createAppRouter, routes, scrollBehavior } from './index'

describe('router', () => {
  it('Router_EveryRoute_IsLazyLoaded', () => {
    for (const route of routes) {
      expect(typeof route.component, `route ${String(route.name)}`).toBe('function')
    }
  })

  it('Router_EveryRoute_HasATitle', () => {
    const untitled = routes.filter((route) => (route.meta?.title ?? '').trim() === '').map((route) => String(route.name ?? route.path))

    expect(untitled).toEqual([])
  })

  it('Router_UnknownPath_ResolvesToNotFound', async () => {
    const router = createAppRouter(createMemoryHistory())

    await router.push('/no/such/page')

    expect(router.currentRoute.value.name).toBe('not-found')
  })

  it.each(['/admin/users/..', '/admin/users/..%2F..%2Fother', '/admin/users/not-a-guid', '/admin/users/00000000-0000-4000-8000-0000000000a1/extra'])(
    'Router_UserIdNotAGuid_%s_ResolvesToNotFound',
    async (path) => {
      const router = createAppRouter(createMemoryHistory())

      await router.push(path)

      expect(router.currentRoute.value.name).toBe('not-found')
    },
  )

  it('Router_UserIdGuid_ResolvesToUserPage', async () => {
    const router = createAppRouter(createMemoryHistory())

    await router.push('/admin/users/00000000-0000-4000-8000-0000000000a1')

    expect(router.currentRoute.value.name).toBe('admin-user')
  })

  it('Router_NotPermittedPath_ResolvesToNotPermitted', async () => {
    const router = createAppRouter(createMemoryHistory())

    await router.push('/not-permitted')

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })

  it('Router_EveryMainMenuItem_HasARoute', async () => {
    const router = createAppRouter(createMemoryHistory())

    for (const item of mainMenu) {
      await router.push(item.to)

      expect(router.currentRoute.value.name, item.label).toBe(item.name)
      expect(router.currentRoute.value.meta.title).toBe(item.label)
    }
  })

  it('Router_ScrollBehaviour_RestoresSavedPosition', () => {
    const to = { hash: '' } as RouteLocationNormalized

    expect(scrollBehavior(to, to, { left: 0, top: 480 })).toEqual({ left: 0, top: 480 })
  })

  it('Router_ScrollBehaviour_NewNavigationStartsAtTop', () => {
    const to = { hash: '' } as RouteLocationNormalized

    expect(scrollBehavior(to, to, null)).toEqual({ top: 0 })
  })

  it('Router_ScrollBehaviour_HashTargetIsScrolledTo', () => {
    const to = { hash: '#notes' } as RouteLocationNormalized

    expect(scrollBehavior(to, to, null)).toEqual({ el: '#notes' })
  })
})
