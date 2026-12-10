import { describe, expect, it } from 'vitest'
import { bodyOf, draftOf, emptyDraft, isShown } from './form'
import { findKind } from './kinds'
import { BROKERAGE, REGION, VALUE } from './fixtures'
import type { KindConfig } from './types'

function kindOf(id: string): KindConfig {
  const kind = findKind(id)
  if (kind === undefined) {
    throw new Error(`No kind ${id}`)
  }
  return kind
}

describe('master data form', () => {
  it('BodyOf_BrokerWithoutStaff_SendsBothStaffFieldsAsNull', () => {
    const kind = kindOf('brokers')

    const body = bodyOf(kind, emptyDraft(kind), 2)

    expect(body['brokerConsultantStaffId']).toBeNull()
    expect(body['marketingAssistantStaffId']).toBeNull()
    expect(Object.keys(body)).toContain('brokerConsultantStaffId')
  })

  it('EmptyDraft_AnyKind_HoldsEmptyTextForEveryField', () => {
    const draft = emptyDraft(kindOf('regions'))

    expect(draft).toEqual({ name: '', legacyReference: '' })
  })

  it('E02_R20_EmptyDraft_Branch_HoldsTheIfanetBranchFields', () => {
    const draft = emptyDraft(kindOf('branches'))

    expect(Object.keys(draft)).toHaveLength(21)
    expect(Object.values(draft).every((value) => value === '')).toBe(true)
    expect(Object.keys(draft)).toEqual(expect.arrayContaining(['abbreviation', 'licenceHolderName', 'vatNumber', 'telAreaCode', 'faxAreaCode', 'crmId']))
  })

  it('E09_AC13_BodyOf_Brokerage_SendsTheParentButNeverTheOriginalBranch', () => {
    const kind = kindOf('brokerages')
    const draft = { ...emptyDraft(kind), name: 'Child', branchId: 'b2', parentBrokerageId: 'p1', originalBranchId: 'b1', principalName: ' Pat ' }

    const body = bodyOf(kind, draft, 4)

    expect(body['parentBrokerageId']).toBe('p1')
    expect(body['principalName']).toBe('Pat')
    expect(Object.keys(body)).not.toContain('originalBranchId')
    expect(kind.fields.find((field) => field.key === 'originalBranchId')?.readonly).toBe(true)
  })

  it('E02_R21_BodyOf_GroupScheme_SendsTheElevenFields_WithTheAmountAsANumber', () => {
    const kind = kindOf('group-schemes')
    const draft = { ...emptyDraft(kind), name: 'Staff scheme', schemeNumber: 'GS-1', amount: '1250.50', dateAccepted: '2026-09-15' }

    const body = bodyOf(kind, draft)

    expect(body['amount']).toBe(1250.5)
    expect(body['dateAccepted']).toBe('2026-09-15')
    expect(body['brokerId']).toBeNull()
    for (const key of ['schemeNumber', 'dateSubmitted', 'dateAccepted', 'dateOfCommencement', 'brokerId', 'branchId', 'brokerConsultantStaffId', 'marketingAssistantStaffId', 'brokerCode', 'amount', 'productProviderId']) {
      expect(Object.keys(body)).toContain(key)
    }
  })

  it('DraftOf_Record_TurnsNullsIntoEmptyTextAndNumbersIntoText', () => {
    expect(draftOf(kindOf('regions'), REGION)).toEqual({ name: 'Example Region', legacyReference: '' })
    expect(draftOf(kindOf('reference-values'), VALUE)).toEqual({ name: 'Normal', sortOrder: '2' })
  })

  it('E02_AC09_BodyOf_Create_TrimsTextSendsNullForEmptyAndNeverSendsACode', () => {
    const body = bodyOf(kindOf('regions'), { name: '  Example Region ', legacyReference: '   ' })

    expect(body).toEqual({ name: 'Example Region', legacyReference: null })
    expect('code' in body).toBe(false)
    expect('version' in body).toBe(false)
  })

  it('BodyOf_Update_CarriesTheVersionReadWithTheRecord', () => {
    const kind = kindOf('regions')

    expect(bodyOf(kind, draftOf(kind, REGION), 3)).toEqual({ name: 'Example Region', legacyReference: null, version: 3 })
  })

  it('BodyOf_NumberField_SendsANumberOrNull', () => {
    const kind = kindOf('reference-values')

    expect(bodyOf(kind, { name: 'High', sortOrder: '5' })).toEqual({ name: 'High', sortOrder: 5 })
    expect(bodyOf(kind, { name: 'High', sortOrder: '' })).toEqual({ name: 'High', sortOrder: null })
  })

  it('IsShown_FieldDependsOnAnother_ShowsOnlyForThatValueAndIsSentAsNullOtherwise', () => {
    const kind = kindOf('brokerages')
    const other = kind.fields.find((field) => field.key === 'businessEntityOther')
    if (other === undefined) {
      throw new Error('missing field')
    }
    const draft = draftOf(kind, BROKERAGE)

    expect(isShown(other, draft)).toBe(true)
    expect(bodyOf(kind, draft)['businessEntityOther']).toBe('Trust')

    const changed = { ...draft, businessEntityType: 'Partnership' }
    expect(isShown(other, changed)).toBe(false)
    expect(bodyOf(kind, changed)['businessEntityOther']).toBeNull()
  })

  it('BodyOf_CheckboxAndDateFields_KeepTheirTypes', () => {
    const kind: KindConfig = {
      ...kindOf('regions'),
      fields: [
        { key: 'flag', label: 'Flag', type: 'checkbox' },
        { key: 'since', label: 'Since', type: 'date' },
      ],
    }

    expect(emptyDraft(kind)).toEqual({ flag: false, since: '' })
    expect(bodyOf(kind, { flag: true, since: '2026-10-27' })).toEqual({ flag: true, since: '2026-10-27' })
    expect(bodyOf(kind, { flag: false, since: '' })).toEqual({ flag: false, since: null })
  })
})
