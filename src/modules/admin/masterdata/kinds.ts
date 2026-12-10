import type { SelectOption } from '../../../components/SelectInput.vue'
import { apiPath, GUID_PARAM } from '../../../api/path'
import type { ColumnDefinition, FieldDefinition, FilterDefinition, KindConfig } from './types'

/**
 * What each master data kind looks like to the generic engine: the routes, the permission, the
 * columns, filters and form fields (docs/spec/05-E02-master-data-and-configuration.md, lengths from
 * docs/spec/01-domain-model.md). The code of a record is never a field: it is generated (E02-R02).
 */

const NAME_MAX = 150
const PERSON_NAME_MAX = 100
const EMAIL_MAX = 254
const PHONE_MAX = 20
const LEGACY_MAX = 50
const ADDRESS_MAX = 500
const POSTAL_CODE_MAX = 10
const COMMENTS_MAX = 4000

/** E02-R18 (BA ruling 28 October 2026 (12)). */
export const PARENT_BROKERAGE_HINT = 'One level only: a parent cannot have a parent of its own. Informational; it gives nobody access to the other brokerage.'

/** E02-R19, FR10.7. */
export const ORIGINAL_BRANCH_HINT = 'Blank until the branch first changes. It cannot then be edited.'

const MASTER_DATA = 'config.masterdata.manage'
const ADMIN = '/api/admin'

function labelled(values: readonly (readonly [string, string])[]): readonly SelectOption[] {
  return values.map(([value, label]) => ({ value, label }))
}

/** The business entity types of a brokerage, as the API names them (BRS Membership screen). */
export const BUSINESS_ENTITY_TYPES = labelled([
  ['RegisteredCompany', 'Registered Company'],
  ['SoleProprietor', 'Sole Proprietor'],
  ['Partnership', 'Partnership'],
  ['CloseCorporation', 'Close Corporation'],
  ['Other', 'Other'],
])

export const STATUSES_IN_FSP = labelled([
  ['KeyIndividualPrincipal', 'Key Individual/Principal'],
  ['RepresentativeSubAgent', 'Representative/Sub-Agent'],
])

/** The business roles of staff records (E02-R22): the Broker Consultant is the Sales Broker Consultant. */
export const STAFF_ROLE_TYPES = labelled([
  ['MarketingAssistant', 'Marketing Assistant'],
  ['BrokerConsultant', 'Broker Consultant'],
  ['BrokerSalesDeskConsultant', 'Broker Sales Desk Consultant'],
  ['BrokerSalesDeskManager', 'Broker Sales Desk Manager'],
  ['AdministrationManager', 'Administration Manager'],
  ['BusinessInformationManager', 'Business Information Manager'],
  ['GeneralAssistant', 'General Assistant'],
  ['LicenceHolder', 'Licence Holder'],
  ['SalesManager', 'Sales Manager'],
  ['FinanceManager', 'Finance Manager'],
  ['Other', 'Other'],
])

/** E02-C02: the one branch rule of the Broker Sales Desk Consultant, which the API enforces on save. */
export const STAFF_BRANCH_HINT = 'Required for a Broker Sales Desk Consultant, who belongs to exactly one branch.'


/** Domain model 5.1, OI-67: the provider flag a broker contract with status PMCM needs (E09-R08). */
export const PMCM_HINT = 'Only a provider with this ticked can hold a broker contract with status PMCM.'

export const SUBMISSION_MODES = labelled([
  ['Manual', 'Manual'],
  ['Api', 'API'],
])

/**
 * The calculator's product types (docs/spec/07-E16-commissions-calculator.md, reference tables).
 * The API validates against the same list but offers no endpoint that serves it.
 */
const PRODUCT_TYPE_NAMES: Readonly<Record<string, string>> = {
  L: 'Life',
  DL: 'Deferred Life',
  AU: 'Alt Upgrade',
  SI: 'Single Investment',
  MP: 'Masterplan',
  DW: 'Dreamweaver',
}

export const PRODUCT_TYPE_CODES: readonly string[] = [
  'L', 'DL', 'AU', 'RI', 'SI', 'RA', 'OM', 'OL', 'O', 'CS', 'LM', 'RASP', 'MP', 'DW', 'VISION', 'BPE', 'IP',
  'Hollard Life MLM', 'FedGroup', 'FedGroup Endowment', 'FedGroup GRR', 'FedGroup GRC', 'Cadiz', 'Investec',
  'HL Invest', 'Sanlam', 'Strat Wealth', 'S-PROV', 'ICR',
]

