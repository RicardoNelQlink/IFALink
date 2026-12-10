import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import FormErrorSummary from './FormErrorSummary.vue'
import TextInput from './TextInput.vue'

const FIELDS = [
  { name: 'code', label: 'Code' },
  { name: 'administrator.email', label: 'Email address' },
]

describe('FormErrorSummary', () => {
  it('FormErrorSummary_ListsTheErrorsInFieldOrder_EachLinkingToItsField', async () => {
    const errors = { 'administrator.email': ['Enter the email address.'], code: ['Enter the code.'] }
    const Host = {
      components: { FormErrorSummary, TextInput },
      setup: () => ({ errors, fields: FIELDS }),
      template: `<form>
        <FormErrorSummary :errors="errors" :fields="fields" />
        <TextInput model-value="" name="code" label="Code" />
        <TextInput model-value="" name="administrator.email" label="Email address" />
      </form>`,
    }
    const wrapper = mount(Host, { attachTo: document.body })
    await nextTick()

    const links = wrapper.findAll('.error-summary a')
    expect(links.map((link) => link.text())).toEqual(['Enter the code.', 'Enter the email address.'])
    expect(links.map((link) => link.attributes('href'))).toEqual(['#field-code', '#field-administrator-email'])
    expect(wrapper.get('.error-summary').attributes('tabindex')).toBe('-1')
    wrapper.unmount()
  })

  it('FormErrorSummary_AFieldWhoseWrapperIsMarked_LinksToTheControlInside', async () => {
    const errors = { policyNumber: ['The policy number is not valid.'] }
    const Host = {
      components: { FormErrorSummary, TextInput },
      setup: () => ({ errors }),
      template: `<form>
        <FormErrorSummary :errors="errors" />
        <div data-field="policyNumber"><TextInput model-value="" name="policyNumber" label="Policy number" /></div>
      </form>`,
    }
    const wrapper = mount(Host, { attachTo: document.body })
    await nextTick()
    await nextTick()

    expect(wrapper.get('.error-summary a').attributes('href')).toBe('#field-policyNumber')
    wrapper.unmount()
  })

  it('FormErrorSummary_AFieldNotOnThePage_IsListedWithoutALink', () => {
    const wrapper = mount(FormErrorSummary, { props: { fields: FIELDS, errors: { code: ['Enter the code.'] } } })

    expect(wrapper.get('li').text()).toBe('Enter the code.')
    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('FormErrorSummary_AnErrorTheFormHasNoFieldFor_IsListedWithoutALink_AndAMessageIsShown', () => {
    const wrapper = mount(FormErrorSummary, {
      props: { fields: FIELDS, errors: { 'roles[2]': ['The role is not known.'] }, message: 'The change was not saved.' },
    })

    expect(wrapper.text()).toContain('The change was not saved.')
    expect(wrapper.get('li').text()).toBe('The role is not known.')
    expect(wrapper.find('a').exists()).toBe(false)
  })

  it('FormErrorSummary_NothingToReport_ShowsNothing', () => {
    const wrapper = mount(FormErrorSummary, { props: { fields: FIELDS, errors: { code: [] } } })

    expect(wrapper.find('.error-summary').exists()).toBe(false)
  })

  it('FormErrorSummary_Dismiss_IsEmitted', async () => {
    const wrapper = mount(FormErrorSummary, { props: { fields: FIELDS, errors: { code: ['Enter the code.'] } } })

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('FormErrorSummary_IsNotALiveRegion_ButIsFocusableAndNamedByItsHeading', () => {
    const wrapper = mount(FormErrorSummary, { props: { fields: FIELDS, errors: { code: ['Enter the code.'] } } })
    const summary = wrapper.get('.error-summary')

    expect(summary.attributes('role')).toBeUndefined()
    expect(summary.attributes('tabindex')).toBe('-1')
    const heading = wrapper.get('h2')
    expect(summary.attributes('aria-labelledby')).toBe(heading.attributes('id'))
    expect(heading.text()).toBe('There is a problem')
  })

  it('FormErrorSummary_TwoSummaries_HaveDifferentHeadingIds', () => {
    const Host = {
      components: { FormErrorSummary },
      setup: () => ({ errors: { code: ['Enter the code.'] } }),
      template: '<div><FormErrorSummary :errors="errors" /><FormErrorSummary :errors="errors" /></div>',
    }
    const wrapper = mount(Host)

    const [first, second] = wrapper.findAll('h2').map((heading) => heading.attributes('id'))
    expect(first).toBeTruthy()
    expect(second).toBeTruthy()
    expect(first).not.toBe(second)
    const labelled = wrapper.findAll('.error-summary').map((summary) => summary.attributes('aria-labelledby'))
    expect(labelled).toEqual([first, second])
  })
})
