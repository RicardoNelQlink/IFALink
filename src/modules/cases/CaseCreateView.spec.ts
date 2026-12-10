import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import type { CaseView } from './caseDetailApi'
import CaseCreateView from './CaseCreateView.vue'
import { BROKER_ID, CANDIDATES, createdCase, INITIATOR_ID, INITIATORS, NO_PREFILL, POLICY_ITEM, POLICY_UUID, PRODUCT_ID, PROVIDER_ID, SELF_CANDIDATES, SERVICING_TYPE_ID, USER_ID } from './createFixtures'
import { CASE_A_ID } from './fixtures'
import { nextNavigation, preloadRoutes } from '../../test/router'

interface Setup {
  post?: (body: unknown) => unknown
  policies?: unknown[]
  initiators?: unknown
  /** The creation picker's answer: the creator alone for an administrator (the default), the people for a manager. */
  candidates?: unknown
  /** Reads the creation picker's answer each time instead, for one that changes. */
  readCandidates?: () => unknown
}

function api(setup: Setup = {}) {
  return installFakeApi((path, body) => {
    if (path === '/api/cases') {
      return (setup.post ?? (() => createdCase()))(body)
    }
    if (path.startsWith('/api/lookups/providers')) {
      return { items: [{ id: PROVIDER_ID, code: 'P1', name: 'Example Provider' }], nextCursor: null }
    }
    if (path.startsWith('/api/lookups/products')) {
      return { items: [{ id: PRODUCT_ID, code: 'PR1', name: 'Example Life Cover' }], nextCursor: null }
    }
    if (path.startsWith('/api/lookups/servicing-types')) {
      return { items: [{ id: SERVICING_TYPE_ID, code: 'BC', name: 'Beneficiary change' }], nextCursor: null }
    }
    if (path.startsWith('/api/lookups/brokers')) {
      return { items: [{ id: BROKER_ID, code: 'B1', name: 'Example Broker' }], nextCursor: null }
    }
    if (path.startsWith('/api/policies')) {
      return { items: setup.policies ?? [POLICY_ITEM], nextCursor: null }
    }
    if (path.startsWith('/api/cases/initiator-candidates')) {
      return setup.initiators ?? INITIATORS
    }
    if (path.startsWith('/api/cases/assignee-candidates')) {
      return setup.readCandidates === undefined ? (setup.candidates ?? SELF_CANDIDATES) : setup.readCandidates()
    }
    throw new Error(`unexpected ${path}`)
  })
}

/**
 * An Executive Assistant by default, who holds `membership.capture` (23 November 2026) and is assigned the cases they create
 * (client ruling 4b of 25 November 2026); `roles` signs in another role.
 */