/** The display name of a product type; the code itself where the specification names none. */
export function productTypeName(code: string): string {
  return PRODUCT_TYPE_NAMES[code] ?? code
}

/** The editable reference lists (E02-R08) by the name the API serves them under. */
/**
 * The editable reference lists. A `closed` list offers exactly the values the specification sets (E09-R15, E09-AC12; BA ruling
 * 3 November 2026): the screens offer no Add, Deactivate or Reactivate for it, and the API refuses them again.
 */
export const REFERENCE_LISTS: readonly { name: string; label: string; description: string; closed?: true }[] = [
  { name: 'servicing-types', label: 'Servicing types', description: 'The kinds of servicing request a case can be raised for.' },
  { name: 'priorities', label: 'Priorities', description: 'Priority of a case or task.' },
  { name: 'training-providers', label: 'Training providers', description: 'Providers a broker training is recorded against. Empty until values are added.' },
  { name: 'document-types', label: 'Document types', description: 'The type a stored document is filed under.' },
  { name: 'business-entity-types', label: 'Business entity types', description: 'Entity types offered on a brokerage.' },
  { name: 'titles', label: 'Titles', description: 'Personal titles.' },
  { name: 'statuses-in-fsp', label: 'Statuses in FSP', description: 'A broker’s standing in the financial services provider.' },
  { name: 'broker-classifications', label: 'Broker classifications', description: 'Classification offered on a broker, for example A (+R1 000 000).', closed: true },
  { name: 'broker-statuses', label: 'Broker statuses', description: 'Status offered on a broker: Active or Inactive.', closed: true },
]

export function referenceListLabel(name: string): string {
  return REFERENCE_LISTS.find((list) => list.name === name)?.label ?? name
}

/** Whether the reference list is closed to new values (E09-R15): its values' names and order stay editable. */
export function isClosedReferenceList(name: string): boolean {
  return REFERENCE_LISTS.find((list) => list.name === name)?.closed === true
}

const REFERENCE_LIST_PATTERN = REFERENCE_LISTS.map((list) => list.name).join('|')

const legacyReference: FieldDefinition = {
  key: 'legacyReference',
  label: 'Legacy reference',
  type: 'text',
  maxlength: LEGACY_MAX,
  hint: 'The identifier from the system the record was migrated from. Kept for traceability; never used as an identifier here.',
}

const NAME_BY: ColumnDefinition = { key: 'name', label: 'Name', sort: 'name' }
const CODE: ColumnDefinition = { key: 'code', label: 'Code', sort: 'code' }

function text(key: string, label: string, maxlength: number, extra: Partial<FieldDefinition> = {}): FieldDefinition {
  return { key, label, type: 'text', maxlength, ...extra }
}

function lookup(key: string, label: string, list: string, extra: Partial<FieldDefinition> = {}): FieldDefinition {
  return { key, label, type: 'lookup', list, ...extra }
}

function lookupFilter(key: string, label: string, list: string, all: string): FilterDefinition {
  return { key, label, list, allLabel: all }
}

const nameField = text('name', 'Name', NAME_MAX, { required: true })

function simple(
  id: string,
  singular: string,
  plural: string,
  segment: string,
  description: string,
  permission = MASTER_DATA,
): Pick<KindConfig, 'id' | 'singular' | 'plural' | 'permission' | 'description' | 'hub' | 'params' | 'uiPath' | 'recordPath' | 'newPath' | 'apiPath' | 'nameOf' | 'codeNote' | 'defaultSort'> {
  return {
    id,
    singular,
    plural,
    permission,
    description,
    hub: true,
    params: [],
    uiPath: () => `/admin/${segment}`,
    recordPath: (_context, recordId) => `/admin/${segment}/${recordId}`,
    newPath: () => `/admin/${segment}/new`,
    apiPath: () => `${ADMIN}/${segment}`,
    nameOf: (record) => String(record['name'] ?? ''),
    codeNote: `The code is generated when the ${singular} is saved.`,
    defaultSort: 'name',
  }
}

