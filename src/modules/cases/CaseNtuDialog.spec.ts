import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import CaseNtuDialog from './CaseNtuDialog.vue'

function field(wrapper: ReturnType<typeof mountDialog>, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

function mountDialog(setsPolicy = true) {
  return mount(CaseNtuDialog, { props: { busy: false, setsPolicy }, attachTo: document.body })
}

describe('CaseNtuDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Ntu_NoReason_CannotConfirm', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    const confirm = wrapper.findAll('button').find((item) => item.text() === 'Close as NTU')
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('option').map((option) => option.text())).toEqual(['Choose a category', 'NTU Declined', 'NTU Fall-Off', 'NTU Other'])
  })

  it('Ntu_Increase_SaysThePolicyIsNotChanged', async () => {
    const wrapper = mountDialog(false)
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('The policy is not changed.')
  })

  it('Ntu_NewBusiness_SaysThePolicyIsSet', async () => {
    const wrapper = mountDialog(true)
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('The policy is set to Not Taken Up')
  })

  it('Ntu_Declined_SendsCategoryWithoutText', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'NTU category').setValue('Declined')
    await wrapper.findAll('button').find((item) => item.text() === 'Close as NTU')?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([['Declined', null]])
    expect(wrapper.find('input[type="text"]').exists()).toBe(false)
  })

  it('Ntu_Other_NeedsTrimmedText', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'NTU category').setValue('Other')
    const confirm = wrapper.findAll('button').find((item) => item.text() === 'Close as NTU')
    await field(wrapper, 'Reason for NTU Other').setValue('   ')
    expect(confirm?.attributes('disabled')).toBeDefined()

    await field(wrapper, 'Reason for NTU Other').setValue(' Moved away ')
    await confirm?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([['Other', 'Moved away']])
  })
})
