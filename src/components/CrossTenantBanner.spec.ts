import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CrossTenantSession } from '../stores/session'
import CrossTenantBanner from './CrossTenantBanner.vue'

const EXPIRES = Date.parse('2026-11-05T09:00:00Z')

const VIEW: CrossTenantSession = {
  selectionId: '00000000-0000-4000-8000-0000000000f1',
  tenantId: '00000000-0000-4000-8000-0000000000c1',
  tenantCode: 'ALPHA',
  tenantName: 'Alpha Brokers',
  expiresAt: '2026-11-05T09:00:00Z',
}

describe('CrossTenantBanner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('Shown_NamesTheTenantSaysReadOnlyAndRecorded_AndCannotBeDismissed', () => {
    const wrapper = mount(CrossTenantBanner, { props: { view: VIEW, now: () => EXPIRES - 59 * 60_000 } })

    const region = wrapper.get('section[aria-label="Tenant view"]')
    expect(region.text()).toContain('Alpha Brokers')
    expect(region.text()).toContain('(ALPHA)')
    expect(region.text()).toContain('read-only')
    expect(region.text()).toContain('recorded')
    expect(wrapper.findAll('button').map((item) => item.text())).toEqual(['End view'])
    expect(wrapper.text()).not.toContain('Dismiss')
  })

  it('TimeRemaining_CountsDownEverySecond', async () => {
    let now = EXPIRES - (10 * 60_000 + 5_000)
    const wrapper = mount(CrossTenantBanner, { props: { view: VIEW, now: () => now } })
    expect(wrapper.get('[role="timer"]').text()).toBe('Time remaining: 10:05')

    now += 6_000
    await vi.advanceTimersByTimeAsync(1_000)

    expect(wrapper.get('[role="timer"]').text()).toBe('Time remaining: 9:59')
    expect(wrapper.get('time').attributes('datetime')).toBe(VIEW.expiresAt)
  })

  it('Expired_SaysSoAndAnnouncesItOnce', async () => {
    let now = EXPIRES - 1_500
    const wrapper = mount(CrossTenantBanner, { props: { view: VIEW, now: () => now } })

    now = EXPIRES + 1_000
    await vi.advanceTimersByTimeAsync(3_000)

    expect(wrapper.get('[role="timer"]').text()).toBe('The view has expired.')
    expect(wrapper.emitted('expired')).toHaveLength(1)
  })

  it('EndView_Clicked_AsksToEnd_AndIsDisabledWhileBusy', async () => {
    const wrapper = mount(CrossTenantBanner, { props: { view: VIEW, now: () => EXPIRES - 60_000 } })

    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('end')).toHaveLength(1)

    await wrapper.setProps({ busy: true, errorMessage: 'The view could not be ended.' })
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[role="alert"]').text()).toBe('The view could not be ended.')
  })
})
