import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { useNoticeStore } from './notices'

describe('notice store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('Set_HoldsTheNoticeUntilItIsCleared', () => {
    const store = useNoticeStore()
    expect(store.notice).toBeNull()

    store.set({ tone: 'warning', text: 'Already recorded.' })
    expect(store.notice).toEqual({ tone: 'warning', text: 'Already recorded.' })

    store.clear()
    expect(store.notice).toBeNull()
  })
})
