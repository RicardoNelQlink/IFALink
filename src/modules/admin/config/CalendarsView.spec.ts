import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import CalendarDetailView from './CalendarDetailView.vue'
import CalendarsView from './CalendarsView.vue'
import { buttonNamed, CALENDAR, CALENDAR_ID, giveDialogReason, HISTORY_ENTRY, HOLIDAY, HOLIDAY_ID, openAt, unmountAll } from './fixtures'

const PERMISSIONS = ['config.calendar.manage']
const YEAR = String(new Date().getFullYear())

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === label)
}

function serve(onWrite?: (method: string, path: string, body: unknown) => unknown) {
  let holidays = [HOLIDAY]
  return installFakeApi((path, body) => {
    if (path.endsWith('/remove')) {
      // A removal: a POST to the holiday's remove action, its body the reason.
      holidays = holidays.filter((holiday) => !path.includes(holiday.id))
      return undefined
    }
    if (path.includes('/holidays')) {
      if (body !== undefined) {
        const created = onWrite?.('POST', path, body) ?? { id: '00000000-0000-4000-8000-000000000399', calendarId: CALENDAR_ID, ...(body as object) }
        holidays = [...holidays, created as typeof HOLIDAY]
        return created
      }
      return { items: holidays }
    }
    return body === undefined ? CALENDAR : { ...CALENDAR, ...(body as object), version: 5 }
  })
}

