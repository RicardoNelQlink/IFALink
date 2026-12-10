import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { describe, expect, it } from 'vitest'
import FormActions from './FormActions.vue'

function router() {
  return createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)', component: { template: '<div />' } }] })
}

describe('FormActions', () => {
  it('ScreenAudit6_FormActions_AreCancelThenThePrimaryButton', () => {
    const wrapper = mount(FormActions, { props: { submitLabel: 'Save policy', cancelTo: '/policies/p1' }, global: { plugins: [router()] } })

    const controls = wrapper.findAll('a, button')
    expect(controls.map((item) => item.text())).toEqual(['Cancel', 'Save policy'])
    expect(controls[0]?.attributes('href')).toBe('/policies/p1')
    expect(controls[1]?.attributes('type')).toBe('submit')
    expect(controls[1]?.attributes('form')).toBeUndefined()
  })

  it('ScreenAudit6_FormActions_InThePageHeader_SubmitTheNamedForm_AndShowTheSaveRunning', () => {
    const wrapper = mount(FormActions, { props: { submitLabel: 'Save policy', cancelTo: '/policies', form: 'policy-edit-form', busy: true }, global: { plugins: [router()] } })

    const submit = wrapper.get('button')
    expect(submit.attributes('form')).toBe('policy-edit-form')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(submit.text()).toBe('Saving')
  })
})