async function open(permissions = ['content.view', 'case.create', 'membership.capture'], roles = ['ExecutiveAssistant']) {
  seedSession(sampleMe({ roles, permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push('/cases/new')
  const wrapper = mount(CaseCreateView, { props: { debounceMs: 5 }, global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return { wrapper, router }
}

type Wrapper = Awaited<ReturnType<typeof open>>['wrapper']

async function next(wrapper: Wrapper) {
  await wrapper.get('form.stack').trigger('submit')
  await flushPromises()
}

async function chooseType(wrapper: Wrapper, label: string) {
  const radio = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.get('input')
  await radio?.setValue(true)
}

/** Opens the combobox at `inputIndex` and picks its first option, from its own listbox. */
async function pickOption(wrapper: Wrapper, inputIndex = 0) {
  const input = wrapper.findAll('input[role="combobox"]')[inputIndex]
  await input?.trigger('focus')
  await flushPromises()
  const list = input?.attributes('aria-controls') ?? ''
  await wrapper.get(`[id="${list}"] [role="option"]`).trigger('click')
  await flushPromises()
}

async function findPolicy(wrapper: Wrapper) {
  await wrapper.get('[role="search"] input[type="text"]').setValue('P-10234')
  await wrapper.findAll('button').find((button) => button.text() === 'Search policies')?.trigger('click')
  await flushPromises()
  await wrapper
    .findAll('input[type="radio"]')
    .find((radio) => radio.element.closest('label')?.textContent.includes('P-10234') === true)
    ?.setValue(true)
}

/** A manager's Confirm step: the assignee is the first picker of the Assignment card. */
async function chooseAssignee(wrapper: Wrapper) {
  await pickOption(wrapper, 0)
}

/** The managers who choose the assignee (client ruling 4b of 25 November 2026, as proposed to Q LINK). */
const MANAGER = ['content.view', 'case.create', 'membership.capture'] as const

function titleInput(wrapper: Wrapper) {
  return wrapper.get('input[maxlength]')
}

function stepHeading(wrapper: Wrapper): string {
  return wrapper.get('h2').text()
}

async function back(wrapper: Wrapper) {
  await wrapper.findAll('button').find((button) => button.text().startsWith('Back to step'))?.trigger('click')
  await flushPromises()
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/cases/${CASE_A_ID}`, `/cases/${CASE_A_ID}/membership`))

describe('CaseCreateView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  // These run first: the views of the tests after them are never unmounted, and each stays registered with the unsaved-changes warning.
  it('IFALink_kd7_CaseCreate_Wizard_IsUnsavedOnceAnythingIsEntered_AndCleanOnceTheCaseIsCreated', async () => {
    api()
    const { wrapper, router } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await chooseType(wrapper, 'Increase')
    expect(hasUnsavedChanges()).toBe(true)
    await findPolicy(wrapper)
    await next(wrapper)
    expect(hasUnsavedChanges()).toBe(true)
    const navigated = nextNavigation(router)
    await next(wrapper)

    await navigated
    expect(router.currentRoute.value.name).toBe('case')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_CaseCreate_Wizard_IsCleanAgainOnceItIsUnmounted', async () => {
    api()
    const { wrapper } = await open()

    await chooseType(wrapper, 'Membership')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('Ruling4_CaseCreate_TwoSteps_CaseTypeAndPolicy_ThenConfirm_ForEveryRole', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('New case')
    expect(wrapper.findAll('ol.wizard__steps li').map((item) => item.text().replace(/\s+/g, ''))).toEqual(['1Step1Casetypeandpolicy', '2Step2Confirm'])
    expect(wrapper.get('ol.wizard__steps li[aria-current="step"]').text()).toContain('Case type and policy')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Next: confirm')
    expect(wrapper.findAll('a').some((link) => link.text() === 'Cancel')).toBe(true)
    // Neither the application form (frame 11f) nor the tasks and SLAs (frame 11b) are steps of the wizard any more.
    expect(wrapper.text()).not.toContain('Application form')
    expect(wrapper.text()).not.toContain('Tasks and SLAs')
  })

  it('CaseCreate_NoTypeChosen_StaysOnTheStepWithAnError', async () => {
    api()
    const { wrapper } = await open()

    expect(stepHeading(wrapper)).toBe('Step 1 of 2: Case type and policy')
    await next(wrapper)

    expect(stepHeading(wrapper)).toContain('Step 1 of 2')
    expect(wrapper.text()).toContain('Choose a case type.')
  })

  it('Ruling4b_CaseCreate_AManager_ChoosesThePersonTheCaseIsAssignedTo_NoQueueIsOffered_AndTheCaseIsCreatedWithItsPolicy', async () => {
    const fake = api({ initiators: INITIATORS, candidates: CANDIDATES })
    const { wrapper, router } = await open([...MANAGER], ['OperationalManager'])

    await chooseType(wrapper, 'New Business')
    expect(wrapper.get('#case-create-context').text()).toBe('Provider and product')
    expect(wrapper.find('[role="search"]').exists()).toBe(false)
    await next(wrapper)
    expect(wrapper.text()).toContain('Choose a provider.')
    expect(wrapper.text()).toContain('Choose the requesting broker.')

    await pickOption(wrapper, 0)
    await next(wrapper)
    expect(wrapper.text()).toContain('Choose the product type.')
    await wrapper.get('select').setValue(PRODUCT_ID)
    await pickOption(wrapper, 1)
    await next(wrapper)

    expect(stepHeading(wrapper)).toBe('Step 2 of 2: Confirm')
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('New Business: Example Broker: Example Provider')
    expect(wrapper.text()).toContain('Cindy Example')
    expect(wrapper.text()).toContain('Initiated by')
    expect(wrapper.text()).toContain('Description')
    expect(wrapper.get('.wizard__summary').text()).toContain('Created with the case; policy number blank until issued')
    expect(wrapper.get('.wizard__summary').text()).toContain('The mandatory tasks of the task set')
    expect(wrapper.get('.wizard__summary').text()).toContain('Allocated when the case is created')
    expect(wrapper.get('.wizard__note').text()).toContain('The application form and the optional tasks are added on the case.')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Create case')
    await next(wrapper)
    expect(wrapper.get('.wizard__banner').text()).toBe('The case was not created. Choose an assignee: a case is never left unassigned.')
    expect(wrapper.text()).toContain('Select an assignee to create the case.')
    expect(fake.post).not.toHaveBeenCalled()

    const picker = wrapper.findAll('input[role="combobox"]')[0]
    await picker?.trigger('focus')
    await flushPromises()
    expect(wrapper.get(`[id="${picker?.attributes('aria-controls') ?? ''}"]`).findAll('[role="option"]').map((option) => option.text())).toEqual(['Ada Example Operational Administrator'])
    await chooseAssignee(wrapper)
    expect(wrapper.find('.wizard__banner').exists()).toBe(false)
    const navigated = nextNavigation(router)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', {
      caseType: 'NewBusiness',
      title: 'New Business: Example Broker: Example Provider',
      brokerId: BROKER_ID,
      productProviderId: PROVIDER_ID,
      productId: PRODUCT_ID,
      initiatedByStaffId: INITIATOR_ID,
      assigneeUserId: USER_ID,
    })
    expect(JSON.stringify(fake.post.mock.calls[0]?.[1])).not.toContain('policyId')
    expect(JSON.stringify(fake.post.mock.calls[0]?.[1])).not.toContain('optionalTaskTemplateIds')
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/cases/${CASE_A_ID}`)
  })

  it('Ruling4b_CaseCreate_AnAdministrator_IsAssignedTheCaseThemselves_TheirNameShownAndNotEditable', async () => {
    const fake = api()
    const { wrapper } = await open(['content.view', 'case.create'], ['OperationalAdministrator'])

    await chooseType(wrapper, 'Increase')
    await findPolicy(wrapper)
    await next(wrapper)

    expect(stepHeading(wrapper)).toBe('Step 2 of 2: Confirm')
    const assignee = wrapper.get<HTMLInputElement>('#field-assigneeUserId')
    expect(assignee.element.value).toBe('Ada Example (you)')
    expect(assignee.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('You are assigned the cases you create. A manager assigns cases to others.')
    // Only the initiator's picker is a combobox: there is no assignee to choose.
    expect(wrapper.findAll('input[role="combobox"]')).toHaveLength(1)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', { caseType: 'Increase', title: 'Increase: Sample: Example Provider', policyId: POLICY_UUID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
  })

  it('Ruling4b_CaseCreate_AnAdministratorOutsideTheCasesScope_IsToldToAskAManager_AndCannotCreate', async () => {
    const fake = api({ candidates: { items: [], nextCursor: null, queues: [], assignsCaller: true } })
    const { wrapper } = await open(['content.view', 'case.create'], ['OperationalAdministrator'])
    await chooseType(wrapper, 'Increase')
    await findPolicy(wrapper)
    await next(wrapper)

    expect(wrapper.get('.details-step__problem').text()).toContain('You cannot be assigned this case: it is outside your data scope. Ask a manager to create it.')
    await next(wrapper)

    expect(fake.post).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Select an assignee to create the case.')
  })

  it('Ruling4b_CaseCreate_WhoTheCaseIsAssignedToCannotBeFound_OffersARetry', async () => {
    let fail = true
    api({
      readCandidates: () => {
        if (fail) {
          throw problem(500, '', 'Something went wrong. Try again in a moment.')
        }
        return SELF_CANDIDATES
      },
    })
    const { wrapper } = await open()
    await chooseType(wrapper, 'Increase')
    await findPolicy(wrapper)
    await next(wrapper)

    expect(wrapper.get('.details-step__problem').text()).toContain('Who the case is assigned to could not be found.')
    fail = false
    await wrapper.findAll('button').find((button) => button.text() === 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.get<HTMLInputElement>('#field-assigneeUserId').element.value).toBe('Ada Example (you)')
  })

  it('E04_R11_CaseCreate_NewBusinessInitiatorCleared_FailsBeforeSubmitting', async () => {
    const fake = api({ initiators: INITIATORS })
    const { wrapper } = await open()
    await reachNewBusinessConfirm(wrapper)

    await wrapper.get('button[aria-label="Remove Cindy Example"]').trigger('click')
    await next(wrapper)

    expect(stepHeading(wrapper)).toContain('Confirm')
    expect(wrapper.text()).toContain('Choose who initiated the case.')
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('E04_R11_CaseCreate_AnyCaseTypeWithoutAnInitiator_FailsBeforeSubmitting_UntilOneIsChosen', async () => {
    const fake = api({ initiators: NO_PREFILL })
    const { wrapper } = await open()
    await chooseType(wrapper, 'Membership')
    await next(wrapper)
    await next(wrapper)

    expect(stepHeading(wrapper)).toContain('Confirm')
    expect(wrapper.text()).toContain('Choose who initiated the case.')
    expect(fake.post).not.toHaveBeenCalled()

    await pickOption(wrapper, 0)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', { caseType: 'Membership', title: 'Membership', initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
  })

  it('CaseCreate_NewBusinessInitiatorRefusedByTheApi_ShowsItOnTheField', async () => {
    api({
      initiators: INITIATORS,
      post: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { initiatedByStaffId: ['The initiating staff member was not found.'] })
      },
    })
    const { wrapper } = await open()
    await reachNewBusinessConfirm(wrapper)
    await next(wrapper)

    expect(stepHeading(wrapper)).toContain('Confirm')
    expect(wrapper.text()).toContain('The initiating staff member was not found.')
  })

  it('E08_R01_CaseCreate_AnOperationalAdministratorOrSystemAdministratorWithoutMembershipCapture_IsNotOfferedTheMembershipType', async () => {
    api()
    const { wrapper } = await open(['content.view', 'case.create'])

    const types = wrapper.findAll('.type-step__label').map((label) => label.text())
    expect(types).toContain('New Business')
    expect(types).not.toContain('Membership')
  })

  it('E08_CaseCreate_Membership_AsksOnlyForTheBroker_AndOpensItsCapture', async () => {
    const fake = api({ post: () => createdCase({ caseType: 'Membership', title: 'Membership' }) })
    const { wrapper, router } = await open()

    await chooseType(wrapper, 'Membership')
    expect(wrapper.get('#case-create-context').text()).toBe('Broker')
    expect(wrapper.text()).toContain('A Membership case has no policy.')
    await next(wrapper)
    const navigated = nextNavigation(router)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', { caseType: 'Membership', title: 'Membership', initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
    await navigated
    expect(router.currentRoute.value.name).toBe('membership-capture')
    expect(router.currentRoute.value.fullPath).toBe(`/cases/${CASE_A_ID}/membership`)
  })

  it('CaseCreate_QuoteWithoutPolicy_RequiresTheBrokerAndSendsBrokerAndProvider', async () => {
    const fake = api()
    const { wrapper } = await open()

    await chooseType(wrapper, 'Quotes')
    expect(wrapper.get('#case-create-context').text()).toBe('Quote details')
    await pickOption(wrapper, 0)
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await next(wrapper)
    expect(wrapper.text()).toContain('Choose the requesting broker.')

    await pickOption(wrapper, 1)
    await next(wrapper)
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('Quotes: Example Broker: Example Provider')
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', { caseType: 'Quotes', title: 'Quotes: Example Broker: Example Provider', brokerId: BROKER_ID, productProviderId: PROVIDER_ID, initiatedByStaffId: INITIATOR_ID, assigneeUserId: USER_ID })
  })

  it('CaseCreate_Servicing_RequiresPolicyAndServicingTypeAndSendsThem', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await chooseType(wrapper, 'Servicing')
    expect(wrapper.get('#case-create-context').text()).toBe('Policy and servicing type')
    await next(wrapper)
    expect(stepHeading(wrapper)).toContain('Step 1 of 2')
    expect(wrapper.text()).toContain('Choose the policy this case is for.')
    expect(wrapper.text()).toContain('Choose the servicing type.')

    await findPolicy(wrapper)
    await pickOption(wrapper, 1)
    await next(wrapper)
    expect(stepHeading(wrapper)).toBe('Step 2 of 2: Confirm')
    expect(wrapper.get('.wizard__summary').text()).toContain('Beneficiary change')
    const navigated = nextNavigation(router)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith('/api/cases', {
      caseType: 'Servicing',
      title: 'Servicing: Sample: Example Provider',
      servicingTypeId: SERVICING_TYPE_ID,
      policyId: POLICY_UUID,
      initiatedByStaffId: INITIATOR_ID,
      assigneeUserId: USER_ID,
    })
    await navigated
    expect(router.currentRoute.value.name).toBe('case')
  })

  it('E07_AC07_CaseCreate_Servicing_OffersNoPolicyNotOnTheSystem_AndRequiresAnExistingPolicy', async () => {
    const fake = api()
    const { wrapper } = await open()

    await chooseType(wrapper, 'Servicing')
    expect(wrapper.find('[role="search"]').exists()).toBe(true)
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Policy not on the system')

    await next(wrapper)
    expect(stepHeading(wrapper)).toContain('Step 1 of 2')
    expect(wrapper.text()).toContain('Choose the policy this case is for.')
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('CaseCreate_BackToStep_ReturnsToTheEarlierStepKeepingChoices', async () => {
    api()
    const { wrapper } = await open()
    await chooseType(wrapper, 'Membership')
    await next(wrapper)
    expect(wrapper.findAll('button').some((button) => button.text() === 'Back to step 1')).toBe(true)

    await back(wrapper)

    expect(stepHeading(wrapper)).toContain('Step 1 of 2')
    expect((wrapper.findAll('input[type="radio"]')[4]?.element as HTMLInputElement).checked).toBe(true)
  })

  async function reachConfirm(wrapper: Wrapper) {
    await chooseType(wrapper, 'Membership')
    await next(wrapper)
  }

  async function reachNewBusinessConfirm(wrapper: Wrapper) {
    await chooseType(wrapper, 'New Business')
    await pickOption(wrapper, 0)
    await wrapper.get('select').setValue(PRODUCT_ID)
    await pickOption(wrapper, 1)
    await next(wrapper)
  }

  it('CaseCreate_ApiRefusesFields_ShowsThemOnTheConfirmStep', async () => {
    api({
      post: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { title: ['Title must be at most 200 characters.'], assigneeUserId: ['Assignee was not found.'] })
      },
    })
    const { wrapper, router } = await open()
    await reachConfirm(wrapper)
    await next(wrapper)

    expect(router.currentRoute.value.name).not.toBe('membership-capture')
    expect(stepHeading(wrapper)).toBe('Step 2 of 2: Confirm')
    // The summary lists both in page order, each linking to its field, and takes focus.
    const summary = wrapper.get('.error-summary')
    expect(summary.findAll('a').map((link) => [link.text(), link.attributes('href')])).toEqual([
      ['Assignee was not found.', '#field-assigneeUserId'],
      ['Title must be at most 200 characters.', '#field-title'],
    ])
    expect(document.activeElement).toBe(summary.element)
    expect(titleInput(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('CaseCreate_CorrectingOneRefusedField_LeavesTheOthersMarked', async () => {
    api({
      post: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { title: ['Title must be at most 200 characters.'], assigneeUserId: ['Assignee was not found.'] })
      },
    })
    const { wrapper } = await open()
    await reachConfirm(wrapper)
    await next(wrapper)

    await titleInput(wrapper).setValue('Membership application')

    expect(titleInput(wrapper).attributes('aria-invalid')).toBe('false')
    expect(wrapper.text()).not.toContain('Title must be at most 200 characters.')
    // Before, any change cleared every error, the API's included.
    expect(wrapper.get('.error-summary').text()).toContain('Assignee was not found.')
    expect(wrapper.text()).toContain('Assignee was not found.')
  })

  it('CaseCreate_ARefusedStep_ListsItsProblemsAndTakesFocus', async () => {
    api()
    const { wrapper } = await open()

    await next(wrapper)

    const summary = wrapper.get('.error-summary')
    expect(summary.get('a').text()).toBe('Choose a case type.')
    expect(summary.get('a').attributes('href')).toBe('#field-caseType')
    expect(document.activeElement).toBe(summary.element)
  })

  it('CaseCreate_PolicyRefused_ReturnsToTheFirstStep', async () => {
    api({
      post: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { policyId: ['Policy was not found.'] })
      },
    })
    const { wrapper } = await open()
    await chooseType(wrapper, 'Servicing')
    await findPolicy(wrapper)
    await pickOption(wrapper, 1)
    await next(wrapper)
    await next(wrapper)

    expect(stepHeading(wrapper)).toBe('Step 1 of 2: Case type and policy')
    // Back on the step the policy is chosen on, the summary leads to the policy search.
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a').text()).toBe('Policy was not found.')
    expect(summary.get('a').attributes('href')).toBe('#field-policyId')
    expect(document.activeElement).toBe(summary.element)
  })

  it('Ruling4b_CaseCreate_Forbidden_SaysTheCaseOrTheAssigneeIsNotPermitted', async () => {
    api({
      post: () => {
        throw problem(403, 'permission.not-granted', 'You do not have permission to do this.')
      },
    })
    const { wrapper } = await open()
    await reachConfirm(wrapper)
    await next(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain('You are not permitted to create this case, or to assign it to the person chosen.')
    expect(stepHeading(wrapper)).toContain('Confirm')
  })

  it('CaseCreate_Conflict_ShowsTheApiExplanationAndKeepsTheChoices', async () => {
    api({
      post: () => {
        throw problem(409, 'case.stale-version', 'The policy changed while the case was being created.')
      },
    })
    const { wrapper } = await open()
    await reachConfirm(wrapper)
    await next(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain('The policy changed while the case was being created.')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Create case')
  })

  it('CaseCreate_ServerFailure_ShowsTheTitleAndCanBeRetried', async () => {
    let fail = true
    const fake = api({
      post: () => {
        if (fail) {
          throw problem(500, '', 'Something went wrong. Try again in a moment.')
        }
        return createdCase()
      },
    })
    const { wrapper, router } = await open()
    await chooseType(wrapper, 'Increase')
    await findPolicy(wrapper)
    await next(wrapper)
    await next(wrapper)
    expect(wrapper.get('[role="alert"]').text()).toContain('Something went wrong.')

    fail = false
    const navigated = nextNavigation(router)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledTimes(2)
    await navigated
    expect(router.currentRoute.value.name).toBe('case')
  })

  it('CaseCreate_EditedTitle_IsKeptWhenTheSuggestionChanges', async () => {
    api()
    const { wrapper } = await open()
    await chooseType(wrapper, 'Membership')
    await next(wrapper)
    await titleInput(wrapper).setValue('Custom title')
    await back(wrapper)
    await next(wrapper)

    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('Custom title')
  })
})

const QUOTE_ID = '00000000-0000-4000-8000-000000000b20'

/** A Completed quote for new business (E07-R03): no policy, the requesting broker, the provider and a product. */
function quote(overrides: Partial<CaseView> = {}): CaseView {
  return createdCase({
    id: QUOTE_ID,
    caseNumber: 'QT-26-00004',
    caseType: 'Quotes',
    title: 'Quotes: Example Broker: Example Provider',
    status: 'Completed',
    policyId: null,
    brokerId: BROKER_ID,
    productProviderId: PROVIDER_ID,
    productId: PRODUCT_ID,
    newBusinessCaseId: null,
    newBusinessCaseNumber: null,
    ...overrides,
  })
}

describe('CaseCreateView from a quote (E07-R03)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function quoteApi(current: () => CaseView, post: (body: unknown) => unknown = () => createdCase({ quoteCaseId: QUOTE_ID })) {
    return installFakeApi((path, body) => {
      if (path === `/api/cases/${QUOTE_ID}`) {
        return current()
      }
      if (path === `/api/cases/${QUOTE_ID}/start-new-business`) {
        return post(body)
      }
      if (path.startsWith('/api/lookups/providers')) {
        return { items: [{ id: PROVIDER_ID, code: 'P1', name: 'Example Provider' }], nextCursor: null }
      }
      if (path.startsWith('/api/lookups/products')) {
        return { items: [{ id: PRODUCT_ID, code: 'PR1', name: 'Example Life Cover' }], nextCursor: null }
      }
      if (path.startsWith('/api/lookups/brokers')) {
        return { items: [{ id: BROKER_ID, code: 'B1', name: 'Example Broker' }], nextCursor: null }
      }
      if (path.startsWith('/api/cases/initiator-candidates')) {
        return INITIATORS
      }
      if (path.startsWith('/api/cases/assignee-candidates')) {
        return CANDIDATES
      }
      throw new Error(`unexpected ${path}`)
    })
  }

  /** An Operational Manager, who chooses the assignee (client ruling 4b of 25 November 2026). */
  async function openFromQuote() {
    seedSession(sampleMe({ roles: ['OperationalManager'], permissions: ['content.view', 'case.create'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/cases/${QUOTE_ID}/new-business`)
    const wrapper = mount(CaseCreateView, { props: { debounceMs: 5 }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  it('E07_AC06_ACompletedQuote_OpensTheNewBusinessWizardPrefilled_AndStartsTheCaseFromTheQuote', async () => {
    const fake = quoteApi(() => quote())
    const { wrapper, router } = await openFromQuote()

    expect(wrapper.get('h1').text()).toBe('New Business from quote QT-26-00004')
    expect(wrapper.findAll('ol.wizard__steps li')).toHaveLength(2)
    expect(wrapper.get('#case-create-context').text()).toBe('Provider and product')
    expect(wrapper.text()).toContain("The provider is the quote's.")
    expect(wrapper.find('input[role="combobox"]').exists()).toBe(false)
    expect(wrapper.get('.lookup__chips').text()).toContain('Example Provider')
    expect(wrapper.find('button[aria-label="Remove Example Provider"]').exists()).toBe(false)
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe(PRODUCT_ID)
    await next(wrapper)

    expect(wrapper.get('h2').text()).toBe('Step 2 of 2: Confirm')
    expect((titleInput(wrapper).element as HTMLInputElement).value).toBe('New Business: Example Broker: Example Provider')
    await chooseAssignee(wrapper)
    expect(wrapper.get('.wizard__summary').text()).toContain('From quote')
    expect(wrapper.get('.wizard__summary').text()).toContain('QT-26-00004')
    const navigated = nextNavigation(router)
    await next(wrapper)

    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${QUOTE_ID}/start-new-business`, {
      title: 'New Business: Example Broker: Example Provider',
      productId: PRODUCT_ID,
      initiatedByStaffId: INITIATOR_ID,
      assigneeUserId: USER_ID,
    })
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/cases/${CASE_A_ID}`)
  })

  it('E07_R10_ACancelledQuote_ShowsWhyItCannotStartANewBusinessCase_AndOffersNoForm', async () => {
    const fake = quoteApi(() => quote({ status: 'Cancelled' }))
    const { wrapper } = await openFromQuote()

    expect(wrapper.text()).toContain('This quote is Cancelled, so it cannot start a New Business case.')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('E07_R03_AQuoteThatStartedOneAlready_NamesTheNewBusinessCase', async () => {
    quoteApi(() => quote({ newBusinessCaseId: CASE_A_ID, newBusinessCaseNumber: 'NB-26-00009' }))
    const { wrapper } = await openFromQuote()

    expect(wrapper.text()).toContain('A New Business case (NB-26-00009) has been started from this quote.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('E07_R03_AQuoteThatCannotBeRead_ShowsTheErrorAndRetries', async () => {
    let fail = true
    quoteApi(() => {
      if (fail) {
        throw problem(500, '', 'Something went wrong. Try again in a moment.')
      }
      return quote()
    })
    const { wrapper } = await openFromQuote()
    expect(wrapper.text()).toContain('Something went wrong.')

    fail = false
    await wrapper.findAll('button').find((button) => button.text().includes('Try again'))?.trigger('click')
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(true)
  })

  it('E07_AC06_ARefusalFromTheApi_IsShown', async () => {
    quoteApi(
      () => quote(),
      () => {
        throw problem(409, 'case.quote-new-business-exists', 'A New Business case has been started from this quote already.')
      },
    )
    const { wrapper } = await openFromQuote()
    await next(wrapper)
    await chooseAssignee(wrapper)
    await next(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain('A New Business case has been started from this quote already.')
  })
})
