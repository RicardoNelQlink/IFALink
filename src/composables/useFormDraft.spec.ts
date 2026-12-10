import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h, nextTick, reactive, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { clearFormDrafts, FORM_DRAFT_MAX_AGE_MS, FORM_DRAFT_PREFIX, formDraftKey, formDraftOwner, type StoredFormDraft } from '../stores/formDrafts'
import { useSessionStore } from '../stores/session'
import { sampleMe, seedSession } from '../test/session'
import { useFormDraft, type FormDraft } from './useFormDraft'

const RECORD_ID = '00000000-0000-4000-8000-000000000e01'
const NOW = Date.parse('2026-12-06T08:00:00Z')

interface Values {
  surname: string
  comments: string
  identityNumber: string
  upload: File | null
}

function blank(): Values {
  return { surname: 'Example', comments: '', identityNumber: '', upload: null }
}

function key(record = RECORD_ID): string {
  const owner = formDraftOwner(sampleMe())
  if (owner === null) {
    throw new Error('No owner.')
  }
  return formDraftKey(owner, 'test-form', record)
}

function stored(record = RECORD_ID): StoredFormDraft | null {
  const text = window.sessionStorage.getItem(key(record))
  return text === null ? null : (JSON.parse(text) as StoredFormDraft)
}

function plant(draft: Partial<StoredFormDraft>, record = RECORD_ID): void {
  window.sessionStorage.setItem(key(record), JSON.stringify({ savedAt: NOW - 60_000, version: null, fields: {}, excluded: [], ...draft }))
}

const mounted: VueWrapper[] = []

/** A form with the draft composable, as a screen uses it. */
function open(options: { version?: number | null; active?: boolean; begin?: boolean } = {}) {
  const values = reactive<Values>(blank())
  const version = ref<number | null>(options.version ?? null)
  const active = ref(options.active ?? true)
  const apply = vi.fn((changes: Partial<Values>) => {
    Object.assign(values, changes)
  })
  const holder: { draft?: FormDraft<Values> } = {}
  const Form = defineComponent({
    setup() {
      const draft = useFormDraft<Values>({
        form: 'test-form',
        record: () => RECORD_ID,
        values: () => ({ ...values }),
        apply,
        excluded: ['identityNumber'],
        labels: { identityNumber: 'Identity number' },
        version: () => version.value,
        active: () => active.value,
      })
      if (options.begin !== false) {
        draft.begin()
      }
      holder.draft = draft
      return () => h('div')
    },
  })
  const wrapper = mount(Form)
  mounted.push(wrapper)
  const draft = holder.draft
  if (draft === undefined) {
    throw new Error('Not mounted.')
  }
  return { values, version, active, apply, draft, wrapper }
}

function draftWrites(setItem: MockInstance<Storage['setItem']>): number {
  return setItem.mock.calls.filter((call) => call[0].startsWith(FORM_DRAFT_PREFIX)).length
}

