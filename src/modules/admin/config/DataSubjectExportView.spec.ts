import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import DataSubjectExportView from './DataSubjectExportView.vue'
import { exportFileName } from './dataSubjectExport'
import { buttonNamed, openAt, unmountAll } from './fixtures'
import AdminHomeView from '../AdminHomeView.vue'

const PERMISSIONS = ['audit.view', 'content.view']
const EXPORT = '/api/admin/data-subject-export'
const BROKER_ID = '00000000-0000-4000-8000-000000000a01'
const FILE = { subject_type: 'Broker', tables: { broker: 1 } }
const API_BYTES = JSON.stringify(FILE)
/** What the API serves: its bytes untouched and the file name it suggests. */
const DOWNLOAD = { blob: new Blob([API_BYTES], { type: 'application/json' }), fileName: 'data-subject-export-20261104T080509Z.json' }

const BROKERS = {
  items: [{ id: BROKER_ID, code: 'B0001', displayName: 'Thandi Nkosi', firstNames: 'Thandi', surname: 'Nkosi', membershipNumber: null, brokerage: { id: 'x', code: 'BR', name: 'Brokerage' }, status: 'Active', isActive: true }],
  nextCursor: null,
}

type Wrapper = Awaited<ReturnType<typeof openAt>>['wrapper']

function field(wrapper: Wrapper, name: string): HTMLInputElement | HTMLSelectElement {
  const label = wrapper.findAll('label').find((item) => item.text().startsWith(name))
  return document.getElementById(label?.attributes('for') ?? 'missing') as HTMLInputElement
}

async function fill(wrapper: Wrapper, name: string, value: string): Promise<void> {
  const element = field(wrapper, name)
  element.value = value
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input'))
  await flushPromises()
}

async function submit(wrapper: Wrapper): Promise<void> {
  await wrapper.get('form[aria-label="Data-subject export"]').trigger('submit')
  await flushPromises()
}

function stubDownload() {
  const create = vi.fn<(blob: Blob) => string>(() => 'blob:fake')
  vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
  return create
}

