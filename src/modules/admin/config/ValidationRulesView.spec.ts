import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, giveDialogReason, HISTORY_ENTRY, openAt, RULE_MANDATORY, RULE_ONE_ID, RULE_RANGE, RULE_TWO_ID, unmountAll } from './fixtures'
import ValidationRuleFormView from './ValidationRuleFormView.vue'
import ValidationRulesView from './ValidationRulesView.vue'
import { describeParameters, emptyParameters, parametersDraftOf, parametersOf } from './validationRules'
import { nextNavigation, preloadRoutes } from '../../../test/router'

const PERMISSIONS = ['config.validation.manage']

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/admin/validation-rules/${RULE_TWO_ID}`))

describe('ValidationRulesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('ValidationRules_Loaded_ShowsEachRuleWithWhatItRequires', async () => {
    installFakeApi(() => ({ items: [RULE_MANDATORY, RULE_RANGE] }))

    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('surname')
    expect(rows[0]).toContain('A value is required')
    expect(rows[1]).toContain('from 2020-01-01 below today')
    expect(rows[1]).toContain('Inactive')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/validation-rules/${RULE_ONE_ID}`)
  })

  it('Frame56_TheScreenAndField_AreNamed_AndALettersAndDigitsPattern_IsDescribed', async () => {
    const format = { ...RULE_MANDATORY, id: '00000000-0000-4000-8000-0000000000f3', fieldCode: 'policyTermYears', ruleType: 'Format', parameters: { pattern: '^[A-Za-z0-9]+$' } }
    const other = { ...format, id: '00000000-0000-4000-8000-0000000000f4', screenCode: 'MEMBERSHIP', fieldCode: 'monthlyPremium', parameters: { pattern: '^[A-Z]{2}$' } }
    installFakeApi(() => ({ items: [format, other] }))

    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    const cells = wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))
    expect(cells[0]?.[0]).toBe('New Business')
    expect(cells[0]?.[1]).toContain('Policy term (years)')
    expect(cells[0]?.[3]).toBe('Letters and digits only')
    expect(cells[1]?.[0]).toBe('Membership')
    expect(cells[1]?.[1]).toContain('Monthly premium')
    // A pattern with no plain description is shown as it is.
    expect(cells[1]?.[3]).toBe('Pattern ^[A-Z]{2}$')
  })

  it('ValidationRules_NoRules_ShowsTheEmptyState', async () => {
    installFakeApi(() => ({ items: [] }))

    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no validation rules yet.')
  })

  it('ValidationRules_LoadFails_ShowsTheErrorAndRetries', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The rules could not be read.')
      }
      return { items: [RULE_MANDATORY] }
    })
    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('The rules could not be read.')
    fail = false
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('ValidationRules_FilterByRuleAndScreen_NarrowsTheListAndAsksTheApiForTheScreen', async () => {
    const api = installFakeApi(() => ({ items: [RULE_MANDATORY, RULE_RANGE] }))
    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    await wrapper.get('#filter-bar-ruleType').setValue('Range')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    await wrapper.get('#filter-bar-ruleType').setValue('')
    await wrapper.get('#filter-bar-status').setValue('Active')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    await wrapper.get('#filter-bar-status').setValue('Inactive')
    await wrapper.get('#rules-screen').setValue('nb-std')
    await flushPromises()

    expect(api.get.mock.calls.some(([path]) => path === '/api/admin/validation-rules?screen=nb-std')).toBe(true)
  })
})

describe('ValidationRulesView change history', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('ValidationRules_ShowChangeHistory_NamesTheRuleEvenWhenTheListDoesNotHoldIt', async () => {
    const api = installFakeApi((path) =>
      path.startsWith('/api/admin/validation-rules/history')
        ? {
            items: [
              { ...HISTORY_ENTRY, id: '00000000-0000-4000-8000-000000000921', entityType: 'ValidationRule', entityId: RULE_ONE_ID, reason: 'Provider requires a surname' },
              {
                ...HISTORY_ENTRY,
                id: '00000000-0000-4000-8000-000000000922',
                entityType: 'ValidationRule',
                entityId: '00000000-0000-4000-8000-000000000929',
                action: 'Created',
                beforeValues: null,
                afterValues: '{"screen_code":"SV-STD","field_code":"reference","rule_type":"Mandatory"}',
                reason: 'Servicing needs a reference',
              },
            ],
            nextCursor: null,
          }
        : { items: [RULE_MANDATORY] },
    )
    const { wrapper } = await openAt(ValidationRulesView, '/admin/validation-rules', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/validation-rules/history?limit=50')
    const rows = wrapper.get('[role="region"][aria-label="Change history of the validation rules"]').findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain(`${RULE_MANDATORY.screenCode} surname: Mandatory`)
    expect(rows[0]).toContain('Provider requires a surname')
    expect(rows[1]).toContain('SV-STD reference: Mandatory')
    expect(rows[1]).toContain('Servicing needs a reference')
  })
})

