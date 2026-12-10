import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import PageHeader from './PageHeader.vue'

function mountHeader(props: InstanceType<typeof PageHeader>['$props'], slots: Record<string, string> = {}) {
  return mount(PageHeader, {
    props,
    slots,
    global: { plugins: [createPinia(), createAppRouter(createMemoryHistory())] },
  })
}

describe('PageHeader', () => {
  it('PageHeader_TitleOnly_ShowsHeadingWithoutBackOrBreadcrumb', () => {
    const wrapper = mountHeader({ title: 'Cases' })

    expect(wrapper.get('h1').text()).toBe('Cases')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('nav').exists()).toBe(false)
  })

  it('PageHeader_ShowBack_ShowsBackButtonBeforeTitle', () => {
    const wrapper = mountHeader({ title: 'Case', showBack: true, backFallback: '/cases' })

    expect(wrapper.get('button').text()).toBe('Back')
  })

  it('PageHeader_Breadcrumb_LinksParentsAndMarksCurrentPage', () => {
    const wrapper = mountHeader({
      title: 'Case',
      breadcrumb: [{ label: 'Cases', to: '/cases' }, { label: 'NB-26-00418' }],
    })

    const nav = wrapper.get('nav[aria-label="Breadcrumb"]')
    expect(nav.get('a').attributes('href')).toBe('/cases')
    expect(nav.get('[aria-current="page"]').text()).toBe('NB-26-00418')
  })

  it('PageHeader_ActionsSlot_RendersActions', () => {
    const wrapper = mountHeader({ title: 'Case' }, { actions: '<button type="button">Add task</button>' })

    expect(wrapper.text()).toContain('Add task')
  })
})
