import { describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import {
  canStartNewBusinessFrom,
  createBody,
  createCase,
  CREATION_CASE_TYPES,
  defaultTitle,
  effectiveProvider,
  hasProviderStep,
  needsPolicy,
  fetchInitiatorCandidates,
  policySearchPath,
  resolveTaskPlan,
  searchPolicies,
  slaText,
  startNewBusiness,
  startNewBusinessBody,
  toChoice,
} from './caseCreateApi'
import { BROKER_ID, draftFor, INITIATOR_ID, POLICY_ITEM, POLICY_UUID, PROVIDER_ID, PRODUCT_ID, SERVICING_TYPE_ID, TASK_SET_RAW, USER_ID } from './createFixtures'

describe('case type hints', () => {
  it('Frame23a_CaseTypes_DescribeEachTypeAsTheFrame', () => {
    const hints = Object.fromEntries(CREATION_CASE_TYPES.map((item) => [item.value, item.hint]))
    expect(hints['NewBusiness']).toBe('A new application to a provider. A policy shell is created with the case.')
    expect(hints['Servicing']).toBe('A change or request on an existing policy, by servicing type.')
    expect(hints['Quotes']).toBe('A quote request, linked to an existing policy or without one.')
  })
})

describe('defaultTitle', () => {
  it('DefaultTitle_AllParts_JoinsTypeClientAndProvider', () => {
    expect(defaultTitle('NewBusiness', 'Sample', 'Example Provider')).toBe('New Business: Sample: Example Provider')
  })

  it('DefaultTitle_MissingParts_LeavesThemOut', () => {
    expect(defaultTitle('Membership', undefined, undefined)).toBe('Membership')
    expect(defaultTitle('', 'Sample', 'Example Provider')).toBe('')
  })
})

describe('case type rules', () => {
  it('Rules_ByCaseType_SayWhichStepsApply', () => {
    expect(hasProviderStep('Membership')).toBe(false)
    expect(hasProviderStep('Servicing')).toBe(true)
    expect(needsPolicy(draftFor({ caseType: 'Increase' }))).toBe(true)
    expect(needsPolicy(draftFor({ caseType: 'NewBusiness' }))).toBe(false)
    expect(needsPolicy(draftFor({ caseType: 'Quotes' }))).toBe(true)
    expect(needsPolicy(draftFor({ caseType: 'Quotes', withoutPolicy: true }))).toBe(false)
    expect(needsPolicy(draftFor({ caseType: 'Membership' }))).toBe(false)
  })

  it('EffectiveProvider_PolicyChosen_UsesThePolicysProviderAndProduct', () => {
    expect(effectiveProvider(draftFor({ productProviderId: 'other', policy: toChoice(POLICY_ITEM) }))).toEqual({ productProviderId: PROVIDER_ID, productId: PRODUCT_ID })
    expect(effectiveProvider(draftFor({ productProviderId: PROVIDER_ID }))).toEqual({ productProviderId: PROVIDER_ID, productId: '' })
  })
})

describe('createBody', () => {
  it('IFALink_kd37_PriorityChosenAtCreation_IsSent_AndNormalIsLeftToTheDefault', () => {
    const normal = createBody(draftFor({ caseType: 'Membership', title: 'Membership' }))
    const high = createBody(draftFor({ caseType: 'Membership', title: 'Membership', priority: 'High' }))

    expect(normal.priority).toBeUndefined()
    expect(high.priority).toBe('High')
    expect(startNewBusinessBody(draftFor({ title: 'New Business', priority: 'Low' })).priority).toBe('Low')
  })

  it('CreateBody_PolicyCase_SendsPolicyAndUserAndNoBrokerOrProvider', () => {
    const body = createBody(
      draftFor({
        caseType: 'Servicing',
        title: '  A title  ',
        description: ' ',
        productProviderId: PROVIDER_ID,
        brokerId: BROKER_ID,
        servicingTypeId: SERVICING_TYPE_ID,
        policy: toChoice(POLICY_ITEM),
        assignee: { id: USER_ID, name: 'Ada Example' },
      }),
    )

    // Client ruling 4 of 25 November 2026: the optional tasks are added on the case, never sent with its creation.
    expect(body).toEqual({ caseType: 'Servicing', title: 'A title', servicingTypeId: SERVICING_TYPE_ID, policyId: POLICY_UUID, assigneeUserId: USER_ID })
  })

  it('CreateBody_OtherCaseTypes_NeverSendAServicingType', () => {
    const body = createBody(draftFor({ caseType: 'Quotes', title: 'Quote', withoutPolicy: true, brokerId: BROKER_ID, productProviderId: PROVIDER_ID, servicingTypeId: SERVICING_TYPE_ID }))

    expect(body).toEqual({ caseType: 'Quotes', title: 'Quote', brokerId: BROKER_ID, productProviderId: PROVIDER_ID })
  })

  it('CreateBody_NewBusiness_SendsBrokerProviderProductAndInitiatorButNoPolicy', () => {
    const body = createBody(
      draftFor({
        caseType: 'NewBusiness',
        title: 'New Business',
        brokerId: BROKER_ID,
        productProviderId: PROVIDER_ID,
        productId: PRODUCT_ID,
        initiatedByStaffId: INITIATOR_ID,
        policy: toChoice(POLICY_ITEM),
        assignee: { id: USER_ID, name: 'Ada Example' },
      }),
    )

    expect(body).toEqual({ caseType: 'NewBusiness', title: 'New Business', brokerId: BROKER_ID, productProviderId: PROVIDER_ID, productId: PRODUCT_ID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
  })

  it('CreateBody_QuoteWithoutPolicy_SendsBrokerProviderAndTheUser_NeverAQueue', () => {
    const body = createBody(
      draftFor({ caseType: 'Quotes', title: 'Quote', description: 'Details', withoutPolicy: true, brokerId: BROKER_ID, productProviderId: PROVIDER_ID, assignee: { id: USER_ID, name: 'Ada Example' } }),
    )

    expect(body).toEqual({ caseType: 'Quotes', title: 'Quote', description: 'Details', brokerId: BROKER_ID, productProviderId: PROVIDER_ID, assigneeUserId: USER_ID })
  })

  it('CreateBody_Membership_SendsNoProvider', () => {
    const body = createBody(draftFor({ caseType: 'Membership', title: 'Membership', productProviderId: PROVIDER_ID, brokerId: BROKER_ID, assignee: { id: USER_ID, name: 'Ada Example' } }))

    expect(body).toEqual({ caseType: 'Membership', title: 'Membership', brokerId: BROKER_ID, assigneeUserId: USER_ID })
  })
})

describe('creation requests', () => {
  it('CreateCase_Posted_ToTheCasesEndpoint', async () => {
    const fake = installFakeApi(() => ({ id: 'c1' }))

    await createCase({ caseType: 'Membership', title: 'Membership' })

    expect(fake.post).toHaveBeenCalledWith('/api/cases', { caseType: 'Membership', title: 'Membership' })
  })

  it('PolicySearchPath_Criteria_NamesEachApiParameterAndSkipsBlanks', () => {
    const path = policySearchPath({ policyNumber: ' P-1 ', policyId: '', client: 'Sample', productProviderId: PROVIDER_ID, productId: '' }, 'next-1')
    const params = new URLSearchParams(path.split('?')[1])

    expect(path.startsWith('/api/policies?')).toBe(true)
    expect(Object.fromEntries(params)).toEqual({ limit: '25', policyNumber: 'P-1', client: 'Sample', productProviderId: PROVIDER_ID, cursor: 'next-1' })
  })

  it('SearchPolicies_Called_ReturnsThePage', async () => {
    installFakeApi(() => ({ items: [POLICY_ITEM], nextCursor: null }))

    const page = await searchPolicies({ policyNumber: 'P-1', policyId: '', client: '', productProviderId: '', productId: '' }, null)

    expect(page.items[0]?.policyNumber).toBe('P-10234')
  })
})

describe('fetchInitiatorCandidates', () => {
  it('E04_R11_FetchInitiatorCandidates_SendsTheSearchAndCursor_AndNoCaseLinks', async () => {
    const fake = installFakeApi(() => ({ prefill: null, items: [], nextCursor: null }))

    await fetchInitiatorCandidates({ search: ' Cin ', cursor: 'c2' })

    expect(fake.get.mock.calls[0]?.[0]).toBe('/api/cases/initiator-candidates?limit=25&search=Cin&cursor=c2')
  })

  it('E04_R11_FetchInitiatorCandidates_FirstPage_SendsOnlyTheLimit', async () => {
    const fake = installFakeApi(() => ({ prefill: null, items: [], nextCursor: null }))

    await fetchInitiatorCandidates({})

    expect(fake.get.mock.calls[0]?.[0]).toBe('/api/cases/initiator-candidates?limit=25')
  })
})

describe('resolveTaskPlan', () => {
  it('ResolveTaskPlan_NumericPriorities_ReadAsNamesInSequenceOrder', async () => {
    const fake = installFakeApi(() => TASK_SET_RAW)

    const plan = await resolveTaskPlan({ caseType: 'NewBusiness', productProviderId: PROVIDER_ID, productId: PRODUCT_ID })

    expect(fake.get.mock.calls[0]?.[0]).toBe(`/api/task-template-sets/resolve?caseType=NewBusiness&productProviderId=${PROVIDER_ID}&productId=${PRODUCT_ID}`)
    expect(plan?.tasks.map((task) => [task.title, task.priority, task.isMandatory, task.slaBusinessDays])).toEqual([
      ['Check the documents', 'High', true, 2],
      ['Request medical report', 'Medium', false, null],
    ])
  })

  it('ResolveTaskPlan_ProductWithoutProvider_IsNotSent', async () => {
    const fake = installFakeApi(() => TASK_SET_RAW)

    await resolveTaskPlan({ caseType: 'Membership', productProviderId: '', productId: PRODUCT_ID })

    expect(fake.get.mock.calls[0]?.[0]).toBe('/api/task-template-sets/resolve?caseType=Membership')
  })

  it('E02_R16_ResolveTaskPlan_Servicing_SendsTheServicingType_AndNoOtherCaseTypeDoes', async () => {
    const fake = installFakeApi(() => TASK_SET_RAW)
    const typeId = '00000000-0000-4000-8000-0000000009b1'

    await resolveTaskPlan({ caseType: 'Servicing', productProviderId: PROVIDER_ID, productId: '', servicingTypeId: typeId })
    await resolveTaskPlan({ caseType: 'Quotes', productProviderId: PROVIDER_ID, productId: '', servicingTypeId: typeId })

    expect(fake.get.mock.calls[0]?.[0]).toBe(`/api/task-template-sets/resolve?caseType=Servicing&servicingTypeId=${typeId}&productProviderId=${PROVIDER_ID}`)
    expect(fake.get.mock.calls[1]?.[0]).toBe(`/api/task-template-sets/resolve?caseType=Quotes&productProviderId=${PROVIDER_ID}`)
  })

  it('ResolveTaskPlan_NoSet_IsNull', async () => {
    installFakeApi(() => {
      throw problem(404, 'task-library.set-not-found', 'There is no active task template set for this case type.')
    })

    await expect(resolveTaskPlan({ caseType: 'Servicing', productProviderId: '', productId: '' })).resolves.toBeNull()
  })

  it('ResolveTaskPlan_OtherFailure_Throws', async () => {
    installFakeApi(() => {
      throw problem(500, '', 'Broken')
    })

    await expect(resolveTaskPlan({ caseType: 'Servicing', productProviderId: '', productId: '' })).rejects.toMatchObject({ status: 500 })
  })

  it('SlaText_Days_ReadsInBusinessDays', () => {
    expect(slaText(null)).toBe('No SLA')
    expect(slaText(1)).toBe('1 business day')
    expect(slaText(3)).toBe('3 business days')
  })
})

describe('quotes for new business (E07-R01, E07-R03)', () => {
  it('E07_R01_AQuoteWithoutAPolicy_SendsItsOptionalProduct', () => {
    const body = createBody(draftFor({ caseType: 'Quotes', title: 'Quote', withoutPolicy: true, brokerId: BROKER_ID, productProviderId: PROVIDER_ID, productId: PRODUCT_ID }))

    expect(body).toEqual({ caseType: 'Quotes', title: 'Quote', brokerId: BROKER_ID, productProviderId: PROVIDER_ID, productId: PRODUCT_ID })
  })

  it('E07_R03_TheStartBody_LeavesOutWhatTheCaseTakesFromTheQuote', () => {
    const body = startNewBusinessBody(
      draftFor({ caseType: 'NewBusiness', title: ' NB ', brokerId: BROKER_ID, productProviderId: PROVIDER_ID, productId: PRODUCT_ID, initiatedByStaffId: INITIATOR_ID, assignee: { id: USER_ID, name: 'Ada' } }),
    )

    expect(body).toEqual({ title: 'NB', productId: PRODUCT_ID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
  })

  it('E07_R03_OnlyACompletedQuoteWithoutAPolicyAndWithoutANewBusinessCase_StartsOne', () => {
    const base = { caseType: 'Quotes', policyId: null, status: 'Completed', newBusinessCaseId: null }

    expect(canStartNewBusinessFrom(base)).toBe(true)
    expect(canStartNewBusinessFrom({ ...base, status: 'Cancelled' })).toBe(false)
    expect(canStartNewBusinessFrom({ ...base, status: 'InProgress' })).toBe(false)
    expect(canStartNewBusinessFrom({ ...base, policyId: POLICY_UUID })).toBe(false)
    expect(canStartNewBusinessFrom({ ...base, caseType: 'Servicing' })).toBe(false)
    expect(canStartNewBusinessFrom({ ...base, newBusinessCaseId: POLICY_UUID })).toBe(false)
  })

  it('E07_R03_StartNewBusiness_PostsToTheQuote', async () => {
    const fake = installFakeApi(() => ({ id: 'x' }))

    await startNewBusiness(POLICY_UUID, { title: 'NB' })

    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${POLICY_UUID}/start-new-business`, { title: 'NB' })
  })
})