describe('DataSubjectExportView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    unmountAll()
  })

  it('DataSubjectExport_Route_RequiresAuditView', async () => {
    installFakeApi(() => BROKERS)

    const { router } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    expect(router.currentRoute.value.name).toBe('admin-data-subject-export')
    expect(router.currentRoute.value.meta.permission).toEqual(['audit.view'])
  })

  it('DataSubjectExport_AdminHub_ShowsTheCardOnlyWithAuditView', async () => {
    installFakeApi(() => BROKERS)

    const withPermission = await openAt(AdminHomeView, '/admin', ['audit.view'])
    expect(withPermission.wrapper.text()).toContain('Data-subject export')
    unmountAll()
    const without = await openAt(AdminHomeView, '/admin', ['admin.users'])
    expect(without.wrapper.text()).not.toContain('Data-subject export')
  })

  it('DataSubjectExport_BrokerWithoutSearch_AsksToChooseAndSendsNothing', async () => {
    const fake = installFakeApi(() => BROKERS)
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await submit(wrapper)

    expect(wrapper.text()).toContain('Choose the broker to export.')
    expect(fake.downloadPost).not.toHaveBeenCalled()
    expect(wrapper.get('.error-summary').text()).toContain('Choose the broker to export.')
  })

  it('DataSubjectExport_BrokerSearchFinds_ListsBrokersToChoose', async () => {
    const fake = installFakeApi(() => BROKERS)
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await fill(wrapper, 'Find a broker', 'nkosi')
    await buttonNamed(wrapper, 'Search brokers')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path).join()).toContain('search=nkosi')
    expect(field(wrapper, 'Broker (required)').textContent).toContain('Thandi Nkosi (B0001)')
  })

  it('DataSubjectExport_BrokerSearchEmpty_SaysNoBrokersMatch', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await buttonNamed(wrapper, 'Search brokers')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('No brokers match that search.')
  })

  it('DataSubjectExport_BrokerSearchFails_ShowsTheErrorWithRetry', async () => {
    const fake = installFakeApi(() => {
      throw problem(500, 'server.error', 'The brokers could not be loaded.')
    })
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await buttonNamed(wrapper, 'Search brokers')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The brokers could not be loaded.')
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(fake.get).toHaveBeenCalledTimes(2)
  })

  it('DataSubjectExport_Broker_PostsTheBrokerAndDownloadsTheApisFileUnchanged', async () => {
    const create = stubDownload()
    const savedNames: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      savedNames.push(this.download)
    })
    const fake = installFakeApi((path) => (path === EXPORT ? DOWNLOAD : BROKERS))
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await buttonNamed(wrapper, 'Search brokers')?.trigger('click')
    await flushPromises()
    await fill(wrapper, 'Broker (required)', BROKER_ID)
    await submit(wrapper)

    expect(fake.downloadPost).toHaveBeenCalledWith(EXPORT, { subjectType: 'Broker', brokerId: BROKER_ID })
    expect(create).toHaveBeenCalledOnce()
    const blob = create.mock.calls[0]?.[0] as Blob
    expect(blob.type).toBe('application/json')
    expect(await blob.text()).toBe(API_BYTES)
    expect(savedNames).toEqual(['data-subject-export-20261104T080509Z.json'])
    expect(wrapper.text()).toContain('The export was downloaded.')
  })

  it('DataSubjectExport_Client_PostsTrimmedDetailsAndOmitsABlankDateOfBirth', async () => {
    stubDownload()
    const fake = installFakeApi(() => DOWNLOAD)
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await fill(wrapper, 'Data subject', 'Client')
    await fill(wrapper, 'Surname', '  Dlamini ')
    await fill(wrapper, 'Initials', ' AB ')
    await submit(wrapper)
    expect(fake.downloadPost).toHaveBeenLastCalledWith(EXPORT, { subjectType: 'Client', surname: 'Dlamini', initials: 'AB' })

    await fill(wrapper, 'Date of birth', '1980-02-29')
    await submit(wrapper)
    expect(fake.downloadPost).toHaveBeenLastCalledWith(EXPORT, { subjectType: 'Client', surname: 'Dlamini', initials: 'AB', dateOfBirth: '1980-02-29' })
  })

  it('DataSubjectExport_ClientInvalid_ShowsTheFieldErrors', async () => {
    const create = stubDownload()
    installFakeApi(() => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { surname: ['The surname is required, at most 100 characters.'] })
    })
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await fill(wrapper, 'Data subject', 'Client')
    await submit(wrapper)

    expect(wrapper.text()).toContain('The surname is required, at most 100 characters.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-surname"]').text()).toBe('The surname is required, at most 100 characters.')
    expect(document.activeElement).toBe(summary.element)
    expect(create).not.toHaveBeenCalled()
  })

  it('DataSubjectExport_NotFound_ExplainsAndDownloadsNothing', async () => {
    const create = stubDownload()
    installFakeApi(() => {
      throw problem(404, 'data-subject.not-found', 'No data subject was found.')
    })
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await fill(wrapper, 'Data subject', 'Client')
    await fill(wrapper, 'Surname', 'Nobody')
    await fill(wrapper, 'Initials', 'X')
    await submit(wrapper)

    expect(wrapper.text()).toContain('No client with a policy in your data scope matches those details.')
    expect(create).not.toHaveBeenCalled()
  })

  it('DataSubjectExport_Refused_ShowsThePermissionMessage', async () => {
    installFakeApi(() => {
      throw problem(403, 'permission.not-granted', 'You do not have permission to do this.')
    })
    const { wrapper } = await openAt(DataSubjectExportView, '/admin/data-subject-export', PERMISSIONS)

    await fill(wrapper, 'Data subject', 'Client')
    await submit(wrapper)

    expect(wrapper.text()).toContain('You are not permitted to do this.')
  })

  it('DataSubjectExport_FileName_IsStampedLikeTheApiNamesIt', () => {
    expect(exportFileName(new Date('2026-11-04T08:05:09.123Z'))).toBe('data-subject-export-20261104T080509Z.json')
  })
})
