<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { FieldErrors } from '../../api/client'
import CheckboxInput from '../../components/CheckboxInput.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { moneyText } from '../../format/money'
import { asApiError, type ApiQuery } from '../../composables/useApiQuery'
import { AGE_BRACKETS, demographicsInput, fieldErrors, optional } from './additionalDetails'
import { saveBrokerDemographics, type BrokerAgeBracket, type BrokerDemographics, type BrokerDemographicsInput } from './brokersApi'

/**
 * The Career and Interests, Target Market, Market Profile, Market Language, Age Bracket, Products and Services totals, Potential
 * Services and Additional Comments sections of the Additional Details tab (E09-R04, E09-R05, domain model 4.6; W083), all
 * optional. They are fields of the same details as Personal Information, read once by the tab: a save sends this form's fields
 * over the others as last read, with the version read, and the tab keeps what the API returns. The form is read-only without
 * the right to capture; a save of another section refreshes it only while it holds no unsaved change.
 */
const props = defineProps<{ brokerId: string; canManage: boolean; query: ApiQuery<BrokerDemographics> }>()
const emit = defineEmits<{ saved: [details: BrokerDemographics] }>()

type TickBox = keyof Pick<
  BrokerDemographicsInput,
  | 'targetMarketProfessional'
  | 'targetMarketSelfEmployed'
  | 'targetMarketExecutiveManagement'
  | 'targetMarketFarming'
  | 'targetMarketPensionerRetiree'
  | 'targetMarketArtisan'
  | 'targetMarketSales'
  | 'targetMarketProSportsman'
  | 'targetMarketAdministration'
  | 'targetMarketIsOther'
  | 'marketProfileBusinessAssurance'
  | 'marketProfilePersonalLife'
  | 'marketProfilePreRetirement'
  | 'marketProfileEstatePlanning'
  | 'marketProfileInvestments'
  | 'marketProfilePostRetirement'
  | 'marketProfileGepf'
  | 'marketProfileNonUnderwritten'
  | 'marketProfileEb'
  | 'marketLanguageEnglish'
  | 'marketLanguageAfrikaans'
  | 'marketLanguageAfrican'
  | 'marketLanguageIsOther'
>

type TextField = keyof Pick<
  BrokerDemographicsInput,
  'previousOccupations' | 'whyFinancialAdviser' | 'whatKeepsMotivated' | 'challenges' | 'yearsInFinancialServices' | 'sportsHobbiesInterests' | 'targetMarketOther' | 'marketLanguageOther' | 'additionalComments'
>

type Potential = keyof Pick<BrokerDemographicsInput, 'potentialShortTerm' | 'potentialGapCover' | 'potentialAstute'>

const CAREER: readonly { key: TextField; label: string }[] = [
  { key: 'previousOccupations', label: 'Previous occupations' },
  { key: 'whyFinancialAdviser', label: 'Why a financial adviser' },
  { key: 'whatKeepsMotivated', label: 'What keeps you motivated' },
  { key: 'challenges', label: 'Challenges' },
  { key: 'yearsInFinancialServices', label: 'Years in financial services' },
  { key: 'sportsHobbiesInterests', label: 'Sports, hobbies and interests' },
]

const TARGET_MARKET: readonly { key: TickBox; label: string }[] = [
  { key: 'targetMarketProfessional', label: 'Professional' },
  { key: 'targetMarketSelfEmployed', label: 'Self-employed' },
  { key: 'targetMarketExecutiveManagement', label: 'Executive management' },
  { key: 'targetMarketFarming', label: 'Farming' },
  { key: 'targetMarketPensionerRetiree', label: 'Pensioner or retiree' },
  { key: 'targetMarketArtisan', label: 'Artisan' },
  { key: 'targetMarketSales', label: 'Sales' },
  { key: 'targetMarketProSportsman', label: 'Pro sportsman' },
  { key: 'targetMarketAdministration', label: 'Administration' },
  { key: 'targetMarketIsOther', label: 'Other target market' },
]