/** The change history of a kind of master data (IFALink-k8a; brokerages, brokers and group schemes: IFALink-kau). */
function historyOf(segment: string, subject: string): { path: string; subject: string } {
  return { path: `${ADMIN}/${segment}/history`, subject }
}

const regions: KindConfig = {
  ...simple('regions', 'region', 'regions', 'regions', 'Regions that group branches.'),
  history: historyOf('regions', 'the regions'),
  searchLabel: 'Search by name or code',
  columns: [NAME_BY, CODE],
  filters: [],
  fields: [nameField, legacyReference],
  groups: [{ title: 'Details', keys: ['name', 'legacyReference'] }],
}

const branches: KindConfig = {
  ...simple('branches', 'branch', 'branches', 'branches', 'Branches, each in a region.'),
  history: historyOf('branches', 'the branches in your scope'),
  searchLabel: 'Search by name or code',
  columns: [NAME_BY, CODE, { key: 'abbreviation', label: 'Abbreviation' }, { key: 'regionId', label: 'Region' }],
  filters: [lookupFilter('regionId', 'Region', 'regions', 'All regions')],
  // E02-R20: the IFANET Branch sheet fields, all optional.
  fields: [
    nameField,
    text('abbreviation', 'Abbreviation', 20),
    lookup('regionId', 'Region', 'regions'),
    text('area', 'Area', 100),
    text('crmId', 'CRM id', 50),
    text('licenceHolderName', 'Licence holder name', PERSON_NAME_MAX),
    text('licenceHolderSurname', 'Licence holder surname', PERSON_NAME_MAX),
    text('registeredCompanyName', 'Registered company name', NAME_MAX),
    text('tradingName', 'Trading name', NAME_MAX),
    text('registrationNumber', 'Registration number', 30),
    text('vatNumber', 'VAT number', 20),
    text('telAreaCode', 'Telephone area code', PHONE_MAX),
    text('tel', 'Telephone', PHONE_MAX),
    text('cell', 'Cell', PHONE_MAX),
    text('faxAreaCode', 'Fax area code', PHONE_MAX),
    text('fax', 'Fax', PHONE_MAX),
    text('email', 'E-mail address', EMAIL_MAX, { inputType: 'email' }),
    text('physicalAddress', 'Physical address', ADDRESS_MAX),
    text('postalAddress', 'Postal address', ADDRESS_MAX),
    text('postalCode', 'Postal code', POSTAL_CODE_MAX),
    legacyReference,
  ],
  groups: [
    { title: 'Details', keys: ['name', 'abbreviation', 'regionId', 'area', 'crmId', 'legacyReference'] },
    { title: 'Licence holder and company', keys: ['licenceHolderName', 'licenceHolderSurname', 'registeredCompanyName', 'tradingName', 'registrationNumber', 'vatNumber'] },
    { title: 'Contact and address', keys: ['telAreaCode', 'tel', 'cell', 'faxAreaCode', 'fax', 'email', 'physicalAddress', 'postalAddress', 'postalCode'] },
  ],
}

