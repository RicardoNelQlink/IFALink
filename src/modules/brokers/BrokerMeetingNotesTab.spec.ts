import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerMeetingNotesTab from './BrokerMeetingNotesTab.vue'
import type { BrokerMeetingNote } from './brokersApi'
import { BROKER_ID, brokerMeetingNote } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}/meeting-notes`
const OLD = '00000000-0000-4000-8000-0000000000a1'
const OWN = '00000000-0000-4000-8000-0000000000a2'
const ADDED = '00000000-0000-4000-8000-0000000000a3'

interface State {
  notes: BrokerMeetingNote[]
  /** Refuses the next read with a 500, then answers. */
  fail?: boolean
  /** What a write answers with instead of succeeding. */
  refuse?: Error
}

/** A fake Meeting Notes API: a list answers `state`, an add puts the note first, an edit replaces it. */
function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (body === undefined && state.fail === true) {
      state.fail = false
      throw problem(500, 'internal', 'The meeting notes could not be read.')
    }
    if (body !== undefined && state.refuse !== undefined) {
      throw state.refuse
    }
    if (path === BASE) {
      if (body !== undefined) {
        const added = brokerMeetingNote(ADDED, { ...(body as Partial<BrokerMeetingNote>), canEdit: true, version: 1 })
        state.notes = [added, ...state.notes]
        return added
      }
      return { items: state.notes, nextCursor: null }
    }
    if (path.startsWith(`${BASE}/`)) {
      const id = path.slice(BASE.length + 1)
      state.notes = state.notes.map((note) => (note.id === id ? { ...note, ...(body as Partial<BrokerMeetingNote>), version: note.version + 1 } : note))
      return state.notes.find((note) => note.id === id)
    }
    throw new Error(`unexpected ${path}`)
  })
}

function filled(): State {
  return {
    notes: [
      brokerMeetingNote(OWN, { meetingDate: '2026-11-01', attendees: 'Jo Broker', notes: 'Followed up on the quotes.', canEdit: true, editableUntil: '2026-11-02T09:00:00Z' }),
      brokerMeetingNote(OLD),
    ],
  }
}

async function open() {
  seedSession(sampleMe({ permissions: ['content.view', 'relationship.manage'] }))
  const wrapper = mount(BrokerMeetingNotesTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function field(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  const id = found?.attributes('for')
  if (id === undefined) {
    throw new Error(`no field ${label}`)
  }
  return wrapper.get(`#${id}`)
}

function rowTexts(wrapper: VueWrapper): string[] {
  return wrapper.findAll('tbody tr').map((row) => row.text())
}

