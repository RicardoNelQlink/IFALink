import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function source(file: string): string {
  return readFileSync(resolve(__dirname, '..', file), 'utf8')
}

describe('Motion (IFALink-qe10)', () => {
  it('Motion_Tokens_DurationsAndEasingAreDefinedOnce', () => {
    const tokens = source('styles/tokens.css')

    expect(tokens).toMatch(/--motion-duration-short:\s*150ms;/)
    expect(tokens).toMatch(/--motion-duration-medium:\s*200ms;/)
    expect(tokens).toMatch(/--motion-easing:\s*[^;]+;/)
  })

  it('Motion_BaseCss_ReducedMotionTurnsTheTransitionsAndAnimationsOff', () => {
    const base = source('styles/base.css')
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([^@]*?)\n\}/.exec(base)?.[1] ?? ''

    expect(block).toContain('.motion-dialog')
    expect(block).toContain('.motion-panel-enter-active')
    expect(block).toContain('.data-table__row')
    expect(block).toMatch(/transition-duration:\s*0s\s*!important/)
    expect(block).toMatch(/animation-duration:\s*0s\s*!important/)
  })

  it.each([
    ['components/ConfirmDialog.vue', 'motion-dialog'],
    ['components/SessionTimeoutDialog.vue', 'motion-dialog'],
    ['components/AccountMenu.vue', 'motion-panel'],
    ['modules/notifications/NotificationPanel.vue', 'motion-panel'],
  ])('Motion_Component_%s_UsesTheSharedTransitionClasses', (file, name) => {
    const text = source(file)

    expect(text).toContain('<Transition')
    expect(text).toContain(name)
    expect(text).not.toMatch(/\d\s*ms\b/)
  })

  it('Motion_BaseCss_TransitionsUseTheTokensAndNoLiteralDuration', () => {
    const base = source('styles/base.css')

    expect(base).toContain('var(--motion-duration-medium)')
    expect(base).toContain('var(--motion-duration-short)')
    expect(base).toContain('var(--motion-easing)')
    expect(base).not.toMatch(/transition:[^;]*\d+m?s\b(?!\s*!important)/)
  })

  it('Motion_DataTable_RowsFadeInWithTheTokensAndKeepTheLiveHighlight', () => {
    const table = source('components/DataTable.vue')

    expect(table).toMatch(/animation:\s*data-table-row-in var\(--motion-duration-short\) var\(--motion-easing\)/)
    expect(table).toContain('data-table__row--live')
    expect(table).not.toMatch(/data-table-row-in[^;]*\d+ms/)
  })
})