const brokerages: KindConfig = {
  ...simple('brokerages', 'brokerage', 'brokerages', 'brokerages', 'Brokerages and their registration, contact and address details.', 'brokerage.manage'),
  history: historyOf('brokerages', 'the brokerages in your scope'),
  searchLabel: 'Search by name or code',
  columns: [NAME_BY, CODE, { key: 'branchId', label: 'Branch' }, { key: 'originalBranchId', label: 'Original Branch' }],
  filters: [lookupFilter('branchId', 'Branch', 'branches', 'All branches')],
  listNote: 'Original Branch is set on the first branch change and cannot be edited; the parent brokerage is on the brokerage record.',
  fields: [
    nameField,
    lookup('branchId', 'Branch', 'branches', { required: true }),
    text('fspRegistrationNo', 'FSP registration number', 30),
    { key: 'businessEntityType', label: 'Business entity type', type: 'select', options: BUSINESS_ENTITY_TYPES },
    text('businessEntityOther', 'Other business entity type', 100, { showWhen: { field: 'businessEntityType', value: 'Other' } }),
    text('telephone', 'Telephone', PHONE_MAX),
    text('fax', 'Fax', PHONE_MAX),
    text('physicalAddress', 'Physical address', ADDRESS_MAX),
    text('physicalCode', 'Physical code', POSTAL_CODE_MAX),
    text('postalAddress', 'Postal address', ADDRESS_MAX),
    text('postalCode', 'Postal code', POSTAL_CODE_MAX),
    // E02-R18, E02-R19: the parent (one level, informational only), the Original Branch and the IFANET Brokerage fields.
    lookup('parentBrokerageId', 'Parent brokerage', 'brokerages', { hint: PARENT_BROKERAGE_HINT }),
    lookup('originalBranchId', 'Original Branch', 'branches', { readonly: true, hint: ORIGINAL_BRANCH_HINT }),
    text('principalName', 'Principal name', PERSON_NAME_MAX),
    text('principalSurname', 'Principal surname', PERSON_NAME_MAX),
    text('companyName', 'Company name', NAME_MAX),
    text('companyNumber', 'Company number', 30),
    text('area', 'Area', 100),
    text('cell', 'Cell', PHONE_MAX),
    text('email', 'E-mail address', EMAIL_MAX, { inputType: 'email' }),
    text('comments', 'Comments', COMMENTS_MAX),
    legacyReference,
  ],
  groups: [
    { title: 'Details', keys: ['name', 'branchId', 'originalBranchId', 'parentBrokerageId', 'fspRegistrationNo', 'businessEntityType', 'businessEntityOther', 'area', 'legacyReference'] },
    { title: 'Principal and company', keys: ['principalName', 'principalSurname', 'companyName', 'companyNumber'] },
    { title: 'Contact and address', keys: ['telephone', 'cell', 'fax', 'email', 'physicalAddress', 'physicalCode', 'postalAddress', 'postalCode'] },
    { title: 'Comments', keys: ['comments'] },
  ],
}

const brokers: KindConfig = {
  ...simple('brokers', 'broker', 'brokers', 'brokers', 'The basic broker record: name, contact details, brokerage, branch, classification and status.', 'broker.manage'),
  history: historyOf('brokers', 'the brokers in your scope'),
  nameOf: (record) => `${String(record['firstNames'] ?? '')} ${String(record['surname'] ?? '')}`.trim(),
  searchLabel: 'Search by surname or code',
  defaultSort: 'surname',
  columns: [
    { key: 'surname', label: 'Name', sort: 'surname', text: (record) => `${String(record['firstNames'] ?? '')} ${String(record['surname'] ?? '')}`.trim() },
    CODE,
    { key: 'brokerageId', label: 'Brokerage' },
    { key: 'branchId', label: 'Branch' },
  ],
  filters: [
    lookupFilter('brokerageId', 'Brokerage', 'brokerages', 'All brokerages'),
    lookupFilter('branchId', 'Branch', 'branches', 'All branches'),
    lookupFilter('classificationId', 'Classification', 'broker-classifications', 'All classifications'),
    lookupFilter('statusId', 'Broker status', 'broker-statuses', 'All broker statuses'),
  ],
  fields: [
    text('firstNames', 'First names', PERSON_NAME_MAX, { required: true }),
    text('surname', 'Surname', PERSON_NAME_MAX, { required: true }),
    text('knownAs', 'Known as', PERSON_NAME_MAX),
    lookup('brokerageId', 'Brokerage', 'brokerages', { required: true }),
    lookup('branchId', 'Branch', 'branches', { required: true }),
    { key: 'statusInFsp', label: 'Status in FSP', type: 'select', options: STATUSES_IN_FSP },
    lookup('classificationId', 'Classification', 'broker-classifications'),
    lookup('statusId', 'Broker status', 'broker-statuses'),
    lookup('brokerConsultantStaffId', 'Broker Consultant', 'staff', { roleType: 'BrokerConsultant' }),
    lookup('marketingAssistantStaffId', 'Marketing Assistant', 'staff', { roleType: 'MarketingAssistant' }),
    text('email', 'E-mail address', EMAIL_MAX, { inputType: 'email' }),
    text('cellPhone', 'Cell phone', PHONE_MAX),
    text('telephone', 'Telephone', PHONE_MAX),
    legacyReference,
  ],
  groups: [
    { title: 'Details', keys: ['firstNames', 'surname', 'knownAs', 'brokerageId', 'branchId', 'statusInFsp', 'classificationId', 'statusId', 'brokerConsultantStaffId', 'marketingAssistantStaffId', 'legacyReference'] },
    { title: 'Contact details', keys: ['email', 'cellPhone', 'telephone'] },
  ],
}

