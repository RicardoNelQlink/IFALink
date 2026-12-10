import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerDetailsTab from './BrokerDetailsTab.vue'
import type { BrokerDetails, BrokerDetailsInput } from './brokersApi'
import { BROKER_ID, CLASSIFICATIONS, STATUSES, brokerDetails } from './fixtures'

const mounted: VueWrapper[] = []
const PATH = `/api/brokers/${BROKER_ID}`

/** The 35 fields of E09-R03, in order, as the read-only view labels them. */
const FIELD_ORDER = [
  'Title',
  'Broker full name',
  'Broker surname',
  'Known as',
  'Brokerage',
  'Principal',
  'POPIA compliant',
  'Date of birth',
  'ID number',
  'FSP number',
  'IFAnet membership number',
  'Date accepted',
  'Classification',
  'Status',
  'Broker rating',
  'Area',
  'Postal address',
  'Physical address',
  'Postal code',
  'Tel',
  'Cell',
  'Fax',
  'Email',
  'Assistant name',
  'Assistant ID number',
  'Assistant email',
  'Broker Consultant',
  'BC as of',
  'Marketing Assistant',
  'Send SMS',
  'SMS Com',
  'SMS Cell',
  'Referred by',
  'Comment',
  'Brokers per brokerage',
]

interface State {
  details: BrokerDetails | Error
  /** What a save answers with instead of succeeding. */
  refuse?: Error
  /** The body of the last save. */
  saved?: BrokerDetailsInput
  /** What the audited identity read answers with. */
  identity?: unknown
}

function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (path === `${PATH}/identity-numbers`) {
      if (state.identity instanceof Error) {
        throw state.identity
      }
      return state.identity
    }
    if (path === PATH) {
      if (body !== undefined) {
        if (state.refuse !== undefined) {
          throw state.refuse
        }
        state.saved = body as BrokerDetailsInput
        return brokerDetails({ firstNames: state.saved.firstNames, version: 8 })
      }
      if (state.details instanceof Error) {
        throw state.details
      }
      return state.details
    }
    if (path.startsWith('/api/lookups/broker-classifications')) {
      return { items: CLASSIFICATIONS, nextCursor: null }
    }
    if (path.startsWith('/api/lookups/broker-statuses')) {
      return { items: STATUSES, nextCursor: null }
    }
    if (path.startsWith('/api/lookups/brokerages')) {
      return { items: [{ id: 'bk1', code: 'BK1', name: 'Example Brokers' }], nextCursor: null }
    }
    if (path.startsWith('/api/lookups/staff')) {
      return {
        items: path.includes('MarketingAssistant') ? [{ id: 'ma1', code: 'S2', name: 'Assistant Example' }] : [{ id: 'bc1', code: 'S1', name: 'Consultant Example' }],
        nextCursor: null,
      }
    }
    throw new Error(`unexpected ${path}`)
  })
}

