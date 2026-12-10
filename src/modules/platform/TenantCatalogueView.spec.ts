import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { sampleCatalogue, sampleHistory, TENANT_A, TENANT_B } from './fixtures'
import type { TenantCatalogue } from './platformApi'
import TenantCatalogueView from './TenantCatalogueView.vue'

const LIST = '/api/platform/tenants'
const ROUTE = `/api/platform/tenants/${TENANT_A.id}/catalogue`
const REFUSAL = "A tenant's data placement can be changed only while it is suspended."
const KEY_MESSAGE = 'Enter a key of 1 to 40 lower-case letters, digits and hyphens, starting with a letter.'

const mounted: VueWrapper[] = []

type Handler = (path: string, body?: unknown) => unknown

async function open(catalogue: unknown = sampleCatalogue(), overrides: Handler = () => undefined) {
  const fake = installFakeApi((path, body) => {
    const custom = overrides(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path === LIST) {
      return { items: [TENANT_A, TENANT_B] }
    }
    if (path.endsWith('/history')) {
      return sampleHistory()
    }
    return body === undefined ? catalogue : { ...(catalogue as TenantCatalogue), ...(body as object) }
  })
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/platform/tenants/${TENANT_A.id}/catalogue`)
  const wrapper = mount(TenantCatalogueView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return { wrapper, router, fake }
}

function input(wrapper: VueWrapper, label: string) {
  const field = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  return wrapper.get(`#${field?.attributes('for') ?? 'missing'}`)
}

function valueOf(wrapper: VueWrapper, label: string): string {
  return (input(wrapper, label).element as HTMLInputElement).value
}

/** The messages shown beside one field. */
function errorsOf(wrapper: VueWrapper, label: string): string {
  const described = input(wrapper, label).attributes('aria-describedby') ?? ''
  return described
    .split(' ')
    .filter((item) => item.endsWith('-error'))
    .map((item) => wrapper.get(`#${item}`).text())
    .join(' ')
}

