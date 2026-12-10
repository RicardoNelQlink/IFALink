import type { BrokerContractStatus, BrokerContractSummary } from './brokersApi'

/** E09-R08: the text shown with the Product Provider dropdown of Add contract, word for word. */
export const PROVIDER_EXCLUSION_MESSAGE =
  'If a Product Provider is not in this list, a Contract value is already loaded against it, which can be updated by means of the Edit function'

/** The contract statuses in the order of E09-R08 (domain model 4.10). */
export const CONTRACT_STATUSES: readonly BrokerContractStatus[] = [
  'Contract',
  'SubCode',
  'TransferToIfanet',
  'TransferFromIfanet',
  'Suspended',
  'Terminated',
  'OpenArea',
  'Cancelled',
  'PMCM',
]

/** The labels of the statuses as E09-R08 lists them. */
export const CONTRACT_STATUS_LABELS: Readonly<Record<BrokerContractStatus, string>> = {
  Contract: 'Contract',
  SubCode: 'Sub-Code',
  TransferToIfanet: 'Transfer to IFANET',
  TransferFromIfanet: 'Transfer from IFANET',
  Suspended: 'Suspended',
  Terminated: 'Terminated',
  OpenArea: 'Open Area',
  Cancelled: 'Cancelled',
  PMCM: 'PMCM',
}

/** The label of a status, or the value itself if the API ever sends one this screen does not know. */
export function contractStatusLabel(status: string): string {
  return (CONTRACT_STATUS_LABELS as Readonly<Record<string, string>>)[status] ?? status
}

/**
 * The contract summary of the profile header as text (E09-R01, BA ruling of 2 November 2026): each status that has contracts
 * with its count, in the order the API sends them (the order of the status list), or "No contracts" when there are none.
 */
export function contractSummaryText(summary: BrokerContractSummary): string {
  if (summary.total === 0 || summary.byStatus.length === 0) {
    return 'No contracts'
  }
  return summary.byStatus.map((item) => `${contractStatusLabel(item.status)}: ${String(item.count)}`).join(', ')
}
