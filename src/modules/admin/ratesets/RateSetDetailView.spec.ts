import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, openAt, unmountAll } from '../config/fixtures'
import RateSetDetailView from './RateSetDetailView.vue'
import type { RateSetVersion } from './rateSets'

const DRAFT_ID = '00000000-0000-4000-8000-000000001003'
const PUBLISHED_ID = '00000000-0000-4000-8000-000000001002'
const PERMISSIONS = ['commission.reference.manage']

const DRAFT: RateSetVersion = { id: DRAFT_ID, versionNo: 3, status: 'Draft', effectiveFrom: null, createdByUserId: null, createdByName: null, publishedByUserId: null, publishedByName: null, publishedAt: null, createdAt: '2026-06-01T08:00:00Z', version: 7 }
const PUBLISHED: RateSetVersion = { ...DRAFT, id: PUBLISHED_ID, versionNo: 2, status: 'Published', effectiveFrom: '2026-07-01', publishedAt: '2026-06-20T08:00:00Z', version: 2 }

const PRODUCT_TYPE = { id: '00000000-0000-4000-8000-000000002001', rateSetVersionId: DRAFT_ID, code: 'LC', name: 'Life cover', isActive: true, version: 4 }

const ASSIGNMENT = {
  id: '00000000-0000-4000-8000-000000003001',
  rateSetVersionId: DRAFT_ID,
  productTypeId: PRODUCT_TYPE.id,
  outputCode: 'AD',
  formulaType: 'PremiumFactorRate',
  parameters: { factor: 11.43, rate: 0.0325 },
  textParameters: { term: 'Z', capOutput: 'AA' },
  isActive: true,
  version: 6,
}

const LOOKUP = [
  { id: '00000000-0000-4000-8000-000000004001', outputCode: 'AG', providerAbbreviation: 'HOL', productTypeCode: null, subtype: null, rate: 33, amount: null, effectiveFrom: '2002-07-01', effectiveTo: null, bandBasis: null, bandFrom: null, bandTo: null, label: 'Hollard Life', isUnmatchedHistory: false, isActive: true, version: 1 },
  { id: '00000000-0000-4000-8000-000000004002', outputCode: 'AD', providerAbbreviation: null, productTypeCode: 'Sanlam', subtype: 'Standard', rate: 0.0325, amount: null, effectiveFrom: null, effectiveTo: null, bandBasis: null, bandFrom: null, bandTo: null, label: null, isUnmatchedHistory: false, isActive: true, version: 1 },
]

/** The tables of a version as the API serves them: each by its route segment. */
function tables(path: string): unknown {
  const items = path.includes('/tables/formula-assignment') ? [ASSIGNMENT] : path.includes('/tables/rate-lookup-entry') ? LOOKUP : path.includes('/tables/product-type') ? [PRODUCT_TYPE] : []
  return { items, nextCursor: null }
}

function field(wrapper: { findAll: (selector: string) => { text: () => string; find: (selector: string) => { element: Element } }[] }, label: string): HTMLInputElement | HTMLSelectElement {
  const found = wrapper.findAll('.form-field, label').find((item) => item.text().startsWith(label))
  const control = found?.find('input, select').element
  if (!(control instanceof HTMLInputElement) && !(control instanceof HTMLSelectElement)) {
    throw new Error(`No field ${label}`)
  }
  return control
}

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === label)
}