const MARKET_PROFILE: readonly { key: TickBox; label: string }[] = [
  { key: 'marketProfileBusinessAssurance', label: 'Business assurance' },
  { key: 'marketProfilePersonalLife', label: 'Personal life' },
  { key: 'marketProfilePreRetirement', label: 'Pre-retirement' },
  { key: 'marketProfileEstatePlanning', label: 'Estate planning' },
  { key: 'marketProfileInvestments', label: 'Investments' },
  { key: 'marketProfilePostRetirement', label: 'Post-retirement' },
  { key: 'marketProfileGepf', label: 'GEPF' },
  { key: 'marketProfileNonUnderwritten', label: 'Non-underwritten' },
  { key: 'marketProfileEb', label: 'Employee benefits (EB)' },
]

const MARKET_LANGUAGE: readonly { key: TickBox; label: string }[] = [
  { key: 'marketLanguageEnglish', label: 'English' },
  { key: 'marketLanguageAfrikaans', label: 'Afrikaans' },
  { key: 'marketLanguageAfrican', label: 'African' },
  { key: 'marketLanguageIsOther', label: 'Other market language' },
]

const POTENTIAL: readonly { key: Potential; label: string }[] = [
  { key: 'potentialShortTerm', label: 'Short term' },
  { key: 'potentialGapCover', label: 'Gap cover' },
  { key: 'potentialAstute', label: 'Astute' },
]

