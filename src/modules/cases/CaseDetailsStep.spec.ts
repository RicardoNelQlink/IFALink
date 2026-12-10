import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import CaseDetailsStep from './CaseDetailsStep.vue'
import { toChoice, type CaseDraft } from './caseCreateApi'
import { BROKER_ID, CANDIDATES, draftFor, INITIATOR_ID, INITIATORS, NO_PREFILL, OWN_NOT_LISTED, POLICY_ITEM, POLICY_UUID, PRODUCT_ID, SELF_CANDIDATES, USER_ID } from './createFixtures'

function handler(initiators: unknown = INITIATORS) {
  return (path: string): unknown => {
    if (!path.startsWith('/api/cases/initiator-candidates')) {
      return CANDIDATES
    }
    if (initiators instanceof Error) {
      throw initiators
    }
    return initiators
  }
}

function candidateCalls(fake: ReturnType<typeof installFakeApi>): string[] {
  return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/cases/assignee-candidates'))
}

function open(modelValue: CaseDraft, errors: Record<string, string[]> = {}, onAssigned: (assignee: unknown) => void = () => undefined) {
  const wrapper = mount(CaseDetailsStep, {
    props: { modelValue, errors, debounceMs: 5, 'onUpdate:modelValue': (value: CaseDraft) => wrapper.setProps({ modelValue: value }), onAssigned },
    attachTo: document.body,
  })
  return wrapper
}

/** The creation picker answering with the creator alone (client ruling 4b of 25 November 2026), or `candidates` for a manager. */
function selfHandler(candidates: unknown = SELF_CANDIDATES) {
  return (path: string): unknown => (path.startsWith('/api/cases/initiator-candidates') ? INITIATORS : candidates)
}

