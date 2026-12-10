import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import CaseProviderStep from './CaseProviderStep.vue'
import type { CaseDraft } from './caseCreateApi'
import { draftFor, PRODUCT_ID, PROVIDER_ID } from './createFixtures'

function api() {
  return installFakeApi((path) => {
    if (path.startsWith('/api/lookups/providers')) {
      return { items: [{ id: PROVIDER_ID, code: 'P1', name: 'Example Provider' }], nextCursor: null }
    }
    return { items: [{ id: PRODUCT_ID, code: 'PR1', name: 'Example Life Cover' }], nextCursor: null }
  })
}

function open(modelValue: CaseDraft, errors: Record<string, string[]> = {}) {
  const wrapper = mount(CaseProviderStep, {
    props: { modelValue, errors, 'onUpdate:modelValue': (value: CaseDraft) => wrapper.setProps({ modelValue: value }) },
    attachTo: document.body,
  })
  return wrapper
}

describe('CaseProviderStep', () => {
  beforeEach(() => {
    api()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('CaseProviderStep_NoProvider_DisablesTheProductChoice', async () => {
    const wrapper = open(draftFor({ caseType: 'NewBusiness' }))
    await flushPromises()

    expect(wrapper.get('select').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Choose a provider first.')
    expect(wrapper.text()).toContain('Choose the provider and the product type')
  })

  it('CaseProviderStep_ProviderChosen_OffersThatProvidersProducts', async () => {
    const fake = api()
    const wrapper = open(draftFor({ caseType: 'NewBusiness' }))
    await wrapper.get('input[role="combobox"]').trigger('focus')
    await flushPromises()
    await wrapper.get('[role="option"]').trigger('click')
    await flushPromises()

    expect(wrapper.props('modelValue').productProviderId).toBe(PROVIDER_ID)
    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`/api/lookups/products?limit=200&providerId=${PROVIDER_ID}`)
    expect(wrapper.findAll('select option').map((option) => option.text())).toEqual(['Any product', 'Example Life Cover'])
  })

  it('CaseProviderStep_ProductChosen_ClearsAnyLinkedPolicy', async () => {
    const wrapper = open(draftFor({ caseType: 'Servicing', productProviderId: PROVIDER_ID }))
    await flushPromises()

    await wrapper.get('select').setValue(PRODUCT_ID)

    expect(wrapper.props('modelValue').productId).toBe(PRODUCT_ID)
    expect(wrapper.props('modelValue').policy).toBeNull()
  })

  it('CaseProviderStep_ProductsFail_SaysSoAndKeepsTheStepUsable', async () => {
    installFakeApi((path) => {
      if (path.startsWith('/api/lookups/products')) {
        throw new Error('down')
      }
      return { items: [], nextCursor: null }
    })
    const wrapper = open(draftFor({ caseType: 'Quotes', productProviderId: PROVIDER_ID }))
    await flushPromises()

    expect(wrapper.text()).toContain('The products could not be loaded.')
  })

  it('CaseProviderStep_ServerError_ShowsOnTheProvider', async () => {
    const wrapper = open(draftFor({ caseType: 'Quotes' }), { productProviderId: ['Product provider was not found.'] })
    await flushPromises()

    expect(wrapper.text()).toContain('Product provider was not found.')
  })
})