async function submit(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('TenantCatalogueView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
  })

  it('ADR0047_Loaded_ShowsTheEntryWithItsStatusAndEveryField', async () => {
    const { wrapper, fake } = await open()

    expect(fake.get).toHaveBeenCalledWith(ROUTE, expect.anything())
    expect(wrapper.get('h1').text()).toBe(`Tenant catalogue: ${TENANT_A.name}`)
    const card = wrapper.get('section[aria-labelledby="catalogue-entry-heading"]')
    expect(card.text()).toContain('Active')
    expect(card.text()).toContain(`Code ${TENANT_A.code}`)
    expect(card.text()).toContain(`sign-in host ${TENANT_A.hostname}`)
    expect(valueOf(wrapper, 'Database placement')).toBe('primary')
    expect(valueOf(wrapper, 'Storage account')).toBe('primary')
    expect(valueOf(wrapper, 'Data-key reference')).toBe('tenant-keys-primary')
    expect(valueOf(wrapper, 'Region')).toBe('south-africa-north')
    expect(valueOf(wrapper, 'Invitation expiry')).toBe('7')
    expect(valueOf(wrapper, 'Requests per minute')).toBe('600')
    expect(valueOf(wrapper, 'Request burst')).toBe('')
    // ADR-0053 as amended on 26 November 2026: the catalogue holds no quotas.
    expect(wrapper.findAll('label').some((item) => item.text().startsWith('Storage quota') || item.text().startsWith('Concurrent jobs'))).toBe(false)
    expect(wrapper.text()).toContain('A request limit left empty uses the platform default.')
    expect(wrapper.text()).toContain('The placement can change only while the tenant is Suspended.')
    // Frame 61: the "How changes apply" note gave way to the change history.
    expect(wrapper.text()).not.toContain("The tenant's status is never cached.")
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('ADR0047_Loading_ShowsTheLoadingState', async () => {
    const { wrapper } = await open(new Promise(() => undefined))

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('ADR0047_LoadFails_ShowsTheErrorWithRetry', async () => {
    let fail = true
    const { wrapper, fake } = await open(sampleCatalogue(), (path, body) => {
      if (path === ROUTE && body === undefined && fail) {
        throw problem(500, 'server.error', 'The catalogue entry could not be loaded.')
      }
      return undefined
    })

    expect(wrapper.text()).toContain('The catalogue entry could not be loaded.')
    expect(wrapper.find('form').exists()).toBe(false)
    fail = false
    await wrapper.findAll('button').find((item) => item.text() === 'Try again' || item.text() === 'Retry')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === ROUTE).length).toBe(2)
    expect(valueOf(wrapper, 'Database placement')).toBe('primary')
  })

  it('ADR0047_TenantNotFound_ShowsTheEmptyState', async () => {
    const { wrapper } = await open(sampleCatalogue(), (path) => {
      if (path === ROUTE) {
        throw problem(404, 'tenant.not-found', 'The tenant was not found.')
      }
      return undefined
    })

    expect(wrapper.text()).toContain('This tenant no longer exists.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('ADR0047_TheTenantListCannotBeRead_ShowsTheEntryByItsCode', async () => {
    const { wrapper } = await open(sampleCatalogue(), (path) => {
      if (path === LIST) {
        throw problem(500, 'server.error', 'The tenants could not be loaded.')
      }
      return undefined
    })

    expect(wrapper.get('h1').text()).toBe(`Tenant catalogue: ${TENANT_A.code}`)
    expect(wrapper.text()).not.toContain('sign-in host')
    expect(valueOf(wrapper, 'Database placement')).toBe('primary')
  })

  it('ADR0047_Saved_PutsEveryFieldWithEmptyLimitsAsNull_NoReasonAndNoVersion_AndShowsTheSavedEntry', async () => {
    const { wrapper, fake, router } = await open()
    await input(wrapper, 'Requests per minute').setValue(' 900 ')
    await input(wrapper, 'Request burst').setValue('100')
    await input(wrapper, 'Invitation expiry').setValue('14')
    expect(hasUnsavedChanges()).toBe(true)

    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, {
      databasePlacement: 'primary',
      storageAccount: 'primary',
      dataKeyReference: 'tenant-keys-primary',
      region: 'south-africa-north',
      invitationExpiryDays: 14,
      rateLimitPerMinute: 900,
      rateLimitBurst: 100,
    })
    expect(wrapper.get('[role="status"]').text()).toContain('The catalogue entry was saved.')
    expect(valueOf(wrapper, 'Requests per minute')).toBe('900')
    expect(hasUnsavedChanges()).toBe(false)
    expect(router.currentRoute.value.name).toBe('platform-tenant-catalogue')
  })

  it('ADR0047_NothingChanged_SendsNothing', async () => {
    const { wrapper, fake } = await open()

    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.get('[role="status"]').text()).toContain('The catalogue entry was not changed.')
  })

  it.each([
    ['Database placement', 'Primary', KEY_MESSAGE],
    ['Storage account', '1st', KEY_MESSAGE],
    ['Data-key reference', 'https://vault.example.org/keys/a', KEY_MESSAGE],
    ['Region', '', KEY_MESSAGE],
    ['Invitation expiry', '0', 'Enter a whole number of days from 1 to 90.'],
    ['Invitation expiry', '91', 'Enter a whole number of days from 1 to 90.'],
    ['Invitation expiry', '', 'Enter a whole number of days from 1 to 90.'],
    ['Requests per minute', '0', 'Enter a whole number greater than zero, or leave it empty.'],
    ['Request burst', '-5', 'Enter a whole number greater than zero, or leave it empty.'],
    ['Request burst', '1.5', 'Enter a whole number greater than zero, or leave it empty.'],
    ['Requests per minute', 'four', 'Enter a whole number greater than zero, or leave it empty.'],
  ])('ADR0047_Invalid_%s_%s_IsShownBesideTheFieldAndNothingIsSent', async (label, value, message) => {
    const { wrapper, fake } = await open()
    await input(wrapper, label).setValue(value)

    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(errorsOf(wrapper, label)).toContain(message)
    const summary = wrapper.get('.error-summary')
    const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
    expect(summary.get(`a[href="#${id ?? 'missing'}"]`).text()).toBe(message)
    expect(document.activeElement).toBe(summary.element)
  })

  it('ADR0047_FieldErrorsOfA400_AreShownBesideTheirFields', async () => {
    const notConfigured = 'No database placement with this key is configured for the environment.'
    const { wrapper } = await open(sampleCatalogue({ status: 'Suspended' }), (path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { databasePlacement: [notConfigured], rateLimitBurst: ['Enter a whole number greater than zero, or leave it empty.'] })
      }
      return undefined
    })
    await input(wrapper, 'Database placement').setValue('secondary')

    await submit(wrapper)

    expect(errorsOf(wrapper, 'Database placement')).toBe(`Error: ${notConfigured}`)
    expect(errorsOf(wrapper, 'Request burst')).toContain('Enter a whole number greater than zero, or leave it empty.')
    expect(errorsOf(wrapper, 'Storage account')).toBe('')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-databasePlacement"]').text()).toBe(notConfigured)
    expect(summary.get('a[href="#field-rateLimitBurst"]').text()).toBe('Enter a whole number greater than zero, or leave it empty.')
    expect(document.activeElement).toBe(summary.element)
    expect(valueOf(wrapper, 'Database placement')).toBe('secondary')
  })

  it('ADR0047_PlacementChangedWhileNotSuspended_ShowsTheApisRefusalBesideTheChangedField_AndResetPlacementKeepsTheOtherChanges', async () => {
    const { wrapper, fake } = await open(sampleCatalogue(), (path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(409, 'tenant.placement-requires-suspension', REFUSAL)
      }
      return undefined
    })
    await input(wrapper, 'Database placement').setValue('secondary')
    await input(wrapper, 'Requests per minute').setValue('900')

    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledTimes(1)
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain(`Not saved. ${REFUSAL}`)
    expect(alert.text()).toContain(`${TENANT_A.name} is Active. The other fields were not saved either.`)
    expect(errorsOf(wrapper, 'Database placement')).toContain(REFUSAL)
    expect(errorsOf(wrapper, 'Storage account')).toBe('')
    expect(errorsOf(wrapper, 'Requests per minute')).toBe('')

    await alert.findAll('button').find((item) => item.text() === 'Reset placement')?.trigger('click')

    expect(valueOf(wrapper, 'Database placement')).toBe('primary')
    expect(valueOf(wrapper, 'Requests per minute')).toBe('900')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(errorsOf(wrapper, 'Database placement')).toBe('')
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('ADR0047_ASuspendedTenant_SavesAPlacementChange', async () => {
    const { wrapper, fake } = await open(sampleCatalogue({ status: 'Suspended' }))
    await input(wrapper, 'Database placement').setValue('secondary')
    await input(wrapper, 'Storage account').setValue('secondary')

    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, expect.objectContaining({ databasePlacement: 'secondary', storageAccount: 'secondary' }))
    expect(wrapper.get('[role="status"]').text()).toContain('The catalogue entry was saved.')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('ADR0047_ARefusalWithoutFieldErrors_ShowsTheApisMessage', async () => {
    const { wrapper } = await open(sampleCatalogue(), (path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(404, 'tenant.not-found', 'The tenant was not found.')
      }
      return undefined
    })
    await input(wrapper, 'Requests per minute').setValue('900')

    await submit(wrapper)

    expect(wrapper.get('[role="alert"]').text()).toContain('This tenant no longer exists.')
    expect(valueOf(wrapper, 'Requests per minute')).toBe('900')
  })

  it('IFALink_qf14_61_ChangeHistory_ReplacesTheHowChangesApplyNote_AndIsReadAgainAfterASave', async () => {
    const { wrapper, fake } = await open()

    expect(wrapper.text()).not.toContain('How changes apply')
    expect(fake.get).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/history`, expect.anything())
    const card = wrapper.get('section[aria-labelledby="tenant-history-heading"]')
    expect(card.get('h2').text()).toBe('Change history')
    expect(card.findAll('tbody tr')).toHaveLength(2)
    expect(card.text()).toContain('Requests per minute: empty → 600')

    const historyReads = (): number => fake.get.mock.calls.filter(([path]) => path.endsWith('/history')).length
    const before = historyReads()
    await input(wrapper, 'Requests per minute').setValue('900')
    await submit(wrapper)

    expect(historyReads()).toBe(before + 1)
  })
})
