import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ViewState from './ViewState.vue'

describe('ViewState', () => {
  it('ViewState_Loading_ShowsBusyStatusAndHidesData', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading' }, slots: { default: '<p>Data</p>' } })

    expect(wrapper.get('[role="status"]').attributes('aria-busy')).toBe('true')
    expect(wrapper.text()).toContain('Loading')
    expect(wrapper.text()).not.toContain('Data')
  })

  it('ViewState_Error_ShowsMessageAndCorrelationIdAndHidesData', () => {
    const wrapper = mount(ViewState, {
      props: { state: 'error', errorMessage: 'The cases could not be loaded.', correlationId: 'abc-123' },
      slots: { default: '<p>Data</p>' },
    })

    expect(wrapper.get('[role="alert"]').text()).toContain('The cases could not be loaded.')
    expect(wrapper.text()).toContain('abc-123')
    expect(wrapper.text()).not.toContain('Data')
  })

  it('ViewState_ErrorWithoutCorrelationId_OmitsReference', () => {
    const wrapper = mount(ViewState, { props: { state: 'error' } })

    expect(wrapper.text()).not.toContain('Reference')
    expect(wrapper.text()).toContain('Something went wrong')
  })

  it('ViewState_ErrorRetryClicked_EmitsRetry', async () => {
    const wrapper = mount(ViewState, { props: { state: 'error' } })

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('ViewState_Empty_ShowsMessageAndActionSlot', () => {
    const wrapper = mount(ViewState, {
      props: { state: 'empty', emptyMessage: 'No cases match the filters.' },
      slots: { 'empty-action': '<button type="button">Clear filters</button>', default: '<p>Data</p>' },
    })

    expect(wrapper.text()).toContain('No cases match the filters.')
    expect(wrapper.text()).toContain('Clear filters')
    expect(wrapper.text()).not.toContain('Data')
  })

  it('ViewState_EmptyWithoutAction_ShowsMessageOnly', () => {
    const wrapper = mount(ViewState, { props: { state: 'empty' } })

    expect(wrapper.text()).toContain('There is nothing to show here yet.')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('ViewState_Data_ShowsDefaultSlotOnly', () => {
    const wrapper = mount(ViewState, { props: { state: 'data' }, slots: { default: '<p>Data</p>' } })

    expect(wrapper.text()).toBe('Data')
    expect(wrapper.find('[role]').exists()).toBe(false)
  })

  it('ViewState_ErrorWithRefusedStatus_ShowsPermissionMessageInPlaceWithoutRetry', () => {
    const wrapper = mount(ViewState, { props: { state: 'error', errorStatus: 403, correlationId: 'abc-123' }, slots: { default: '<p>Data</p>' } })

    expect(wrapper.get('[role="status"]').text()).toContain('You do not have permission to see this.')
    expect(wrapper.text()).toContain('abc-123')
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Data')
  })

  it('ViewState_ErrorWithNotFoundStatus_ShowsNotFoundMessageWithoutRetry', () => {
    const wrapper = mount(ViewState, { props: { state: 'error', errorStatus: 404 } })

    expect(wrapper.text()).toContain('This could not be found.')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('ViewState_ErrorWithServerStatus_KeepsRetry', () => {
    const wrapper = mount(ViewState, { props: { state: 'error', errorStatus: 500 } })

    expect(wrapper.find('button').exists()).toBe(true)
  })
})

describe('IFALink-qe02 ViewState loading placeholders', () => {
  /** True when the element, or an ancestor inside the status wrapper, is hidden from assistive technology. */
  function hiddenFromAssistiveTechnology(element: Element): boolean {
    return element.closest('[aria-hidden="true"]') !== null
  }

  /** Every element of the loading state other than the visually hidden "Loading" text. */
  function placeholderParts(status: Element): Element[] {
    return [...status.querySelectorAll('*')].filter((element) => !element.classList.contains('view-state__sr'))
  }

  it('ViewState_LoadingSlot_RendersInsideTheBusyStatusWithoutTheCard', () => {
    const wrapper = mount(ViewState, {
      props: { state: 'loading' },
      slots: { loading: '<div class="list-shape" aria-hidden="true">Shape</div>', default: '<p>Data</p>' },
    })

    const status = wrapper.get('[role="status"]')
    expect(status.attributes('aria-busy')).toBe('true')
    expect(status.text()).toContain('Loading')
    expect(status.find('.list-shape').exists()).toBe(true)
    expect(status.classes()).not.toContain('view-state')
    expect(wrapper.find('.view-state').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Data')
  })

  it('ViewState_LoadingSlotAndPlaceholder_TheSlotWins', () => {
    const wrapper = mount(ViewState, {
      props: { state: 'loading', placeholder: { shape: 'cards', cards: 3 } },
      slots: { loading: '<div class="list-shape" aria-hidden="true">Shape</div>' },
    })

    expect(wrapper.get('[role="status"]').find('.list-shape').exists()).toBe(true)
    expect(wrapper.findAll('.view-state__card')).toHaveLength(0)
  })

  it('ViewState_LoadingSlot_IsNotRenderedInTheOtherStates', () => {
    for (const state of ['error', 'empty', 'data'] as const) {
      const wrapper = mount(ViewState, { props: { state }, slots: { loading: '<div class="list-shape">Shape</div>', default: '<p>Data</p>' } })

      expect(wrapper.find('.list-shape').exists()).toBe(false)
    }
  })

  it('ViewState_LoadingWithoutPlaceholder_KeepsTheCardWithTwoBars', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading' } })

    const status = wrapper.get('[role="status"]')
    expect(status.classes()).toEqual(['view-state', 'view-state--loading'])
    expect(status.attributes('aria-busy')).toBe('true')
    const bars = status.findAll('.view-state__skeleton')
    expect(bars).toHaveLength(2)
    expect(bars[0]?.classes()).not.toContain('view-state__skeleton--short')
    expect(bars[1]?.classes()).toContain('view-state__skeleton--short')
    expect(bars.every((bar) => bar.attributes('aria-hidden') === 'true')).toBe(true)
  })

  it('ViewState_LoadingWithLinesPlaceholder_IsTheSameAsTheDefault', () => {
    const lines = mount(ViewState, { props: { state: 'loading', placeholder: { shape: 'lines' } } })
    const fallback = mount(ViewState, { props: { state: 'loading' } })

    expect(lines.html()).toBe(fallback.html())
  })

  it('ViewState_LoadingWithRecordPlaceholder_RendersSectionsOfFieldPairsWithoutTheCard', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading', placeholder: { shape: 'record', sections: 3, fields: 4 } } })

    const status = wrapper.get('[role="status"]')
    expect(status.attributes('aria-busy')).toBe('true')
    expect(status.text()).toContain('Loading')
    expect(status.classes()).not.toContain('view-state')
    const sections = status.findAll('.view-state__section')
    expect(sections).toHaveLength(3)
    for (const section of sections) {
      const fields = section.findAll('.view-state__field')
      expect(fields).toHaveLength(4)
      // A heading bar, then a label bar above a value bar for each field.
      expect(section.findAll('.view-state__skeleton')).toHaveLength(1 + 4 * 2)
      expect(fields.every((field) => field.findAll('.view-state__skeleton').length === 2)).toBe(true)
    }
  })

  it('ViewState_LoadingWithRecordPlaceholder_DefaultsToTwoSectionsOfSixFields', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading', placeholder: { shape: 'record' } } })

    const sections = wrapper.findAll('.view-state__section')
    expect(sections).toHaveLength(2)
    expect(sections.map((section) => section.findAll('.view-state__field').length)).toEqual([6, 6])
  })

  it('ViewState_LoadingWithCardsPlaceholder_RendersTheCardsWithATitleAndAFigureBar', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading', placeholder: { shape: 'cards', cards: 3 } } })

    const status = wrapper.get('[role="status"]')
    expect(status.attributes('aria-busy')).toBe('true')
    expect(status.text()).toContain('Loading')
    expect(status.classes()).not.toContain('view-state')
    const cards = status.findAll('.view-state__card')
    expect(cards).toHaveLength(3)
    expect(cards.every((card) => card.findAll('.view-state__skeleton').length === 2)).toBe(true)
  })

  it('ViewState_LoadingWithCardsPlaceholder_DefaultsToFourCards', () => {
    const wrapper = mount(ViewState, { props: { state: 'loading', placeholder: { shape: 'cards' } } })

    expect(wrapper.findAll('.view-state__card')).toHaveLength(4)
  })

  it('ViewState_LoadingPlaceholders_EveryPartIsHiddenFromAssistiveTechnology', () => {
    const shapes = [
      { placeholder: { shape: 'lines' }, part: '.view-state__skeleton' },
      { placeholder: { shape: 'record' }, part: '.view-state__section' },
      { placeholder: { shape: 'cards' }, part: '.view-state__card' },
    ] as const
    for (const { placeholder, part } of shapes) {
      const wrapper = mount(ViewState, { props: { state: 'loading', placeholder } })

      const status = wrapper.get('[role="status"]').element
      expect(status.querySelectorAll(part).length, placeholder.shape).toBeGreaterThan(0)
      const parts = placeholderParts(status)
      expect(parts.filter((part) => !hiddenFromAssistiveTechnology(part)), placeholder.shape).toEqual([])
      expect(status.querySelectorAll('.view-state__sr')).toHaveLength(1)
    }
  })
})