const YES_NO: readonly SelectOption[] = [
  { value: '', label: 'Not recorded' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
]

const AGE_OPTIONS: readonly SelectOption[] = [{ value: '', label: 'Not recorded' }, ...AGE_BRACKETS.map((item) => ({ value: item.value, label: item.label }))]

const MONEY = /^\d{1,16}(\.\d{1,2})?$/
const COUNT = /^\d{1,9}$/

const texts = reactive<Record<TextField, string>>({
  previousOccupations: '',
  whyFinancialAdviser: '',
  whatKeepsMotivated: '',
  challenges: '',
  yearsInFinancialServices: '',
  sportsHobbiesInterests: '',
  targetMarketOther: '',
  marketLanguageOther: '',
  additionalComments: '',
})
const ticks = reactive<Record<TickBox, boolean>>(Object.fromEntries([...TARGET_MARKET, ...MARKET_PROFILE, ...MARKET_LANGUAGE].map((item) => [item.key, false])) as Record<TickBox, boolean>)
const potential = reactive<Record<Potential, string>>({ potentialShortTerm: '', potentialGapCover: '', potentialAstute: '' })
const totals = reactive({ totalPremiumsLast12Months: '', totalAssetsUnderAdvice: '', totalClients: '', totalFamilies: '' })
const ageBracket = ref('')
const errors = ref<FieldErrors>({})
const saving = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const stale = ref(false)

function yesNo(value: boolean | null): string {
  return value === null ? '' : value ? 'yes' : 'no'
}

function fill(details: BrokerDemographics): void {
  for (const key of Object.keys(texts) as TextField[]) {
    texts[key] = details[key] ?? ''
  }
  for (const key of Object.keys(ticks) as TickBox[]) {
    ticks[key] = details[key]
  }
  for (const key of Object.keys(potential) as Potential[]) {
    potential[key] = yesNo(details[key])
  }
  totals.totalPremiumsLast12Months = details.totalPremiumsLast12Months === null ? '' : details.totalPremiumsLast12Months.toFixed(2)
  totals.totalAssetsUnderAdvice = details.totalAssetsUnderAdvice === null ? '' : details.totalAssetsUnderAdvice.toFixed(2)
  totals.totalClients = details.totalClients === null ? '' : String(details.totalClients)
  totals.totalFamilies = details.totalFamilies === null ? '' : String(details.totalFamilies)
  ageBracket.value = details.ageBracket ?? ''
}

function snapshot(): string {
  return JSON.stringify([texts, ticks, potential, totals, ageBracket.value])
}

/** The form as last filled, to tell whether it holds unsaved changes; and whether the next read must refill it regardless. */
let filled = ''
let refill = true

watch(
  () => props.query.data.value,
  (details) => {
    if (details !== null && (refill || snapshot() === filled)) {
      fill(details)
      filled = snapshot()
      refill = false
    }
  },
  { immediate: true },
)

useUnsavedChanges(() => props.canManage && snapshot() !== filled)

/** The typed totals as the API takes them, with a message under each that is not of its form; the API checks again. */
function parsedTotals(found: FieldErrors): Pick<BrokerDemographicsInput, 'totalPremiumsLast12Months' | 'totalAssetsUnderAdvice' | 'totalClients' | 'totalFamilies'> {
  function money(field: 'totalPremiumsLast12Months' | 'totalAssetsUnderAdvice', label: string): number | null {
    // Commas between the thousands were accepted here before the shared money rule (audit step 5) and still are.
    const value = moneyText(totals[field].replace(/,/g, ''))
    if (totals[field].trim() === '') {
      return null
    }
    if (value === null || !MONEY.test(value)) {
      found[field] = [`${label} must be an amount in rand and cents, zero or more.`]
      return null
    }
    return Number(value)
  }
  function count(field: 'totalClients' | 'totalFamilies', label: string): number | null {
    const value = totals[field].trim()
    if (value === '') {
      return null
    }
    if (!COUNT.test(value)) {
      found[field] = [`${label} must be a whole number, zero or more.`]
      return null
    }
    return Number(value)
  }
  return {
    totalPremiumsLast12Months: money('totalPremiumsLast12Months', 'Total premiums in the last 12 months'),
    totalAssetsUnderAdvice: money('totalAssetsUnderAdvice', 'Total assets under advice'),
    totalClients: count('totalClients', 'Total clients'),
    totalFamilies: count('totalFamilies', 'Total families'),
  }
}

function bracketOf(value: string): BrokerAgeBracket | null {
  return AGE_BRACKETS.find((item) => item.value === value)?.value ?? null
}

async function save(): Promise<void> {
  const current = props.query.data.value
  if (current === null || !props.canManage) {
    return
  }
  notice.value = null
  stale.value = false
  const found: FieldErrors = {}
  const parsed = parsedTotals(found)
  errors.value = found
  if (Object.keys(found).length > 0) {
    return
  }
  saving.value = true
  try {
    const own = Object.fromEntries((Object.keys(texts) as TextField[]).map((key) => [key, optional(texts[key])])) as Record<TextField, string | null>
    const answers = Object.fromEntries((Object.keys(potential) as Potential[]).map((key) => [key, potential[key] === '' ? null : potential[key] === 'yes'])) as Record<Potential, boolean | null>
    const saved = await saveBrokerDemographics(props.brokerId, {
      ...demographicsInput(current),
      ...own,
      ...ticks,
      ...answers,
      ...parsed,
      ageBracket: bracketOf(ageBracket.value),
      version: current.version,
    })
    refill = true
    emit('saved', saved)
    notice.value = { tone: 'success', text: 'The career, market and services details were saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    stale.value = error.code === 'concurrency.stale'
    notice.value = { tone: 'danger', text: stale.value ? 'Someone else changed these details since you opened them. Reload to see their changes.' : error.title }
  } finally {
    saving.value = false
  }
}

async function reload(): Promise<void> {
  notice.value = null
  stale.value = false
  errors.value = {}
  refill = true
  await props.query.reload()
}

const disabled = computed(() => !props.canManage)
</script>

<template>
  <section
    class="card"
    aria-labelledby="broker-profile-title"
  >
    <h3
      id="broker-profile-title"
      class="section-title"
    >
      Career, market and services
    </h3>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      @retry="reload"
    >
      <ToastMessage
        v-if="notice !== null"
        :tone="notice.tone"
        @dismiss="notice = null"
      >
        {{ notice.text }}
        <button
          v-if="stale"
          type="button"
          class="button"
          @click="reload"
        >
          Reload
        </button>
      </ToastMessage>
      <form
        class="stack"
        novalidate
        aria-label="Career, market and services"
        @submit.prevent="save"
      >
        <fieldset class="group">
          <legend>Career and Interests</legend>
          <div class="form-grid">
            <TextInput
              v-for="item in CAREER"
              :key="item.key"
              v-model="texts[item.key]"
              :label="item.label"
              :maxlength="1000"
              :disabled="disabled"
              :errors="fieldErrors(errors, item.key)"
            />
          </div>
        </fieldset>
        <fieldset class="group">
          <legend>Target Market</legend>
          <div class="ticks">
            <CheckboxInput
              v-for="item in TARGET_MARKET"
              :key="item.key"
              v-model="ticks[item.key]"
              :label="item.label"
              :disabled="disabled"
            />
          </div>
          <TextInput
            v-model="texts.targetMarketOther"
            label="Other target market (describe)"
            :maxlength="1000"
            :disabled="disabled"
            :errors="fieldErrors(errors, 'targetMarketOther')"
          />
        </fieldset>
        <fieldset class="group">
          <legend>Market Profile</legend>
          <div class="ticks">
            <CheckboxInput
              v-for="item in MARKET_PROFILE"
              :key="item.key"
              v-model="ticks[item.key]"
              :label="item.label"
              :disabled="disabled"
            />
          </div>
        </fieldset>
        <fieldset class="group">
          <legend>Market Language</legend>
          <div class="ticks">
            <CheckboxInput
              v-for="item in MARKET_LANGUAGE"
              :key="item.key"
              v-model="ticks[item.key]"
              :label="item.label"
              :disabled="disabled"
            />
          </div>
          <TextInput
            v-model="texts.marketLanguageOther"
            label="Other market language (describe)"
            :maxlength="1000"
            :disabled="disabled"
            :errors="fieldErrors(errors, 'marketLanguageOther')"
          />
        </fieldset>
        <fieldset class="group">
          <legend>Age Bracket</legend>
          <div class="form-grid">
            <SelectInput
              v-model="ageBracket"
              label="Age bracket"
              :options="AGE_OPTIONS"
              :disabled="disabled"
              :errors="fieldErrors(errors, 'ageBracket')"
            />
          </div>
        </fieldset>
        <fieldset class="group">
          <legend>Products and Services</legend>
          <div class="form-grid">
            <TextInput
              v-model="totals.totalPremiumsLast12Months"
              label="Total premiums in the last 12 months (R)"
              inputmode="decimal"
              :disabled="disabled"
              :errors="fieldErrors(errors, 'totalPremiumsLast12Months')"
            />
            <TextInput
              v-model="totals.totalAssetsUnderAdvice"
              label="Total assets under advice (R)"
              inputmode="decimal"
              :disabled="disabled"
              :errors="fieldErrors(errors, 'totalAssetsUnderAdvice')"
            />
            <TextInput
              v-model="totals.totalClients"
              label="Total clients"
              inputmode="numeric"
              :disabled="disabled"
              :errors="fieldErrors(errors, 'totalClients')"
            />
            <TextInput
              v-model="totals.totalFamilies"
              label="Total families"
              inputmode="numeric"
              :disabled="disabled"
              :errors="fieldErrors(errors, 'totalFamilies')"
            />
          </div>
          <p class="note">
            The product split by provider is captured below, under Product split.
          </p>
        </fieldset>
        <fieldset class="group">
          <legend>Potential Services</legend>
          <div class="form-grid">
            <SelectInput
              v-for="item in POTENTIAL"
              :key="item.key"
              v-model="potential[item.key]"
              :label="item.label"
              :options="YES_NO"
              :disabled="disabled"
              :errors="fieldErrors(errors, item.key)"
            />
          </div>
        </fieldset>
        <fieldset class="group">
          <legend>Additional Comments</legend>
          <TextInput
            v-model="texts.additionalComments"
            label="Additional comments"
            :maxlength="4000"
            :disabled="disabled"
            :errors="fieldErrors(errors, 'additionalComments')"
          />
        </fieldset>
        <div
          v-if="canManage"
          class="button-row"
        >
          <button
            type="submit"
            class="button button--primary"
            :disabled="saving"
          >
            Save career, market and services
          </button>
        </div>
      </form>
    </ViewState>
  </section>
</template>

<style scoped>
.section-title {
  margin: 0;
  font-size: 1.0625rem;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.group legend {
  margin-bottom: 0.5rem;
  padding: 0;
  font-weight: 700;
}

.ticks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
  gap: 0.5rem 1rem;
}

.note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>
