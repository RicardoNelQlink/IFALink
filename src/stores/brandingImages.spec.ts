import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem } from '../test/api'
import { useBrandingStore } from './branding'
import { applyBrandingImages, clearBrandingImages } from './brandingImages'

const VIEW = { productName: 'Example Link', primaryColour: '#1f3864', accentColour: '#2f5aa8', hasLogo: true, hasFavicon: true, version: 1 }

const revoke = vi.fn()

describe('brandingImages', () => {
  beforeEach(() => {
    revoke.mockClear()
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => `blob:test/${String(blob instanceof Blob ? blob.size : 0)}`)
    URL.revokeObjectURL = revoke
  })
  afterEach(() => {
    clearBrandingImages()
    document.head.querySelectorAll('link[rel~="icon"]').forEach((link) => {
      link.remove()
    })
  })

  it('BrandingImages_LogoAndFaviconSet_AreFetchedWithTheTokenAndApplied', async () => {
    const fake = installFakeApi((path) => new Blob([path === '/api/branding/logo' ? 'logo' : 'fav']))

    await applyBrandingImages(VIEW)

    expect(fake.getBlob).toHaveBeenCalledWith('/api/branding/logo')
    expect(fake.getBlob).toHaveBeenCalledWith('/api/branding/favicon')
    expect(useBrandingStore().logoUrl).toBe('blob:test/4')
    expect(document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]')?.href).toBe('blob:test/3')
  })

  it('BrandingImages_NoneSet_MakesNoRequest', async () => {
    const fake = installFakeApi(() => new Blob([]))

    await applyBrandingImages({ ...VIEW, hasLogo: false, hasFavicon: false })

    expect(fake.getBlob).not.toHaveBeenCalled()
    expect(useBrandingStore().logoUrl).toBeNull()
  })

  it('BrandingImages_FetchFails_LeavesTheDefaultMark', async () => {
    installFakeApi(() => {
      throw problem(404, 'branding.not-found', 'No image is set.')
    })

    await applyBrandingImages(VIEW)

    expect(useBrandingStore().logoUrl).toBeNull()
    expect(document.head.querySelector('link[rel~="icon"]')).toBeNull()
  })

  it('BrandingImages_Cleared_ReleasesTheObjectAddresses', async () => {
    installFakeApi(() => new Blob(['x']))
    await applyBrandingImages(VIEW)

    clearBrandingImages()

    expect(revoke).toHaveBeenCalledTimes(2)
    expect(useBrandingStore().logoUrl).toBeNull()
  })
})