describe('CalendarsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('CalendarList_Loaded_ShowsWorkingDaysAndTheDefault', async () => {
    installFakeApi(() => ({ items: [CALENDAR] }))

    const { wrapper } = await openAt(CalendarsView, '/admin/calendars', PERMISSIONS)

    expect(wrapper.get('tbody').text()).toContain('Monday, Tuesday, Wednesday, Thursday, Friday')
    expect(wrapper.get('tbody').text()).toContain('Default')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/calendars/${CALENDAR_ID}`)
  })

  it('CalendarList_ShowChangeHistory_NamesCalendarsAndRemovedHolidays', async () => {
    const api = installFakeApi((path) =>
      path.startsWith('/api/admin/calendars/history')
        ? {
            items: [
              { ...HISTORY_ENTRY, id: '00000000-0000-4000-8000-000000000911', entityType: 'PublicHoliday', entityId: HOLIDAY_ID, action: 'Deleted', beforeValues: '{"date":"2026-12-16","name":"Day of Reconciliation"}', afterValues: null, reason: 'Captured in error' },
              { ...HISTORY_ENTRY, id: '00000000-0000-4000-8000-000000000912', entityType: 'BusinessCalendar', entityId: CALENDAR_ID, reason: 'Head office works Saturdays' },
            ],
            nextCursor: null,
          }
        : { items: [CALENDAR] },
    )
    const { wrapper } = await openAt(CalendarsView, '/admin/calendars', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/calendars/history?limit=50')
    const table = wrapper.get('[role="region"][aria-label="Change history of the business calendars and their public holidays"]')
    expect(table.text()).toContain('Holiday: Day of Reconciliation (16 Dec 2026)')
    expect(table.text()).toContain('Captured in error')
    expect(table.text()).toContain('Head office works Saturdays')
    expect(table.findAll('tbody tr')[1]?.text()).toContain('Default')
  })
})

describe('CalendarDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('CalendarDetail_SaveAfterChangingDays_SendsNameDaysDefaultAndVersion', async () => {
    const api = serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('input[type="checkbox"][id]:not([disabled])').setValue(false)
    await wrapper.get('form[aria-label="Calendar details"] textarea').setValue('  Head office closes on Mondays  ')
    await wrapper.get('form[aria-label="Calendar details"]').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}`, {
      version: 4,
      name: 'Default',
      workingDays: ['Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      isDefault: true,
      reason: 'Head office closes on Mondays',
    })
    expect(wrapper.text()).toContain('The calendar was saved.')
  })

  it('IFALink_kd22_CalendarDetail_UnsavedChange_IsReportedUntilSavedOrCleared', async () => {
    serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    const monday = wrapper.get('input[type="checkbox"][id]:not([disabled])')
    await monday.setValue(false)
    expect(hasUnsavedChanges()).toBe(true)
    await monday.setValue(true)
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.get('form[aria-label="Add a public holiday"] input[type="text"]').setValue('Christmas Day')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('form[aria-label="Add a public holiday"] input[type="text"]').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await monday.setValue(false)
    await wrapper.get('form[aria-label="Calendar details"] textarea').setValue('Head office closes on Mondays')
    await wrapper.get('form[aria-label="Calendar details"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('CalendarDetail_SaveWithoutAReason_ShowsTheApiFieldError', async () => {
    installFakeApi((path, body) => {
      if (path.includes('/holidays')) {
        return { items: [] }
      }
      if (body === undefined) {
        return CALENDAR
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
    })
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('form[aria-label="Calendar details"]').trigger('submit')
    await flushPromises()

    expect(wrapper.get('form[aria-label="Calendar details"] textarea').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('CalendarDetail_HolidaysOfTheYear_AreReadByYearAndShownWithTheirDate', async () => {
    const api = serve()

    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}/holidays?year=${YEAR}`, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('table tbody').text()).toContain('01 Jan 2027')
  })

  it('ScreenAudit4_CalendarDetail_TheYearIsChosenFromAList_AndChoosingOneReadsItsHolidays', async () => {
    const api = serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    const select = wrapper.get('#field-year')
    expect(select.element.tagName).toBe('SELECT')
    const years = select.findAll('option').map((option) => option.text())
    expect(years[0]).toBe(String(Number(YEAR) + 2))
    expect(years).toContain(String(Number(YEAR) - 10))
    expect((select.element as HTMLSelectElement).value).toBe(YEAR)

    await select.setValue(String(Number(YEAR) - 1))
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}/holidays?year=${String(Number(YEAR) - 1)}`, { signal: expect.any(AbortSignal) })
  })

  it('CalendarDetail_NextYearHasNoHolidays_WarnsThatItsHolidaysCountAsWorkingDays', async () => {
    const next = String(new Date().getFullYear() + 1)
    const api = installFakeApi((path) => (path.includes(`/holidays?year=${next}`) ? { items: [] } : path.includes('/holidays') ? { items: [HOLIDAY] } : CALENDAR))

    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}/holidays?year=${next}`, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('.year-warning').text()).toBe(
      `No public holidays are loaded for ${next} yet. Due dates that fall in ${next} will count 1 January and the other holidays as working days until you add them.`,
    )
  })

  it('CalendarDetail_NextYearHasHolidays_ShowsNoWarning', async () => {
    serve()

    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    expect(wrapper.find('.year-warning').exists()).toBe(false)
  })

  it('CalendarDetail_AddHolidayAfterConfirming_PostsDateAndNameThenReloadsTheList', async () => {
    const api = serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('input[type="date"]').setValue(`${YEAR}-12-25`)
    await wrapper.get('form[aria-label="Add a public holiday"] input[type="text"]').setValue('Christmas Day')
    await wrapper.get('form[aria-label="Add a public holiday"]').trigger('submit')
    expect(document.body.textContent).toContain('stops counting as a business day')
    expect(api.post).not.toHaveBeenCalled()
    expect(dialogButton('Add holiday')?.disabled).toBe(true)
    await giveDialogReason('  Gazetted public holiday  ')
    dialogButton('Add holiday')?.click()
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}/holidays`, { date: `${YEAR}-12-25`, name: 'Christmas Day', reason: 'Gazetted public holiday' })
    expect(wrapper.text()).toContain('Christmas Day was added')
    expect(wrapper.get('table tbody').text()).toContain('Christmas Day')
  })

  it('CalendarDetail_AddHolidayOnAnExistingDate_ShowsTheRefusalInsideTheDialog', async () => {
    serve(() => {
      throw problem(409, 'calendar.holiday-exists', 'The calendar already has a public holiday on this date.')
    })
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('input[type="date"]').setValue('2027-01-01')
    await wrapper.get('form[aria-label="Add a public holiday"] input[type="text"]').setValue('Again')
    await wrapper.get('form[aria-label="Add a public holiday"]').trigger('submit')
    await giveDialogReason('Gazetted')
    dialogButton('Add holiday')?.click()
    await flushPromises()

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('The calendar already has a public holiday on this date.')
  })

  it('CalendarDetail_AddHolidayWithoutDate_AsksForItWithoutOpeningTheDialog', async () => {
    serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('form[aria-label="Add a public holiday"]').trigger('submit')

    expect(wrapper.text()).toContain('Enter the date and the name of the holiday.')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('CalendarDetail_RemoveHolidayAfterConfirming_PostsTheRemoveActionWithTheReasonAndReloads', async () => {
    const api = serve()
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Remove New Year')?.trigger('click')
    expect(document.body.textContent).toContain('counts as a business day again')
    await giveDialogReason('  Captured in error  ')
    dialogButton('Remove holiday')?.click()
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/calendars/${CALENDAR_ID}/holidays/${HOLIDAY_ID}/remove`, { reason: 'Captured in error' })
    expect(api.delete).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('New Year was removed.')
  })

  it('CalendarDetail_StaleVersion_OffersToReload', async () => {
    installFakeApi((path, body) => {
      if (path.includes('/holidays')) {
        return { items: [] }
      }
      if (body === undefined) {
        return CALENDAR
      }
      throw problem(409, 'concurrency.stale', 'The calendar was changed since it was read. Reload and try again.')
    })
    const { wrapper } = await openAt(CalendarDetailView, `/admin/calendars/${CALENDAR_ID}`, PERMISSIONS)

    await wrapper.get('form[aria-label="Calendar details"]').trigger('submit')
    await flushPromises()

    expect(buttonNamed(wrapper, 'Reload latest details')).toBeDefined()
    expect(wrapper.text()).toContain(`There are no public holidays in ${YEAR}.`)
  })
})
