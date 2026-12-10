import type { SelectOption } from '../../../components/SelectInput.vue'

/** A record of any master data kind, as the API returns it: the shared fields plus the kind's own. */
export interface MasterRecord {
  id: string
  code: string
  isActive: boolean
  /** Sent back on update; a stale one is refused with 409 `concurrency.stale`. */
  version: number
  [field: string]: string | number | boolean | null
}

export interface MasterPage {
  items: MasterRecord[]
  nextCursor: string | null
}

/** The values a route supplies to a nested kind: the provider of a product, the list of a reference value. */
export type KindContext = Readonly<Record<string, string>>

export type FieldType = 'text' | 'number' | 'select' | 'lookup' | 'checkbox' | 'date'

export interface FieldDefinition {
  /** The property name in the API's request and response. */
  key: string
  label: string
  type: FieldType
  required?: boolean
  /** Longest text the API accepts (docs/spec/01-domain-model.md); also the input's limit. */
  maxlength?: number
  hint?: string
  /** `email` for an address field; the default is text. */
  inputType?: 'text' | 'email'
  /** The choices of a `select` field (the empty choice is added by the form). */
  options?: readonly SelectOption[]
  /** The lookup list a `lookup` field chooses from (`GET /api/lookups/{list}`). */
  list?: string
  /** Narrows the `staff` list to one role type. */
  roleType?: string
  /** The field shows, and is sent, only while another field holds this value. */
  showWhen?: { field: string; value: string }
  /** Set by the system and shown only: never edited and never sent (the Original Branch, E02-R19). */
  readonly?: boolean
  /** The step of a `number` field; whole numbers unless set (`0.01` for an amount of money). */
  step?: string
}

export interface ColumnDefinition {
  /** The record property shown, and the column's key in the table. */
  key: string
  label: string
  /** The API sort field this column sorts by; omit for a column that cannot be sorted. */
  sort?: string
  /** Text for the cell when the plain property is not enough (a full name from two properties). */
  text?: (record: MasterRecord) => string
}

export interface FilterDefinition {
  /** The query parameter, in the route and in the API request. */
  key: string
  label: string
  /** Fixed choices; a lookup filter takes its choices from the list. */
  options?: readonly SelectOption[]
  list?: string
  /** Wording of the "everything" choice, for example "All regions". */
  allLabel: string
}

export interface FieldGroup {
  title: string
  keys: readonly string[]
}

/** The extra sections a kind's page carries beyond its form. */
export type KindExtra = 'products'

/** A back link from a nested kind to the record that owns it. */
export interface ParentLink {
  label: string
  to: (context: KindContext) => string
}

export interface KindConfig {
  id: string
  singular: string
  plural: string
  /** The heading and menu label of the kind's list when it is not the plural (client ruling of 18 November 2026: "Product Providers and Products"). */
  heading?: string
  /** The code that shows the screens; the API enforces it again (docs/spec/02-roles-and-permissions.md). */
  permission: string
  /** Hub card text. */
  description: string
  /** On the Administration hub. */
  hub: boolean
  /** The context a route must supply (`providerId`, `list`); empty for a top-level kind. */
  params: readonly string[]
  /** The browser path of the kind's list. */
  uiPath: (context: KindContext) => string
  /** The browser path of one record, and of the page that adds one. */
  recordPath: (context: KindContext, id: string) => string
  newPath: (context: KindContext) => string
  /** The API collection path; identifiers inside it go through `apiPath`. */
  apiPath: (context: KindContext) => string
  /** Where Back and the breadcrumb lead from a nested kind. */
  parent?: ParentLink
  /** The record's title on its page. */
  nameOf: (record: MasterRecord) => string
  searchLabel: string
  /** The sort the list opens with; the first of the column sort fields unless the API says otherwise. */
  defaultSort: string
  columns: readonly ColumnDefinition[]
  filters: readonly FilterDefinition[]
  fields: readonly FieldDefinition[]
  groups: readonly FieldGroup[]
  extra?: KindExtra
  /**
   * The change history of the kind (BA ruling 2 November 2026, IFALink-k8a), set for the configuration kept under
   * `config.masterdata.manage`: every write of such a kind carries the reason for the change, and its screens show the history.
   */
  history?: { path: string; subject: string }
  /** How the code is described to the user on a new record. */
  codeNote: string
  /** A sentence about the kind shown under its list, after the count of the records shown (Figma frames 14k, 14l). */
  listNote?: string
}