const staff: KindConfig = {
  ...simple('staff', 'staff record', 'staff records', 'staff', 'Marketing Assistants, Broker Consultants and the other staff roles.'),
  history: historyOf('staff', 'the staff records'),
  nameOf: (record) => String(record['fullName'] ?? ''),
  searchLabel: 'Search by name or code',
  columns: [{ key: 'fullName', label: 'Name', sort: 'name' }, CODE, { key: 'roleType', label: 'Business role' }, { key: 'branchId', label: 'Branch' }],
  filters: [
    { key: 'roleType', label: 'Business role', options: STAFF_ROLE_TYPES, allLabel: 'All business roles' },
    lookupFilter('branchId', 'Branch', 'branches', 'All branches'),
  ],
  fields: [
    text('fullName', 'Full name', NAME_MAX, { required: true }),
    { key: 'roleType', label: 'Business role', type: 'select', required: true, options: STAFF_ROLE_TYPES },
    lookup('branchId', 'Branch', 'branches', { hint: STAFF_BRANCH_HINT }),
    text('email', 'E-mail address', EMAIL_MAX, { inputType: 'email' }),
    text('phone', 'Phone', PHONE_MAX),
    legacyReference,
  ],
  groups: [
    { title: 'Details', keys: ['fullName', 'roleType', 'branchId', 'legacyReference'] },
    { title: 'Contact details', keys: ['email', 'phone'] },
  ],
}

const groupSchemes: KindConfig = {
  ...simple('group-schemes', 'group scheme', 'group schemes', 'group-schemes', 'Group schemes with their scheme number, dates, broker, branch, provider and amount.', 'groupscheme.manage'),
  history: historyOf('group-schemes', 'the group schemes in your scope'),
  searchLabel: 'Search by name or code',
  columns: [NAME_BY, CODE, { key: 'schemeNumber', label: 'Scheme number' }, { key: 'brokerageId', label: 'Brokerage' }],
  filters: [lookupFilter('brokerageId', 'Brokerage', 'brokerages', 'All brokerages')],
  // E02-R01: group schemes are kept under groupscheme.manage, which the System Administrator, the Operational Manager and the
  // Marketing Assistant hold (BA decision 26 October 2026).
  listNote: 'Maintained by the System Administrator, Operational Manager and Marketing Assistant.',
  // E02-R21: the 11 IFANET Group Scheme sheet fields, all optional.
  fields: [
    nameField,
    text('schemeNumber', 'Scheme number', 30),
    lookup('brokerageId', 'Brokerage', 'brokerages'),
    lookup('branchId', 'Branch', 'branches'),
    lookup('brokerId', 'Broker', 'brokers', { hint: 'The broker must belong to the brokerage and branch selected.' }),
    text('brokerCode', 'Broker code', 50),
    lookup('brokerConsultantStaffId', 'Broker Consultant', 'staff', { roleType: 'BrokerConsultant' }),
    lookup('marketingAssistantStaffId', 'Marketing Assistant', 'staff', { roleType: 'MarketingAssistant' }),
    lookup('productProviderId', 'Product provider', 'providers'),
    { key: 'dateSubmitted', label: 'Date submitted', type: 'date' },
    { key: 'dateAccepted', label: 'Date accepted', type: 'date' },
    { key: 'dateOfCommencement', label: 'Date of commencement', type: 'date' },
    { key: 'amount', label: 'Amount (R)', type: 'number', step: '0.01' },
    legacyReference,
  ],
  groups: [
    { title: 'Details', keys: ['name', 'schemeNumber', 'productProviderId', 'amount', 'legacyReference'] },
    { title: 'Broker and staff', keys: ['brokerageId', 'branchId', 'brokerId', 'brokerCode', 'brokerConsultantStaffId', 'marketingAssistantStaffId'] },
    { title: 'Dates', keys: ['dateSubmitted', 'dateAccepted', 'dateOfCommencement'] },
  ],
}

