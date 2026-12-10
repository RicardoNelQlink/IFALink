import { describe, expect, it } from 'vitest'
import { PRIORITIES, PRIORITY_OPTIONS, templateDraftOf } from './taskTemplates'

describe('task template priorities', () => {
  it('IFALink_kh3_Priorities_AreLowMediumAndHigh', () => {
    expect(PRIORITIES).toEqual(['Low', 'Medium', 'High'])
    expect(PRIORITY_OPTIONS.map((option) => option.label)).toEqual(['Low', 'Medium', 'High'])
  })

  it('IFALink_kh3_NewTemplateDraft_StartsAtMedium', () => {
    expect(templateDraftOf(null, 3).defaultPriority).toBe('Medium')
  })
})
