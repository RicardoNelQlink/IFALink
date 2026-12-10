import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contentFile, fakeTab, holdTab, stubObjectUrls } from '../../test/fileTab'
import { problem } from '../../test/api'
import { isViewable, OBJECT_URL_LIFETIME_MS, openInNewTab } from './openFile'

describe('openInNewTab (ADR-0063)', () => {
  let urls: ReturnType<typeof stubObjectUrls>
  const spies: { mockRestore: () => void }[] = []

  function spy<T extends { mockRestore: () => void }>(created: T): T {
    spies.push(created)
    return created
  }

  beforeEach(() => {
    urls = stubObjectUrls()
  })

  afterEach(() => {
    spies.splice(0).forEach((created) => { created.mockRestore() })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('HoldsTheTabInTheClick_BeforeTheFileIsFetched_AndCutsItOffFromThisWindow', async () => {
    const tab = fakeTab()
    const open = spy(holdTab(tab))
    let resolve: (value: ReturnType<typeof contentFile>) => void = () => undefined
    const load = vi.fn(() => new Promise<ReturnType<typeof contentFile>>((done) => { resolve = done }))

    const opening = openInNewTab(load, 'a.pdf')

    // Synchronously, inside the click: the pop-up blocker sees a user gesture.
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()
    expect(load).toHaveBeenCalledOnce()
    resolve(contentFile('application/pdf'))
    await opening
    expect(tab.location.href).toBe('blob:test/1')
  })

  it('AViewableFile_IsGivenToTheTabAsAnObjectUrl_RevokedOnceTheTabHasLoadedIt', async () => {
    const tab = fakeTab()
    spy(holdTab(tab))

    await openInNewTab(() => Promise.resolve(contentFile('application/pdf', 'Signed form.pdf')), 'Signed form.pdf')

    expect(urls.create).toHaveBeenCalledOnce()
    expect(tab.location.href).toBe('blob:test/1')
    expect(tab.close).not.toHaveBeenCalled()
    expect(urls.revoke).not.toHaveBeenCalled()
    tab.load()
    expect(urls.revoke).toHaveBeenCalledWith('blob:test/1')
    tab.load()
    expect(urls.revoke).toHaveBeenCalledOnce()
  })

  it('TheBlankPagesOwnLoad_DoesNotRevokeTheUrl_ButTheTimerDoesIfTheTabNeverLoads', async () => {
    vi.useFakeTimers()
    const tab = fakeTab()
    spy(holdTab(tab))
    await openInNewTab(() => Promise.resolve(contentFile('image/png')), 'scan.png')

    tab.location.href = 'about:blank'
    tab.load()
    expect(urls.revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(OBJECT_URL_LIFETIME_MS)
    expect(urls.revoke).toHaveBeenCalledWith('blob:test/1')
  })

  it('AFileTheBrowserDoesNotShow_IsSavedUnderItsName_AndTheHeldTabClosed', async () => {
    const tab = fakeTab()
    spy(holdTab(tab))
    const clicks: string[] = []
    spy(vi.spyOn(HTMLAnchorElement.prototype, 'click')).mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download)
    })

    await openInNewTab(() => Promise.resolve(contentFile('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Letter.docx')), 'fallback.docx')

    expect(tab.close).toHaveBeenCalledOnce()
    expect(tab.location.href).toBe('about:blank')
    expect(clicks).toEqual(['Letter.docx'])
    expect(urls.revoke).toHaveBeenCalledWith('blob:test/1')
  })

  it('WhenTheBrowserBlockedTheTab_TheFileIsSaved', async () => {
    spy(holdTab(null))
    const clicks: string[] = []
    spy(vi.spyOn(HTMLAnchorElement.prototype, 'click')).mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download)
    })

    await openInNewTab(() => Promise.resolve(contentFile('application/pdf')), 'a.pdf')

    expect(clicks).toEqual(['a.pdf'])
  })

  it('ARefusal_ClosesTheTab_AndIsThrownToTheCaller', async () => {
    const tab = fakeTab()
    spy(holdTab(tab))

    await expect(openInNewTab(() => Promise.reject(problem(409, 'document.infected', 'Infected.')), 'a.pdf')).rejects.toMatchObject({ code: 'document.infected' })

    expect(tab.close).toHaveBeenCalledOnce()
    expect(urls.create).not.toHaveBeenCalled()
    expect(tab.location.href).toBe('about:blank')
  })

  it('IsViewable_FollowsTheContentType_NotTheName', () => {
    expect(isViewable('application/pdf')).toBe(true)
    expect(isViewable('image/jpeg')).toBe(true)
    expect(isViewable('image/png')).toBe(true)
    expect(isViewable('text/plain; charset=utf-8')).toBe(true)
    expect(isViewable('text/html')).toBe(false)
    expect(isViewable('image/svg+xml')).toBe(false)
    expect(isViewable('application/vnd.ms-outlook')).toBe(false)
    expect(isViewable('')).toBe(false)
  })
})
