import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { contentFile, fakeTab, holdTab, stubObjectUrls } from '../../test/fileTab'
import { sampleMe, seedSession } from '../../test/session'
import { taskView } from '../cases/detailFixtures'
import CaseDocumentsPanel from './CaseDocumentsPanel.vue'
import DocumentUploadDialog from './DocumentUploadDialog.vue'
import { extensionOf, fileProblem, type DocumentView } from './documentsApi'

const CASE_ID = '00000000-0000-4000-8000-0000000000c1'
const TASK_ID = '00000000-0000-4000-8000-0000000000d1'
const TYPE_ID = '00000000-0000-4000-8000-0000000000e1'

function doc(id: string, overrides: Partial<DocumentView> = {}): DocumentView {
  return {
    id,
    caseId: CASE_ID,
    taskId: null,
    policyId: null,
    brokerId: null,
    documentTypeId: TYPE_ID,
    documentTypeName: 'Application form',
    fileName: `${id}.pdf`,
    contentType: 'application/pdf',
    description: null,
    currentVersion: 1,
    version: 1,
    sizeBytes: 2048,
    scanStatus: 'Clean',
    isOriginalImmutable: true,
    uploadedByUserId: 'u1',
    uploadedByName: 'Ada Example',
    uploadedAt: '2026-10-20T13:42:00Z',
    legalHold: false,
    underLegalHold: false,
    ...overrides,
  }
}

const mounted: VueWrapper[] = []
const openSpies: { mockRestore: () => void }[] = []

