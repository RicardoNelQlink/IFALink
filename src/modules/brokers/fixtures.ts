import type {
  BrokerCaseItem,
  BrokerDetails,
  BrokerChild,
  BrokerContract,
  BrokerConsentItem,
  BrokerDemographics,
  BrokerMeetingNote,
  BrokerPersonalAssistant,
  BrokerProductSplit,
  BrokerProfile,
  BrokerSearchItem,
  BrokerTrainingRecord,
} from './brokersApi'

/** Obviously fake identifiers and records for the broker tests. */
export const BROKER_ID = '00000000-0000-4000-8000-000000000b01'

export function brokerProfile(overrides: Partial<BrokerProfile> = {}): BrokerProfile {
  return {
    id: BROKER_ID,
    code: 'BRK000001',
    displayName: 'Sam Example',
    firstNames: 'Sam',
    surname: 'Example',
    knownAs: null,
    membershipNumber: 'MEM0001',
    brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
    branch: { id: 'b1', code: 'B1', name: 'Example Branch' },
    originalBranch: null,
    brokerConsultant: { id: 'bc1', code: 'S1', name: 'Consultant Example' },
    marketingAssistant: { id: 'ma1', code: 'S2', name: 'Assistant Example' },
    classification: 'A (+R1 000 000)',
    status: 'Active',
    isActive: true,
    statusInFsp: 'KeyIndividual',
    email: 'sam@example.test',
    cellPhone: '0820000000',
    telephone: null,
    legacyReference: null,
    contractSummary: { total: 0, byStatus: [] },
    ...overrides,
  }
}

export function brokerCase(id: string, overrides: Partial<BrokerCaseItem> = {}): BrokerCaseItem {
  return {
    id,
    caseNumber: `CAS${id.slice(-6)}`,
    caseType: 'Servicing',
    status: 'InProgress',
    title: 'Servicing: Example',
    policyId: null,
    assigneeUserId: 'u1',
    assigneeName: 'Ada Example',
    createdAt: '2026-10-21T08:00:00Z',
    completedAt: null,
    membershipOutcome: null,
    ...overrides,
  }
}

export function brokerConsent(id: string, overrides: Partial<BrokerConsentItem> = {}): BrokerConsentItem {
  return {
    id,
    consentType: 'RelationshipInformation',
    givenAt: '2026-10-01T08:00:00Z',
    sourceDocumentId: '00000000-0000-4000-8000-000000000f01',
    withdrawnAt: null,
    withdrawnByUserId: null,
    withdrawnByName: null,
    ...overrides,
  }
}

export function brokerDemographics(overrides: Partial<BrokerDemographics> = {}): BrokerDemographics {
  return {
    brokerId: BROKER_ID,
    preferredLanguage: 'Afrikaans',
    dietaryRequirements: 'Halaal',
    drinksPreference: 'Rooibos',
    isSmoker: false,
    qualifications: 'CFP',
    maritalStatus: 'Married',
    spousePartnerName: 'Pat Example',
    partnerDateOfBirth: '1981-02-03',
    partnerOccupation: 'Teacher',
    weddingAnniversary: '2006-11-25',
    previousOccupations: 'Teacher',
    whyFinancialAdviser: null,
    whatKeepsMotivated: null,
    challenges: null,
    yearsInFinancialServices: '12',
    sportsHobbiesInterests: 'Cycling',
    targetMarketProfessional: true,
    targetMarketSelfEmployed: false,
    targetMarketExecutiveManagement: false,
    targetMarketFarming: false,
    targetMarketPensionerRetiree: false,
    targetMarketArtisan: false,
    targetMarketSales: false,
    targetMarketProSportsman: false,
    targetMarketAdministration: false,
    targetMarketIsOther: false,
    targetMarketOther: null,
    marketProfileBusinessAssurance: false,
    marketProfilePersonalLife: true,
    marketProfilePreRetirement: false,
    marketProfileEstatePlanning: false,
    marketProfileInvestments: false,
    marketProfilePostRetirement: false,
    marketProfileGepf: false,
    marketProfileNonUnderwritten: false,
    marketProfileEb: false,
    marketLanguageEnglish: true,
    marketLanguageAfrikaans: true,
    marketLanguageAfrican: false,
    marketLanguageIsOther: false,
    marketLanguageOther: null,
    ageBracket: 'Age36To50',
    totalPremiumsLast12Months: 1250000.5,
    totalAssetsUnderAdvice: null,
    totalClients: 420,
    totalFamilies: null,
    potentialShortTerm: true,
    potentialGapCover: null,
    potentialAstute: null,
    additionalComments: null,
    version: 41,
    lastUpdatedAt: '2026-10-21T08:00:00Z',
    consent: 'Given',
    warnings: [],
    ...overrides,
  }
}

