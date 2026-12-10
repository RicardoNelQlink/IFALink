/**
 * The settings of the deployed-environment smoke suite (IFA-004), read from the environment only and never committed.
 * See e2e-deployed/README.md for how to run it.
 *
 * The suite is opt-in: without IFALINK_SMOKE_BASE_URL and IFALINK_SMOKE_ENVIRONMENT every test is skipped with the reason.
 * It never runs against production by default: an environment named prod or production is refused unless
 * IFALINK_SMOKE_ALLOW_PRODUCTION carries the exact confirmation below, which no default and no committed file sets.
 */
import { join, resolve } from 'node:path'

export const PRODUCTION_CONFIRMATION = 'yes, run the smoke suite against production'

const PRODUCTION_NAMES = new Set(['prod', 'production', 'live'])

export interface SmokeSettings {
  /** The web application's address, https (http only for localhost). */
  baseUrl: string
  /** The environment's name, for the report and the production guard, for example `uat`. */
  environment: string
  /** The folder holding the saved sessions of the test accounts (never committed; ignored by Git). */
  stateDir: string
  /** An API path the restricted account may not use (default: the user administration list). */
  refusedApiPath: string
  /** An export the primary account may run that answers with a file, for example a report's export. */
  exportPath: string | undefined
  /** An export the API queues as a background job (a large dataset), whose outcome the suite waits for. */
  jobExportPath: string | undefined
  /** A document the primary account may open. */
  documentId: string | undefined
  /** How long to wait for the background job, in seconds (default 300). */
  jobTimeoutSeconds: number
}

function value(name: string): string | undefined {
  const raw = process.env[name]?.trim()
  return raw === undefined || raw === '' ? undefined : raw
}

/** Why the suite cannot run here, or null when it can. */
export function skipReason(): string | null {
  const baseUrl = value('IFALINK_SMOKE_BASE_URL')
  const environment = value('IFALINK_SMOKE_ENVIRONMENT')?.toLowerCase()
  if (baseUrl === undefined || environment === undefined) {
    return 'deployed smoke suite not configured: set IFALINK_SMOKE_BASE_URL and IFALINK_SMOKE_ENVIRONMENT (e2e-deployed/README.md)'
  }
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    return `IFALINK_SMOKE_BASE_URL is not an address: ${baseUrl}`
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !local) {
    return 'IFALINK_SMOKE_BASE_URL must be https'
  }
  if (PRODUCTION_NAMES.has(environment) && value('IFALINK_SMOKE_ALLOW_PRODUCTION') !== PRODUCTION_CONFIRMATION) {
    return `refusing to run against ${environment}: the smoke suite never runs against production by default (e2e-deployed/README.md)`
  }
  return null
}

export function settings(): SmokeSettings {
  const timeout = Number(value('IFALINK_SMOKE_JOB_TIMEOUT_SECONDS') ?? '300')
  return {
    baseUrl: value('IFALINK_SMOKE_BASE_URL') ?? '',
    environment: value('IFALINK_SMOKE_ENVIRONMENT')?.toLowerCase() ?? '',
    stateDir: resolve(value('IFALINK_SMOKE_STATE_DIR') ?? '.smoke-auth'),
    refusedApiPath: value('IFALINK_SMOKE_REFUSED_API_PATH') ?? '/api/admin/users',
    exportPath: value('IFALINK_SMOKE_EXPORT_PATH'),
    jobExportPath: value('IFALINK_SMOKE_JOB_EXPORT_PATH'),
    documentId: value('IFALINK_SMOKE_DOCUMENT_ID'),
    jobTimeoutSeconds: Number.isFinite(timeout) && timeout > 0 ? timeout : 300,
  }
}

/** The test accounts: `primary` may read, write and export; `restricted` lacks the administration permissions. */
export type SmokeAccount = 'primary' | 'restricted'

export function statePath(account: SmokeAccount): string {
  return join(settings().stateDir, `${account}.json`)
}
