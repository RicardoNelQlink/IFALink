import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import RoleSelector from './RoleSelector.vue'

describe('RoleSelector', () => {
  it('RoleSelector_Rendered_ListsSevenRolesWithScopeNotes', () => {
    const wrapper = mount(RoleSelector, { props: { modelValue: [] } })

    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(7)
    expect(wrapper.text()).toContain('At most one branch.')
    expect(wrapper.text()).toContain('Takes no scope assignments')
    expect(wrapper.get('legend').text()).toBe('Roles')
  })

  it('RoleSelector_RoleChecked_EmitsRolesInFixedOrder', async () => {
    const wrapper = mount(RoleSelector, { props: { modelValue: ['GeneralUser'] } })
    const boxes = wrapper.findAll('input[type="checkbox"]')

    await boxes[0]?.setValue(true)

    expect(wrapper.emitted('update:modelValue')).toEqual([[['SystemAdministrator', 'GeneralUser']]])
  })

  it('RoleSelector_RoleUnchecked_RemovesIt', async () => {
    const wrapper = mount(RoleSelector, { props: { modelValue: ['GeneralUser', 'GeneralManager'] } })

    const general = wrapper.findAll('input[type="checkbox"]').find((box) => (box.element as HTMLInputElement).checked && wrapper.find(`label[for="${box.attributes('id') ?? ''}"]`).text() === 'General User')
    await general?.setValue(false)

    expect(wrapper.emitted('update:modelValue')).toEqual([[['GeneralManager']]])
  })

  it('RoleSelector_Errors_AreShownAndDisabledDisablesBoxes', () => {
    const wrapper = mount(RoleSelector, { props: { modelValue: [], errors: ['At least one role is required.'], disabled: true } })

    expect(wrapper.text()).toContain('At least one role is required.')
    expect(wrapper.findAll('input[type="checkbox"]').every((box) => box.attributes('disabled') !== undefined)).toBe(true)
  })
})