describe('BrokerMeetingNotesTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E09_R06_MeetingNotes_Loading_ShowsTheLoadingState', async () => {
    api(filled())
    seedSession(sampleMe({ permissions: ['relationship.manage'] }))
    const wrapper = mount(BrokerMeetingNotesTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await flushPromises()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
  })

  it('E09_AC02_MeetingNotes_Data_ListsTheNotesNewestFirst_WithDateAttendeesAndNotes', async () => {
    api(filled())
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('Meeting Notes')
    const rows = rowTexts(wrapper)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('01 Nov 2026')
    expect(rows[0]).toContain('Jo Broker')
    expect(rows[0]).toContain('Followed up on the quotes.')
    expect(rows[1]).toContain('20 Oct 2026')
    expect(rows[1]).toContain('Jo Broker, Sam Consultant')
    expect(rows[1]).toContain('Introduced the new range.')
  })

  it('IFALink_w9c_MeetingNotes_Data_ShowsTheAuthorName_AndNothingWhenItIsAbsent', async () => {
    api({ notes: [brokerMeetingNote(OWN, { createdByName: 'Ada Example' }), brokerMeetingNote(OLD, { createdByUserId: null, createdByName: null })] })
    const wrapper = await open()

    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toContain('Added by')
    const cells = wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))
    const column = wrapper.findAll('thead th').findIndex((cell) => cell.text() === 'Added by')
    expect(cells[0]?.[column]).toBe('Ada Example')
    expect(cells[1]?.[column]).toBe('')
  })

  it('E09_R06_MeetingNotes_Empty_SaysSo_AndOffersToAddOne', async () => {
    api({ notes: [] })
    const wrapper = await open()

    expect(wrapper.text()).toContain('No meeting notes have been recorded for this broker.')
    expect(button(wrapper, 'Add meeting note')).toBeDefined()
  })

  it('E09_R06_MeetingNotes_Error_ShowsTheProblem_AndRetries', async () => {
    api({ ...filled(), fail: true })
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('could not be read')
    expect(button(wrapper, 'Add meeting note')).toBeUndefined()
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(rowTexts(wrapper)).toHaveLength(2)
  })

  it('IFALink_kd7_MeetingNotes_AddForm_IsUnsavedOnlyAfterAChange_AndCleanOnceSaved', async () => {
    api(filled())
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add meeting note')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, 'Meeting date').setValue('2026-11-02')
    await field(wrapper, 'Attendees').setValue('Jo Broker')
    await field(wrapper, 'Notes').setValue('Agreed the training dates.')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add meeting note')?.trigger('click')
    await field(wrapper, 'Notes').setValue('Another.')
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E09_AC02_MeetingNotes_AddingASecondNote_SendsTheFields_AndListsItFirst', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()

    await button(wrapper, 'Add meeting note')?.trigger('click')
    await field(wrapper, 'Meeting date').setValue('2026-11-02')
    await field(wrapper, 'Attendees').setValue('  Jo Broker, Lee Assistant ')
    await field(wrapper, 'Notes').setValue('Agreed the training dates.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(BASE, { meetingDate: '2026-11-02', attendees: 'Jo Broker, Lee Assistant', notes: 'Agreed the training dates.' })
    expect(wrapper.text()).toContain('The meeting note was added.')
    expect(rowTexts(wrapper)[0]).toContain('Agreed the training dates.')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('E09_R06_MeetingNotes_ARefusedAdd_ShowsTheFieldMessages_AndKeepsTheForm', async () => {
    api({ ...filled(), refuse: problem(400, 'validation.failed', 'The request is not valid.', { attendees: ['Attendees is required.'], notes: ['Notes is required.'] }) })
    const wrapper = await open()

    await button(wrapper, 'Add meeting note')?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('form').text()).toContain('Attendees is required.')
    expect(wrapper.get('form').text()).toContain('Notes is required.')
  })

  it('OI_48_MeetingNotes_EditShowsOnlyOnTheCallersNoteStillEditable_AndOtherNotesAreReadOnly', async () => {
    api(filled())
    const wrapper = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.findAll('button').map((item) => item.text())).toEqual(['Edit'])
    expect(rows[1]?.find('button').exists()).toBe(false)
    expect(rows[1]?.text()).toContain('Read-only')
  })

  it('E09_AC07_MeetingNotes_TheAuthorsEdit_SendsTheVersionRead_AndSaves', async () => {
    const state = filled()
    const fake = api(state)
    const wrapper = await open()

    await button(wrapper, 'Edit')?.trigger('click')
    expect((field(wrapper, 'Notes').element as HTMLTextAreaElement).value).toBe('Followed up on the quotes.')
    expect(wrapper.get('form').text()).toContain('You can edit this note until')
    await field(wrapper, 'Notes').setValue('Followed up on the quotes and the splits.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(`${BASE}/${OWN}`, { meetingDate: '2026-11-01', attendees: 'Jo Broker', notes: 'Followed up on the quotes and the splits.', version: 11 })
    expect(wrapper.text()).toContain('The meeting note was saved.')
    expect(rowTexts(wrapper)[0]).toContain('Followed up on the quotes and the splits.')
  })

  it.each([
    ['broker-meeting-note.edit-window-closed', 'can no longer be edited'],
    ['broker-meeting-note.not-author', 'Only the author of a meeting note can edit it.'],
    ['concurrency.stale', 'was changed since the list was loaded'],
  ])('E09_AC07_MeetingNotes_AnEditRefusedWith_%s_SaysWhy_ClosesTheForm_AndReloads', async (code, message) => {
    const fake = api({ ...filled(), refuse: problem(409, code, 'Refused.') })
    const wrapper = await open()
    const reads = fake.get.mock.calls.length

    await button(wrapper, 'Edit')?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain(message)
    expect(wrapper.find('form').exists()).toBe(false)
    expect(fake.get.mock.calls.length).toBe(reads + 1)
  })

  it('IFALink_kar_MeetingNotes_AnAddRefusedForWithdrawnConsent_ShowsTheMessage_AndKeepsTheFormAndWhatWasTyped', async () => {
    api({ ...filled(), refuse: problem(409, 'broker.consent-withdrawn', 'The broker has withdrawn consent, so meeting notes and training cannot be added or edited.') })
    const wrapper = await open()

    await button(wrapper, 'Add meeting note')?.trigger('click')
    await field(wrapper, 'Attendees').setValue('Jo Broker')
    await field(wrapper, 'Notes').setValue('Agreed the training dates.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('The broker has withdrawn consent, so meeting notes and training cannot be added or edited.')
    expect(wrapper.find('form').exists()).toBe(true)
    expect((field(wrapper, 'Notes').element as HTMLTextAreaElement).value).toBe('Agreed the training dates.')
  })

  it('IFALink_kar_MeetingNotes_AnEditRefusedForWithdrawnConsent_ShowsTheMessage_AndKeepsTheForm', async () => {
    api({ ...filled(), refuse: problem(409, 'broker.consent-withdrawn', 'The broker has withdrawn consent, so meeting notes and training cannot be added or edited.') })
    const wrapper = await open()

    await button(wrapper, 'Edit')?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('The broker has withdrawn consent, so meeting notes and training cannot be added or edited.')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})