/** Additional details never saved: every field null and no version. */
export function noDemographics(): BrokerDemographics {
  return brokerDemographics({
    preferredLanguage: null,
    dietaryRequirements: null,
    drinksPreference: null,
    isSmoker: null,
    qualifications: null,
    maritalStatus: null,
    spousePartnerName: null,
    partnerDateOfBirth: null,
    partnerOccupation: null,
    weddingAnniversary: null,
    previousOccupations: null,
    yearsInFinancialServices: null,
    sportsHobbiesInterests: null,
    targetMarketProfessional: false,
    marketProfilePersonalLife: false,
    marketLanguageEnglish: false,
    marketLanguageAfrikaans: false,
    ageBracket: null,
    totalPremiumsLast12Months: null,
    totalClients: null,
    potentialShortTerm: null,
    version: null,
    lastUpdatedAt: null,
  })
}

export function brokerChild(id: string, overrides: Partial<BrokerChild> = {}): BrokerChild {
  return { id, brokerId: BROKER_ID, name: 'Kim Example', dateOfBirth: '2012-04-01', gender: 'Female', homeAddress: '1 Example Road', version: 7, ...overrides }
}

export function brokerAssistant(id: string, overrides: Partial<BrokerPersonalAssistant> = {}): BrokerPersonalAssistant {
  return { id, brokerId: BROKER_ID, name: 'Lee Example', contactNumber: '0820000000', email: 'lee@example.test', dateOfBirth: '1990-07-14', role: 'Diary', version: 9, ...overrides }
}

export function brokerMeetingNote(id: string, overrides: Partial<BrokerMeetingNote> = {}): BrokerMeetingNote {
  return {
    id,
    brokerId: BROKER_ID,
    meetingDate: '2026-10-20',
    attendees: 'Jo Broker, Sam Consultant',
    notes: 'Introduced the new range.',
    createdByUserId: '00000000-0000-4000-8000-0000000000b1',
    createdByName: 'Ada Example',
    createdAt: '2026-10-20T08:00:00Z',
    lastUpdatedAt: '2026-10-20T08:00:00Z',
    editableUntil: '2026-10-21T08:00:00Z',
    canEdit: false,
    version: 11,
    ...overrides,
  }
}

export function brokerTraining(id: string, overrides: Partial<BrokerTrainingRecord> = {}): BrokerTrainingRecord {
  return {
    id,
    brokerId: BROKER_ID,
    trainingDate: '2026-09-15',
    trainingProviderId: '00000000-0000-4000-8000-0000000000f1',
    trainingProviderName: 'Example Academy',
    productProviderId: '00000000-0000-4000-8000-0000000000f2',
    productProviderName: 'Example Life',
    productId: '00000000-0000-4000-8000-0000000000f3',
    productName: 'Example Cover',
    notes: 'Product launch.',
    createdByUserId: '00000000-0000-4000-8000-0000000000b1',
    createdByName: 'Ada Example',
    createdAt: '2026-09-15T08:00:00Z',
    ...overrides,
  }
}

