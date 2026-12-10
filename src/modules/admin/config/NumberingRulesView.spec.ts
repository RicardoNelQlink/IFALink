import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, HISTORY_ENTRY, MEMBERSHIP_ID, MEMBERSHIP_RULE, NUMBERING_RULE, openAt, POLICY_RULE, POLICY_RULE_ID, RULE_ID, unmountAll } from './fixtures'
import NumberingRuleDetailView from './NumberingRuleDetailView.vue'
import NumberingRulesView from './NumberingRulesView.vue'

const PERMISSIONS = ['config.numbering.manage']

function input(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

describe('NumberingRulesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('NumberingList_Loaded_ShowsEachKindWithItsNextNumberAndState', async () => {
    installFakeApi(() => ({ items: [NUMBERING_RULE, { ...MEMBERSHIP_RULE, isLocked: true }, POLICY_RULE] }))

    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Branch')
    expect(rows[0]).toContain('BR0012')
    expect(rows[0]).toContain('Open')
    expect(rows[1]).toContain('Membership Number')
    expect(rows[1]).toContain('MEM')
    expect(rows[1]).toContain('MEM0100')
    expect(rows[1]).toContain('Locked')
    expect(rows[2]).toContain('Policy')
    expect(rows[2]).toContain('6')
    expect(rows[2]).toContain('000123')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/numbering/${RULE_ID}`)
  })

  it('NumberingList_MembershipRule_ShowsItsStartingValueAndWhetherItIsLocked', async () => {
    installFakeApi(() => ({ items: [NUMBERING_RULE, MEMBERSHIP_RULE] }))

    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    const card = wrapper.get('section[aria-labelledby="membership-start-heading"]')
    expect(card.get('h2').text()).toBe('Membership number starting value')
    // Frame 38: the value in its digits; who set it and when are not known for this rule.
    expect(card.get('.start strong').text()).toBe('Starting value 0100')
    expect(card.get('.status-pill').text()).toBe('Open')
    expect(card.get('a').attributes('href')).toBe(`/admin/numbering/${MEMBERSHIP_ID}`)
  })

  it('Frame38_NumberingList_MembershipStartingValue_SaysWhoSetItAndWhen', async () => {
    installFakeApi(() => ({
      items: [{ ...MEMBERSHIP_RULE, startingValue: 400, startingValueSetAt: '2026-10-01T08:00:00Z', startingValueSetByUserId: 'user-1', startingValueSetByName: 'Karen Naidoo' }],
    }))

    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    const card = wrapper.get('section[aria-labelledby="membership-start-heading"]')
    expect(card.get('.start strong').text()).toBe('Starting value 0400, set by Karen Naidoo on 01 Oct 2026, before the first allocation')
    expect(card.text()).toContain('The policy ID is always six digits with no prefix.')
  })

  it('NumberingList_MembershipRuleLocked_OffersNoChange', async () => {
    installFakeApi(() => ({ items: [{ ...MEMBERSHIP_RULE, isLocked: true }] }))

    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    const card = wrapper.get('section[aria-labelledby="membership-start-heading"]')
    expect(card.get('.status-pill').text()).toBe('Locked')
    expect(card.find('a').exists()).toBe(false)
  })

  it('NumberingList_NoRules_ShowsTheEmptyState', async () => {
    installFakeApi(() => ({ items: [] }))

    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    expect(wrapper.text()).toContain('This tenant has no numbering rules yet.')
  })

  it('NumberingList_ShowChangeHistory_NamesTheRuleAndShowsTheReason', async () => {
    const api = installFakeApi((path) =>
      path.startsWith('/api/admin/numbering-rules/history')
        ? { items: [{ ...HISTORY_ENTRY, entityType: 'NumberingRule', entityId: RULE_ID, reason: 'New branch number format' }], nextCursor: null }
        : { items: [NUMBERING_RULE] },
    )
    const { wrapper } = await openAt(NumberingRulesView, '/admin/numbering', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/numbering-rules/history?limit=50')
    const table = wrapper.get('[role="region"][aria-label="Change history of the numbering rules"]')
    expect(table.text()).toContain('New branch number format')
    expect(table.text()).toContain('Branch')
    expect(wrapper.text()).toContain('the numbers issued are not listed in it')
  })
})

describe('NumberingRuleDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('IFALink_kd7_NumberingDetail_UnsavedChange_IsReportedUntilSaved', async () => {
    installFakeApi((_path, body) => (body === undefined ? NUMBERING_RULE : { ...NUMBERING_RULE, prefix: 'BX', version: 4, nextNumber: 'BX0012' }))
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, /Prefix/).setValue('BX')
    expect(hasUnsavedChanges()).toBe(true)
    await input(wrapper, /^Reason for the change/).setValue('New branch number format')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('NumberingDetail_Save_SendsFieldsWithTheVersionAndShowsTheNewNextNumber', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? NUMBERING_RULE : { ...NUMBERING_RULE, prefix: 'BX', version: 4, nextNumber: 'BX0012' }))
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    await input(wrapper, /Prefix/).setValue('BX')
    await input(wrapper, /^Reason for the change/).setValue('  New branch number format  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/numbering-rules/${RULE_ID}`, { version: 3, prefix: 'BX', padding: 4, nextValue: 12, reason: 'New branch number format' })
    expect((input(wrapper, /^Reason for the change/).element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.text()).toContain('The numbering rule was saved.')
    expect(wrapper.text()).toContain('BX0012')
  })

  it('NumberingDetail_ApiRefusesPrefix_ShowsTheFieldError', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return NUMBERING_RULE
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { prefix: ['Prefix must be at most 10 letters, digits or the characters - / _ .'] })
    })
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    await input(wrapper, /Prefix/).setValue('BAD PREFIX')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Prefix must be at most 10 letters')
  })

  it('NumberingDetail_RuleLockedByAnAllocation_ShowsTheApiRefusal', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return NUMBERING_RULE
      }
      throw problem(409, 'numbering.locked', 'Numbers have been issued from this rule, so it can no longer be changed.')
    })
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Numbers have been issued from this rule, so it can no longer be changed.')
  })

  it('NumberingDetail_LockedRule_OffersThePaddingOnly_AndSendsItWithThePrefixAndNextValueAsTheyAre', async () => {
    const locked = { ...NUMBERING_RULE, isLocked: true }
    const api = installFakeApi((_path, body) => (body === undefined ? locked : { ...locked, padding: 6, version: 4, nextNumber: 'BR000012' }))

    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    expect(input(wrapper, /Prefix/).attributes('disabled')).toBeDefined()
    expect(input(wrapper, /Next value/).attributes('disabled')).toBeDefined()
    expect(input(wrapper, /Padding/).attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).toContain('only its padding can be changed')
    await input(wrapper, /Padding/).setValue('6')
    await input(wrapper, /^Reason for the change/).setValue('Six-digit branch codes')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/numbering-rules/${RULE_ID}`, { version: 3, prefix: 'BR', padding: 6, nextValue: 12, reason: 'Six-digit branch codes' })
    expect(wrapper.text()).toContain('BR000012')
  })

  it('NumberingDetail_LockedFixedFormatRule_ShowsItsFormatWithoutASaveButton', async () => {
    installFakeApi(() => ({ ...MEMBERSHIP_RULE, isLocked: true }))

    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${MEMBERSHIP_ID}`, PERMISSIONS)

    expect(buttonNamed(wrapper, 'Save changes')).toBeUndefined()
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.findAll('input').every((item) => item.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.text()).toContain('MEM followed by at least 4 digits (fixed)')
    expect(wrapper.text()).toContain('can no longer be changed')
  })

  it('NumberingDetail_PolicyRule_ShowsTheFixedSixDigitFormat_AndTakesTheNextValueOnly', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? POLICY_RULE : { ...POLICY_RULE, nextValue: 500, version: 6, nextNumber: '000500' }))

    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${POLICY_RULE_ID}`, PERMISSIONS)

    expect(wrapper.text()).toContain('The next number issued will be 000123')
    expect(wrapper.text()).toContain('6 digits, zero-padded, with no prefix (fixed)')
    expect(wrapper.findAll('input')).toHaveLength(1)
    await input(wrapper, /Next value/).setValue('500')
    await input(wrapper, /^Reason for the change/).setValue('Go-live policy ID')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/numbering-rules/${POLICY_RULE_ID}`, { version: 5, prefix: null, padding: 6, nextValue: 500, reason: 'Go-live policy ID' })
    expect(wrapper.text()).toContain('000500')
  })

  it('NumberingDetail_MembershipDecrease_ShowsTheApiMessageOnTheStartingValue', async () => {
    const api = installFakeApi((_path, body) => {
      if (body === undefined) {
        return MEMBERSHIP_RULE
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { startingValue: ['The starting value can never be decreased; it is 100.'] })
    })
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${MEMBERSHIP_ID}`, PERMISSIONS)

    expect(wrapper.findAll('input')).toHaveLength(1)
    await input(wrapper, /Starting value/).setValue('50')
    await input(wrapper, /^Reason for the change/).setValue('Go-live starting value')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/numbering-rules/${MEMBERSHIP_ID}`, { version: 2, startingValue: 50, reason: 'Go-live starting value' })
    expect(wrapper.text()).toContain('can never be decreased; it is 100.')
  })

  it('NumberingDetail_SaveWithoutAReason_ShowsTheApiFieldError', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return NUMBERING_RULE
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
    })
    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(input(wrapper, /^Reason for the change/).attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('NumberingDetail_NotFound_ShowsTheNotFoundMessage', async () => {
    installFakeApi(() => {
      throw problem(404, 'numbering.rule-not-found', 'The numbering rule was not found.')
    })

    const { wrapper } = await openAt(NumberingRuleDetailView, `/admin/numbering/${RULE_ID}`, PERMISSIONS)

    expect(wrapper.text()).toContain('This numbering rule does not exist.')
  })
})
