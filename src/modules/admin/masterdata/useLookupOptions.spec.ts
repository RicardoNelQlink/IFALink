import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, expect, it } from 'vitest'
import { installFakeApi } from '../../../test/api'
import { useLookupOptions, type LookupOptions } from './useLookupOptions'

function host(lists: string[]): LookupOptions {
  let result: LookupOptions | undefined
  mount(
    defineComponent({
      setup() {
        result = useLookupOptions(() => lists)
        return () => null
      },
    }),
  )
  if (result === undefined) {
    throw new Error('not created')
  }
  return result
}

describe('useLookupOptions', () => {
  it('UseLookupOptions_ManyPages_ReadsThemAllAndResolvesNames', async () => {
    const api = installFakeApi((path) =>
      path.includes('cursor=c1')
        ? { items: [{ id: 'id-2', code: 'B2', name: 'Second' }], nextCursor: null }
        : { items: [{ id: 'id-1', code: 'B1', name: 'First' }], nextCursor: 'c1' },
    )

    const lookups = host(['branches', 'branches'])
    await flushPromises()

    expect(api.get).toHaveBeenCalledTimes(2)
    expect(lookups.optionsFor('branches', 'All branches').map((option) => option.label)).toEqual(['All branches', 'First', 'Second'])
    expect(lookups.nameOf('branches', 'id-2')).toBe('Second')
    expect(lookups.nameOf('branches', 'missing')).toBeUndefined()
    expect(lookups.nameOf('branches', null)).toBeUndefined()
  })

  it('UseLookupOptions_ListFails_OffersOnlyTheEverythingChoice', async () => {
    installFakeApi(() => {
      throw new Error('down')
    })

    const lookups = host(['regions'])
    await flushPromises()

    expect(lookups.optionsFor('regions', 'All regions')).toEqual([{ value: '', label: 'All regions' }])
  })
})
