import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TextInput from '../../../components/TextInput.vue'
import ActionNotice from './ActionNotice.vue'
import type { Notice } from './common'

const Host = {
  components: { ActionNotice, TextInput },
  props: ['notice'],
  template: `<div>
    <ActionNotice :notice="notice" />
    <TextInput model-value="" name="name" label="Name" :errors="notice?.fieldErrors?.name ?? []" />
    <TextInput model-value="" name="businessDays" label="Business days" :errors="notice?.fieldErrors?.businessDays ?? []" />
  </div>`,
}

describe('ActionNotice', () => {
  it('ActionNotice_ARefusalNamingFields_IsTheSummary_InPageOrder_LinkingEachField_AndTakesFocus', async () => {
    const wrapper = mount(Host, { props: { notice: null }, attachTo: document.body })
    const notice: Notice = {
      tone: 'danger',
      text: 'Some details need attention.',
      stale: false,
      fieldErrors: { businessDays: ['Enter a whole number of days.'], name: ['Enter the name.'], other: ['Something else.'] },
    }

    await wrapper.setProps({ notice })
    await new Promise((resolve) => setTimeout(resolve, 0))
    await wrapper.vm.$nextTick()

    const summary = wrapper.get('.error-summary')
    expect(summary.findAll('li').map((item) => item.text())).toEqual(['Enter the name.', 'Enter a whole number of days.', 'Something else.'])
    expect(summary.findAll('a').map((link) => link.attributes('href'))).toEqual(['#field-name', '#field-businessDays'])
    expect(document.activeElement).toBe(summary.element)
    wrapper.unmount()
  })

  it('ActionNotice_AnyOtherOutcome_IsAMessage', () => {
    const wrapper = mount(ActionNotice, { props: { notice: { tone: 'success', text: 'The SLA rule was saved.', stale: false } } })

    expect(wrapper.find('.error-summary').exists()).toBe(false)
    expect(wrapper.text()).toContain('The SLA rule was saved.')
  })
})
