import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { contentFile, fakeTab, holdTab, stubObjectUrls } from '../../test/fileTab'
import { sampleMe, seedSession } from '../../test/session'
import CaseDocumentsPanel from './CaseDocumentsPanel.vue'
import DocumentVersionsDialog from './DocumentVersionsDialog.vue'
import type { DocumentVersionView, DocumentView } from './documentsApi'

const CASE_ID = '00000000-0000-4000-8000-0000000000c1'

function doc(id: string, overrides: Partial<DocumentView> = {}): DocumentView {
  return {
    id,
    caseId: CASE_ID,
    taskId: null,
    policyId: null,
    brokerId: null,
    documentTypeId: 'type-1',
    documentTypeName: 'Supporting letter',
    fileName: `${id}.pdf`,
    contentType: 'application/pdf',
    description: null,
    currentVersion: 2,
    version: 7,
    sizeBytes: 2048,
    scanStatus: 'Clean',
    isOriginalImmutable: false,
    uploadedByUserId: 'u1',
    uploadedByName: 'Ada Example',
    uploadedAt: '2026-10-20T13:42:00Z',
    legalHold: false,
    underLegalHold: false,
    ...overrides,
  }
}

function versionRow(number: number, overrides: Partial<DocumentVersionView> = {}): DocumentVersionView {
  return {
    id: `v${String(number)}`,
    versionNumber: number,
    fileName: 'letter.pdf',
    contentType: 'application/pdf',
    sizeBytes: 1024,
    scanStatus: 'Clean',
    scannedAt: '2026-10-20T13:50:00Z',
    uploadedByUserId: 'u1',
    uploadedByName: 'Ada Example',
    uploadedAt: '2026-10-20T13:42:00Z',
    ...overrides,
  }
}

const mounted: VueWrapper[] = []
const spies: { mockRestore: () => void }[] = []

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function pick(wrapper: VueWrapper, file: File) {
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  return input.trigger('change')
}


/** The panel lists the record's legacy document references below its documents (IFALink-kd34): their route is answered empty here. */
function installDocumentsApi(handler: (path: string, body?: unknown) => unknown): FakeApi {
  return installFakeApi((path, body) => (path.includes('/legacy-documents') ? { items: [], nextCursor: null } : handler(path, body)))
}

/** The reads of the documents and their versions, leaving out the legacy document list's. */
function documentReads(api: FakeApi): number {
  return api.get.mock.calls.filter(([path]) => !path.includes('/legacy-documents')).length
}

