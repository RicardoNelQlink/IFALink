import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { useBrandingStore } from '../../../stores/branding'
import BrandingView from './BrandingView.vue'
import { buttonNamed, giveDialogReason, HISTORY_ENTRY, openAt, unmountAll } from './fixtures'

const BRANDING = { productName: 'Example Link', primaryColour: '#1f3864', accentColour: '#2f5aa8', hasLogo: false, hasFavicon: false, version: 7 }

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const input = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${input?.attributes('for') ?? 'missing'}`)
}

describe('BrandingView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('Branding_Loaded_ShowsValuesPreviewAndTheLogoGap', async () => {
    installFakeApi(() => BRANDING)

    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    expect((field(wrapper, /Product name/).element as HTMLInputElement).value).toBe('Example Link')
    expect(wrapper.text()).toContain('No logo is set.')
    expect(wrapper.text()).toContain('No favicon is set.')
    expect(wrapper.get('.preview__banner').text()).toContain('Example Link')
    expect(wrapper.text()).toContain('Passes: Banner text on the primary colour')
  })

  it('Branding_Preview_ShowsTheBannerInLightModeWithTheTenantColoursAndInDarkModeWithItsPalette', async () => {
    installFakeApi(() => BRANDING)
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await field(wrapper, /Product name/).setValue('IFAnet Unified Admin')
    await field(wrapper, /Primary colour/).setValue('#000099')

    const previews = wrapper.findAll('.preview')
    expect(previews.map((item) => item.attributes('data-theme-scope'))).toEqual(['light', 'dark'])
    expect(previews[0]?.attributes('style')).toContain('--preview-nav: #000099')
    expect(previews[1]?.attributes('style')).toBeUndefined()
    expect(previews.every((item) => item.text().includes('IFAnet Unified Admin'))).toBe(true)
    expect(previews[0]?.get('.preview__mark').text()).toBe('IF')
    expect(wrapper.text()).toContain('The colours apply to the light mode. The dark mode keeps its own palette')
  })

  it('Branding_DiscardChanges_ReturnsTheFieldsToTheSavedBranding', async () => {
    installFakeApi(() => BRANDING)
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])
    expect(buttonNamed(wrapper, 'Discard changes')?.attributes('disabled')).toBeDefined()

    await field(wrapper, /Product name/).setValue('Something else')
    await buttonNamed(wrapper, 'Discard changes')?.trigger('click')

    expect((field(wrapper, /Product name/).element as HTMLInputElement).value).toBe('Example Link')
    expect(buttonNamed(wrapper, 'Discard changes')?.attributes('disabled')).toBeDefined()
  })

  it('Branding_LowContrastAccent_WarnsButStillAllowsSaving', async () => {
    installFakeApi(() => BRANDING)
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await field(wrapper, /Accent colour/).setValue('#ffff99')

    expect(wrapper.text()).toContain('Low contrast: Accent colour on bg-surface')
    expect(wrapper.get('[role="status"]').text()).toContain('below the WCAG 2.1 AA ratio')
    expect(buttonNamed(wrapper, 'Save branding')?.attributes('disabled')).toBeUndefined()
  })

  it('Branding_ColourNotHex_ShowsAMessageAndBlocksSaving', async () => {
    installFakeApi(() => BRANDING)
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await field(wrapper, /Primary colour/).setValue('navy')

    expect(wrapper.text()).toContain('Enter the colour as #rrggbb')
    expect(buttonNamed(wrapper, 'Save branding')?.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain('Banner text on the primary colour')
  })

  it('Branding_Saved_SendsTheVersionAndAppliesTheBrandingToTheSession', async () => {
    const api = installFakeApi((_path, body) => (body === undefined ? BRANDING : { ...BRANDING, ...(body as object), version: 8 }))
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await field(wrapper, /Product name/).setValue('New Name')
    await field(wrapper, /Accent colour/).setValue('#244A8F')
    await field(wrapper, /^Reason for the change/).setValue('  Rebrand approved by the board  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith('/api/admin/branding', { version: 7, productName: 'New Name', primaryColour: '#1f3864', accentColour: '#244a8f', reason: 'Rebrand approved by the board' })
    expect((field(wrapper, /^Reason for the change/).element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.text()).toContain('The branding was saved')
    expect(useBrandingStore().productLabel).toBe('New Name')
  })

  it('Branding_ApiFieldErrors_AreShownBesideTheFields', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return BRANDING
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { productName: ['Product name is required.'] })
    })
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Product name is required.')
    // The summary lists the problem and links to its field.
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a').text()).toBe('Product name is required.')
    expect(summary.get('a').attributes('href')).toBe('#field-productName')
    expect(wrapper.find('#field-productName').exists()).toBe(true)
  })

  it('Branding_StaleVersion_OffersToReload', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return BRANDING
      }
      throw problem(409, 'concurrency.stale', 'The branding was changed since it was read. Reload and try again.')
    })
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('was changed by someone else')
    expect(buttonNamed(wrapper, 'Reload latest details')).toBeDefined()
  })

  it('Branding_LogoChosen_IsUploadedAndTheRecordUpdated', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test/1')
    URL.revokeObjectURL = vi.fn()
    const fake = installFakeApi((path) => (path.startsWith('/api/branding/') ? new Blob(['x']) : path === '/api/admin/branding/logo' ? { ...BRANDING, hasLogo: true, version: 8 } : BRANDING))
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])
    const input = wrapper.get('#branding-logo')
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })

    await input.trigger('change')
    await flushPromises()
    expect(fake.postForm).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('logo.png replaces the current logo for everyone in the tenant.')
    await giveDialogReason('  New corporate identity  ')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Upload logo' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(fake.postForm).toHaveBeenCalledTimes(1)
    expect(fake.postForm.mock.calls[0]?.[0]).toBe('/api/admin/branding/logo')
    const form = fake.postForm.mock.calls[0]?.[1]
    expect(form?.get('file')).toBe(file)
    expect(form?.get('reason')).toBe('New corporate identity')
    expect(document.querySelector('dialog')).toBeNull()
    expect(wrapper.text()).toContain('The logo was uploaded.')
    expect(wrapper.text()).toContain('A logo is set')
  })

  it('Branding_LogoRefusedByTheApi_ShowsItsMessageInsideTheDialog', async () => {
    installFakeApi((path) => {
      if (path === '/api/admin/branding/logo') {
        throw problem(400, 'branding.image-refused', 'The file is not accepted.', { file: ['The image is not a PNG or SVG.'] })
      }
      return BRANDING
    })
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])
    const input = wrapper.get('#branding-logo')
    Object.defineProperty(input.element, 'files', { value: [new File([new Uint8Array([1])], 'logo.png', { type: 'image/png' })], configurable: true })

    await input.trigger('change')
    await flushPromises()
    await giveDialogReason('New logo')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Upload logo' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(document.querySelector('dialog')?.textContent).toContain('The image is not a PNG or SVG.')
  })

  it('IFALink_kd22_Branding_UnsavedChange_IsReportedUntilSavedOrDiscarded', async () => {
    installFakeApi((_path, body) => (body === undefined ? BRANDING : { ...BRANDING, productName: 'Renamed Link', version: 8 }))
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Product name/).setValue('Renamed Link')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /Product name/).setValue(BRANDING.productName)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Product name/).setValue('Renamed Link')
    await buttonNamed(wrapper, 'Discard changes')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Product name/).setValue('Renamed Link')
    await field(wrapper, /^Reason for the change/).setValue('Renamed for the new brand')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('Branding_SaveWithoutAReason_ShowsTheApiFieldError', async () => {
    installFakeApi((_path, body) => {
      if (body === undefined) {
        return BRANDING
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
    })
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(field(wrapper, /^Reason for the change/).attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('Branding_ShowChangeHistory_ListsTheChangesWithTheirReasons', async () => {
    const api = installFakeApi((path) =>
      path.startsWith('/api/admin/branding/history') ? { items: [{ ...HISTORY_ENTRY, entityType: 'TenantBranding', reason: 'Rebrand approved by the board' }], nextCursor: null } : BRANDING,
    )
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/branding/history?limit=50')
    const table = wrapper.get('[role="region"][aria-label="Change history of the branding"]')
    expect(table.text()).toContain('Rebrand approved by the board')
    expect(table.text()).toContain('Nomsa Dlamini')
  })

  it('Branding_WrongTypeOrTooLarge_IsRefusedBeforeAnyUpload', async () => {
    const fake = installFakeApi(() => BRANDING)
    const { wrapper } = await openAt(BrandingView, '/admin/branding', ['config.branding.manage'])
    const input = wrapper.get('#branding-logo')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'logo.gif', { type: 'image/gif' })], configurable: true })

    await input.trigger('change')
    await flushPromises()

    expect(fake.postForm).not.toHaveBeenCalled()
    expect(wrapper.get('#branding-logo-problem').text()).toBe('Choose a PNG or SVG image.')
  })
})