function pick(wrapper: VueWrapper, file: File) {
  const input = wrapper.get('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
  return input.trigger('change')
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

async function chooseType(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('dialog input[role="combobox"]').trigger('focus')
  await flushPromises()
  await wrapper.findAll('[role="option"]').find((item) => item.text().startsWith('Application form'))?.trigger('click')
}

const lookups = (path: string): object | undefined =>
  path.startsWith('/api/lookups/document-types') ? { items: [{ id: TYPE_ID, code: 'APP', name: 'Application form' }], nextCursor: null } : undefined


/** The panel lists the record's legacy document references below its documents (IFALink-kd34): their route is answered empty here. */
function installDocumentsApi(handler: (path: string, body?: unknown) => unknown): FakeApi {
  return installFakeApi((path, body) => (path.includes('/legacy-documents') ? { items: [], nextCursor: null } : handler(path, body)))
}

/** The reads of the documents and their versions, leaving out the legacy document list's. */
function documentReads(api: FakeApi): number {
  return api.get.mock.calls.filter(([path]) => !path.includes('/legacy-documents')).length
}

describe('documents', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['content.view', 'document.upload'] }))
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
    openSpies.splice(0).forEach((spy) => { spy.mockRestore() })
  })

  function mountPanel() {
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  function mountDialog() {
    const wrapper = mount(DocumentUploadDialog, { props: { caseId: CASE_ID }, attachTo: document.body })
    mounted.push(wrapper)
    return wrapper
  }

  it('Panel_Loading_ThenData_ShowsRowsWithScanText', async () => {
    installDocumentsApi(() => ({ items: [doc('a'), doc('b', { scanStatus: 'Pending' }), doc('c', { scanStatus: 'Infected' })], nextCursor: null }))
    const wrapper = mountPanel()
    expect(wrapper.text()).toContain('Loading')
    await flushPromises()

    const text = wrapper.text()
    for (const expected of ['a.pdf', 'Application form', 'Ada Example', 'Scanning', 'Still being scanned', 'Infected — cannot be opened']) {
      expect(text).toContain(expected)
    }
    expect(wrapper.findAll('button').filter((item) => item.text() === 'Open')).toHaveLength(1)
  })

  it('Panel_Empty_ShowsMessage', async () => {
    installDocumentsApi(() => ({ items: [], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()

    expect(wrapper.text()).toContain('There are no documents on this case yet.')
  })

  it('Panel_Error_OffersRetry', async () => {
    let fail = true
    const api = installDocumentsApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The documents could not be loaded.')
      }
      return { items: [doc('a')], nextCursor: null }
    })
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('The documents could not be loaded.')

    fail = false
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('a.pdf')
    expect(documentReads(api)).toBe(2)
  })

  it('Panel_WithoutUploadPermission_HidesUpload', async () => {
    seedSession(sampleMe({ permissions: ['content.view'] }))
    installDocumentsApi(() => ({ items: [], nextCursor: null }))
    const wrapper = mountPanel()
    await flushPromises()

    expect(button(wrapper, 'Upload document')).toBeUndefined()
  })

  it('Panel_LoadMore_AppendsNextPage', async () => {
    const api = installDocumentsApi((path) => (path.includes('cursor=next') ? { items: [doc('b')], nextCursor: null } : { items: [doc('a')], nextCursor: 'next' }))
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'Load more')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('a.pdf')
    expect(wrapper.text()).toContain('b.pdf')
    expect(documentReads(api)).toBe(2)
  })

  it('Open_Clean_FetchesTheContentThroughTheApi_AndShowsItInTheTabHeldFromTheClick', async () => {
    const urls = stubObjectUrls()
    const api = installDocumentsApi((path) => (path.endsWith('/content') ? contentFile('application/pdf', 'a.pdf') : { items: [doc('a')], nextCursor: null }))
    const tab = fakeTab()
    const open = holdTab(tab)
    openSpies.push(open)
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'Open')?.trigger('click')
    await flushPromises()

    // ADR-0063: one authenticated API request; no storage URL, no POST for a link.
    expect(api.download).toHaveBeenCalledWith('/api/documents/a/content')
    expect(api.post).not.toHaveBeenCalled()
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.opener).toBeNull()
    expect(tab.location.href).toBe('blob:test/1')
    tab.load()
    expect(urls.revoke).toHaveBeenCalledWith('blob:test/1')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    vi.unstubAllGlobals()
  })

  it('Open_ScanPendingRefusal_ShowsMessage_AndClosesTheHeldTab', async () => {
    installDocumentsApi((path) => {
      if (path.endsWith('/content')) {
        throw problem(409, 'document.scan-pending', 'Scan pending.')
      }
      return { items: [doc('a')], nextCursor: null }
    })
    const tab = fakeTab()
    openSpies.push(holdTab(tab))
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'Open')?.trigger('click')
    await flushPromises()

    expect(tab.close).toHaveBeenCalledOnce()
    expect(tab.location.href).toBe('about:blank')
    expect(wrapper.get('[role="alert"]').text()).toContain('still being scanned')
  })

  it('Upload_Success_PostsTheFormAndReloadsTheList', async () => {
    const api = installDocumentsApi((path, body) => {
      if (body instanceof FormData) {
        return doc('new')
      }
      return lookups(path) ?? (path.includes('/tasks') ? [taskView(TASK_ID, 'Collect forms')] : { items: [], nextCursor: null })
    })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, 'Upload document')?.trigger('click')
    await flushPromises()
    await pick(wrapper, new File(['content'], 'form.pdf', { type: 'application/pdf' }))
    await chooseType(wrapper)
    await wrapper.get('select').setValue(TASK_ID)
    await wrapper.get('textarea').setValue('Signed copy')
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()

    const call = api.postForm.mock.calls[0]
    expect(call?.[0]).toBe(`/api/tasks/${TASK_ID}/documents`)
    const form = call?.[1] as FormData
    expect((form.get('file') as File).name).toBe('form.pdf')
    expect(form.get('documentTypeId')).toBe(TYPE_ID)
    expect(form.get('description')).toBe('Signed copy')
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('new.pdf is uploaded')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('Dialog_WrongTypeOrTooLarge_IsRefusedBeforeSending', async () => {
    const api = installDocumentsApi((path) => lookups(path) ?? [])
    const wrapper = mountDialog()
    await flushPromises()

    await pick(wrapper, new File(['x'], 'tool.exe'))
    expect(wrapper.text()).toContain('This file type is not accepted')
    expect(button(wrapper, 'Upload')?.attributes('disabled')).toBeDefined()

    const big = new File(['x'], 'big.pdf')
    Object.defineProperty(big, 'size', { value: 26 * 1024 * 1024 })
    await pick(wrapper, big)
    expect(wrapper.text()).toContain('larger than 25 MB')
    expect(api.postForm).not.toHaveBeenCalled()
  })

  it('Dialog_UploadRefused_MapsTheErrors', async () => {
    let error = problem(400, 'document.content-mismatch', 'Mismatch.')
    installDocumentsApi((path, body) => {
      if (body instanceof FormData) {
        throw error
      }
      return lookups(path) ?? []
    })
    const wrapper = mountDialog()
    await flushPromises()
    await pick(wrapper, new File(['x'], 'form.pdf'))
    await chooseType(wrapper)
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('does not match its type')
    expect(wrapper.emitted('uploaded')).toBeUndefined()

    error = problem(400, 'validation.failed', 'The request is not valid.', { documentTypeId: ['Document type is not accepted.'] })
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Document type is not accepted.')

    error = problem(413, 'document.too-large', 'Too large.')
    await button(wrapper, 'Upload')?.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('larger than 25 MB')
  })

  it('FileChecks_ExtensionsAndSizes', () => {
    expect(extensionOf('Scan.PDF')).toBe('pdf')
    expect(fileProblem(new File(['x'], 'a.JPEG'))).toBeNull()
    expect(fileProblem(new File([], 'a.pdf'))).toBe('The file is empty.')
    expect(fileProblem(new File(['x'], 'noextension'))).not.toBeNull()
  })

  it('E10_R11_LegalHold_PlacedWithAReasonAndReleased_UnderItsPermission', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    const fake = installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [doc('d1')], nextCursor: null }
      }
      if (path.endsWith('/legal-hold')) {
        return { onHold: true }
      }
      throw new Error(`unexpected ${path}`)
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: true }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    expect(wrapper.text()).toContain('Original, cannot be changed')
    // Frame 17: the version column shows the bare number.
    expect(wrapper.findAll('tbody tr')[0]?.findAll('td').some((cell) => cell.text() === '1')).toBe(true)
    expect(wrapper.text()).not.toContain('v1')
    expect(wrapper.text()).toContain('Documents open in a new tab through a link that lasts five minutes.')
    await wrapper.get('[aria-label="Place legal hold on d1.pdf"]').trigger('click')
    await wrapper.get('dialog textarea').setValue('Complaint lodged with the ombud')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith('/api/documents/d1/legal-hold', { reason: 'Complaint lodged with the ombud' })
    expect(wrapper.text()).toContain('d1.pdf is on legal hold.')

    await button(wrapper, 'Release case legal hold')?.trigger('click')
    await button(wrapper, 'Release legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/legal-hold`)
  })

  it('K13_CaseLegalHold_ShowsOnlyTheButtonThatApplies_AndSwapsItAfterThePlacingAndTheReleasing', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    const fake = installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [], nextCursor: null }
      }
      return { onHold: true }
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: false }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()
    expect(button(wrapper, 'Place case on legal hold')).toBeDefined()
    expect(button(wrapper, 'Release case legal hold')).toBeUndefined()

    await button(wrapper, 'Place case on legal hold')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Litigation')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/legal-hold`, { reason: 'Litigation' })
    expect(button(wrapper, 'Place case on legal hold')).toBeUndefined()
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()

    await button(wrapper, 'Release case legal hold')?.trigger('click')
    await button(wrapper, 'Release legal hold')?.trigger('click')
    await flushPromises()
    expect(button(wrapper, 'Place case on legal hold')).toBeDefined()
    expect(button(wrapper, 'Release case legal hold')).toBeUndefined()

    await wrapper.setProps({ caseOnLegalHold: true })
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()
    expect(button(wrapper, 'Place case on legal hold')).toBeUndefined()
  })

  it('ADR0037_SuperUserInASuspendedTenant_PlacesAHold_WithTheReasonAndTheRequestReference', async () => {
    seedSession(sampleMe({
      roles: [],
      permissions: ['content.view', 'document.legalhold.manage'],
      isCrossTenant: true,
      crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'T1', tenantName: 'Tenant One', expiresAt: '2026-11-18T12:00:00Z', tenantSuspended: true },
    }))
    const fake = installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [], nextCursor: null }
      }
      return { onHold: true }
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: false }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Place case on legal hold')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Litigation')
    // The reference to the authorised request is required: without it the hold cannot be placed.
    expect(button(wrapper, 'Place legal hold')?.attributes('disabled')).toBeDefined()
    await wrapper.get('#legal-hold-request-reference').setValue('LEGAL-REQ-2026-118')
    expect(button(wrapper, 'Place legal hold')?.attributes('disabled')).toBeUndefined()
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/legal-hold`, { reason: 'Litigation', requestReference: 'LEGAL-REQ-2026-118' })
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()
  })

  it('ADR0037_SuperUserInASuspendedTenant_ReleasesAHold_WithTheRequestReference', async () => {
    seedSession(sampleMe({
      roles: [],
      permissions: ['content.view', 'document.legalhold.manage'],
      isCrossTenant: true,
      crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'T1', tenantName: 'Tenant One', expiresAt: '2026-11-18T12:00:00Z', tenantSuspended: true },
    }))
    const fake = installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [], nextCursor: null }
      }
      return undefined
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: true }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Release case legal hold')?.trigger('click')
    // The reference to the authorised request is required: without it the hold cannot be released.
    expect(button(wrapper, 'Release legal hold')?.attributes('disabled')).toBeDefined()
    await wrapper.get('#legal-hold-release-request-reference').setValue('  LEGAL-REQ-2026-119  ')
    expect(button(wrapper, 'Release legal hold')?.attributes('disabled')).toBeUndefined()
    await button(wrapper, 'Release legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/legal-hold`, { body: { requestReference: 'LEGAL-REQ-2026-119' } })
    expect(button(wrapper, 'Place case on legal hold')).toBeDefined()
  })

  it('ADR0037_SuperUserInAnActiveTenant_SeesNoHoldAction', async () => {
    seedSession(sampleMe({
      roles: [],
      permissions: ['content.view', 'document.legalhold.manage'],
      isCrossTenant: true,
      crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'T1', tenantName: 'Tenant One', expiresAt: '2026-11-18T12:00:00Z', tenantSuspended: false },
    }))
    installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [doc('d1')], nextCursor: null }
      }
      throw new Error(`unexpected ${path}`)
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: false }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    expect(button(wrapper, 'Place case on legal hold')).toBeUndefined()
    expect(wrapper.find('[aria-label="Place legal hold on d1.pdf"]').exists()).toBe(false)
  })

  it('ADR0037_ATenantUsersHold_AsksForNoRequestReference', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [], nextCursor: null }
      }
      return { onHold: true }
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: false }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Place case on legal hold')?.trigger('click')
    expect(wrapper.find('#legal-hold-request-reference').exists()).toBe(false)
  })

  it('K13_CaseLegalHold_ARefusalSaysWhatTheStateIs_AlreadyHeldShowsReleaseAndNotHeldShowsPlace', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    let code = 'legal-hold.already-held'
    installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [], nextCursor: null }
      }
      throw problem(409, code, 'The legal hold cannot be changed as asked.')
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone', caseOnLegalHold: false }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Place case on legal hold')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Litigation')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('caseHoldChanged')).toEqual([[true]])
    await button(wrapper, 'Cancel')?.trigger('click')
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()
    expect(button(wrapper, 'Place case on legal hold')).toBeUndefined()

    code = 'legal-hold.not-held'
    await button(wrapper, 'Release case legal hold')?.trigger('click')
    await button(wrapper, 'Release legal hold')?.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('caseHoldChanged')).toEqual([[true], [false]])
    await button(wrapper, 'Cancel')?.trigger('click')
    expect(button(wrapper, 'Place case on legal hold')).toBeDefined()
    expect(button(wrapper, 'Release case legal hold')).toBeUndefined()
  })

  it('E10_R11_LegalHold_OnAPolicy_PlacedWithAReasonAndReleased', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    const policyId = '00000000-0000-4000-8000-000000000e01'
    const fake = installDocumentsApi((path) => {
      if (path.startsWith(`/api/policies/${policyId}/documents`)) {
        return { items: [doc('d1')], nextCursor: null }
      }
      return { onHold: true }
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { policyId, userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Place policy on legal hold')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Court order')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/policies/${policyId}/legal-hold`, { reason: 'Court order' })
    expect(wrapper.text()).toContain('the policy is on legal hold.')

    await button(wrapper, 'Release policy legal hold')?.trigger('click')
    await button(wrapper, 'Release legal hold')?.trigger('click')
    await flushPromises()
    expect(fake.delete).toHaveBeenCalledWith(`/api/policies/${policyId}/legal-hold`)
  })

  it('E10_R11_LegalHold_RefusedWhenAlreadyHeld_SaysSoInTheDialog', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [doc('d1')], nextCursor: null }
      }
      throw problem(409, 'legal-hold.already-held', 'The legal hold cannot be changed as asked.')
    })
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await button(wrapper, 'Place case on legal hold')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Litigation')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('It is already on legal hold.')
  })

  it('E10_R11_Panel_DocumentUnderLegalHold_ShowsItsOwnHoldAndAHoldOfTheCaseOrPolicyApart', async () => {
    installDocumentsApi(() => ({
      items: [doc('own', { legalHold: true, underLegalHold: true }), doc('inherited', { legalHold: false, underLegalHold: true }), doc('free')],
      nextCursor: null,
    }))
    const wrapper = mountPanel()
    await flushPromises()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).toContain('Legal hold')
    expect(rows[0]?.text()).not.toContain('case or policy')
    expect(rows[1]?.text()).toContain('Legal hold (case or policy)')
    expect(rows[2]?.text()).not.toContain('Legal hold')
  })

  it('E10_R11_LegalHold_Placed_ReadsTheListAgainToShowTheState', async () => {
    seedSession(sampleMe({ permissions: ['content.view', 'document.legalhold.manage'] }))
    let held = false
    installDocumentsApi((path) => {
      if (path.startsWith(`/api/cases/${CASE_ID}/documents`)) {
        return { items: [doc('d1', { legalHold: held, underLegalHold: held })], nextCursor: null }
      }
      held = true
      return { onHold: true }
    })
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.get('tbody tr').text()).not.toContain('Legal hold (')

    await wrapper.get('[aria-label="Place legal hold on d1.pdf"]').trigger('click')
    await wrapper.get('dialog textarea').setValue('Complaint')
    await button(wrapper, 'Place legal hold')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('tbody tr .status-pill').map((pill) => pill.text())).toContain('Legal hold')
  })

  it('LegalHold_WithoutThePermission_OffersNoHoldActions', async () => {
    installDocumentsApi((path) => (path.startsWith(`/api/cases/${CASE_ID}/documents`) ? { items: [doc('d1')], nextCursor: null } : undefined))
    const wrapper = mount(CaseDocumentsPanel, { props: { caseId: CASE_ID, userName: () => 'Someone' }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    expect(wrapper.text()).not.toContain('legal hold')
    expect(wrapper.text()).not.toContain('Legal hold')
  })
  describe('D5: a document still being scanned', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    function documentReads(api: FakeApi): string[] {
      return api.get.mock.calls.map((call) => call[0]).filter((path) => path.startsWith('/api/documents/'))
    }

    it('D5_APendingDocument_IsUpdatedInPlaceWhenItsScanReports_WithANotice', async () => {
      let reads = 0
      const api = installDocumentsApi((path) => {
        if (path === '/api/documents/d1') {
          reads += 1
          return doc('d1', { scanStatus: reads < 2 ? 'Pending' : 'Clean' })
        }
        return path.startsWith(`/api/cases/${CASE_ID}/documents`) ? { items: [doc('d1', { scanStatus: 'Pending' }), doc('d2')], nextCursor: null } : lookups(path)
      })
      const wrapper = mountPanel()
      await flushPromises()
      expect(wrapper.text()).toContain('Still being scanned')

      await vi.advanceTimersByTimeAsync(2_000)
      await flushPromises()
      expect(wrapper.text()).toContain('Still being scanned')
      await vi.advanceTimersByTimeAsync(3_000)
      await flushPromises()

      expect(wrapper.text()).not.toContain('Still being scanned')
      expect(wrapper.text()).toContain('d1.pdf is scanned and can be opened.')
      expect(documentReads(api)).toEqual(['/api/documents/d1', '/api/documents/d1'])
      // The list itself is read once: the row is replaced in place.
      expect(api.get.mock.calls.filter((call) => call[0].startsWith(`/api/cases/${CASE_ID}/documents`))).toHaveLength(1)

      await vi.advanceTimersByTimeAsync(60_000)
      expect(documentReads(api)).toHaveLength(2)
    })

    it('D5_AnInfectedResult_IsAnnounced', async () => {
      installDocumentsApi((path) => {
        if (path === '/api/documents/d1') {
          return doc('d1', { scanStatus: 'Infected' })
        }
        return path.startsWith(`/api/cases/${CASE_ID}/documents`) ? { items: [doc('d1', { scanStatus: 'Pending' })], nextCursor: null } : lookups(path)
      })
      const wrapper = mountPanel()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2_000)
      await flushPromises()

      expect(wrapper.text()).toContain('d1.pdf was refused: the malware scan found a threat.')
    })

    it('D5_NothingPending_ReadsNoDocument', async () => {
      const api = installDocumentsApi((path) => (path.startsWith(`/api/cases/${CASE_ID}/documents`) ? { items: [doc('d1')], nextCursor: null } : lookups(path)))
      mountPanel()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(60_000)

      expect(documentReads(api)).toEqual([])
    })

    it('D5_TheWatch_StopsAfterThreeMinutes_AndWhenTheScreenCloses', async () => {
      const api = installDocumentsApi((path) =>
        path === '/api/documents/d1'
          ? doc('d1', { scanStatus: 'Pending' })
          : path.startsWith(`/api/cases/${CASE_ID}/documents`)
            ? { items: [doc('d1', { scanStatus: 'Pending' })], nextCursor: null }
            : lookups(path),
      )
      const wrapper = mountPanel()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(400_000)
      const afterLimit = documentReads(api).length
      expect(afterLimit).toBeGreaterThan(5)
      expect(afterLimit).toBeLessThan(20)
      await vi.advanceTimersByTimeAsync(100_000)
      expect(documentReads(api)).toHaveLength(afterLimit)

      const second = mountPanel()
      await flushPromises()
      await vi.advanceTimersByTimeAsync(2_000)
      const beforeClose = documentReads(api).length
      second.unmount()
      wrapper.unmount()
      await vi.advanceTimersByTimeAsync(60_000)
      expect(documentReads(api)).toHaveLength(beforeClose)
    })
  })
})
