import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { problem } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import { fakeMasterDataApi, PROVIDER_ID } from './fixtures'
import ProviderCaptureFieldsSection from './ProviderCaptureFieldsSection.vue'

const mounted: VueWrapper[] = []
const FIELD = {
  id: '00000000-0000-4000-8000-0000000009a1',
  productProviderId: PROVIDER_ID,
  sectionCode: 'Sanlam and FMI',
  fieldCode: 'escalation_pct',
  isRequired: true,
  isActive: true,
  version: 7,
}

async function open(canManage = true) {
  seedSession(sampleMe({ permissions: ['config.masterdata.manage'] }))
  const wrapper = mount(ProviderCaptureFieldsSection, { props: { providerId: PROVIDER_ID, canManage }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

describe('ProviderCaptureFieldsSection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E02_R17_CaptureFields_Loaded_ShowsTheSectionFieldAndRequiredFlag', async () => {
    fakeMasterDataApi(() => ({ items: [FIELD] }))

    const wrapper = await open()

    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('Sanlam and FMI')
    expect(row).toContain('Escalation %')
    expect(row).toContain('Required')
  })

  it('E02_R17_CaptureFields_None_ShowsTheEmptyState', async () => {
    fakeMasterDataApi(() => ({ items: [] }))

    const wrapper = await open()

    expect(wrapper.text()).toContain('This provider shows no provider-specific sections.')
  })

  it('E02_R17_CaptureFields_Add_PostsTheSectionFieldAndFlag', async () => {
    const api = fakeMasterDataApi((_path, body) => (body === undefined ? { items: [] } : FIELD))
    const wrapper = await open()

    await wrapper.get('input[type="text"]').setValue('  Sanlam and FMI ')
    await wrapper.get('form[aria-label="Add a capture field"] textarea').setValue(' Escalation asked for by the provider ')
    await wrapper.get('form[aria-label="Add a capture field"]').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/capture-fields`, {
      sectionCode: 'Sanlam and FMI',
      fieldCode: 'escalation_pct',
      isRequired: true,
      reason: 'Escalation asked for by the provider',
    })
    expect(wrapper.text()).toContain('The field was added')
  })

  it('IFALink_kd22_CaptureFields_AddForm_IsUnsavedOnlyAfterAChange_AndCleanOnceSaved', async () => {
    fakeMasterDataApi((_path, body) => (body === undefined ? { items: [] } : FIELD))
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.get('input[type="text"]').setValue('Sanlam and FMI')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('input[type="text"]').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.get('input[type="text"]').setValue('Sanlam and FMI')
    await wrapper.get('form[aria-label="Add a capture field"] textarea').setValue('Escalation asked for by the provider')
    await wrapper.get('form[aria-label="Add a capture field"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_CaptureFields_AUserWhoCannotManage_IsNeverUnsaved', async () => {
    fakeMasterDataApi(() => ({ items: [FIELD] }))
    await open(false)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E02_R17_CaptureFields_MakeOptional_PutsTheFlagWithTheVersion', async () => {
    const api = fakeMasterDataApi(() => ({ items: [FIELD] }))
    const wrapper = await open()

    await button(wrapper, 'Make optional')?.trigger('click')
    expect(api.put).not.toHaveBeenCalled()
    await wrapper.get('dialog textarea').setValue('Escalation is optional now')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Make optional')?.trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/capture-fields/${FIELD.id}`, { isRequired: false, version: 7, reason: 'Escalation is optional now' })
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('K8a_CaptureFields_Deactivate_AsksForTheReasonAndPostsIt', async () => {
    const api = fakeMasterDataApi(() => ({ items: [FIELD] }))
    const wrapper = await open()

    await button(wrapper, 'Deactivate')?.trigger('click')
    const confirm = wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Deactivate')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await wrapper.get('dialog textarea').setValue('Field withdrawn')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/capture-fields/${FIELD.id}/deactivate`, { reason: 'Field withdrawn' })
  })

  it('K8a_CaptureFields_ShowChangeHistory_ReadsTheProviderConfigurationHistory', async () => {
    const api = fakeMasterDataApi((path) =>
      path.startsWith('/api/admin/provider-configuration/history')
        ? { items: [{ id: 'h1', occurredAt: '2026-11-03T08:00:00Z', actorUserId: null, actorName: 'Lerato Mokoena', isCrossTenant: false, entityType: 'ProviderCaptureField', entityId: FIELD.id, action: 'Created', beforeValues: null, afterValues: null, reason: 'Escalation asked for' }], nextCursor: null }
        : { items: [FIELD] },
    )
    const wrapper = await open()

    expect(wrapper.text()).toContain('Provider configuration change history')
    await button(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/provider-configuration/history?limit=50')
    expect(wrapper.text()).toContain('Escalation asked for')
  })

  it('E02_R17_CaptureFields_Duplicate_ShowsTheRefusal', async () => {
    fakeMasterDataApi((_path, body) => {
      if (body !== undefined) {
        throw problem(409, 'provider-capture-field.exists', 'Conflict.')
      }
      return { items: [FIELD] }
    })
    const wrapper = await open()

    await wrapper.get('input[type="text"]').setValue('Sanlam and FMI')
    await wrapper.get('form[aria-label="Add a capture field"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('This provider already has that field in that section.')
  })

  it('E02_R17_CaptureFields_WithoutThePermission_OffersNoChanges', async () => {
    fakeMasterDataApi(() => ({ items: [FIELD] }))

    const wrapper = await open(false)

    expect(wrapper.find('form').exists()).toBe(false)
    expect(button(wrapper, 'Make optional')).toBeUndefined()
  })
})