describe('RateSetDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('RateSetDetail_PublishedVersion_IsReadOnly_AndListsItsFormulaAssignmentsInWords', async () => {
    installFakeApi((path) => (path.includes('/tables/') ? tables(path) : PUBLISHED))

    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${PUBLISHED_ID}`, PERMISSIONS)

    expect(wrapper.text()).toContain('This version is published and read-only.')
    expect(wrapper.text()).toContain('01 Jul 2026')
    expect(wrapper.text()).toContain('LC (Life cover)')
    expect(wrapper.text()).toContain('Premium × factor × rate')
    expect(wrapper.text()).toContain('Factor 11.43 · Rate (%) 3.25 · Term: Z, effective policy term · Cap: The lower of the result and AA')
    expect(wrapper.text()).toContain('Complete')
    expect(buttonNamed(wrapper, 'Publish')).toBeUndefined()
    expect(buttonNamed(wrapper, 'Add formula assignment')).toBeUndefined()
    expect(buttonNamed(wrapper, 'Edit LC (Life cover), AD')).toBeUndefined()
  })

  it('Frame60f_TheVersion_HasAChangeHistoryOfItsOwnChanges', async () => {
    const fake = installFakeApi((path) => {
      if (path.startsWith(`/api/commissions/rate-sets/${PUBLISHED_ID}/history`)) {
        return {
          items: [
            {
              id: 'e1',
              occurredAt: '2026-06-02T09:00:00Z',
              actorUserId: '00000000-0000-4000-8000-0000000000ac',
              actorName: 'Lindiwe Dube',
              isCrossTenant: false,
              entityType: 'BcCommissionRate',
              entityId: '00000000-0000-4000-8000-000000005001',
              action: 'Update',
              beforeValues: '{"rate":0.30}',
              afterValues: '{"rate":0.32}',
              reason: null,
            },
          ],
          nextCursor: null,
        }
      }
      return path.includes('/tables/') ? tables(path) : PUBLISHED
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${PUBLISHED_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.some(([path]) => path.startsWith(`/api/commissions/rate-sets/${PUBLISHED_ID}/history?limit=`))).toBe(true)
    expect(fake.get.mock.calls.some(([path]) => path.startsWith('/api/commissions/rate-sets/history'))).toBe(false)
    const table = wrapper.get('[aria-label="Change history of rate set version 2"]')
    expect(table.text()).toContain('Lindiwe Dube')
    expect(table.text()).toContain('BC commission rate')
  })

  it('IFALink_kc12_APublishedVersion_NamesWhoCreatedAndPublishedIt_AndLinksToTheComparison', async () => {
    installFakeApi((path) => (path.includes('/tables/') ? tables(path) : { ...PUBLISHED, createdByUserId: '00000000-0000-4000-8000-0000000000ac', createdByName: 'Lindiwe Dube', publishedByUserId: '00000000-0000-4000-8000-0000000000ab', publishedByName: 'Thandi Mokoena' }))

    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${PUBLISHED_ID}`, PERMISSIONS)

    const facts = wrapper.get('.facts').text()
    expect(facts).toContain('by Lindiwe Dube')
    expect(facts).toContain('by Thandi Mokoena')
    const compare = wrapper.findAll('a').find((link) => link.text() === 'Compare with current version')
    expect(compare?.attributes('href')).toBe(`/admin/rate-sets/${PUBLISHED_ID}/compare`)
  })

  it('RateSetDetail_TheTabs_AreTheTablesOfADR0055', async () => {
    installFakeApi((path) => (path.includes('/tables/') ? tables(path) : DRAFT))

    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Formula assignments', 'Rate lookup', 'Product types', 'Entry types', 'BC commission rate'])
  })

  it('RateSetDetail_FormulaAssignmentEdit_ShowsItsTypesParameters_AndSendsRatesAsFractionsWithTheVersionRead', async () => {
    const fake = installFakeApi((path, body) => {
      if (path.includes('/tables/formula-assignment/') && body !== undefined) {
        return { ...ASSIGNMENT, version: 7 }
      }
      return path.includes('/tables/') ? tables(path) : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit LC (Life cover), AD')?.trigger('click')

    // The six formula types are offered for AD; the assignment's own is chosen, with its parameters as percentages.
    expect(wrapper.findAll('input[type="radio"]')).toHaveLength(6)
    expect(wrapper.find<HTMLInputElement>('input[type="radio"]:checked').element.value).toBe('PremiumFactorRate')
    expect(wrapper.text()).toContain('Parameters: premium × factor × rate')
    expect(field(wrapper, 'Rate (%)').value).toBe('3.25')
    expect(field(wrapper, 'Product type').disabled).toBe(true)
    expect(hasUnsavedChanges()).toBe(false)

    const multiplier = field(wrapper, 'Multiplier (%)')
    multiplier.value = '50'
    multiplier.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(true)
    await buttonNamed(wrapper, 'Save assignment')?.trigger('click')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledTimes(1)
    expect(fake.put.mock.calls[0]?.[1]).toEqual({
      productTypeId: PRODUCT_TYPE.id,
      outputCode: 'AD',
      formulaType: 'PremiumFactorRate',
      parameters: { factor: 11.43, rate: 0.0325, multiplier: 0.5 },
      textParameters: { term: 'Z', capOutput: 'AA' },
      version: 6,
    })
    expect(wrapper.text()).toContain('The formula assignment was saved.')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('RateSetDetail_AnAssignmentMovedWithAParameterOfNoValue_IsShownIncomplete_AndTheFormSaysWhatSavingDoes', async () => {
    const moved = { ...ASSIGNMENT, unsetParameters: ['multiplier'] }
    const fake = installFakeApi((path, body) => {
      if (path.includes('/tables/formula-assignment/') && body !== undefined) {
        return { ...ASSIGNMENT, version: 7, unsetParameters: [] }
      }
      if (path.includes('/tables/formula-assignment')) {
        return { items: [moved], nextCursor: null }
      }
      return path.includes('/tables/') ? tables(path) : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    // The list says the assignment is incomplete and names the parameter that has no value.
    expect(wrapper.text()).toContain('No value: multiplier')
    expect(wrapper.text()).toContain('Incomplete')

    await buttonNamed(wrapper, 'Edit LC (Life cover), AD')?.trigger('click')
    const note = wrapper.find('[aria-label="Parameters with no value"]')
    expect(note.text()).toContain('had no value for: multiplier')
    expect(note.text()).toContain('Saving without one removes it')
    expect(field(wrapper, 'Multiplier (%)').value).toBe('')

    const multiplier = field(wrapper, 'Multiplier (%)')
    multiplier.value = '50'
    multiplier.dispatchEvent(new Event('input'))
    await flushPromises()
    await buttonNamed(wrapper, 'Save assignment')?.trigger('click')
    await flushPromises()

    expect(fake.put.mock.calls[0]?.[1]).toMatchObject({ parameters: { factor: 11.43, rate: 0.0325, multiplier: 0.5 }, version: 6 })
  })

  it('RateSetDetail_AFormulaAssignmentWithIncompleteParameters_IsNotSent_AndAnotherTypeStartsWithItsOwn', async () => {
    const fake = installFakeApi((path) => (path.includes('/tables/') ? tables(path) : DRAFT))
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit LC (Life cover), AD')?.trigger('click')
    await wrapper.get('input[type="radio"][value="TermThreshold"]').setValue(true)
    expect(wrapper.text()).toContain('Parameters: term-based with threshold')
    await buttonNamed(wrapper, 'Save assignment')?.trigger('click')
    await flushPromises()

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Term threshold (years) is required.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-termThreshold"]').text()).toBe('Term threshold (years) is required.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('RateSetDetail_TheApiRefusesAnAssignment_ShowsItsMessage', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { parameters: ['Formula type PremiumFactorRate does not read parameter spare for AD.'] })
      }
      return path.includes('/tables/') ? tables(path) : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit LC (Life cover), AD')?.trigger('click')
    await buttonNamed(wrapper, 'Save assignment')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Formula type PremiumFactorRate does not read parameter spare for AD.')
    expect(wrapper.get('.error-summary').text()).toContain('Formula type PremiumFactorRate does not read parameter spare for AD.')
  })

  it('RateSetDetail_TheRateLookup_ShowsRatesAsPercentages_AndIsFilteredByOutputProviderAndProductType', async () => {
    installFakeApi((path) => (path.includes('/tables/') ? tables(path) : DRAFT))
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}?table=rate-lookup-entry`, PERMISSIONS)

    expect(wrapper.text()).toContain('Hollard Life')
    expect(wrapper.text()).toContain('3.25')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)

    const output = field(wrapper, 'Output')
    output.value = 'AD'
    output.dispatchEvent(new Event('change'))
    await flushPromises()

    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.text()).toContain('Standard')
    expect(wrapper.text()).not.toContain('Hollard Life')
  })

  it('RateSetDetail_LoadFails_ShowsTheErrorWithTheReferenceAndRetries', async () => {
    const fake = installFakeApi(() => {
      throw problem(500, '', 'Something failed.')
    })

    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('Reference: corr-0001')
    const calls = fake.get.mock.calls.length
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.length).toBeGreaterThan(calls)
  })

  it('RateSetDetail_DraftEdit_SendsTheVersionReadAndGuardsUnsavedChanges', async () => {
    const fake = installFakeApi((path, body) => {
      if (path.includes('/tables/product-type/') && body !== undefined) {
        return { ...PRODUCT_TYPE, version: 5 }
      }
      return path.includes('/tables/') ? tables(path) : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}?table=product-type`, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit LC')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await wrapper.get('input[type="text"]:not([disabled])').setValue('Life cover plus')
    expect(hasUnsavedChanges()).toBe(true)
    await buttonNamed(wrapper, 'Save changes')?.trigger('click')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledTimes(1)
    expect(fake.put.mock.calls[0]?.[1]).toEqual({ code: 'LC', name: 'Life cover plus', version: 4 })
    expect(wrapper.text()).toContain('The product type was saved.')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('RateSetDetail_ApiRefusesAField_ShowsItAgainstTheField', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { name: ['Name must be at most 150 characters.'] })
      }
      return path.includes('/tables/') ? tables(path) : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}?table=product-type`, PERMISSIONS)

    await buttonNamed(wrapper, 'Edit LC')?.trigger('click')
    await buttonNamed(wrapper, 'Save changes')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Name must be at most 150 characters.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-name"]').text()).toBe('Name must be at most 150 characters.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('RateSetDetail_PublishRefusedByTheApi_ShowsTheRefusalInTheDialog', async () => {
    const fake = installFakeApi((path, body) => {
      if (path.endsWith('/publish')) {
        expect(body).toEqual({ effectiveFrom: '2026-12-01', version: 7 })
        throw problem(409, 'rateset.not-draft', 'Reference tables are changed only within a draft rate set version.')
      }
      return path.includes('/tables/') ? { items: [], nextCursor: null } : DRAFT
    })
    const { wrapper } = await openAt(RateSetDetailView, `/admin/rate-sets/${DRAFT_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Publish')?.trigger('click')
    expect(document.querySelector('dialog')?.textContent).toContain('cannot be edited')
    expect(dialogButton('Publish version')?.disabled).toBe(true)
    const date = document.querySelector<HTMLInputElement>('dialog input[type="date"]')
    if (date === null) {
      throw new Error('No date field')
    }
    date.value = '2026-12-01'
    date.dispatchEvent(new Event('input'))
    await flushPromises()
    dialogButton('Publish version')?.click()
    await flushPromises()

    expect(fake.post).toHaveBeenCalledTimes(1)
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('Reference tables are changed only within a draft')
  })
})
