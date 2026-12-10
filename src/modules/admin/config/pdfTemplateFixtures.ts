import type { CaptureFields, PdfTemplate, PdfTemplateDetail, TestExtraction } from './pdfTemplates'
import { HISTORY_ENTRY, PROVIDER_ID, RULE_MANDATORY } from './fixtures'

/** Obviously fake PDF template records for tests. */
export const PDF_TEMPLATE_ID = '00000000-0000-4000-8000-000000000901'
export const PDF_MEMBERSHIP_ID = '00000000-0000-4000-8000-000000000902'

export const PDF_TEMPLATE: PdfTemplate = {
  id: PDF_TEMPLATE_ID,
  productProviderId: PROVIDER_ID,
  productProviderName: 'Example Provider',
  productId: null,
  caseType: 'NewBusiness',
  name: 'Example application form',
  versionNumber: 2,
  isActive: true,
  screenCode: 'NB-STD',
  fingerprintHash: 'abcdef0123456789abcdef0123456789',
  pageCount: 4,
  fieldCount: 3,
  formCodeField: 'FormCode',
  formCode: 'APP-01',
  mappedFieldCount: 1,
  createdAt: '2026-10-20T08:00:00Z',
  version: 5,
  discoveryStatus: 'Discovered',
  discoveryMessage: null,
}

export const PDF_MEMBERSHIP: PdfTemplate = {
  ...PDF_TEMPLATE,
  id: PDF_MEMBERSHIP_ID,
  productProviderId: null,
  productProviderName: null,
  caseType: 'Membership',
  name: 'Membership form',
  versionNumber: 1,
  formCodeField: null,
  formCode: null,
}

export const PDF_DETAIL: PdfTemplateDetail = {
  template: PDF_TEMPLATE,
  fields: [
    { name: 'Surname', type: 'Text', isMapped: true },
    { name: 'BirthDate', type: 'Text', isMapped: false },
    { name: 'FormCode', type: 'Text', isMapped: false },
  ],
  mappings: [{ id: '00000000-0000-4000-8000-000000000911', pdfFieldName: 'Surname', captureFieldCode: 'surname', transform: 'None', validationRuleId: null }],
}

export const PDF_CAPTURE_FIELDS: CaptureFields = {
  screenCode: 'NB-STD',
  items: [
    { code: 'surname', label: 'Surname', kind: 'Text', isMapped: true, pdfFieldName: 'Surname', transform: 'None', validationRuleId: null },
    { code: 'birthDate', label: 'Date of birth', kind: 'Date', isMapped: false, pdfFieldName: null, transform: null, validationRuleId: null },
  ],
}

export const PDF_HISTORY = { ...HISTORY_ENTRY, entityType: 'PdfTemplate', entityId: PDF_TEMPLATE_ID, action: 'Created', reason: 'New application form' }
export const PDF_RULES = { items: [RULE_MANDATORY] }

export const PDF_PENDING_DETAIL: PdfTemplateDetail = {
  template: { ...PDF_TEMPLATE, discoveryStatus: 'Pending', fieldCount: 0, mappedFieldCount: 0, pageCount: 0 },
  fields: [],
  mappings: [],
}

export const PDF_FAILED_DETAIL: PdfTemplateDetail = {
  template: { ...PDF_TEMPLATE, discoveryStatus: 'Failed', discoveryMessage: 'The PDF has no fillable form fields.', fieldCount: 0, mappedFieldCount: 0 },
  fields: [],
  mappings: [],
}

export const PDF_TEST_ID = '00000000-0000-4000-8000-000000000921'

export const PDF_TEST_PENDING: TestExtraction = {
  id: PDF_TEST_ID,
  pdfTemplateId: PDF_TEMPLATE_ID,
  fileName: 'sample.pdf',
  status: 'Pending',
  message: null,
  fields: [],
  requestedByUserId: '00000000-0000-4000-8000-000000000503',
  requestedAt: '2026-11-04T08:00:00Z',
  completedAt: null,
}

export const PDF_TEST_EXTRACTED: TestExtraction = {
  ...PDF_TEST_PENDING,
  status: 'Extracted',
  completedAt: '2026-11-04T08:00:05Z',
  fields: [
    { captureFieldCode: 'surname', pdfFieldName: 'Surname', value: 'Example', status: 'Extracted', message: null },
    { captureFieldCode: 'birthDate', pdfFieldName: 'BirthDate', value: null, status: 'NotFound', message: 'The field is empty in the sample.' },
    { captureFieldCode: 'idNumber', pdfFieldName: 'IdNo', value: 'abc', status: 'Invalid', message: 'Not a valid identity number.' },
  ],
}