describe('document versions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['content.view', 'document.upload'] }))
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
    spies.splice(0).forEach((spy) => { spy.mockRestore() })
  })

  function mountPanel() {
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  function mountHistory() {
    const wrapper = mount(DocumentVersionsDialog, { props: { documentId: 'a', fileName: 'a.pdf', userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  it('Panel_UploadNewVersion_ShownOnlyWithPermissionAndForNonOriginals', async () => {
    installDocumentsApi(() => ({ items: [doc('a'), doc('b', { isOriginalImmutable: true })], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.findAll('button').filter((item) => item.text() === 'New version')).toHaveLength(1)
    expect(wrapper.find('[aria-label="Upload new version of a.pdf"]').exists()).toBe(true)
    wrapper.unmount()

    seedSession(sampleMe({ permissions: ['content.view'] }))
    const readOnly = mountPanel()
    await flushPromises()
    expect(button(readOnly, 'New version')).toBeUndefined()
    expect(button(readOnly, 'Versions')).toBeDefined()
  })

  it('NewVersion_Success_PostsFileAndVersionTokenThenReloads', async () => {
    const api = installDocumentsApi((_path, body) => (body instanceof FormData ? doc('a', { currentVersion: 3 }) : { items: [doc('a')], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'New version')?.trigger('click')
    await pick(wrapper, new File(['content'], 'letter-v3.pdf', { type: 'application/pdf' }))
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()

    const call = api.postForm.mock.calls[0]
    expect(call?.[0]).toBe('/api/documents/a/versions')
    const form = call?.[1] as FormData
    expect((form.get('file') as File).name).toBe('letter-v3.pdf')
    expect(form.get('version')).toBe('7')
    expect([...form.keys()].sort()).toEqual(['file', 'version'])
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('A new version of a.pdf is uploaded')
    expect(documentReads(api)).toBe(2)
  })

  it('NewVersion_InvalidFile_IsRefusedBeforeSending', async () => {
    const api = installDocumentsApi(() => ({ items: [doc('a')], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'New version')?.trigger('click')
    await pick(wrapper, new File(['x'], 'tool.exe'))

    expect(wrapper.text()).toContain('This file type is not accepted')
    expect(button(wrapper, 'Upload')?.attributes('disabled')).toBeDefined()
    expect(api.postForm).not.toHaveBeenCalled()
  })

  it('NewVersion_Stale_ShowsMessageAndReloadsTheList', async () => {
    const api = installDocumentsApi((_path, body) => {
      if (body instanceof FormData) {
        throw problem(409, 'concurrency.stale', 'Stale.')
      }
      return { items: [doc('a')], nextCursor: null }
    })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'New version')?.trigger('click')
    await pick(wrapper, new File(['x'], 'letter.pdf'))
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()

    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.get('[role="alert"]').text()).toContain('changed by someone else')
    expect(documentReads(api)).toBe(2)
  })

  it('NewVersion_OriginalImmutable_ShowsClearMessage', async () => {
    installDocumentsApi((_path, body) => {
      if (body instanceof FormData) {
        throw problem(409, 'document.original-immutable', 'Immutable.')
      }
      return { items: [doc('a')], nextCursor: null }
    })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'New version')?.trigger('click')
    await pick(wrapper, new File(['x'], 'letter.pdf'))
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('original document cannot receive a new version')
  })

  it('NewVersion_ContentMismatch_StaysInTheDialogWithTheMessage', async () => {
    installDocumentsApi((_path, body) => {
      if (body instanceof FormData) {
        throw problem(400, 'document.content-mismatch', 'Mismatch.')
      }
      return { items: [doc('a')], nextCursor: null }
    })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'New version')?.trigger('click')
    await pick(wrapper, new File(['x'], 'letter.pdf'))
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('does not match its type')
  })

  it('History_Loading_ThenData_ShowsVersionsWithScanState', async () => {
    installDocumentsApi(() => ({ items: [versionRow(3, { scanStatus: 'Pending' }), versionRow(2, { scanStatus: 'Infected' }), versionRow(1)], nextCursor: null }))
    const wrapper = mountHistory()
    expect(wrapper.text()).toContain('Loading')
    await flushPromises()

    const text = wrapper.text()
    for (const expected of ['Version 3', 'Version 1', 'Ada Example', 'Still being scanned', 'Infected — cannot be opened']) {
      expect(text).toContain(expected)
    }
    expect(wrapper.findAll('button').filter((item) => item.text() === 'Open')).toHaveLength(1)
  })

  it('History_Empty_ShowsMessage', async () => {
    installDocumentsApi(() => ({ items: [], nextCursor: null }))
    const wrapper = mountHistory()
    await flushPromises()

    expect(wrapper.text()).toContain('This document has no versions.')
  })

  it('History_Error_OffersRetry', async () => {
    let fail = true
    installDocumentsApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The versions could not be loaded.')
      }
      return { items: [versionRow(1)], nextCursor: null }
    })
    const wrapper = mountHistory()
    await flushPromises()
    expect(wrapper.text()).toContain('The versions could not be loaded.')

    fail = false
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Version 1')
  })

  it('History_LoadMore_AppendsNextPage', async () => {
    const api = installDocumentsApi((path) => (path.includes('cursor=next') ? { items: [versionRow(1)], nextCursor: null } : { items: [versionRow(2)], nextCursor: 'next' }))
    const wrapper = mountHistory()
    await flushPromises()
    await button(wrapper, 'Load more')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Version 2')
    expect(wrapper.text()).toContain('Version 1')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('History_OpenVersion_FetchesThatVersionsContentThroughTheApi_IntoTheHeldTab', async () => {
    stubObjectUrls()
    const api = installDocumentsApi((path) => (path.endsWith('/content') ? contentFile('text/plain', 'a.txt') : { items: [versionRow(2), versionRow(1)], nextCursor: null }))
    const tab = fakeTab()
    const open = holdTab(tab)
    spies.push(open)
    const wrapper = mountHistory()
    await flushPromises()
    await wrapper.get('[aria-label="Open version 1"]').trigger('click')
    await flushPromises()

    expect(api.download).toHaveBeenCalledWith('/api/documents/a/versions/1/content')
    expect(api.post).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.location.href).toBe('blob:test/1')
    vi.unstubAllGlobals()
  })

  it('History_OpenRefused_ShowsMessage_AndClosesTheHeldTab', async () => {
    installDocumentsApi((path) => {
      if (path.endsWith('/content')) {
        throw problem(409, 'document.infected', 'Infected.')
      }
      return { items: [versionRow(1)], nextCursor: null }
    })
    const tab = fakeTab()
    spies.push(holdTab(tab))
    const wrapper = mountHistory()
    await flushPromises()
    await button(wrapper, 'Open')?.trigger('click')
    await flushPromises()

    expect(tab.close).toHaveBeenCalledOnce()
    expect(tab.location.href).toBe('about:blank')
    expect(wrapper.get('[role="alert"]').text()).toContain('failed the malware scan')
  })

  it('Panel_Versions_OpensTheHistoryDialog', async () => {
    const api = installDocumentsApi((path) => (path.includes('/versions') ? { items: [versionRow(2), versionRow(1)], nextCursor: null } : { items: [doc('a')], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'Versions')?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/api/documents/a/versions?'), expect.anything())
    expect(wrapper.get('dialog').text()).toContain('Versions of a.pdf')
    await button(wrapper, 'Close')?.trigger('click')
    expect(wrapper.find('dialog').exists()).toBe(false)
  })
})