describe('CaseDetailsStep', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('CaseDetailsStep_TitleTyped_MarksItEdited', async () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Servicing', title: 'Servicing: Sample' }))
    await flushPromises()

    await wrapper.get('input[maxlength]').setValue('My own title')

    expect(wrapper.props('modelValue').title).toBe('My own title')
    expect(wrapper.props('modelValue').titleEdited).toBe(true)
    expect(wrapper.get('input[maxlength]').attributes('maxlength')).toBe('200')
  })

  it('CaseDetailsStep_DescriptionTyped_IsKept', async () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Servicing' }))
    await flushPromises()

    await wrapper.get('textarea').setValue('Client wants a change')

    expect(wrapper.props('modelValue').description).toBe('Client wants a change')
  })

  it('CaseDetailsStep_AssigneeSearch_AsksTheCreationCandidatesForThePolicy', async () => {
    const fake = installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[0]?.trigger('focus')
    await flushPromises()

    const path = candidateCalls(fake)[0] ?? ''
    expect(path).toBe(`/api/cases/assignee-candidates?limit=25&caseType=Servicing&policyId=${POLICY_UUID}`)
    // Q LINK: a queue is not required, so a case being created is assigned to a person only, whatever the API offers.
    expect(wrapper.findAll('[role="listbox"]')[0]?.findAll('[role="option"]').map((option) => option.text())).toEqual(['Ada Example Operational Administrator'])
  })

  it('CaseDetailsStep_QuoteWithoutPolicy_SendsBrokerAndProvider', async () => {
    const fake = installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Quotes', withoutPolicy: true, brokerId: BROKER_ID, productProviderId: 'p1' }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[0]?.trigger('focus')
    await flushPromises()

    expect(candidateCalls(fake)[0]).toBe(`/api/cases/assignee-candidates?limit=25&caseType=Quotes&brokerId=${BROKER_ID}&productProviderId=p1`)
  })

  it('CaseDetailsStep_AssigneeChosen_SetsTheTarget', async () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Membership' }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[0]?.trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="listbox"]')[0]?.find('[role="option"]').trigger('click')

    expect(wrapper.props('modelValue').assignee).toEqual({ id: USER_ID, name: 'Ada Example' })
  })

  it('CaseDetailsStep_ServerErrors_ShowOnTitleAndAssignee', async () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Membership' }), { title: ['Title is required.'], assigneeUserId: ['Assignee was not found.'] })
    await flushPromises()

    expect(wrapper.text()).toContain('Title is required.')
    expect(wrapper.text()).toContain('Assignee was not found.')
  })

  it('CaseDetailsStep_NewBusiness_AsksCandidatesByBrokerProviderAndProduct', async () => {
    const fake = installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'NewBusiness', brokerId: BROKER_ID, productProviderId: 'p1', productId: PRODUCT_ID }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[0]?.trigger('focus')
    await flushPromises()

    expect(candidateCalls(fake)[0]).toBe(`/api/cases/assignee-candidates?limit=25&caseType=NewBusiness&brokerId=${BROKER_ID}&productProviderId=p1&productId=${PRODUCT_ID}`)
    // E04-R11: the initiator candidates depend on the user alone, not on the broker or policy.
    expect(fake.get.mock.calls.map(([path]) => path)).toContain('/api/cases/initiator-candidates?limit=25')
  })

  it('E04_AC13_CaseDetailsStep_Prefill_FillsTheUsersOwnStaffRecordUntilTheyChooseOrClearIt', async () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }))
    await flushPromises()

    expect(wrapper.props('modelValue').initiatedByStaffId).toBe(INITIATOR_ID)
    expect(wrapper.text()).toContain('Initiated by (required)')
    expect(wrapper.text()).toContain('Cindy Example')

    await wrapper.get('button[aria-label="Remove Cindy Example"]').trigger('click')

    expect(wrapper.props('modelValue').initiatedByStaffId).toBe('')
    expect(wrapper.props('modelValue').initiatorTouched).toBe(true)
  })

  it('E04_R11_CaseDetailsStep_NoPrefill_LeavesTheInitiatorEmpty_AndStillRequiredOnEveryCaseType', async () => {
    installFakeApi(handler(NO_PREFILL))
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }))
    await flushPromises()

    expect(wrapper.props('modelValue').initiatedByStaffId).toBe('')
    expect(wrapper.text()).toContain('Initiated by (required)')
  })

  it('E04_R11_CaseDetailsStep_TheUsersOwnRecord_StaysOfferedFirst_AfterTheBrokerSalesDeskConsultantsAreListed', async () => {
    installFakeApi(handler(OWN_NOT_LISTED))
    const wrapper = open(draftFor({ caseType: 'Quotes', policy: toChoice(POLICY_ITEM) }))
    await flushPromises()
    await wrapper.get('button[aria-label="Remove Cindy Example"]').trigger('click')
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')

    const options = wrapper.get('[role="listbox"][aria-label="Initiated by"]').findAll('[role="option"]')
    expect(options.map((option) => option.text())).toEqual(['Cindy Example (you)', 'Sam Example SF0004'])
    await options[0]?.trigger('click')

    expect(wrapper.props('modelValue').initiatedByStaffId).toBe(INITIATOR_ID)
  })

  it('E04_R11_CaseDetailsStep_NoCandidates_SaysSo', async () => {
    installFakeApi(handler({ prefill: null, items: [], nextCursor: null }))
    const wrapper = open(draftFor({ caseType: 'Membership' }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')

    expect(wrapper.text()).toContain('No matching Broker Sales Desk Consultants.')
  })

  it('E04_R11_CaseDetailsStep_CandidatesFailToLoad_OffersARetry', async () => {
    const fake = installFakeApi(handler(new Error('down')))
    const wrapper = open(draftFor({ caseType: 'Membership' }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')

    expect(wrapper.text()).toContain('The list could not be loaded.')
    fake.get.mockImplementation((path: string) => Promise.resolve(path.startsWith('/api/cases/initiator-candidates') ? INITIATORS : CANDIDATES))
    await wrapper.findAll('button').find((button) => button.text() === 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).not.toContain('The list could not be loaded.')
    expect(wrapper.get('[role="listbox"][aria-label="Initiated by"]').findAll('[role="option"]').map((option) => option.text())).toEqual(['Cindy Example (you)', 'Sam Example SF0004'])
  })

  it('E04_AC13_CaseDetailsStep_InitiatorChosen_SetsTheStaffRecord', async () => {
    installFakeApi(handler(NO_PREFILL))
    const wrapper = open(draftFor({ caseType: 'NewBusiness', brokerId: BROKER_ID }))
    await flushPromises()
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')
    await wrapper.findAll('[role="option"]')[1]?.trigger('click')

    expect(wrapper.props('modelValue').initiatedByName).toBe('Sam Example')
    expect(wrapper.props('modelValue').initiatorTouched).toBe(true)
  })

  it('CaseDetailsStep_InitiatorRefused_ShowsTheServerMessage', () => {
    installFakeApi(handler())
    const wrapper = open(draftFor({ caseType: 'NewBusiness' }), { initiatedByStaffId: ['A Sales Broker Consultant cannot initiate a case.'] })

    expect(wrapper.text()).toContain('A Sales Broker Consultant cannot initiate a case.')
  })

  it('Ruling4b_CaseDetailsStep_ACreatorWhoIsAssignedTheCase_SeesTheirOwnNameNotEditable_AndTheWizardIsToldTheAssignee', async () => {
    installFakeApi(selfHandler())
    const assigned: unknown[] = []
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }), {}, (assignee) => assigned.push(assignee))
    expect(wrapper.text()).toContain('Finding who the case is assigned to.')
    await flushPromises()

    expect(assigned).toEqual([{ id: USER_ID, name: 'Ada Example' }])
    const field = wrapper.get<HTMLInputElement>('#field-assigneeUserId')
    expect(field.element.value).toBe('Ada Example (you)')
    expect(field.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('You are assigned the cases you create. A manager assigns cases to others.')
    expect(wrapper.findAll('input[role="combobox"]')).toHaveLength(1)
  })

  it('Ruling4b_CaseDetailsStep_ACreatorWhoMayNotHoldTheCase_IsToldToAskAManager_AndHasNoAssignee', async () => {
    installFakeApi(selfHandler({ items: [], nextCursor: null, queues: [], assignsCaller: true }))
    const assigned: unknown[] = []
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }), {}, (assignee) => assigned.push(assignee))
    await flushPromises()

    expect(assigned).toEqual([null])
    expect(wrapper.get('[role="alert"]').text()).toBe('You cannot be assigned this case: it is outside your data scope. Ask a manager to create it.')
  })

  it('Ruling4b_CaseDetailsStep_AManager_ChoosesFromThePeople_AndIsToldNothingAssigned', async () => {
    installFakeApi(selfHandler(CANDIDATES))
    const assigned: unknown[] = []
    const wrapper = open(draftFor({ caseType: 'Servicing', policy: toChoice(POLICY_ITEM) }), {}, (assignee) => assigned.push(assignee))
    await flushPromises()

    expect(assigned).toEqual([])
    expect(wrapper.text()).toContain('Assignee (required)')
    expect(wrapper.find('#field-assigneeUserId').attributes('role')).toBe('combobox')
  })

  it('Ruling4b_CaseDetailsStep_WhoTheCaseIsAssignedToCannotBeFound_OffersARetry', async () => {
    const fake = installFakeApi((path: string) => {
      if (path.startsWith('/api/cases/initiator-candidates')) {
        return INITIATORS
      }
      throw new Error('down')
    })
    const wrapper = open(draftFor({ caseType: 'Membership' }))
    await flushPromises()

    expect(wrapper.text()).toContain('Who the case is assigned to could not be found.')
    fake.get.mockImplementation((path: string) => Promise.resolve(path.startsWith('/api/cases/initiator-candidates') ? INITIATORS : SELF_CANDIDATES))
    await wrapper.findAll('button').find((button) => button.text() === 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.get<HTMLInputElement>('#field-assigneeUserId').element.value).toBe('Ada Example (you)')
  })
})