describe('useFormDraft (IFALink-qe05, ADR-0067)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    vi.useRealTimers()
  })

  describe('writing', () => {
    it('NoChange_NothingIsWritten', async () => {
      open()

      await vi.advanceTimersByTimeAsync(5000)

      expect(stored()).toBeNull()
    })

    it('AChange_IsWrittenAfterASecond_AndOnlyTheFieldsChanged', async () => {
      const { values } = open()

      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(999)
      expect(stored()).toBeNull()
      await vi.advanceTimersByTimeAsync(1)

      expect(stored()).toEqual({ savedAt: NOW + 1000, version: null, fields: { comments: 'Call the client back' }, excluded: [] })
    })

    it('Typing_IsWrittenAtMostOnceASecond', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const { values } = open()

      for (let index = 0; index < 30; index += 1) {
        values.comments = `Call the client back ${String(index)}`
        await nextTick()
        await vi.advanceTimersByTimeAsync(100)
      }
      await vi.advanceTimersByTimeAsync(1000)

      const writes = draftWrites(setItem)
      setItem.mockRestore()

      expect(writes).toBeGreaterThanOrEqual(3)
      expect(writes).toBeLessThanOrEqual(4)
      expect(stored()?.fields).toEqual({ comments: 'Call the client back 29' })
    })

    it('AnExcludedField_IsNeverWritten_OnlyNamed', async () => {
      const { values } = open()

      values.identityNumber = '8001015009087'
      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(window.sessionStorage.getItem(key())).not.toContain('8001015009087')
      expect(stored()?.fields).toEqual({ comments: 'Call the client back' })
      expect(stored()?.excluded).toEqual(['identityNumber'])
    })

    it('AFileChosen_IsNeverWritten', async () => {
      const { values } = open()

      values.upload = new File(['%PDF-1.7'], 'application-form.pdf', { type: 'application/pdf' })
      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()?.fields).toEqual({ comments: 'Call the client back' })
    })

    it('TheChangeUndone_RemovesTheDraft', async () => {
      const { values } = open()
      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      values.comments = ''
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()).toBeNull()
    })

    it('PageHidden_TheChangeIsWrittenAtOnce', async () => {
      const { values } = open()
      values.comments = 'Call the client back'
      await nextTick()

      window.dispatchEvent(new Event('pagehide'))

      expect(stored()?.fields).toEqual({ comments: 'Call the client back' })
    })

    it('FormLeft_TheChangeIsWrittenAtOnce', async () => {
      const { values, wrapper } = open()
      values.comments = 'Call the client back'
      await nextTick()

      wrapper.unmount()
      mounted.splice(0)

      expect(stored()?.fields).toEqual({ comments: 'Call the client back' })
    })

    it('NotActive_NothingIsWritten', async () => {
      const { values } = open({ active: false })

      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()).toBeNull()
    })

    it('NotBegun_NothingIsWritten', async () => {
      const { values } = open({ begin: false })

      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()).toBeNull()
    })

    it('AnEditForm_KeepsTheVersionTheDraftStartedFrom', async () => {
      const { values } = open({ version: 4 })

      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()?.version).toBe(4)
    })
  })

  describe('offering', () => {
    it('ADraft_IsOffered_AndNothingIsFilledUntilRestore', async () => {
      plant({ fields: { comments: 'Call the client back' } })
      const { values, apply, draft } = open()
      await vi.advanceTimersByTimeAsync(5000)

      expect(draft.offer.value).toEqual({ savedAt: NOW - 60_000, changedSince: false, reenter: [] })
      expect(apply).not.toHaveBeenCalled()
      expect(values.comments).toBe('')

      draft.restore()

      expect(apply).toHaveBeenCalledWith({ comments: 'Call the client back' })
      expect(values.comments).toBe('Call the client back')
      expect(draft.offer.value).toBeNull()
    })

    it('ADraftWithExcludedFields_SaysWhichToEnterAgain_AndNeverFillsThem', () => {
      plant({ fields: { comments: 'Call the client back', identityNumber: '8001015009087' }, excluded: ['identityNumber'] })
      const { values, draft } = open()

      expect(draft.offer.value?.reenter).toEqual(['Identity number'])
      draft.restore()

      expect(values.identityNumber).toBe('')
      expect(values.comments).toBe('Call the client back')
      expect(draft.reenter.value).toEqual(['Identity number'])
      draft.dismissReenter()
      expect(draft.reenter.value).toEqual([])
    })

    it('AFieldTheFormDoesNotHave_IsNotApplied', () => {
      plant({ fields: { comments: 'Call the client back', isAdmin: true } })
      const { apply, draft } = open()

      draft.restore()

      expect(apply).toHaveBeenCalledWith({ comments: 'Call the client back' })
    })

    it('WhileOffered_TypingIsNotWritten_SoTheOfferIsKept', async () => {
      plant({ fields: { comments: 'Call the client back' } })
      const { values } = open()

      values.surname = 'Changed'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()?.fields).toEqual({ comments: 'Call the client back' })
    })

    it('ARestoredDraft_IsKeptAsTheUserGoesOn', async () => {
      plant({ fields: { comments: 'Call the client back' } })
      const { values, draft } = open()
      draft.restore()

      values.surname = 'Changed'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()?.fields).toEqual({ comments: 'Call the client back', surname: 'Changed' })
    })

    it.each<[string, number | null, number | null, boolean]>([
      ['TheRecordHasMovedOn', 3, 4, true],
      ['TheRecordIsAsItWas', 3, 3, false],
      ['ACreateForm', null, null, false],
    ])('Version_%s_TheNoticeSaysSoOrNot', (_name, kept, current, changedSince) => {
      plant({ version: kept, fields: { comments: 'Call the client back' } })
      const { draft } = open({ version: current })

      expect(draft.offer.value?.changedSince).toBe(changedSince)
    })

    it('ADraftOlderThan24Hours_IsNotOffered_AndIsRemoved', () => {
      plant({ savedAt: NOW - FORM_DRAFT_MAX_AGE_MS - 1, fields: { comments: 'Call the client back' } })
      const { draft } = open()

      expect(draft.offer.value).toBeNull()
      expect(stored()).toBeNull()
    })

    it('ACorruptDraft_IsNotOffered_AndIsRemoved_WithoutAnError', () => {
      window.sessionStorage.setItem(key(), '{"savedAt":')
      const { draft } = open()

      expect(draft.offer.value).toBeNull()
      expect(window.sessionStorage.getItem(key())).toBeNull()
    })

    it('AnotherUsersDraft_IsNeverOffered', () => {
      plant({ fields: { comments: 'Call the client back' } })
      seedSession(sampleMe({ userId: '00000000-0000-4000-8000-000000000002' }))
      const { draft } = open()

      expect(draft.offer.value).toBeNull()
    })
  })

  describe('clearing', () => {
    it('Discard_RemovesTheDraft_AndFillsNothing', () => {
      plant({ fields: { comments: 'Call the client back' } })
      const { apply, draft } = open()

      draft.discard()

      expect(stored()).toBeNull()
      expect(draft.offer.value).toBeNull()
      expect(apply).not.toHaveBeenCalled()
    })

    it('Saved_RemovesTheDraft_AndLeavingTheFormWritesNothing', async () => {
      const { values, draft, wrapper } = open()
      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)
      values.comments = 'Call the client back today'
      await nextTick()

      draft.clear()
      wrapper.unmount()
      mounted.splice(0)
      await vi.advanceTimersByTimeAsync(1000)

      expect(stored()).toBeNull()
    })

    it('SignedOutWithAWritePending_NothingIsWrittenAfterwards', async () => {
      const { values, wrapper } = open()
      values.comments = 'Call the client back'
      await nextTick()

      useSessionStore().clear()
      seedSession()
      await vi.advanceTimersByTimeAsync(1000)
      window.dispatchEvent(new Event('pagehide'))
      wrapper.unmount()
      mounted.splice(0)

      expect(stored()).toBeNull()
    })

    it('AllDraftsCleared_ThisFormWritesNoMoreUntilItBeginsAgain', async () => {
      const { values, draft } = open()

      clearFormDrafts()
      values.comments = 'Call the client back'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)
      expect(stored()).toBeNull()

      draft.begin()
      values.comments = 'Call the client back today'
      await nextTick()
      await vi.advanceTimersByTimeAsync(1000)
      expect(stored()?.fields).toEqual({ comments: 'Call the client back today' })
    })

    it('AnotherUserSignedInWithAWritePending_NothingIsWrittenForEither', async () => {
      const { values } = open()
      values.comments = 'Call the client back'
      await nextTick()

      seedSession(sampleMe({ userId: '00000000-0000-4000-8000-000000000002' }))
      await vi.advanceTimersByTimeAsync(1000)

      expect(Object.keys(window.sessionStorage).filter((name) => name.startsWith(FORM_DRAFT_PREFIX))).toEqual([])
    })
  })
})