describe('ValidationRuleFormView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('IFALink_kd7_ValidationRuleForm_NewRule_IsUnsavedOnceAnythingIsEntered_AndCleanOnceAdded', async () => {
    installFakeApi(() => ({ ...RULE_RANGE, id: RULE_TWO_ID }))
    const { wrapper, router } = await openAt(ValidationRuleFormView, '/admin/validation-rules/new', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Screen code/).setValue('NB-STD')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /Field code/).setValue('premium')
    await field(wrapper, /^Rule/).setValue('Range')
    await field(wrapper, /^Message/).setValue('Premium is out of range.')
    await field(wrapper, /Minimum/).setValue('0')
    await field(wrapper, /Maximum/).setValue('99.5')
    await field(wrapper, /^Reason for the change/).setValue('Provider premium limits')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/validation-rules/${RULE_TWO_ID}`)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_ValidationRuleForm_ExistingRule_IsUnsavedOnlyAfterAChange', async () => {
    installFakeApi(() => RULE_MANDATORY)
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_ONE_ID}`, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /^Reason for the change/).setValue('Because')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /^Reason for the change/).setValue('')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('ValidationRuleForm_NewRange_PostsTypedParameters', async () => {
    const api = installFakeApi(() => ({ ...RULE_RANGE, id: RULE_TWO_ID }))
    const { wrapper, router } = await openAt(ValidationRuleFormView, '/admin/validation-rules/new', PERMISSIONS)

    await field(wrapper, /Screen code/).setValue('NB-STD')
    await field(wrapper, /Field code/).setValue('premium')
    await field(wrapper, /^Rule/).setValue('Range')
    await field(wrapper, /^Message/).setValue('Premium is out of range.')
    await field(wrapper, /Minimum/).setValue('0')
    await field(wrapper, /Maximum/).setValue('99.5')
    await wrapper.findAll('input[type="checkbox"]')[2]?.setValue(false)
    await field(wrapper, /^Reason for the change/).setValue('  Provider premium limits  ')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/validation-rules', {
      screenCode: 'NB-STD',
      fieldCode: 'premium',
      ruleType: 'Range',
      severity: 'Blocking',
      message: 'Premium is out of range.',
      requiresConfirmation: false,
      parameters: { valueType: 'Number', min: 0, max: 99.5, maxInclusive: false },
      reason: 'Provider premium limits',
    })
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/validation-rules/${RULE_TWO_ID}`)
  })

  it('ValidationRuleForm_ParameterErrors_ShowAgainstTheirFields', async () => {
    installFakeApi((_path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { 'parameters.pattern': ['Pattern is not a valid regular expression.'], message: ['Message is required.'] })
      }
      return {}
    })
    const { wrapper } = await openAt(ValidationRuleFormView, '/admin/validation-rules/new', PERMISSIONS)

    await field(wrapper, /^Rule/).setValue('Format')
    await field(wrapper, /Format kind/).setValue('pattern')
    await field(wrapper, /^Pattern/).setValue('[')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Pattern is not a valid regular expression.')
    expect(wrapper.text()).toContain('Message is required.')
  })

  it('ValidationRuleForm_Existing_FixesTheIdentityAndPutsTheVersionAndStatus', async () => {
    const api = installFakeApi(() => RULE_RANGE)
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_TWO_ID}`, PERMISSIONS)

    expect((field(wrapper, /Field code/).element as HTMLInputElement).disabled).toBe(true)
    expect((field(wrapper, /^Rule/).element as HTMLSelectElement).disabled).toBe(true)
    expect((field(wrapper, /Minimum/).element as HTMLInputElement).value).toBe('2020-01-01')
    await field(wrapper, /Maximum/).setValue('2030-12-31')
    await field(wrapper, /^Reason for the change/).setValue('Accepted dates run to 2030')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/validation-rules/${RULE_TWO_ID}`, {
      version: 5,
      severity: 'Warning',
      message: 'Date accepted looks wrong.',
      requiresConfirmation: true,
      parameters: { valueType: 'Date', min: '2020-01-01', max: '2030-12-31', maxInclusive: false },
      isActive: false,
      reason: 'Accepted dates run to 2030',
    })
    expect((field(wrapper, /^Reason for the change/).element as HTMLTextAreaElement).value).toBe('')
  })

  it('ValidationRuleForm_SaveWithoutAReason_ShowsTheApiFieldError', async () => {
    installFakeApi((_path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
      }
      return RULE_MANDATORY
    })
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_ONE_ID}`, PERMISSIONS)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(field(wrapper, /^Reason for the change/).attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('ValidationRuleForm_BlockingSeverity_CannotRequireConfirmation', async () => {
    installFakeApi(() => RULE_MANDATORY)
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_ONE_ID}`, PERMISSIONS)

    expect((field(wrapper, /Requires confirmation/).element as HTMLInputElement).disabled).toBe(true)
    expect(wrapper.text()).toContain('A mandatory rule has no parameters')
  })

  it('ValidationRuleForm_Reactivate_PutsIsActiveTrueWithTheCurrentValues', async () => {
    const api = installFakeApi(() => RULE_RANGE)
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_TWO_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Reactivate')?.trigger('click')
    await giveDialogReason('  Provider reinstated the check  ')
    document.querySelectorAll<HTMLButtonElement>('dialog button').forEach((item) => {
      if (item.textContent === 'Reactivate') {
        item.click()
      }
    })
    await flushPromises()

    expect(api.put.mock.calls[0]?.[1]).toMatchObject({ isActive: true, version: 5, reason: 'Provider reinstated the check' })
    expect(wrapper.text()).toContain('The validation rule was reactivated.')
  })

  it('ValidationRuleForm_StaleVersion_OffersAReload', async () => {
    installFakeApi((_path, body) => {
      if (body !== undefined) {
        throw problem(409, 'concurrency.stale', 'Changed.')
      }
      return RULE_MANDATORY
    })
    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_ONE_ID}`, PERMISSIONS)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('changed by someone else')
    expect(buttonNamed(wrapper, 'Reload latest details')).toBeDefined()
  })

  it('ValidationRuleForm_NotFound_ShowsTheError', async () => {
    installFakeApi(() => {
      throw problem(404, 'validation-rule.not-found', 'The validation rule was not found.')
    })

    const { wrapper } = await openAt(ValidationRuleFormView, `/admin/validation-rules/${RULE_ONE_ID}`, PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('This validation rule does not exist.')
  })
})