export function brokerContract(id: string, overrides: Partial<BrokerContract> = {}): BrokerContract {
  return {
    id,
    brokerId: BROKER_ID,
    productProviderId: '00000000-0000-4000-8000-0000000000c1',
    productProviderName: 'Example Life',
    providerAllowsPmcmContracts: false,
    accreditedWithProvider: true,
    code: 'EX-0001',
    dateCodeAwarded: '2026-10-01',
    status: 'Contract',
    caseCountPerYear: 24,
    statusChangedOn: '2026-10-01',
    version: 21,
    ...overrides,
  }
}

export function brokerProductSplit(id: string, overrides: Partial<BrokerProductSplit> = {}): BrokerProductSplit {
  return {
    id,
    brokerId: BROKER_ID,
    splitType: 'RecurringPremium',
    productProviderId: '00000000-0000-4000-8000-0000000000a1',
    productProviderName: 'Sanlam',
    lifeCover: 0.6,
    disabilityCover: 0.4,
    criticalIllness: null,
    incomeProtection: null,
    funeral: null,
    singlePremium: null,
    endowmentsSingle: null,
    endowmentsRecurring: null,
    raSingle: null,
    raRecurring: null,
    other: null,
    otherText: null,
    version: 5,
    ...overrides,
  }
}

/** The classification and status lists as the lookups answer (E09-R15). */
export const CLASSIFICATIONS = ['A', 'B', 'C', 'D', 'P', 'R', 'ST', 'MED', 'EB'].map((code, index) => ({ id: `00000000-0000-4000-8000-0000000c10${String(index)}`, code, name: code }))
export const STATUSES = [
  { id: '00000000-0000-4000-8000-000000005701', code: 'Active', name: 'Active' },
  { id: '00000000-0000-4000-8000-000000005702', code: 'Inactive', name: 'Inactive' },
]

/** `GET /api/brokers/{id}`: the Broker Details of the sample broker. */
export function brokerDetails(overrides: Partial<BrokerDetails> = {}): BrokerDetails {
  return {
    id: BROKER_ID,
    code: 'BRK000001',
    version: 7,
    isActive: true,
    title: 'Mr',
    titleOther: null,
    firstNames: 'Sam',
    surname: 'Example',
    knownAs: 'Sammy',
    brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
    principal: 'Pat Principal',
    popiaCompliant: false,
    popiaConsentDate: null,
    dateOfBirth: '1980-05-17',
    identityNumber: '*********0185',
    fspNumber: 'FSP1234',
    membershipNumber: 'MEM0001',
    dateAccepted: '2020-01-15',
    classification: { id: CLASSIFICATIONS[0]?.id ?? '', code: 'A', name: 'A' },
    status: { id: STATUSES[0]?.id ?? '', code: 'Active', name: 'Active' },
    brokerRating: '4',
    area: 'Example Area',
    postalAddress: '1 Example Street',
    physicalAddress: '2 Example Road',
    postalCode: '0001',
    telephone: '0110000000',
    cellPhone: '0820000000',
    fax: null,
    email: 'sam@example.test',
    assistantFullNames: 'Alex Assistant',
    assistantIdNumber: '*********0287',
    emailAssistant: 'alex@example.test',
    brokerConsultant: { id: 'bc1', code: 'S1', name: 'Consultant Example' },
    bcAsOf: '2026-01-01',
    marketingAssistant: { id: 'ma1', code: 'S2', name: 'Assistant Example' },
    sendSms: true,
    smsCom: false,
    smsCell: true,
    referredBy: 'Referrer Example',
    comment: 'A comment.',
    brokersPerBrokerage: 3,
    ...overrides,
  }
}

export function brokerSearchItem(overrides: Partial<BrokerSearchItem> = {}): BrokerSearchItem {
  return {
    id: BROKER_ID,
    code: 'BRK000001',
    displayName: 'Sam Example',
    firstNames: 'Sam',
    surname: 'Example',
    membershipNumber: 'MEM0001',
    brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
    branch: { id: 'br1', code: 'B1', name: 'Johannesburg' },
    status: 'Active',
    isActive: true,
    ...overrides,
  }
}
