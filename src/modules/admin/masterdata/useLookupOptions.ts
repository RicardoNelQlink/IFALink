import { onBeforeUnmount, ref, watch } from 'vue'
import { fetchLookup, type LookupItem } from '../../../api/lookups'
import type { SelectOption } from '../../../components/SelectInput.vue'

const PAGE = 200
const MAX_PAGES = 10

export interface LookupOptions {
  /** The choices of a list with an "everything" choice first. */
  optionsFor: (list: string, allLabel: string) => SelectOption[]
  /** The name of a record in a list; undefined while loading, or when the record is not offered (deactivated, outside scope). */
  nameOf: (list: string, id: string | null) => string | undefined
}

/**
 * Reads whole lookup lists (up to 2,000 records each) so that a list can show the names of the
 * records it refers to and offer them as filters. The API's pickers hold active records only, so a
 * deactivated record has no name here. A list may be written `staff:BrokerConsultant` to read the staff
 * list for one role type.
 */
export function useLookupOptions(lists: () => readonly string[]): LookupOptions {
  const loaded = ref(new Map<string, readonly LookupItem[]>())
  const names = ref(new Map<string, ReadonlyMap<string, string>>())
  let controller: AbortController | null = null

  async function readAll(list: string, signal: AbortSignal): Promise<LookupItem[]> {
    const items: LookupItem[] = []
    let cursor: string | null = null
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const [name = list, roleType] = list.split(':')
      const result = await fetchLookup(name, { cursor, limit: PAGE, ...(roleType === undefined ? {} : { roleType }) }, signal)
      items.push(...result.items)
      if (result.nextCursor === null) {
        break
      }
      cursor = result.nextCursor
    }
    return items
  }

  watch(
    lists,
    async (wanted) => {
      controller?.abort()
      controller = new AbortController()
      const signal = controller.signal
      for (const list of new Set(wanted)) {
        if (loaded.value.has(list)) {
          continue
        }
        try {
          const items = await readAll(list, signal)
          if (!signal.aborted) {
            loaded.value = new Map(loaded.value).set(list, items)
            names.value = new Map(names.value).set(list, new Map(items.map((item) => [item.id, item.name])))
          }
        } catch {
          // The names then show as a dash and the filter offers only "everything"; the list itself still works.
        }
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    controller?.abort()
  })

  return {
    optionsFor: (list, allLabel) => [{ value: '', label: allLabel }, ...(loaded.value.get(list) ?? []).map((item) => ({ value: item.id, label: item.name }))],
    nameOf: (list, id) => (id === null ? undefined : names.value.get(list)?.get(id)),
  }
}