async function open(state: State, permissions = ['content.view', 'broker.manage']) {
  seedSession(sampleMe({ permissions }))
  const wrapper = mount(BrokerDetailsTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

async function edit(wrapper: VueWrapper): Promise<void> {
  await wrapper.findAll('button').find((item) => item.text() === 'Edit')?.trigger('click')
  await flushPromises()
}

async function save(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('button[type="submit"]').trigger('click')
  await flushPromises()
}

function control(wrapper: VueWrapper, label: string) {
  const labelElement = wrapper.findAll('label').find((item) => item.text().replace(' (required)', '') === label)
  if (labelElement === undefined) {
    throw new Error(`no control labelled ${label}`)
  }
  return wrapper.get(`#${labelElement.attributes('for') ?? ''}`)
}

describe('BrokerDetailsTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E09_AC12_BrokerDetails_Opened_ShowsThe35FieldsInOrder_WithoutAnInactiveTickBox', async () => {
    api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })

    expect(wrapper.findAll('dt').map((item) => item.text())).toEqual(FIELD_ORDER)
    expect(FIELD_ORDER).toHaveLength(35)
    expect(wrapper.text()).not.toContain('Inactive')
    expect(wrapper.text()).toContain('*********0185')
    expect(wrapper.text()).toContain('MEM0001')
    expect(wrapper.text()).toContain('Consultant Example')
  })

  it('E09_AC12_BrokerDetails_Edit_FieldsAreInOrder_ClassificationOffersExactlyTheLookup_StatusExactlyActiveAndInactive', async () => {
    api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })
    await edit(wrapper)

    const labels = wrapper.findAll('.form-grid label, .form-grid .readonly__label').map((item) => item.text().replace(' (required)', ''))
    expect(labels).toEqual(FIELD_ORDER)
    expect(wrapper.find('input[type="checkbox"][aria-label="Inactive"]').exists()).toBe(false)
    expect(labels).not.toContain('Inactive')
    const classification = control(wrapper, 'Classification')
    expect(classification.findAll('option').map((item) => item.text())).toEqual(['Not recorded', 'A', 'B', 'C', 'D', 'P', 'R', 'ST', 'MED', 'EB'])
    expect(control(wrapper, 'Status').findAll('option').map((item) => item.text())).toEqual(['Not recorded', 'Active', 'Inactive'])
  })

  it('ScreenAudit7_BrokerDetails_Edit_IsGroupedInTheOrderOfE09R03_WithCancelAndSaveAboveAndBelow', async () => {
    api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })
    await edit(wrapper)

    expect(wrapper.findAll('form legend').map((item) => item.text())).toEqual([
      'Broker',
      'POPIA consent',
      'Identity and membership',
      'Contact and addresses',
      'Assistant',
      'Broker Consultant and Marketing Assistant',
      'Communication and notes',
    ])
    const rows = wrapper.findAll('form .details-actions')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.findAll('button').map((item) => item.text())).toEqual(['Cancel', 'Save'])
    }
  })

  it('E09_R14_BrokerDetails_PopiaTicked_ShowsAndRequiresTheConsentDate', async () => {
    const fake = api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })
    await edit(wrapper)
    expect(wrapper.findAll('label').some((item) => item.text().startsWith('POPIA consent date'))).toBe(false)

    await control(wrapper, 'POPIA compliant').setValue(true)
    expect(control(wrapper, 'POPIA consent date').attributes('required')).toBeDefined()
    await save(wrapper)

    expect(wrapper.text()).toContain('Enter the date the broker gave POPIA consent.')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E09_R14_BrokerDetails_PopiaUnticked_HidesAndClearsTheConsentDate', async () => {
    const state: State = { details: brokerDetails({ popiaCompliant: true, popiaConsentDate: '2026-03-01' }) }
    api(state)
    const wrapper = await open(state)
    expect(wrapper.text()).toContain('2026-03-01')
    await edit(wrapper)
    expect((control(wrapper, 'POPIA consent date').element as HTMLInputElement).value).toBe('2026-03-01')

    await control(wrapper, 'POPIA compliant').setValue(false)
    expect(wrapper.findAll('label').some((item) => item.text().startsWith('POPIA consent date'))).toBe(false)
    await save(wrapper)

    expect(state.saved?.popiaCompliant).toBe(false)
    expect(state.saved?.popiaConsentDate).toBeNull()
  })

  it('E09_R14_BrokerDetails_ConsentDateInTheFuture_IsRefused', async () => {
    const fake = api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })
    await edit(wrapper)
    await control(wrapper, 'POPIA compliant').setValue(true)
    await control(wrapper, 'POPIA consent date').setValue('2999-01-01')
    await save(wrapper)

    expect(wrapper.text()).toContain('The POPIA consent date must not be in the future.')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E09_R03_BrokerDetails_FutureDateOfBirth_AsOfWithoutConsultant_AndOtherTitleWithoutText_AreRefused', async () => {
    const state: State = { details: brokerDetails({ brokerConsultant: null, bcAsOf: null }) }
    const fake = api(state)
    const wrapper = await open(state)
    await edit(wrapper)
    await control(wrapper, 'Date of birth').setValue('2999-01-01')
    await control(wrapper, 'BC as of').setValue('2026-01-01')
    await control(wrapper, 'Title').setValue('Other')
    await save(wrapper)

    const text = wrapper.text()
    expect(text).toContain('The date of birth must not be in the future.')
    expect(text).toContain('Choose a Broker Consultant before entering the as-of date.')
    expect(text).toContain('Enter the title when the title is Other.')
    expect(fake.put).not.toHaveBeenCalled()
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-dateOfBirth"]').text()).toBe('The date of birth must not be in the future.')
    expect(summary.get('a[href="#field-titleOther"]').text()).toBe('Enter the title when the title is Other.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E09_R03_BrokerDetails_WithoutBrokerManage_IsReadOnly', async () => {
    api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() }, ['content.view'])

    expect(wrapper.findAll('button').some((item) => item.text() === 'Edit')).toBe(false)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.findAll('dt')).toHaveLength(35)
    // Figma frame 45c: the read-only note.
    expect(wrapper.get('.read-only-note').text().replace(/\s+/g, ' ')).toBe(
      "Read-only: your role can view this broker but cannot change broker details, contracts or consent. The SMS boxes record the broker's communication preference only: IFALink sends no SMS. ID numbers are shown masked; only users who may manage brokers can reveal them.",
    )
  })

  it('Frame45c_BrokerDetails_WithBrokerManage_HasNoReadOnlyNote', async () => {
    api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })

    expect(wrapper.find('.read-only-note').exists()).toBe(false)
  })

  it('E09_R03_BrokerDetails_Save_SendsEveryField_WithTheVersionRead', async () => {
    const state: State = { details: brokerDetails() }
    api(state)
    const wrapper = await open(state)
    await edit(wrapper)
    await control(wrapper, 'Broker full name').setValue('Samuel')
    await save(wrapper)

    expect(state.saved).toEqual({
      version: 7,
      title: 'Mr',
      titleOther: null,
      firstNames: 'Samuel',
      surname: 'Example',
      knownAs: 'Sammy',
      brokerageId: 'bk1',
      principal: 'Pat Principal',
      popiaCompliant: false,
      popiaConsentDate: null,
      dateOfBirth: '1980-05-17',
      fspNumber: 'FSP1234',
      dateAccepted: '2020-01-15',
      classificationId: CLASSIFICATIONS[0]?.id,
      statusId: STATUSES[0]?.id,
      brokerRating: '4',
      area: 'Example Area',
      postalAddress: '1 Example Street',
      physicalAddress: '2 Example Road',
      postalCode: '0001',
      telephone: '0110000000',
      cellPhone: '0820000000',
      fax: null,
      email: 'sam@example.test',
      assistantFullNames: 'Alex Assistant',
      emailAssistant: 'alex@example.test',
      brokerConsultantStaffId: 'bc1',
      bcAsOf: '2026-01-01',
      marketingAssistantStaffId: 'ma1',
      sendSms: true,
      smsCom: false,
      smsCell: true,
      referredBy: 'Referrer Example',
      comment: 'A comment.',
    })
    expect(wrapper.text()).toContain('The broker details were saved.')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('Samuel')
  })

  it('E09_R03_BrokerDetails_Cancel_LeavesTheRecordUnchanged', async () => {
    const fake = api({ details: brokerDetails() })
    const wrapper = await open({ details: brokerDetails() })
    await edit(wrapper)
    await control(wrapper, 'Broker full name').setValue('Changed')
    await wrapper.findAll('button').find((item) => item.text() === 'Cancel')?.trigger('click')

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Changed')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E09_R03_BrokerDetails_ValidationFailed_ShowsTheErrorsAgainstTheFields', async () => {
    const state: State = { details: brokerDetails(), refuse: problem(400, 'validation.failed', 'Check the fields.', { fspNumber: ['The FSP number is already used.'] }) }
    api(state)
    const wrapper = await open(state)
    await edit(wrapper)
    await save(wrapper)

    expect(wrapper.find('form').exists()).toBe(true)
    const field = control(wrapper, 'FSP number')
    expect(field.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('The FSP number is already used.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-fspNumber"]').text()).toBe('The FSP number is already used.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E09_R03_BrokerDetails_StaleVersion_TellsTheUserAndOffersReload', async () => {
    const state: State = { details: brokerDetails(), refuse: problem(409, 'concurrency.stale', 'Changed.') }
    const fake = api(state)
    const wrapper = await open(state)
    await edit(wrapper)
    await save(wrapper)

    expect(wrapper.text()).toContain('Someone else changed this broker since you opened it.')
    const before = fake.get.mock.calls.filter(([path]) => path === PATH).length
    await wrapper.findAll('button').find((item) => item.text() === 'Reload')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === PATH).length).toBe(before + 1)
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('E09_R03_BrokerDetails_LoadFails_ShowsTheErrorAndRetries', async () => {
    const state: State = { details: problem(500, 'internal', 'The details could not be read.') }
    api(state)
    const wrapper = await open(state)

    expect(wrapper.get('[role="alert"]').text()).toContain('The details could not be read.')
    state.details = brokerDetails()
    await wrapper.findAll('button').find((item) => item.text() === 'Try again' || item.text() === 'Retry')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Example Brokers')
  })

  it('E09_R03_BrokerDetails_Loading_ShowsTheLoadingState', () => {
    api({ details: brokerDetails() })
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const wrapper = mount(BrokerDetailsTab, { props: { brokerId: BROKER_ID } })
    mounted.push(wrapper)

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  const CLEAR = { id: BROKER_ID, identityNumber: '8001015009185', assistantIdNumber: '7505055009287' }

  function button(wrapper: VueWrapper, label: string) {
    return wrapper.findAll('button').find((item) => item.attributes('aria-label') === label || item.text() === label)
  }

  it('E09_AC03_BrokerDetails_WithoutBrokerManage_ShowsMaskedNumbersAndNoShowAction', async () => {
    const state: State = { details: brokerDetails(), identity: CLEAR }
    const fake = api(state)
    const wrapper = await open(state, ['content.view'])

    expect(wrapper.text()).toContain('*********0185')
    expect(button(wrapper, 'Show identity numbers')).toBeUndefined()
    expect(fake.get.mock.calls.some(([path]) => path.endsWith('/identity-numbers'))).toBe(false)
  })

  it('E09_AC03_BrokerDetails_Show_CallsTheAuditedReadOnce_AndDisplaysTheNumbers', async () => {
    const state: State = { details: brokerDetails(), identity: CLEAR }
    const fake = api(state)
    const wrapper = await open(state)
    await button(wrapper, 'Show identity numbers')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === `${PATH}/identity-numbers`)).toHaveLength(1)
    expect(wrapper.text()).toContain('8001015009185')
    expect(wrapper.text()).toContain('7505055009287')
    expect(wrapper.text()).not.toContain('*********0185')
    expect(wrapper.text()).toContain('This view is recorded.')

    await edit(wrapper)
    expect(wrapper.text()).toContain('8001015009185')
  })

  it('E09_AC03_BrokerDetails_Hide_ReturnsToTheMaskedValues', async () => {
    const state: State = { details: brokerDetails(), identity: CLEAR }
    api(state)
    const wrapper = await open(state)
    await button(wrapper, 'Show identity numbers')?.trigger('click')
    await flushPromises()
    await button(wrapper, 'Hide identity numbers')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('*********0185')
    expect(wrapper.text()).toContain('*********0287')
    expect(wrapper.text()).not.toContain('8001015009185')
    expect(wrapper.text()).not.toContain('7505055009287')
  })

  it('E09_AC03_BrokerDetails_ShowFails_ShowsARetryableError', async () => {
    const state: State = { details: brokerDetails(), identity: problem(500, 'internal', 'The numbers could not be read.') }
    api(state)
    const wrapper = await open(state)
    await button(wrapper, 'Show identity numbers')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('The numbers could not be read.')
    expect(wrapper.text()).toContain('*********0185')

    state.identity = CLEAR
    await button(wrapper, 'Show identity numbers')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('8001015009185')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
