import { useApi, type DownloadedFile } from '../../api/client'
import type { ReportExport } from './reportsApi'

/** A dataset the caller may export (E12 section 3), as `GET /api/datasets` lists it. */
export interface DatasetSummary {
  code: string
  name: string
  description: string
  /** The configured number of columns; null where it depends on the organisation's data. */
  columnCount: number | null
  /** The names of the filters the dataset takes. */
  filters: string[]
}

/** An export the caller made, from the report execution log. */
export interface DatasetExport {
  code: string
  name: string
  fileName: string
  exportedAt: string
  rowCount: number | null
  /** The filters it was made with, by name. */
  filters: Record<string, string>
}

/** `GET /api/datasets`: the Datasets screen (frame 53). */
export interface DatasetList {
  /** The instant the organisation's figures are as at; null before the first refresh. */
  figuresAsAt: string | null
  datasets: DatasetSummary[]
  recentExports: DatasetExport[]
}

/** One page of a dataset; the screen reads it for the number of rows the file will hold. */
export interface DatasetPage {
  code: string
  name: string
  fileName: string
  figuresAsAt: string | null
  tenantWide: boolean
  totalRows: number
}

/** The filters of a dataset as the route query holds them; an empty string is "not chosen". */
export type DatasetFilters = Record<string, string>

/** The API's route of each dataset, by its code. */
const DATASET_PATHS: Record<string, string> = {
  'dataset-national-report': '/api/datasets/national-report',
  'dataset-brokers': '/api/datasets/brokers',
  'dataset-stats-policy': '/api/datasets/stats-policy',
}

/** The route of a dataset the screen can read and export; undefined for a dataset this build does not know. */
export function datasetPath(code: string): string | undefined {
  return DATASET_PATHS[code]
}

function withFilters(path: string, names: readonly string[], filters: DatasetFilters, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams()
  for (const name of names) {
    const value = filters[name] ?? ''
    if (value !== '') {
      params.set(name, value)
    }
  }
  for (const [name, value] of Object.entries(extra)) {
    params.set(name, value)
  }
  const text = params.toString()
  return text === '' ? path : `${path}?${text}`
}

export function fetchDatasets(signal?: AbortSignal): Promise<DatasetList> {
  return useApi().get<DatasetList>('/api/datasets', signal === undefined ? undefined : { signal })
}

/** Reads the dataset's first row only: the screen needs the number of rows, not the rows. */
export function fetchDatasetSize(dataset: DatasetSummary, filters: DatasetFilters, signal?: AbortSignal): Promise<DatasetPage> {
  const path = datasetPath(dataset.code) ?? ''
  return useApi().get<DatasetPage>(withFilters(path, dataset.filters, filters, { pageSize: '1' }), signal === undefined ? undefined : { signal })
}

/** `POST /api/datasets/{dataset}/export`: the whole dataset as an Excel workbook the API produces; the export is logged. */
export function exportDataset(code: string, filterNames: readonly string[], filters: DatasetFilters): Promise<DownloadedFile> {
  const path = datasetPath(code) ?? ''
  return useApi().downloadPost(withFilters(`${path}/export`, filterNames, filters), undefined)
}

/** The caller's own background exports, the datasets' and the reports' (ADR-0057 decision 9), under `dataset.export`. */
export function fetchDatasetExports(signal?: AbortSignal): Promise<{ exports: ReportExport[] }> {
  return useApi().get<{ exports: ReportExport[] }>('/api/datasets/exports', signal === undefined ? undefined : { signal })
}

/** A Ready export's file under `dataset.export`, streamed by the API after it logs the download (E12-R04, ADR-0063). */
export function downloadDatasetExport(id: string): Promise<DownloadedFile> {
  return useApi().download(`/api/datasets/exports/${encodeURIComponent(id)}/content`)
}

/** True when an export's answer is the background export the API recorded (JSON, no file name), not the workbook. */
export function isQueuedExport(file: DownloadedFile): boolean {
  return file.fileName === null && file.blob.type.includes('json')
}
