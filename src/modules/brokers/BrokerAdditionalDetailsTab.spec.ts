import { flushPromises, mount, type DOMWrapper, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerAdditionalDetailsTab from './BrokerAdditionalDetailsTab.vue'
import type { BrokerChild, BrokerDemographics, BrokerPersonalAssistant, BrokerProductSplit } from './brokersApi'
import { BROKER_ID, brokerAssistant, brokerChild, brokerDemographics, brokerProductSplit, noDemographics } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}`
const CHILD_A = '00000000-0000-4000-8000-0000000000c1'
const CHILD_B = '00000000-0000-4000-8000-0000000000c2'
const ASSISTANT_A = '00000000-0000-4000-8000-0000000000d1'
const SPLIT_A = '00000000-0000-4000-8000-0000000000e1'
const SANLAM = '00000000-0000-4000-8000-0000000000a1'
const HOLLARD = '00000000-0000-4000-8000-0000000000a2'

interface State {
  demographics: BrokerDemographics | Error
  children: BrokerChild[]
  assistants: BrokerPersonalAssistant[]
  splits?: BrokerProductSplit[]
  /** Paths that refuse once with a 500, then answer. */
  fail?: string[]
  /** What a write answers with instead of succeeding. */
  refuse?: Error
}

/**
 * A fake Additional Details API. Reads answer from `state`; a write is told apart by its path and body (a read has no body, a
 * removal neither, but its path names a row), applied to `state` and answered as the API does.
 */
function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (state.fail?.includes(path) === true) {
      state.fail.splice(state.fail.indexOf(path), 1)
      throw problem(500, 'internal', `The ${path.split('/').pop() ?? ''} could not be read.`)
    }
    if (body !== undefined && state.refuse !== undefined) {
      throw state.refuse
    }
    if (path === `${BASE}/demographics`) {
      if (body !== undefined) {
        state.demographics = { ...brokerDemographics(), ...(body as Partial<BrokerDemographics>), version: (body as { version: number | null }).version === null ? 1 : 42 }
      }
      if (state.demographics instanceof Error) {
        throw state.demographics
      }
      return state.demographics
    }
    if (path === `${BASE}/children`) {
      if (body !== undefined) {
        const added = brokerChild(CHILD_B, { ...(body as Partial<BrokerChild>), version: 1 })
        state.children = [...state.children, added]
        return added
      }
      return { items: state.children, nextCursor: null }
    }
    if (path.startsWith(`${BASE}/children/`)) {
      const id = path.slice(`${BASE}/children/`.length)
      state.children = body === undefined ? state.children.filter((item) => item.id !== id) : state.children.map((item) => (item.id === id ? { ...item, ...(body as Partial<BrokerChild>) } : item))
      return undefined
    }
    if (path === `${BASE}/personal-assistants`) {
      if (body !== undefined) {
        const added = brokerAssistant('00000000-0000-4000-8000-0000000000d2', { ...(body as Partial<BrokerPersonalAssistant>), version: 1 })
        state.assistants = [...state.assistants, added]
        return added
      }
      return { items: state.assistants, nextCursor: null }
    }
    if (path.startsWith(`${BASE}/personal-assistants/`)) {
      const id = path.slice(`${BASE}/personal-assistants/`.length)
      state.assistants = body === undefined ? state.assistants.filter((item) => item.id !== id) : state.assistants.map((item) => (item.id === id ? { ...item, ...(body as Partial<BrokerPersonalAssistant>) } : item))
      return undefined
    }
    if (path === `${BASE}/product-splits`) {
      if (body !== undefined) {
        const added = brokerProductSplit('00000000-0000-4000-8000-0000000000e2', { ...(body as Partial<BrokerProductSplit>), productProviderName: 'Hollard', version: 1 })
        state.splits = [...(state.splits ?? []), added]
        return added
      }
      return { items: state.splits ?? [], nextCursor: null }
    }
    if (path.startsWith(`${BASE}/product-splits/`)) {
      const id = path.slice(`${BASE}/product-splits/`.length)
      state.splits = body === undefined ? (state.splits ?? []).filter((item) => item.id !== id) : (state.splits ?? []).map((item) => (item.id === id ? { ...item, ...(body as Partial<BrokerProductSplit>) } : item))
      return undefined
    }
    if (path.startsWith('/api/lookups/providers')) {
      return {
        items: [
          { id: SANLAM, code: 'SAN', name: 'Sanlam' },
          { id: HOLLARD, code: 'HOL', name: 'Hollard' },
        ],
        nextCursor: null,
      }
    }
    throw new Error(`unexpected ${path}`)
  })
}

function filled(): State {
  return { demographics: brokerDemographics(), children: [brokerChild(CHILD_A)], assistants: [brokerAssistant(ASSISTANT_A)], splits: [brokerProductSplit(SPLIT_A)] }
}

async function open(permissions = ['content.view', 'relationship.manage']) {
  seedSession(sampleMe({ permissions }))
  const wrapper = mount(BrokerAdditionalDetailsTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

/** What the helpers search in: the mounted tab, a section of it or the dialog. */
interface Scope {
  findAll: (selector: string) => DOMWrapper<Element>[]
  get: (selector: string) => Omit<DOMWrapper<Element>, 'exists'>
}

function section(wrapper: VueWrapper, title: string) {
  const found = wrapper.findAll('section.card').find((item) => item.get('h3').text() === title)
  if (found === undefined) {
    throw new Error(`no section ${title}`)
  }
  return found
}

function button(wrapper: Scope, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function input(wrapper: Scope, label: string) {
  const field = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  const id = field?.attributes('for')
  if (id === undefined) {
    throw new Error(`no field ${label}`)
  }
  return wrapper.get(`#${id}`)
}

describe('BrokerAdditionalDetailsTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E09_R04_AdditionalDetails_Loading_ShowsEachSectionLoading', async () => {
    api(filled())
    seedSession(sampleMe({ permissions: ['relationship.manage'] }))
    const wrapper = mount(BrokerAdditionalDetailsTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.findAll('[role="status"][aria-busy="true"]')).toHaveLength(5)
    await flushPromises()
    expect(wrapper.findAll('[aria-busy="true"]')).toHaveLength(0)
  })

  it('E09_R04_AdditionalDetails_Data_ShowsPersonalInformationSpouseChildrenAndAssistants', async () => {
    api(filled())
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('Additional Details')
    expect(wrapper.findAll('h3').map((item) => item.text())).toEqual(['Personal Information and spouse or partner', 'Children', 'Personal Assistants', 'Career, market and services', 'Product split'])
    const personal = section(wrapper, 'Personal Information and spouse or partner')
    expect((input(personal, 'Preferred language').element as HTMLInputElement).value).toBe('Afrikaans')
    expect((input(personal, 'Smoker').element as HTMLSelectElement).value).toBe('no')
    expect((input(personal, 'Spouse or partner name').element as HTMLInputElement).value).toBe('Pat Example')
    expect((input(personal, 'Wedding anniversary').element as HTMLInputElement).value).toBe('2006-11-25')
    expect(section(wrapper, 'Children').get('tbody').text()).toContain('Kim Example')
    expect(section(wrapper, 'Children').get('tbody').text()).toContain('Female')
    expect(section(wrapper, 'Personal Assistants').get('tbody').text()).toContain('lee@example.test')
  })

  it('E09_R09_AdditionalDetails_EveryThirdPartyCaptureSection_ShowsTheConsentStatement', async () => {
    api(filled())
    const wrapper = await open()

    const statement = 'provided with the knowledge and consent of the person concerned and, for a child, that the broker is the competent person'
    expect(section(wrapper, 'Personal Information and spouse or partner').get('fieldset:nth-of-type(2)').text()).toContain(statement)
    expect(section(wrapper, 'Children').text()).toContain(statement)
    expect(section(wrapper, 'Personal Assistants').text()).toContain(statement)
    expect(section(wrapper, 'Personal Information and spouse or partner').get('fieldset').text()).not.toContain(statement)
  })

  it('E09_R04_AdditionalDetails_NothingRecorded_ShowsWhyAndTheNextAction', async () => {
    api({ demographics: noDemographics(), children: [], assistants: [] })
    const wrapper = await open()

    expect(section(wrapper, 'Personal Information and spouse or partner').text()).toContain('No personal information has been recorded for this broker yet.')
    expect(section(wrapper, 'Children').text()).toContain('No children have been recorded for this broker.')
    expect(section(wrapper, 'Personal Assistants').text()).toContain('No personal assistants have been recorded for this broker.')
    expect(button(section(wrapper, 'Children'), 'Add child')).toBeDefined()
    expect(button(section(wrapper, 'Personal Assistants'), 'Add personal assistant')).toBeDefined()
  })

  it('E09_R04_AdditionalDetails_ASectionThatFails_ShowsAnErrorAndRetries', async () => {
    api({ ...filled(), fail: [`${BASE}/demographics`, `${BASE}/children`] })
    const wrapper = await open()

    expect(section(wrapper, 'Personal Information and spouse or partner').get('[role="alert"]').text()).toContain('could not be read')
    expect(section(wrapper, 'Children').get('[role="alert"]').text()).toContain('could not be read')
    expect(button(section(wrapper, 'Children'), 'Add child')).toBeUndefined()
    expect(section(wrapper, 'Personal Assistants').get('tbody').text()).toContain('Lee Example')

    for (const title of ['Personal Information and spouse or partner', 'Children']) {
      await button(section(wrapper, title), 'Try again')?.trigger('click')
      await flushPromises()
    }
    expect((input(section(wrapper, 'Personal Information and spouse or partner'), 'Preferred language').element as HTMLInputElement).value).toBe('Afrikaans')
    expect(section(wrapper, 'Children').get('tbody').text()).toContain('Kim Example')
  })

  it('E09_R04_AdditionalDetails_Save_SendsEveryFieldWithTheVersion_BlankAsNull', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')

    await input(personal, 'Preferred language').setValue(' English ')
    await input(personal, 'Dietary requirements').setValue('  ')
    await input(personal, 'Smoker').setValue('yes')
    await input(personal, 'Partner date of birth').setValue('')
    await personal.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(
      `${BASE}/demographics`,
      expect.objectContaining({
        preferredLanguage: 'English',
        dietaryRequirements: null,
        drinksPreference: 'Rooibos',
        isSmoker: true,
        qualifications: 'CFP',
        maritalStatus: 'Married',
        spousePartnerName: 'Pat Example',
        partnerDateOfBirth: null,
        partnerOccupation: 'Teacher',
        weddingAnniversary: '2006-11-25',
        version: 41,
        // The other sections go back as they were read (W083): a save replaces every field.
        targetMarketProfessional: true,
        ageBracket: 'Age36To50',
        totalPremiumsLast12Months: 1250000.5,
      }),
    )
    expect(fake.put.mock.calls[0]?.[1]).not.toHaveProperty('consent')
    expect(fake.put.mock.calls[0]?.[1]).not.toHaveProperty('brokerId')
    expect(personal.get('[role="status"]').text()).toContain('The personal information was saved.')
  })

  it('E09_R04_AdditionalDetails_TheFirstSave_SendsNoVersion', async () => {
    const fake = api({ demographics: noDemographics(), children: [], assistants: [] })
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')

    await input(personal, 'Marital status').setValue('Single')
    await personal.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put.mock.calls[0]?.[1]).toMatchObject({ maritalStatus: 'Single', isSmoker: null, version: null })
    expect(personal.text()).not.toContain('No personal information has been recorded')
  })

  it('E09_R04_AdditionalDetails_ARefusedSave_ShowsTheFieldErrors', async () => {
    api({ ...filled(), refuse: problem(400, 'validation.failed', 'The request is not valid.', { spousePartnerName: ['Spouse or partner name must be at most 150 characters.'] }) })
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')

    await personal.get('form').trigger('submit')
    await flushPromises()

    expect(personal.get('[role="alert"]').text()).toContain('The request is not valid.')
    expect(personal.text()).toContain('Spouse or partner name must be at most 150 characters.')
    expect(input(personal, 'Spouse or partner name').attributes('aria-invalid')).toBe('true')
  })

  it('E09_R04_AdditionalDetails_AStaleSave_OffersToReload', async () => {
    const state: State = { ...filled(), refuse: problem(409, 'concurrency.stale', 'Changed.') }
    const fake = api(state)
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')

    await personal.get('form').trigger('submit')
    await flushPromises()
    expect(personal.text()).toContain('Someone else changed these details since you opened them.')

    state.demographics = brokerDemographics({ preferredLanguage: 'isiXhosa', version: 50 })
    await button(personal, 'Reload')?.trigger('click')
    await flushPromises()
    expect((input(section(wrapper, 'Personal Information and spouse or partner'), 'Preferred language').element as HTMLInputElement).value).toBe('isiXhosa')
    expect(fake.get.mock.calls.filter(([path]) => path === `${BASE}/demographics`)).toHaveLength(2)
  })

  it('IFALink_kd7_AdditionalDetails_ChildAssistantAndSplitForms_AreUnsavedOnlyAfterAChange_AndCleanOnceSavedOrCancelled', async () => {
    api(filled())
    const wrapper = await open()
    const children = () => section(wrapper, 'Children')
    const assistants = () => section(wrapper, 'Personal Assistants')
    const splits = () => section(wrapper, 'Product split')
    expect(hasUnsavedChanges()).toBe(false)

    await button(children(), 'Add child')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await input(children(), 'Name').setValue('Lee Example')
    expect(hasUnsavedChanges()).toBe(true)
    await children().get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await button(assistants(), 'Add personal assistant')?.trigger('click')
    await input(assistants(), 'Name').setValue('Sam Helper')
    expect(hasUnsavedChanges()).toBe(true)
    await button(assistants(), 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await button(splits(), 'Add product split')?.trigger('click')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    await input(splits(), 'Life cover').setValue('60')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E09_R04_AdditionalDetails_AChild_IsAddedRowByRow_Edited_AndRemoved', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()
    const children = () => section(wrapper, 'Children')

    await button(children(), 'Add child')?.trigger('click')
    await input(children(), 'Name').setValue('Lee Example')
    await input(children(), 'Gender').setValue('Male')
    await children().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`${BASE}/children`, { name: 'Lee Example', dateOfBirth: null, gender: 'Male', homeAddress: null })
    expect(children().findAll('tbody tr')).toHaveLength(2)
    expect(children().get('[role="status"]').text()).toContain('The child was added.')

    await children().find('button[aria-label="Edit Kim Example"]').trigger('click')
    expect((input(children(), 'Home address').element as HTMLInputElement).value).toBe('1 Example Road')
    await input(children(), 'Home address').setValue('')
    await children().get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).toHaveBeenCalledWith(`${BASE}/children/${CHILD_A}`, { name: 'Kim Example', dateOfBirth: '2012-04-01', gender: 'Female', homeAddress: null, version: 7 })

    await children().find('button[aria-label="Remove Kim Example"]').trigger('click')
    expect(wrapper.get('dialog').text()).toContain('Remove this child?')
    await button(wrapper.get('dialog'), 'Remove')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`${BASE}/children/${CHILD_A}`)
    expect(children().findAll('tbody tr')).toHaveLength(1)
    expect(children().get('tbody').text()).not.toContain('Kim Example')
  })

  it('E09_R04_AdditionalDetails_AnEmptyChild_IsRefusedWithTheMessageUnderTheName', async () => {
    api({ ...filled(), refuse: problem(400, 'validation.failed', 'The request is not valid.', { name: ['Enter at least one detail of the child.'] }) })
    const wrapper = await open()
    const children = section(wrapper, 'Children')

    await button(children, 'Add child')?.trigger('click')
    await children.get('form').trigger('submit')
    await flushPromises()

    expect(children.text()).toContain('Enter at least one detail of the child.')
    expect(children.find('form').exists()).toBe(true)
  })

  it('E09_R04_AdditionalDetails_APersonalAssistant_IsAddedAndRemoved', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()
    const assistants = () => section(wrapper, 'Personal Assistants')

    await button(assistants(), 'Add personal assistant')?.trigger('click')
    await input(assistants(), 'Name').setValue('Sam Helper')
    await input(assistants(), 'Contact number').setValue('011 000 0000')
    await input(assistants(), 'Role').setValue('Office manager')
    await assistants().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`${BASE}/personal-assistants`, { name: 'Sam Helper', contactNumber: '011 000 0000', email: null, dateOfBirth: null, role: 'Office manager' })
    expect(assistants().findAll('tbody tr')).toHaveLength(2)

    await assistants().find('button[aria-label="Remove Lee Example"]').trigger('click')
    await button(wrapper.get('dialog'), 'Remove')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`${BASE}/personal-assistants/${ASSISTANT_A}`)
    expect(assistants().get('tbody').text()).not.toContain('Lee Example')
  })

  it('E09_S7_AdditionalDetails_WithoutRelationshipManage_HidesEveryEditControl', async () => {
    api(filled())
    const wrapper = await open(['content.view'])

    for (const label of ['Save personal information', 'Add child', 'Add personal assistant', 'Save career, market and services', 'Add product split', 'Edit', 'Remove']) {
      expect(button(wrapper, label), label).toBeUndefined()
    }
    expect(input(section(wrapper, 'Personal Information and spouse or partner'), 'Preferred language').attributes('disabled')).toBeDefined()
    expect(input(section(wrapper, 'Career, market and services'), 'Previous occupations').attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('th').map((item) => item.text())).not.toContain('Actions')
  })

  it('E09_R04_CareerMarketAndServices_ShowsEverySectionAsRead', async () => {
    api(filled())
    const wrapper = await open()
    const profile = section(wrapper, 'Career, market and services')

    expect(profile.findAll('legend').map((item) => item.text())).toEqual([
      'Career and Interests',
      'Target Market',
      'Market Profile',
      'Market Language',
      'Age Bracket',
      'Products and Services',
      'Potential Services',
      'Additional Comments',
    ])
    expect((input(profile, 'Previous occupations').element as HTMLInputElement).value).toBe('Teacher')
    expect((input(profile, 'Professional').element as HTMLInputElement).checked).toBe(true)
    expect((input(profile, 'Farming').element as HTMLInputElement).checked).toBe(false)
    expect((input(profile, 'Afrikaans').element as HTMLInputElement).checked).toBe(true)
    expect((input(profile, 'Age bracket').element as HTMLSelectElement).value).toBe('Age36To50')
    expect((input(profile, 'Total premiums in the last 12 months').element as HTMLInputElement).value).toBe('1250000.50')
    expect((input(profile, 'Total clients').element as HTMLInputElement).value).toBe('420')
    expect((input(profile, 'Short term').element as HTMLSelectElement).value).toBe('yes')
  })

  it('E09_R05_AgeBracket_OffersTheFourBrackets', async () => {
    api(filled())
    const wrapper = await open()

    const options = input(section(wrapper, 'Career, market and services'), 'Age bracket').findAll('option')
    expect(options.map((item) => item.text())).toEqual(['Not recorded', '18 to 35', '36 to 50', '51 to 59', '60+'])
  })

  it('E09_R04_CareerMarketAndServices_Save_SendsItsFieldsOverTheOthers_AndKeepsUnsavedPersonalChanges', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')
    const profile = section(wrapper, 'Career, market and services')

    // An unsaved change in Personal Information is not sent with, nor lost to, the other section's save.
    await input(personal, 'Preferred language').setValue('isiZulu')
    await input(profile, 'Farming').setValue(true)
    await input(profile, 'Other target market (describe)').setValue(' Clergy ')
    await input(profile, 'Age bracket').setValue('Age51To59')
    await input(profile, 'Total assets under advice').setValue('98 000 000')
    await input(profile, 'Gap cover').setValue('no')
    await profile.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(
      `${BASE}/demographics`,
      expect.objectContaining({
        preferredLanguage: 'Afrikaans',
        spousePartnerName: 'Pat Example',
        targetMarketProfessional: true,
        targetMarketFarming: true,
        targetMarketOther: 'Clergy',
        ageBracket: 'Age51To59',
        totalAssetsUnderAdvice: 98000000,
        totalPremiumsLast12Months: 1250000.5,
        potentialGapCover: false,
        potentialShortTerm: true,
        version: 41,
      }),
    )
    expect(profile.get('[role="status"]').text()).toContain('The career, market and services details were saved.')
    expect((input(personal, 'Preferred language').element as HTMLInputElement).value).toBe('isiZulu')

    // The next save of Personal Information sends the version the other save returned.
    await personal.get('form').trigger('submit')
    await flushPromises()
    expect(fake.put.mock.calls[1]?.[1]).toMatchObject({ preferredLanguage: 'isiZulu', targetMarketFarming: true, ageBracket: 'Age51To59', version: 42 })
  })

  it('E09_R04_CareerMarketAndServices_TotalsNotOfTheirForm_AreRefusedBeforeSending', async () => {
    const fake = api(filled())
    const wrapper = await open()
    const profile = section(wrapper, 'Career, market and services')

    await input(profile, 'Total premiums in the last 12 months').setValue('-5')
    await input(profile, 'Total families').setValue('2.5')
    await profile.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).not.toHaveBeenCalled()
    expect(profile.text()).toContain('Total premiums in the last 12 months must be an amount in rand and cents, zero or more.')
    expect(profile.text()).toContain('Total families must be a whole number, zero or more.')
  })

  it('E09_R05_ProductSplit_ListsEachSplitWithItsCategoriesAsPercentages', async () => {
    api(filled())
    const wrapper = await open()
    const splits = section(wrapper, 'Product split')

    const row = splits.get('tbody tr').text()
    expect(row).toContain('Recurring premium')
    expect(row).toContain('Sanlam')
    expect(row).toContain('Life cover 60.00%, Disability cover 40.00%')
  })

  it('E09_AC09_ProductSplit_60And30Percent_IsRefused_And60And40Percent_IsSentAsFractions', async () => {
    const state: State = { ...filled(), splits: [] }
    const fake = api(state)
    const wrapper = await open()
    const splits = () => section(wrapper, 'Product split')

    await button(splits(), 'Add product split')?.trigger('click')
    await flushPromises()
    await input(splits(), 'Product provider').setValue(HOLLARD)
    await input(splits(), 'Life cover').setValue('60')
    await input(splits(), 'Disability cover').setValue('30')
    expect(splits().get('.total').text()).toContain('90.00%')
    await splits().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).not.toHaveBeenCalled()
    expect(splits().text()).toContain('The categories filled must total 100%.')

    await input(splits(), 'Disability cover').setValue('40')
    expect(splits().get('.total').text()).toContain('100.00%')
    await splits().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`${BASE}/product-splits`, {
      splitType: 'RecurringPremium',
      productProviderId: HOLLARD,
      lifeCover: 0.6,
      disabilityCover: 0.4,
      criticalIllness: null,
      incomeProtection: null,
      funeral: null,
      singlePremium: null,
      endowmentsSingle: null,
      endowmentsRecurring: null,
      raSingle: null,
      raRecurring: null,
      other: null,
      otherText: null,
    })
    expect(splits().get('[role="status"]').text()).toContain('The product split was added.')
    expect(splits().findAll('tbody tr')).toHaveLength(1)
  })

  it('E09_R05_ProductSplit_TwoDecimalPercentages_TotalExactly_AndAThirdDecimalIsRefused', async () => {
    const fake = api({ ...filled(), splits: [] })
    const wrapper = await open()
    const splits = () => section(wrapper, 'Product split')

    await button(splits(), 'Add product split')?.trigger('click')
    await flushPromises()
    await input(splits(), 'Split').setValue('Investments')
    await input(splits(), 'Product provider').setValue(SANLAM)
    await input(splits(), 'Single premium').setValue('33.33')
    await input(splits(), 'RA single').setValue('33.33')
    await input(splits(), 'Other').setValue('33.335')
    await splits().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).not.toHaveBeenCalled()
    expect(splits().text()).toContain('Other must be a percentage from 0 to 100 with at most two decimal places.')

    await input(splits(), 'Other').setValue('33.34')
    await input(splits(), 'Other investment (describe)').setValue('Unit trusts')
    await splits().get('form').trigger('submit')
    await flushPromises()
    expect(fake.post.mock.calls[0]?.[1]).toMatchObject({ splitType: 'Investments', singlePremium: 0.3333, raSingle: 0.3333, other: 0.3334, otherText: 'Unit trusts', lifeCover: null })
  })

  it('E09_R05_ProductSplit_TheProviderList_LeavesOutProvidersWithASplitOfTheChosenType', async () => {
    api(filled())
    const wrapper = await open()
    const splits = () => section(wrapper, 'Product split')

    await button(splits(), 'Add product split')?.trigger('click')
    await flushPromises()
    expect(input(splits(), 'Product provider').findAll('option').map((item) => item.text())).toEqual(['Choose a product provider', 'Hollard'])
    await input(splits(), 'Split').setValue('Investments')
    expect(input(splits(), 'Product provider').findAll('option').map((item) => item.text())).toEqual(['Choose a product provider', 'Sanlam', 'Hollard'])
  })

  it('E09_R05_ProductSplit_IsEditedWithItsVersion_AndRemoved', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()
    const splits = () => section(wrapper, 'Product split')

    await splits().find('button[aria-label="Edit Recurring premium split for Sanlam"]').trigger('click')
    expect((input(splits(), 'Life cover').element as HTMLInputElement).value).toBe('60.00')
    await input(splits(), 'Life cover').setValue('50')
    await input(splits(), 'Disability cover').setValue('')
    await input(splits(), 'Funeral').setValue('50')
    await splits().get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).toHaveBeenCalledWith(`${BASE}/product-splits/${SPLIT_A}`, expect.objectContaining({ lifeCover: 0.5, disabilityCover: null, funeral: 0.5, version: 5 }))
    expect(fake.put.mock.calls[0]?.[1]).not.toHaveProperty('splitType')

    await splits().find('button[aria-label="Remove Recurring premium split for Sanlam"]').trigger('click')
    expect(wrapper.get('dialog').text()).toContain('Remove this product split?')
    await button(wrapper.get('dialog'), 'Remove')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`${BASE}/product-splits/${SPLIT_A}`)
    expect(splits().text()).toContain('No product split has been recorded for this broker.')
  })

  it('BA_2026_11_02_AdditionalDetails_ConsentWithdrawn_SaysSo_AndHidesEveryCaptureControl', async () => {
    api({ ...filled(), demographics: brokerDemographics({ consent: 'Withdrawn' }) })
    const wrapper = await open()

    expect(wrapper.get('[role="note"]').text()).toContain('The broker has withdrawn consent, so relationship information cannot be captured.')
    for (const label of ['Save personal information', 'Add child', 'Add personal assistant', 'Save career, market and services', 'Add product split', 'Edit']) {
      expect(button(wrapper, label), label).toBeUndefined()
    }
  })

  it('BA_2026_11_02_AdditionalDetails_NoConsentRecord_SaysSo_AndStillCaptures', async () => {
    api({ ...filled(), demographics: brokerDemographics({ consent: 'NotRecorded' }) })
    const wrapper = await open()

    expect(wrapper.get('[role="note"]').text()).toContain('No consent is recorded for this broker.')
    expect(button(wrapper, 'Save career, market and services')).toBeDefined()
    expect(button(wrapper, 'Add product split')).toBeDefined()
  })

  it('BA_2026_11_02_AdditionalDetails_ConsentGiven_ShowsNoConsentNote', async () => {
    api(filled())
    const wrapper = await open()

    expect(wrapper.find('[role="note"]').exists()).toBe(false)
  })

  it('IFALink_w8c_AdditionalDetails_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    api(filled())
    const wrapper = await open()
    const personal = section(wrapper, 'Personal Information and spouse or partner')
    const profile = section(wrapper, 'Career, market and services')
    expect(hasUnsavedChanges()).toBe(false)

    await input(personal, 'Preferred language').setValue('isiZulu')
    expect(hasUnsavedChanges()).toBe(true)
    await personal.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await input(profile, 'Farming').setValue(true)
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_w8c_AdditionalDetails_WithoutTheRightToCapture_NeverReportsUnsavedChanges', async () => {
    api(filled())
    await open(['content.view'])

    expect(hasUnsavedChanges()).toBe(false)
  })
})
