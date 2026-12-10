import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { hasUnsavedChanges, installUnsavedChangesGuard, unsavedChangesPrompt, useUnsavedChanges } from './unsavedChanges'

const dirty = ref(false)

const Form = defineComponent({
  setup() {
    useUnsavedChanges(() => dirty.value)
    return () => h('form')
  },
})

function setup() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => h('p', 'home') } },
      { path: '/other', component: { render: () => h('p', 'other') } },
    ],
  })
  installUnsavedChangesGuard(router)
  return router
}

describe('unsavedChanges', () => {
  afterEach(() => {
    dirty.value = false
    unsavedChangesPrompt.value?.(false)
    document.body.innerHTML = ''
  })

  it('IFALink_w8c_Navigation_WithNoUnsavedChange_ProceedsWithoutAsking', async () => {
    const router = setup()
    await router.push('/')
    const wrapper = mount(Form, { global: { plugins: [router] } })

    await router.push('/other')

    expect(router.currentRoute.value.path).toBe('/other')
    expect(unsavedChangesPrompt.value).toBeNull()
    wrapper.unmount()
  })

  it('IFALink_w8c_Navigation_WithUnsavedChange_WaitsForTheAnswer_AndStaysWhenRefused', async () => {
    const router = setup()
    await router.push('/')
    const wrapper = mount(Form, { global: { plugins: [router] } })
    dirty.value = true

    const navigation = router.push('/other')
    await flushPromises()
    expect(unsavedChangesPrompt.value).not.toBeNull()
    expect(router.currentRoute.value.path).toBe('/')

    unsavedChangesPrompt.value?.(false)
    await navigation
    expect(router.currentRoute.value.path).toBe('/')
    expect(unsavedChangesPrompt.value).toBeNull()
    wrapper.unmount()
  })

  it('IFALink_w8c_Navigation_WithUnsavedChange_LeavesWhenConfirmed', async () => {
    const router = setup()
    await router.push('/')
    const wrapper = mount(Form, { global: { plugins: [router] } })
    dirty.value = true

    const navigation = router.push('/other')
    await flushPromises()
    unsavedChangesPrompt.value?.(true)
    await navigation

    expect(router.currentRoute.value.path).toBe('/other')
    wrapper.unmount()
  })

  it('IFALink_w8c_TwoDirtyForms_AskOnce', async () => {
    const router = setup()
    await router.push('/')
    const first = mount(Form, { global: { plugins: [router] } })
    const second = mount(Form, { global: { plugins: [router] } })
    dirty.value = true
    expect(hasUnsavedChanges()).toBe(true)

    const navigation = router.push('/other')
    await flushPromises()
    unsavedChangesPrompt.value?.(true)
    await navigation

    expect(router.currentRoute.value.path).toBe('/other')
    expect(unsavedChangesPrompt.value).toBeNull()
    first.unmount()
    second.unmount()
  })

  it('IFALink_w8c_ClosingTheTab_WithUnsavedChange_ShowsTheBrowserWarning_OnlyWhileMounted', () => {
    const wrapper = mount(Form)
    dirty.value = true

    const warned = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(warned)
    expect(warned.defaultPrevented).toBe(true)

    dirty.value = false
    const quiet = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(quiet)
    expect(quiet.defaultPrevented).toBe(false)

    wrapper.unmount()
    dirty.value = true
    const gone = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(gone)
    expect(gone.defaultPrevented).toBe(false)
  })
})
