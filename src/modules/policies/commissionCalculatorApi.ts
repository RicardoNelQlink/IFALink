import { moneyValue } from '../../format/money'
import { percentFromFraction } from '../../format/percent'
import type { FieldErrors } from '../../api/client'
import { useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/** The policy's values the calculator reads, shown read-only (E16-R14, 07-E16 section 2). */
export interface CommissionPolicyValues {
  providerName: string | null
  providerAbbreviation: string | null
  productName: string | null
  productTypeCode: string | null
  dateOfBirth: string | null
  dateSubmitted: string | null
  dateAccepted: string | null
  policyTermYears: number | null
  monthlyPremium: number | null
  annualPremium: number | null
  singleInvestmentAmount: number | null
  entryType: string | null
  commissionPctTakenByBroker: number | null
}

/** The calculator-specific inputs as stored: the subtypes, the actuals and the manual overrides with their reason. */
export interface CommissionInputs {
  sanlamAdSubtype: string | null
  sanlamAhSubtype: string | null
  cadizAhSubtype: string | null
  actualRevenuePaid: number | null
  finalRevenuePaid: number | null
  submittedActualRevenue: number | null
  lapseRevenue: number | null
  manualAcOverride: number | null
  manualAdOverride: number | null
  manualAhOverride: number | null
  overrideReason: string | null
}

/**
 * The output codes of 07-E16 section 3 as stored (E16-R07): money rounded once to cents; BE, BF and Z whole numbers or null.
 * Units: `ag` is the PP rate as a fraction (0.125 is 12.5%), as the engine uses it (AH = AG × AD); show it with
 * {@link formatPpRate}. `ap` is already a percentage.
 */
export interface CommissionOutputs {
  be: number | null
  bf: number | null
  ag: number
  z: number | null
  aa: number
  ab: number
  ac: number
  ad: number
  ah: number
  ai: number
  ax: number
  aj: number
  al: number
  am: number
  an: number
  ao: number
  ap: number
  manualCommissionRequired: boolean
  manualRevenueRequired: boolean
  manualFeeRequired: boolean
}

/** `GET /api/policies/{id}/commission-calculator` (`commission.calculate`, E16-R14). */
export interface CommissionCalculator {
  id: string
  policyId: number
  policyIdDisplay: string
  policy: CommissionPolicyValues
  inputs: CommissionInputs
  /** The subtype labels offered for the policy's product type; empty where nothing is offered (07-E16 section 2). */
  subtypeOptions: { sanlamAd: string[]; sanlamAh: string[]; cadizAh: string[] }
  /**
   * Calculated, SubmissionDateRequired (E16-R03), NoRateSet, NotCalculated (a record imported without figures, never saved
   * since) or Historical (no current calculation, and the policy has imported historical values, ADR-0059 decision 4); the
   * outputs are null unless Calculated.
   */
  status: 'Calculated' | 'SubmissionDateRequired' | 'NoRateSet' | 'NotCalculated' | 'Historical'
  rateSetVersionId: string | null
  rateSetVersionNo: number | null
  outputs: CommissionOutputs | null
  manualInputRequired: boolean
  /** False until the record is first saved: the figures shown before that are calculated for display only. */
  isStored: boolean
  calculatedAt: string | null
  calculatedByName: string | null
  overrideRecordedAt: string | null
  overrideRecordedByName: string | null
  /** The record's row version, sent back with a save; null while there is no record. */
  version: number | null
  /** The policy's imported historical values, read-only whatever the status; null when it has none (ADR-0059 decisions 1 and 4). */
  historicalOutputs: HistoricalOutputs | null
}

/** Imported historical values by upper-case output code (07-E16 section 3), as stored, and when the import loaded them. */
export interface HistoricalOutputs {
  values: Record<string, number>
  importedAt: string
}

/** `PUT /api/policies/{id}/commission-calculator`: only the calculator's own inputs; the policy's values are refused. */
export interface CommissionCalculatorInput extends CommissionInputs {
  version: number | null
}

export function getCommissionCalculator(policyId: string, signal?: AbortSignal): Promise<CommissionCalculator> {
  return useApi().get<CommissionCalculator>(apiPath('/api/policies', policyId, 'commission-calculator'), signal === undefined ? undefined : { signal })
}

/** Saves the inputs; the API recalculates with the rate set in effect on the submission date and audits the change (E16-R14). */
export function saveCommissionCalculator(policyId: string, input: CommissionCalculatorInput): Promise<CommissionCalculator> {
  return useApi().put<CommissionCalculator>(apiPath('/api/policies', policyId, 'commission-calculator'), input)
}

/** The six output rows of the design (frame 18) with the codes of 07-E16 section 3, in the order shown. */
export const MONEY_OUTPUTS = [
  { code: 'ad', label: 'AD Estimated broker commission', flag: 'manualCommissionRequired' },
  { code: 'ah', label: 'AH Estimated IFAnet revenue', flag: 'manualRevenueRequired' },
  { code: 'ai', label: 'AI Estimated BC commission', flag: null },
  { code: 'ax', label: 'AX Lapse IFAnet revenue', flag: null },
  { code: 'am', label: 'AM Final IFAnet revenue paid', flag: null },
  { code: 'ao', label: 'AO Estimated vs actual', flag: null },
] as const

/**
 * The output codes an imported historical value may carry, in the order of the Outputs panel, with the label of 07-E16
 * section 3 and how the stored value is shown (E16-R07): whole numbers, the PP rate as supplied, AP as a percentage and the
 * rest in rand (they may be negative).
 */
export const HISTORICAL_OUTPUTS = [
  { code: 'BE', label: 'BE Age at submission', kind: 'whole' },
  { code: 'BF', label: 'BF Years to age 75', kind: 'whole' },
  { code: 'AG', label: 'AG PP rate', kind: 'rate' },
  { code: 'Z', label: 'Z Policy term (effective)', kind: 'whole' },
  { code: 'AA', label: 'AA Internal term and other calc', kind: 'money' },
  { code: 'AB', label: 'AB Ovation annual fee', kind: 'money' },
  { code: 'AC', label: 'AC Ovation initial fee', kind: 'money' },
  { code: 'AD', label: 'AD Estimated broker commission', kind: 'money' },
  { code: 'AH', label: 'AH Estimated IFAnet revenue', kind: 'money' },
  { code: 'AI', label: 'AI Estimated BC commission', kind: 'money' },
  { code: 'AX', label: 'AX Lapse IFAnet revenue', kind: 'money' },
  { code: 'AJ', label: 'AJ Estimated revenue net of lapses', kind: 'money' },
  { code: 'AL', label: 'AL Actual revenue converted to commission', kind: 'money' },
  { code: 'AM', label: 'AM Final IFAnet revenue paid', kind: 'money' },
  { code: 'AN', label: 'AN Final revenue net of lapses', kind: 'money' },
  { code: 'AO', label: 'AO Estimated vs actual', kind: 'money' },
  { code: 'AP', label: 'AP Percentage difference', kind: 'percent' },
] as const

export type HistoricalOutputKind = (typeof HISTORICAL_OUTPUTS)[number]['kind']

/** The imported values present, in panel order; a code the screen does not know is shown last under its code, so nothing is hidden. */
export function historicalRows(values: Record<string, number>): { code: string; label: string; kind: HistoricalOutputKind | 'other'; value: number }[] {
  const known: string[] = HISTORICAL_OUTPUTS.map((row) => row.code)
  const rows: { code: string; label: string; kind: HistoricalOutputKind | 'other'; value: number }[] = HISTORICAL_OUTPUTS.flatMap((row) => {
    const value = values[row.code]
    return value === undefined ? [] : [{ code: row.code, label: row.label, kind: row.kind, value }]
  })
  const others = Object.keys(values)
    .filter((code) => !known.includes(code))
    .sort()
    .map((code) => ({ code, label: code, kind: 'other' as const, value: values[code] ?? 0 }))
  return [...rows, ...others]
}

/** What the screen holds while the user types. */
export interface CalculatorFormState {
  sanlamAdSubtype: string
  sanlamAhSubtype: string
  cadizAhSubtype: string
  actualRevenuePaid: string
  finalRevenuePaid: string
  submittedActualRevenue: string
  lapseRevenue: string
  manualAcOverride: string
  manualAdOverride: string
  manualAhOverride: string
  overrideReason: string
}

function text(value: number | string | null): string {
  return value === null ? '' : String(value)
}

/** The form as stored: blanks where nothing was captured. */
export function calculatorForm(inputs: CommissionInputs): CalculatorFormState {
  return {
    sanlamAdSubtype: text(inputs.sanlamAdSubtype),
    sanlamAhSubtype: text(inputs.sanlamAhSubtype),
    cadizAhSubtype: text(inputs.cadizAhSubtype),
    actualRevenuePaid: text(inputs.actualRevenuePaid),
    finalRevenuePaid: text(inputs.finalRevenuePaid),
    submittedActualRevenue: text(inputs.submittedActualRevenue),
    lapseRevenue: text(inputs.lapseRevenue),
    manualAcOverride: text(inputs.manualAcOverride),
    manualAdOverride: text(inputs.manualAdOverride),
    manualAhOverride: text(inputs.manualAhOverride),
    overrideReason: text(inputs.overrideReason),
  }
}

export const OVERRIDE_REASON_MAX_LENGTH = 1000

const LABELS = {
  actualRevenuePaid: 'Actual IFAnet revenue paid',
  finalRevenuePaid: 'Final IFAnet revenue paid',
  submittedActualRevenue: 'Submitted actual revenue (AR)',
  lapseRevenue: 'Lapse IFAnet revenue',
  manualAcOverride: 'Manual AC override',
  manualAdOverride: 'Manual AD override',
  manualAhOverride: 'Manual AH override',
} as const

type MoneyField = keyof typeof LABELS

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * The request from the form, with the errors found before sending: every amount from 0 in rand and cents, and a reason
 * with any manual override (E16-R06), at most 1 000 characters. A subtype is sent only where it is offered. The API
 * repeats every check.
 */
export function calculatorInputFromForm(state: CalculatorFormState, version: number | null): { input: CommissionCalculatorInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  const money = (field: MoneyField): number | null => {
    const value = state[field].trim()
    if (value === '') {
      return null
    }
    const amount = moneyValue(value)
    if (amount === null) {
      errors[field] = [`${LABELS[field]} must be an amount from 0 in rand and cents, such as R 1 284.50.`]
    }
    return amount
  }

  const input: CommissionCalculatorInput = {
    sanlamAdSubtype: blankToNull(state.sanlamAdSubtype),
    sanlamAhSubtype: blankToNull(state.sanlamAhSubtype),
    cadizAhSubtype: blankToNull(state.cadizAhSubtype),
    actualRevenuePaid: money('actualRevenuePaid'),
    finalRevenuePaid: money('finalRevenuePaid'),
    submittedActualRevenue: money('submittedActualRevenue'),
    lapseRevenue: money('lapseRevenue'),
    manualAcOverride: money('manualAcOverride'),
    manualAdOverride: money('manualAdOverride'),
    manualAhOverride: money('manualAhOverride'),
    overrideReason: null,
    version,
  }

  const hasOverride = ['manualAcOverride', 'manualAdOverride', 'manualAhOverride'].some((field) => state[field as MoneyField].trim() !== '')
  const reason = blankToNull(state.overrideReason)
  if (hasOverride && reason === null) {
    errors['overrideReason'] = ['A reason is required with a manual override.']
  } else if (reason !== null && reason.length > OVERRIDE_REASON_MAX_LENGTH) {
    errors['overrideReason'] = [`The reason must be at most ${String(OVERRIDE_REASON_MAX_LENGTH)} characters.`]
  }
  input.overrideReason = hasOverride ? reason : null

  return { input, errors }
}

/**
 * The PP rate (AG) as the API returns it, a fraction, shown as a percentage: 0.125 reads "12.5%", 0.011375 "1.1375%" and
 * 0 "0%". Moved by text, so no binary rounding adds digits (UX-01).
 */
export function formatPpRate(fraction: number): string {
  return percentFromFraction(fraction) ?? '–'
}
