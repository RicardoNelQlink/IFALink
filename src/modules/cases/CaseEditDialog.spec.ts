import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import CaseEditDialog from './CaseEditDialog.vue'

type Props = { title?: string; description?: string | null; priority?: string; busy?: boolean; errorMessage?: string; fieldErrors?: Record<string, string[]> }

const mounted: VueWrapper[] = []

function mountDialog(props: Props = {}) {
  const wrapper = mount(CaseEditDialog, {
    props: { caseNumber: 'NB-26-00021', title: 'Example application', description: 'First instructions', priority: 'Normal', busy: false, ...props },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}

function field(wrapper: ReturnType<typeof mountDialog>, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

function save(wrapper: ReturnType<typeof mountDialog>) {
  return wrapper.findAll('dialog button').find((item) => item.text() === 'Save changes')
}

describe('CaseEditDialog', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_kd37_EditCase_OpensWithTheCurrentValues_AndCannotBeSavedUntilSomethingChanges', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('Edit NB-26-00021')
    expect((field(wrapper, 'Case title').element as HTMLInputElement).value).toBe('Example application')
    expect((field(wrapper, 'Description').element as HTMLTextAreaElement).value).toBe('First instructions')
    expect((field(wrapper, 'Priority').element as HTMLSelectElement).value).toBe('Normal')
    expect(save(wrapper)?.attributes('disabled')).toBeDefined()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd37_EditCase_BlankTitle_CannotBeSaved', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'Case title').setValue('   ')

    expect(save(wrapper)?.attributes('disabled')).toBeDefined()
  })

  it('IFALink_kd37_EditCase_ChangedFields_AreSentTrimmed_AndAClearedDescriptionIsNull', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'Case title').setValue('  Urgent application ')
    await field(wrapper, 'Priority').setValue('High')
    await field(wrapper, 'Description').setValue('   ')
    await save(wrapper)?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([[{ title: 'Urgent application', description: null, priority: 'High' }]])
  })

  it('IFALink_kd37_EditCase_UnsavedChanges_AreReportedToTheNavigationGuardUntilTheDialogCloses', async () => {
    const wrapper = mountDialog()
    await field(wrapper, 'Case title').setValue('Changed')
    expect(hasUnsavedChanges()).toBe(true)

    await field(wrapper, 'Case title').setValue('Example application')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Priority').setValue('Low')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd37_EditCase_Cancel_IsEmitted', async () => {
    const wrapper = mountDialog()
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel')?.trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
  })

  it('IFALink_kd37_EditCase_FieldErrorsAndMessage_AreShownBesideTheFields', async () => {
    const wrapper = mountDialog({ errorMessage: 'The case was closed.', fieldErrors: { title: ['Title is required.'], priority: ['Priority is required.'], description: ['Too long.'] } })
    await flushPromises()

    const text = wrapper.get('dialog').text()
    for (const message of ['The case was closed.', 'Title is required.', 'Priority is required.', 'Too long.']) {
      expect(text).toContain(message)
    }
  })
})
