<script setup lang="ts">
import { computed } from 'vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import BrokerChildrenSection from './BrokerChildrenSection.vue'
import BrokerPersonalAssistantsSection from './BrokerPersonalAssistantsSection.vue'
import BrokerPersonalInformationSection from './BrokerPersonalInformationSection.vue'
import BrokerProductSplitsSection from './BrokerProductSplitsSection.vue'
import BrokerProfileSection from './BrokerProfileSection.vue'
import { RELATIONSHIP_MANAGE, consentNotice } from './additionalDetails'
import { getBrokerDemographics, type BrokerDemographics } from './brokersApi'

/**
 * The Additional Details tab of the broker profile (Additional Broker Details, E09-R04, FR10.2; W078, W083): Personal
 * Information with the spouse or partner, the children, the personal assistants, then Career and Interests, Target Market,
 * Market Profile, Market Language, Age Bracket, Products and Services (with the product split), Potential Services and
 * Additional Comments, each section with its own loading, error, empty and data states. The scalar sections are one record,
 * read here once and shared, so a save of one keeps the others. The tab is shown only to a user holding `relationship.manage`
 * (E09 section 7); edit controls are hidden without it, and while the broker's consent is withdrawn (E09-R09, BA ruling
 * 2 November 2026), when the API refuses every capture. A broker with no consent record may be captured; the tab says so.
 */
const props = defineProps<{ brokerId: string }>()

const session = useSessionStore()
const demographics = useApiQuery((signal) => getBrokerDemographics(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId] })
const consent = computed(() => demographics.data.value?.consent ?? null)
const notice = computed(() => (consent.value === null ? null : consentNotice(consent.value)))
const canManage = computed(() => session.hasAnyPermission(RELATIONSHIP_MANAGE) && consent.value !== 'Withdrawn')

function saved(details: BrokerDemographics): void {
  demographics.data.value = details
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="broker-additional-title"
  >
    <h2
      id="broker-additional-title"
      class="panel-title"
    >
      Additional Details
    </h2>
    <p
      v-if="notice !== null"
      class="consent"
      :class="{ 'consent--withdrawn': consent === 'Withdrawn' }"
      role="note"
    >
      {{ notice }}
    </p>
    <BrokerPersonalInformationSection
      :broker-id="brokerId"
      :can-manage="canManage"
      :query="demographics"
      @saved="saved"
    />
    <BrokerChildrenSection
      :broker-id="brokerId"
      :can-manage="canManage"
    />
    <BrokerPersonalAssistantsSection
      :broker-id="brokerId"
      :can-manage="canManage"
    />
    <BrokerProfileSection
      :broker-id="brokerId"
      :can-manage="canManage"
      :query="demographics"
      @saved="saved"
    />
    <BrokerProductSplitsSection
      :broker-id="brokerId"
      :can-manage="canManage"
    />
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0;
  font-size: 1.125rem;
}

.consent {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--status-info);
  background: var(--status-info-soft);
  font-size: 0.875rem;
}

.consent--withdrawn {
  border-left-color: var(--status-warning);
  background: var(--status-warning-soft);
}
</style>
