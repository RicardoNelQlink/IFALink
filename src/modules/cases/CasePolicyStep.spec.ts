import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import CasePolicyStep from './CasePolicyStep.vue'
import type { CaseDraft } from './caseCreateApi'
import { BROKER_ID, draftFor, POLICY_ITEM, POLICY_UUID, PROVIDER_ID } from './createFixtures'

function api(policies: () => unknown = () => ({ items: [POLICY_ITEM], nextCursor: null })) {
  return installFakeApi((path) => {
    if (path.startsWith('/api/policies')) {
      return policies()
    }
    return { items: [{ id: BROKER_ID, code: 'B1', name: 'Example Broker' }, { id: PROVIDER_ID, code: 'P1', name: 'Example Provider' }], nextCursor: null }
  })
}

function open(modelValue: CaseDraft, errors: Record<string, string[]> = {}) {
  const wrapper = mount(CasePolicyStep, {
    props: { modelValue, errors, 'onUpdate:modelValue': (value: CaseDraft) => wrapper.setProps({ modelValue: value }) },
    attachTo: document.body,
  })
  return wrapper
}

async function search(wrapper: ReturnType<typeof open>, number = 'P-10234') {
  await wrapper.findAll('input[type="text"]')[0]?.setValue(number)
  await wrapper.findAll('button').find((button) => button.text() === 'Search policies')?.trigger('click')
  await flushPromises()
}

describe('CasePolicyStep', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('CasePolicyStep_BeforeSearching_PromptsAndNeedsACriterion', async () => {
    api()
    const wrapper = open(draftFor({ caseType: 'Servicing' }))
    await flushPromises()

    expect(wrapper.text()).toContain('Search by policy number, policy ID or client surname')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })

  it('CasePolicyStep_Search_SendsCriteriaWithProviderAndListsMatches', async () => {
    const fake = api()
    const wrapper = open(draftFor({ caseType: 'Servicing', productProviderId: PROVIDER_ID }))
    await search(wrapper)

    const call = fake.get.mock.calls.map(([path]) => path).find((path) => path.startsWith('/api/policies'))
    expect(call).toBe(`/api/policies?limit=25&policyNumber=P-10234&productProviderId=${PROVIDER_ID}`)
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('P-10234')
    expect(wrapper.text()).toContain('Sample')
    expect(wrapper.text()).toContain('Example Provider')
  })

  it('CasePolicyStep_MatchChosen_LinksThePolicy', async () => {
    api()
    const wrapper = open(draftFor({ caseType: 'Servicing' }))
    await search(wrapper)

    await wrapper.get('input[type="radio"]').setValue(true)

    expect(wrapper.props('modelValue').policy?.id).toBe(POLICY_UUID)
    expect(wrapper.text()).toContain('Linked policy: P-10234')
  })

  it('CasePolicyStep_NoMatch_ShowsTheEmptyState', async () => {
    api(() => ({ items: [], nextCursor: null }))
    const wrapper = open(draftFor({ caseType: 'Increase' }))
    await search(wrapper, 'nothing')

    expect(wrapper.text()).toContain('No policy matches this search within your scope.')
  })

  it('CasePolicyStep_SearchFails_ShowsTheErrorAndRetries', async () => {
    let fail = true
    api(() => {
      if (fail) {
        throw problem(500, '', 'The policies could not be read.')
      }
      return { items: [POLICY_ITEM], nextCursor: null }
    })
    const wrapper = open(draftFor({ caseType: 'Increase' }))
    await search(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain('The policies could not be read.')

    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(1)
  })

  it('CasePolicyStep_MorePages_LoadsMoreWithTheCursor', async () => {
    const fake = api(() => ({ items: [POLICY_ITEM], nextCursor: 'c2' }))
    const wrapper = open(draftFor({ caseType: 'Servicing' }))
    await search(wrapper)

    await wrapper.findAll('button').find((button) => button.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path).filter((path) => path.includes('cursor=c2'))).toHaveLength(1)
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(2)
  })

  it('CasePolicyStep_QuoteWithoutPolicy_AsksForTheBrokerInstead', async () => {
    api()
    const wrapper = open(draftFor({ caseType: 'Quotes', productProviderId: PROVIDER_ID, policy: null }))
    await flushPromises()
    await wrapper.get('input[type="checkbox"]').setValue(true)

    expect(wrapper.props('modelValue').withoutPolicy).toBe(true)
    expect(wrapper.find('[role="search"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Requesting broker (required)')
  })

  it('CasePolicyStep_Membership_HasNoPolicyAndAnOptionalBroker', async () => {
    api()
    const wrapper = open(draftFor({ caseType: 'Membership' }))
    await flushPromises()

    expect(wrapper.text()).toContain('A Membership case has no policy.')
    expect(wrapper.find('[role="search"]').exists()).toBe(false)
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
  })

  it('CasePolicyStep_ServerErrors_ShowOnTheirFields', async () => {
    api()
    const wrapper = open(draftFor({ caseType: 'Servicing' }), { policyId: ['Policy was not found.'] })
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('Policy was not found.')
  })
})
