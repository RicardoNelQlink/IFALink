import { onMounted, ref, type Ref } from 'vue'
import type { SelectOption } from '../../../components/SelectInput.vue'
import { CASE_RULE, loadSlaRules, TASK_TEMPLATE_RULE, type SlaRule } from './slaRules'

export interface SlaChoices {
  /** "No SLA" first, then the active rules that task templates may use: task template rules only. */
  options: Ref<SelectOption[]>
  /** "No SLA" first, then the active rules a Servicing or Quotes set may use as its case SLA: case rules only. */
  caseOptions: Ref<SelectOption[]>
  /** The name and length of a rule, or undefined when the rule is not known (or could not be read). */
  labelOf: (id: string | null) => string | undefined
  /** False when the rules could not be read, for example without the SLA rules permission. */
  available: Ref<boolean>
}

export function slaLabel(rule: SlaRule): string {
  return `${rule.name} (${String(rule.businessDays)} business ${rule.businessDays === 1 ? 'day' : 'days'})`
}

/**
 * The SLA rules a task template or set can refer to. The API offers no picker for them, so they are
 * read from the SLA rules administration list, which needs the SLA rules permission.
 */
export function useSlaChoices(): SlaChoices {
  const rules = ref<SlaRule[]>([])
  const options = ref<SelectOption[]>([{ value: '', label: 'No SLA' }])
  const caseOptions = ref<SelectOption[]>([{ value: '', label: 'No SLA' }])
  const available = ref(true)
  const choices = (appliesTo: string): SelectOption[] => [
    { value: '', label: 'No SLA' },
    ...rules.value.filter((rule) => rule.isActive && rule.appliesTo === appliesTo).map((rule) => ({ value: rule.id, label: slaLabel(rule) })),
  ]

  onMounted(async () => {
    try {
      rules.value = (await loadSlaRules(undefined, 'inline')).items
      options.value = choices(TASK_TEMPLATE_RULE)
      caseOptions.value = choices(CASE_RULE)
    } catch {
      available.value = false
    }
  })

  return { options, caseOptions, available, labelOf: (id) => { const found = rules.value.find((rule) => rule.id === id); return found === undefined ? undefined : slaLabel(found) } }
}
