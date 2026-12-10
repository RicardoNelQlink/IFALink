import { flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi } from '../test/api'
import { installRoutePrefetch } from './prefetch'

const Screen = defineComponent({ render: () => null })
const load = () => vi.fn(() => Promise.resolve({ default: Screen }))

describe('route prefetch (IFALink-qe01)', () => {
  let cases = load()
  let brokers = load()
  let section = load()
  let router: Router
  let uninstall: () => void = () => undefined

  beforeEach(() => {
    cases = load()
    brokers = load()
    section = load()
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Screen },
        { path: '/cases/:id', component: () => cases() },
        { path: '/section', component: () => section(), children: [{ path: 'brokers', component: () => brokers() }] },
      ],
    })
    document.body.innerHTML = `
      <a id="case-1" href="/cases/1"><span id="inside">Case 1</span></a>
      <a id="case-2" href="/cases/2">Case 2</a>
      <a id="brokers" href="/section/brokers">Brokers</a>
      <a id="elsewhere" href="https://other.example.test/cases/1">Elsewhere</a>
      <p id="text">Text</p>`
    uninstall = installRoutePrefetch(router)
  })

  afterEach(() => {
    uninstall()
    document.body.innerHTML = ''
    Reflect.deleteProperty(navigator, 'connection')
  })

  function element(id: string): HTMLElement {
    const found = document.getElementById(id)
    if (found === null) {
      throw new Error(`No element ${id}.`)
    }
    return found
  }

  /** The events a browser sends when the pointer enters the element. */
  function hover(id: string): void {
    const target = element(id)
    target.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, composed: true }))
    for (let entered: Element | null = target; entered !== null; entered = entered.parentElement) {
      entered.dispatchEvent(new PointerEvent('pointerenter'))
    }
    target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }))
  }

  it('Hover_Link_LoadsTheRoutesCodeWithoutNavigatingOrCallingTheApi', async () => {
    const api = installFakeApi(() => ({}))
    const fetch = vi.spyOn(window, 'fetch')
    const guard = vi.fn()
    router.beforeEach(guard)

    hover('inside')
    await flushPromises()

    expect(cases).toHaveBeenCalledTimes(1)
    expect(guard).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    expect(Object.values(api).flatMap((method) => method.mock.calls)).toEqual([])
    fetch.mockRestore()
  })

  it('Focus_Link_LoadsTheRoutesCode', async () => {
    element('case-1').focus()
    await flushPromises()

    expect(cases).toHaveBeenCalledTimes(1)
  })

  it('HoverAndFocus_LinksToTheSameRoute_LoadItOnce', async () => {
    hover('case-1')
    hover('case-1')
    await flushPromises()
    element('case-1').focus()
    hover('case-2')
    await flushPromises()

    expect(cases).toHaveBeenCalledTimes(1)
  })

  it('Hover_LinkToANestedRoute_LoadsEveryMatchedRecord', async () => {
    hover('brokers')
    await flushPromises()

    expect(section).toHaveBeenCalledTimes(1)
    expect(brokers).toHaveBeenCalledTimes(1)
  })

  it('Hover_AnotherOriginOrNoLink_LoadsNothing', async () => {
    hover('elsewhere')
    hover('text')
    await flushPromises()

    expect(cases).not.toHaveBeenCalled()
  })

  it('Hover_BrowserAsksToSaveData_LoadsNothing', async () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })

    hover('case-1')
    element('case-2').focus()
    await flushPromises()

    expect(cases).not.toHaveBeenCalled()
  })

  it('Hover_DownloadFails_IsSilentAndALaterNavigationSucceeds', async () => {
    const errors = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')]
    const routerError = vi.fn()
    router.onError(routerError)
    cases.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))

    hover('case-1')
    await flushPromises()
    expect(cases).toHaveBeenCalledTimes(1)
    expect(errors.flatMap((spy) => spy.mock.calls)).toEqual([])

    await router.push('/cases/1')

    expect(router.currentRoute.value.path).toBe('/cases/1')
    expect(routerError).not.toHaveBeenCalled()
    for (const spy of errors) {
      spy.mockRestore()
    }
  })
})
