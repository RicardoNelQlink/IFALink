import { nextTick } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from './index'
import { installPageTitle, pageAnnouncement, pageTitleOf } from './pageTitle'

async function setup(firstPath = '/cases') {
  document.body.innerHTML = '<a id="menu-link" href="#">Menu</a><main tabindex="-1"><button id="inside">Inside</button></main>'
  document.title = 'IFALink'
  pageAnnouncement.value = ''
  const router = createAppRouter(createMemoryHistory())
  installPageTitle(router)
  await router.push(firstPath)
  await nextTick()
  return router
}

describe('page title', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('PageTitleOf_ARouteWithATitle_IsTheTitleAndTheProductName', () => {
    expect(pageTitleOf({ meta: { title: 'Tasks' } })).toBe('Tasks - IFALink')
    expect(pageTitleOf({ meta: {} })).toBe('IFALink')
  })

  it('Navigation_FirstLoad_SetsTheTitleButDoesNotAnnounceOrMoveFocus', async () => {
    document.body.innerHTML = '<a id="menu-link" href="#">Menu</a><main tabindex="-1"></main>'
    document.getElementById('menu-link')?.focus()
    const router = createAppRouter(createMemoryHistory())
    installPageTitle(router)

    await router.push('/cases')
    await nextTick()

    expect(document.title).toBe('Cases - IFALink')
    expect(pageAnnouncement.value).toBe('')
    expect(document.activeElement?.id).toBe('menu-link')
  })

  it('Navigation_ToAnotherPage_ChangesTheTitle_AnnouncesIt_AndFocusesMain', async () => {
    const router = await setup()
    document.getElementById('menu-link')?.focus()

    await router.push('/tasks')
    await nextTick()

    expect(document.title).toBe('Tasks - IFALink')
    expect(pageAnnouncement.value).toBe('Tasks - IFALink')
    expect(document.activeElement).toBe(document.querySelector('main'))
  })

  it('Navigation_OnlyTheQueryChanges_KeepsFocusAndAnnouncesNothing', async () => {
    const router = await setup('/tasks')
    document.getElementById('menu-link')?.focus()

    await router.push('/tasks?status=open')
    await nextTick()

    expect(document.title).toBe('Tasks - IFALink')
    expect(pageAnnouncement.value).toBe('')
    expect(document.activeElement?.id).toBe('menu-link')
  })

  it('Navigation_ARefusedNavigation_LeavesTheTitleAlone', async () => {
    const router = await setup('/tasks')
    router.beforeEach((to) => to.path !== '/cases')

    await router.push('/cases')
    await nextTick()

    expect(document.title).toBe('Tasks - IFALink')
  })
})