const providers: KindConfig = {
  ...simple('providers', 'product provider', 'product providers', 'providers', 'Product providers and the products each one offers.'),
  heading: 'Product Providers and Products',
  history: historyOf('providers', 'the product providers and their products'),
  searchLabel: 'Search by name or code',
  columns: [NAME_BY, CODE, { key: 'ppAbbr', label: 'Abbreviation' }, { key: 'submissionMode', label: 'Submission' }],
  filters: [],
  fields: [
    nameField,
    text('ppAbbr', 'Abbreviation', 20),
    { key: 'submissionMode', label: 'Submission mode', type: 'select', options: SUBMISSION_MODES, hint: 'How applications reach the provider.' },
    { key: 'allowsPmcmContracts', label: 'Allows PMCM contracts', type: 'checkbox', hint: PMCM_HINT },
    legacyReference,
  ],
  groups: [{ title: 'Details', keys: ['name', 'ppAbbr', 'submissionMode', 'allowsPmcmContracts', 'legacyReference'] }],
  extra: 'products',
}

const products: KindConfig = {
  id: 'products',
  singular: 'product',
  plural: 'products',
  permission: MASTER_DATA,
  description: 'The products of a provider.',
  hub: false,
  params: ['providerId'],
  uiPath: (context) => `/admin/providers/${context['providerId'] ?? ''}`,
  recordPath: (context, recordId) => `/admin/providers/${context['providerId'] ?? ''}/products/${recordId}`,
  newPath: (context) => `/admin/providers/${context['providerId'] ?? ''}/products/new`,
  apiPath: (context) => apiPath(`${ADMIN}/providers`, context['providerId'] ?? '', 'products'),
  parent: { label: 'Product provider', to: (context) => `/admin/providers/${context['providerId'] ?? ''}` },
  history: historyOf('providers', 'the product providers and their products'),
  nameOf: (record) => String(record['name'] ?? ''),
  codeNote: 'The code is generated when the product is saved.',
  searchLabel: 'Search by name or code',
  defaultSort: 'name',
  columns: [NAME_BY, CODE, { key: 'productTypeCode', label: 'Product type' }],
  filters: [],
  fields: [
    nameField,
    { key: 'productTypeCode', label: 'Product type', type: 'select', required: true, options: PRODUCT_TYPE_CODES.map((code) => ({ value: code, label: productTypeName(code) })) },
    legacyReference,
  ],
  groups: [{ title: 'Details', keys: ['name', 'productTypeCode', 'legacyReference'] }],
}

const referenceValues: KindConfig = {
  id: 'reference-values',
  singular: 'value',
  plural: 'values',
  permission: MASTER_DATA,
  description: 'The editable reference lists.',
  hub: false,
  params: ['list'],
  uiPath: (context) => `/admin/reference-lists/${context['list'] ?? ''}`,
  recordPath: (context, recordId) => `/admin/reference-lists/${context['list'] ?? ''}/${recordId}`,
  newPath: (context) => `/admin/reference-lists/${context['list'] ?? ''}/new`,
  apiPath: (context) => apiPath(`${ADMIN}/reference-lists`, context['list'] ?? ''),
  parent: { label: 'Reference lists', to: () => '/admin/reference-lists' },
  history: historyOf('reference-lists', 'the reference lists'),
  nameOf: (record) => String(record['name'] ?? ''),
  codeNote: 'The code is derived from the name when the value is saved.',
  searchLabel: 'Search by name or code',
  defaultSort: 'sortOrder',
  columns: [NAME_BY, CODE, { key: 'sortOrder', label: 'Sort order', sort: 'sortOrder' }],
  filters: [],
  fields: [nameField, { key: 'sortOrder', label: 'Sort order', type: 'number', hint: 'Values show in this order, lowest first.' }],
  groups: [{ title: 'Details', keys: ['name', 'sortOrder'] }],
}

export const KINDS: readonly KindConfig[] = [regions, branches, brokerages, brokers, staff, groupSchemes, providers, products, referenceValues]

export function findKind(id: string): KindConfig | undefined {
  return KINDS.find((kind) => kind.id === id)
}

/** The kinds that have their own card on the Administration hub. */
export const HUB_KINDS: readonly KindConfig[] = KINDS.filter((kind) => kind.hub)

/** The router pattern of a context parameter: a GUID for an identifier, the list names for a reference list. */
export function paramPattern(param: string): string {
  return param === 'list' ? `:list(${REFERENCE_LIST_PATTERN})` : `:${param}(${GUID_PARAM})`
}
