import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import CheckboxInput from './CheckboxInput.vue'
import SelectInput from './SelectInput.vue'
import TextInput from './TextInput.vue'

describe('TextInput', () => {
  it('TextInput_Labelled_LabelPointsAtInput', () => {
    const wrapper = mount(TextInput, { props: { label: 'Surname', modelValue: '' } })

    const input = wrapper.get('input')
    expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
    expect(wrapper.get('label').text()).toBe('Surname')
  })

  it('TextInput_Required_AddsRequiredTextToLabel', () => {
    const wrapper = mount(TextInput, { props: { label: 'Surname', modelValue: '', required: true } })

    expect(wrapper.get('label').text()).toContain('(required)')
    expect(wrapper.get('input').attributes('required')).toBeDefined()
  })

  it('TextInput_HintAndErrors_AreDescribedAndMarkedInvalid', () => {
    const wrapper = mount(TextInput, { props: { label: 'E-mail', modelValue: '', hint: 'Used to sign in.', errors: ['E-mail is required.', 'Check it.'] } })

    const input = wrapper.get('input')
    const described = (input.attributes('aria-describedby') ?? '').split(' ')
    expect(described).toHaveLength(2)
    const texts = described.map((id) => wrapper.get(`[id="${id}"]`).text())
    expect(texts[0]).toBe('Used to sign in.')
    expect(texts[1]).toContain('E-mail is required. Check it.')
    expect(input.attributes('aria-invalid')).toBe('true')
  })

  it('TextInput_NoErrors_IsNotInvalid', () => {
    const wrapper = mount(TextInput, { props: { label: 'E-mail', modelValue: '' } })

    expect(wrapper.get('input').attributes('aria-invalid')).toBe('false')
    expect(wrapper.get('input').attributes('aria-describedby')).toBeUndefined()
  })

  it('TextInput_Typed_UpdatesModel', async () => {
    const wrapper = mount(TextInput, { props: { label: 'Surname', modelValue: '' } })

    await wrapper.get('input').setValue('Example')

    expect(wrapper.emitted('update:modelValue')).toEqual([['Example']])
  })
})

describe('SelectInput', () => {
  const options = [
    { value: '', label: 'All' },
    { value: 'a', label: 'Option A' },
  ]

  it('SelectInput_Changed_UpdatesModelAndShowsErrors', async () => {
    const wrapper = mount(SelectInput, { props: { label: 'Type', options, modelValue: '', errors: ['Pick one.'] } })

    await wrapper.get('select').setValue('a')

    expect(wrapper.emitted('update:modelValue')).toEqual([['a']])
    expect(wrapper.get('select').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Pick one.')
    expect(wrapper.findAll('option')).toHaveLength(2)
  })
})

describe('CheckboxInput', () => {
  it('CheckboxInput_Toggled_UpdatesModelWithHintAndError', async () => {
    const wrapper = mount(CheckboxInput, { props: { label: 'National', modelValue: false, hint: 'Full visibility.', errors: ['Not allowed.'] } })

    await wrapper.get('input').setValue(true)

    expect(wrapper.emitted('update:modelValue')).toEqual([[true]])
    expect(wrapper.get('label').attributes('for')).toBe(wrapper.get('input').attributes('id'))
    expect(wrapper.text()).toContain('Full visibility.')
    expect(wrapper.text()).toContain('Not allowed.')
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
  })

  it('TextInput_NoErrors_ExposesAriaInvalidFalse', () => {
    const wrapper = mount(TextInput, { props: { label: 'Surname', modelValue: '', required: true } })

    expect(wrapper.get('input').attributes('aria-invalid')).toBe('false')
  })

  it('TextInput_WithErrors_ExposesAriaInvalidTrue', () => {
    const wrapper = mount(TextInput, { props: { label: 'Surname', modelValue: '', errors: ['Required.'] } })

    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
  })

  it('TextInput_Defaults_SetNoInputmodeOrSpellcheck', () => {
    const attributes = mount(TextInput, { props: { label: 'Surname', modelValue: '' } }).get('input').attributes()

    expect(attributes['inputmode']).toBeUndefined()
    expect(attributes['spellcheck']).toBeUndefined()
    expect(attributes['type']).toBe('text')
  })

  it('TextInput_TelInputmodeAndSpellcheck_AreRendered', () => {
    const attributes = mount(TextInput, {
      props: { label: 'Cell', modelValue: '', type: 'tel', inputmode: 'numeric', spellcheck: false },
    }).get('input').attributes()

    expect(attributes['type']).toBe('tel')
    expect(attributes['inputmode']).toBe('numeric')
    expect(attributes['spellcheck']).toBe('false')
  })

  it('TextInput_SpellcheckTrue_RendersTrue', () => {
    const wrapper = mount(TextInput, { props: { label: 'Note', modelValue: '', spellcheck: true } })

    expect(wrapper.get('input').attributes('spellcheck')).toBe('true')
  })

  it('SelectInput_AriaInvalid_FollowsTheErrors', async () => {
    const wrapper = mount(SelectInput, { props: { label: 'Type', modelValue: '', options: [{ value: '', label: 'Choose' }], required: true } })
    expect(wrapper.get('select').attributes('aria-invalid')).toBe('false')

    await wrapper.setProps({ errors: ['Choose a type.'] })

    expect(wrapper.get('select').attributes('aria-invalid')).toBe('true')
  })

  it('CheckboxInput_AriaInvalid_FollowsTheErrors', async () => {
    const wrapper = mount(CheckboxInput, { props: { label: 'Agree', modelValue: false } })
    expect(wrapper.get('input').attributes('aria-invalid')).toBe('false')

    await wrapper.setProps({ errors: ['Confirm.'] })

    expect(wrapper.get('input').attributes('aria-invalid')).toBe('true')
  })
})
