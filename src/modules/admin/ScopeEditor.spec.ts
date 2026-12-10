import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import ScopeEditor from './ScopeEditor.vue'

const BRANCH = '00000000-0000-4000-8000-000000000b01'
const REGION = '00000000-0000-4000-8000-000000000c01'

function api() {
  return installFakeApi((path) =>
    path.startsWith('/api/lookups/regions')
      ? { items: [{ id: REGION, code: 'R1', name: 'Example Region' }], nextCursor: null }
      : { items: [{ id: BRANCH, code: 'B1', name: 'Example Branch' }], nextCursor: null },
  )
}

function mountEditor(props: Record<string, unknown> = {}) {
  return mount(ScopeEditor, { props: { scopes: [], national: false, ...props }, attachTo: document.body })
}

describe('ScopeEditor', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('ScopeEditor_Rendered_OffersABoxPerScopeTypeAndNoIdentifierEntry', () => {
    api()
    const wrapper = mountEditor()

    expect(wrapper.findAll('label').map((label) => label.text())).toEqual(['Branches', 'Regions', 'Brokerages', 'Product providers'])
    expect(wrapper.findAll('input[role="combobox"]')).toHaveLength(4)
  })

  it('ScopeEditor_ExistingScopes_ShowNamesNotIdentifiers', async () => {
    api()
    const wrapper = mountEditor({ scopes: [{ scopeType: 'Branch', scopeTargetId: BRANCH }, { scopeType: 'Region', scopeTargetId: REGION }] })
    await flushPromises()

    const chips = wrapper.findAll('.lookup__chip').map((chip) => chip.text())
    expect(chips.some((chip) => chip.includes('Example Branch'))).toBe(true)
    expect(chips.some((chip) => chip.includes('Example Region'))).toBe(true)
    expect(wrapper.text()).not.toContain(BRANCH)
    expect(wrapper.text()).not.toContain(REGION)
  })

  it('ScopeEditor_BranchChosen_EmitsScopeOfTypeBranchKeepingOthers', async () => {
    api()
    const wrapper = mountEditor({ scopes: [{ scopeType: 'Region', scopeTargetId: REGION }] })
    await flushPromises()

    await wrapper.findAll('input[role="combobox"]')[0]?.trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="option"]')[0]?.trigger('click')

    expect(wrapper.emitted('update:scopes')?.[0]).toEqual([[{ scopeType: 'Region', scopeTargetId: REGION }, { scopeType: 'Branch', scopeTargetId: BRANCH }]])
  })

  it('ScopeEditor_ChipRemoved_DropsThatScope', async () => {
    api()
    const wrapper = mountEditor({ scopes: [{ scopeType: 'Branch', scopeTargetId: BRANCH }] })
    await flushPromises()

    await wrapper.get('[aria-label="Remove Example Branch"]').trigger('click')

    expect(wrapper.emitted('update:scopes')?.[0]).toEqual([[]])
  })

  it('ScopeEditor_ScopeErrors_AreShown', () => {
    api()
    const wrapper = mountEditor({ errors: { scopes: ['A General User takes at most one branch.'], 'scopes[0].scopeType': ['Not a scope type.'] } })

    expect(wrapper.text()).toContain('A General User takes at most one branch.')
    expect(wrapper.text()).toContain('Not a scope type.')
  })

  it('ScopeEditor_NationalOnlyWhenAllowed', async () => {
    api()
    const without = mountEditor()
    expect(without.find('input[type="checkbox"]').exists()).toBe(false)

    const withFlag = mountEditor({ allowNational: true })
    await withFlag.get('input[type="checkbox"]').setValue(true)

    expect(withFlag.emitted('update:national')).toEqual([[true]])
  })

  it('ScopeEditor_Disabled_DisablesControls', () => {
    api()
    const wrapper = mountEditor({ disabled: true, scopes: [{ scopeType: 'Branch', scopeTargetId: BRANCH }] })

    expect(wrapper.findAll('input, button').every((control) => control.attributes('disabled') !== undefined)).toBe(true)
  })
})
