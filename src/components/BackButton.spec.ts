import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createWebHistory } from 'vue-router'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import BackButton from './BackButton.vue'
import { nextNavigation, preloadRoutes } from '../test/router'

async function mountButton(startPath: string) {
  window.history.replaceState(null, '', startPath)
  const router = createAppRouter(createWebHistory())
  const wrapper = mount(BackButton, {
    props: { fallback: '/cases' },
    global: { plugins: [createPinia(), router] },
  })
  await router.isReady()
  return { router, wrapper }
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes('/cases'))

describe('BackButton', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('BackButton_PreviousRouteExists_ReturnsWithQueryStringIntact', async () => {
    const { router, wrapper } = await mountButton('/cases?status=open&sort=due&cursor=abc')
    await router.push('/not-permitted')

    const navigated = nextNavigation(router)
    await wrapper.get('button').trigger('click')

    await navigated
    expect(router.currentRoute.value.fullPath).toBe('/cases?status=open&sort=due&cursor=abc')
  })

  it('BackButton_NoPreviousRoute_GoesToFallbackRoute', async () => {
    const { router, wrapper } = await mountButton('/not-permitted')

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/cases')
  })

  it('BackButton_Rendered_IsAButtonNamedBack', async () => {
    const { wrapper } = await mountButton('/')

    expect(wrapper.get('button').attributes('type')).toBe('button')
    expect(wrapper.get('button').text()).toBe('Back')
  })
})
