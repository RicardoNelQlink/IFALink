import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { sampleMe, seedSession } from '../../test/session'
import CaseTypeStep from './CaseTypeStep.vue'
import { draftFor, PROVIDER_ID } from './createFixtures'
import type { CaseDraft } from './caseCreateApi'

const CAPTURER = ['system.access', 'case.create', 'membership.capture']

function open(modelValue: CaseDraft, errors: string[] = [], permissions: string[] = CAPTURER) {
  seedSession(sampleMe({ permissions }))
  const wrapper = mount(CaseTypeStep, {
    props: { modelValue, errors, 'onUpdate:modelValue': (value: CaseDraft) => wrapper.setProps({ modelValue: value }) },
  })
  return wrapper
}

describe('CaseTypeStep', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('E08_R01_WithoutMembershipCapture_TheMembershipTypeIsNotOffered', () => {
    const wrapper = open(draftFor(), [], ['system.access', 'case.create'])

    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(4)
    expect(wrapper.text()).toContain('New Business')
    expect(wrapper.text()).not.toContain('Membership')
  })

  it('CaseTypeStep_Opened_OffersEveryCaseTypeAsARadio', () => {
    const wrapper = open(draftFor())

    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(5)
    expect(wrapper.get('legend').text()).toContain('Case type')
    expect(wrapper.text()).toContain('New Business')
    expect(wrapper.text()).toContain('Membership')
  })

  it('CaseTypeStep_TypeChosen_SetsTheTypeAndClearsLaterChoices', async () => {
    const wrapper = open(draftFor({ caseType: 'NewBusiness', productProviderId: PROVIDER_ID, title: 'Old', titleEdited: true }))

    await wrapper.findAll('input[type="radio"]')[2]?.setValue(true)

    const model = wrapper.props('modelValue')
    expect(model.caseType).toBe('Servicing')
    expect(model.productProviderId).toBe('')
    expect(model.titleEdited).toBe(false)
  })

  it('CaseTypeStep_SameTypeChosenAgain_KeepsTheChoices', async () => {
    const wrapper = open(draftFor({ caseType: 'NewBusiness', productProviderId: PROVIDER_ID }))

    await wrapper.findAll('input[type="radio"]')[0]?.trigger('change')

    expect(wrapper.props('modelValue').productProviderId).toBe(PROVIDER_ID)
  })

  it('CaseTypeStep_Error_IsShownWithTheField', () => {
    const wrapper = open(draftFor(), ['Choose a case type.'])

    expect(wrapper.text()).toContain('Choose a case type.')
  })
})