describe('validation rule parameters', () => {
  it('Parameters_EveryRuleType_RoundTripThroughTheTypedFields', () => {
    const shapes: [string, Record<string, unknown>][] = [
      ['Mandatory', {}],
      ['DataType', { dataType: 'Text', maxLength: 100 }],
      ['DataType', { dataType: 'Money' }],
      ['Format', { pattern: '[A-Z]{2}[0-9]{6}' }],
      ['Format', { namedFormat: 'SaIdNumber' }],
      ['Range', { valueType: 'Number', min: 0, minInclusive: false, max: 100 }],
      ['Range', { valueType: 'Date', min: 'today' }],
      ['CrossField', { operator: 'LessThanOrEqual', otherField: 'dateAccepted', valueType: 'Date' }],
      ['CrossField', { operator: 'RequiredIf', otherField: 'ntuCategory', equals: 'Other' }],
    ]
    for (const [type, parameters] of shapes) {
      expect(parametersOf(type, parametersDraftOf(type, parameters))).toEqual(parameters)
    }
  })

  it('Parameters_UnreadableNumbers_AreSentAsTextSoTheApiNamesTheMember', () => {
    const draft = { ...emptyParameters(), valueType: 'Number', min: 'abc', maxLength: 'x', dataType: 'Text' }

    expect(parametersOf('Range', draft)).toEqual({ valueType: 'Number', min: 'abc' })
    expect(parametersOf('DataType', draft)).toEqual({ dataType: 'Text', maxLength: 'x' })
  })

  it('Describe_Rules_ReadsInPlainWords', () => {
    expect(describeParameters({ ...RULE_MANDATORY, ruleType: 'DataType', parameters: { dataType: 'WholeNumber' } })).toBe('Whole Number')
    expect(describeParameters({ ...RULE_MANDATORY, ruleType: 'Format', parameters: { namedFormat: 'PostalCode' } })).toBe('Postal Code')
    expect(describeParameters({ ...RULE_MANDATORY, ruleType: 'CrossField', parameters: { operator: 'RequiredIf', otherField: 'a', equals: 'b' } })).toBe('Required If a = b')
  })
})
