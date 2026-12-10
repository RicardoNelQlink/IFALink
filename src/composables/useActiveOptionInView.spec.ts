import { afterEach, describe, expect, it } from 'vitest'
import { revealOption } from './useActiveOptionInView'

function rect(top: number, height: number): DOMRect {
  return { top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }
}

/** A listbox showing 100px, scrolled to `scrollTop`, with 30 options of 20px each. */
function listbox(scrollTop: number): HTMLElement {
  const list = document.createElement('ul')
  list.setAttribute('role', 'listbox')
  list.scrollTop = scrollTop
  list.getBoundingClientRect = () => rect(0, 100)
  for (let index = 0; index < 30; index += 1) {
    const option = document.createElement('li')
    option.id = `option-${String(index)}`
    option.setAttribute('role', 'option')
    option.getBoundingClientRect = () => rect(index * 20 - list.scrollTop, 20)
    list.append(option)
  }
  document.body.append(list)
  return list
}

describe('revealOption', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('UX03_AnActiveOptionBelowTheVisibleList_IsScrolledIntoViewAtTheBottom', () => {
    const list = listbox(0)

    revealOption('option-19')

    // Option 19 spans 380 to 400: the list scrolls by the least amount that shows it whole.
    expect(list.scrollTop).toBe(300)
  })

  it('UX03_AnActiveOptionAboveTheVisibleList_IsScrolledIntoViewAtTheTop', () => {
    const list = listbox(300)

    revealOption('option-2')

    expect(list.scrollTop).toBe(40)
  })

  it('UX03_AnOptionAlreadyVisible_LeavesTheListWhereItIs', () => {
    const list = listbox(40)

    revealOption('option-4')

    expect(list.scrollTop).toBe(40)
  })

  it('UX03_AnUnknownOption_DoesNothing', () => {
    const list = listbox(0)

    revealOption('option-99')

    expect(list.scrollTop).toBe(0)
  })
})
