<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import PageHeader from '../../../components/PageHeader.vue'
import TextInput from '../../../components/TextInput.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import AppIcon from '../../../components/AppIcon.vue'
import { useBrandingStore } from '../../../stores/branding'
import { brandingFromTenant, textOn } from '../../../stores/tenantBranding'
import ActionNotice from './ActionNotice.vue'
import { applyBrandingImages } from '../../../stores/brandingImages'
import { asApiError } from '../../../composables/useApiQuery'
import { accentChecks, bannerChecks, imageProblem, isHexColour, loadBranding, saveBranding, uploadBrandingImage, type BrandingRecord } from './branding'
import ChangeHistory from './ChangeHistory.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { failureText, useAction } from './common'
import { HISTORY_PATHS, REASON_MAX_LENGTH } from './history'

/**
 * Tenant branding (E01-R07): product name and the two colours. Colours are #rrggbb. The preview
 * and the contrast checks follow what is typed; a failing check warns but does not block, because the
 * application chooses black or white text for each colour. Saving also applies the branding to this
 * session. Every change, an uploaded logo or favicon included, carries the reason for it, and the
 * change history lists them (BA ruling 2 November 2026, IFALink-k7b). Laid out as frame 28: the brand settings
 * beside a preview of the banner in light and dark mode. The tenant's colours apply to the light mode only (the
 * dark mode keeps the signed-off palette, `brandingFromTenant`), so the dark preview shows the name and logo on
 * that palette.
 */
const query = useApiQuery((signal) => loadBranding(signal))
const action = useAction(() => 'branding')

const productName = ref('')
const primary = ref('')
const accent = ref('')
const reason = ref('')
const stored = computed(() => query.data.value)

watch(
  stored,
  (value) => {
    if (value !== null) {
      productName.value = value.productName
      primary.value = value.primaryColour
      accent.value = value.accentColour
    }
  },
  { immediate: true },
)

const colourProblems = computed(() => ({
  primaryColour: primary.value.trim() !== '' && !isHexColour(primary.value) ? ['Enter the colour as #rrggbb, for example #1f3864.'] : [],
  accentColour: accent.value.trim() !== '' && !isHexColour(accent.value) ? ['Enter the colour as #rrggbb, for example #2f5aa8.'] : [],
}))

const checks = computed(() => [...bannerChecks(primary.value), ...accentChecks(accent.value)])
const failing = computed(() => checks.value.filter((item) => !item.passes))
const previewNav = computed(() => (isHexColour(primary.value) ? primary.value.trim() : (stored.value?.primaryColour ?? '#1f3864')))
const previewAccent = computed(() => (isHexColour(accent.value) ? accent.value.trim() : (stored.value?.accentColour ?? '#2f5aa8')))
const branding = useBrandingStore()
const previewName = computed(() => (productName.value.trim() === '' ? 'Product name' : productName.value.trim()))
const previewMark = computed(() => previewName.value.slice(0, 2).toUpperCase())
const previewStyle = computed(() => ({
  '--preview-nav': previewNav.value,
  '--preview-on-nav': textOn(previewNav.value),
  '--preview-accent': previewAccent.value,
  '--preview-on-accent': textOn(previewAccent.value),
}))

function errorsFor(field: string, extra: string[] = []): string[] {
  return [...action.errorsOf(field), ...extra]
}

async function save(): Promise<void> {
  const current = stored.value
  if (current === null) {
    return
  }
  const result = await action.run(
    () => saveBranding(current.version, productName.value, primary.value, accent.value, reason.value),
    'The branding was saved and now applies to everyone in the tenant.',
  )
  if (result !== undefined) {
    reason.value = ''
    query.data.value = result.value
    branding.apply(brandingFromTenant(result.value))
  }
}

const imageProblems = ref<Record<'logo' | 'favicon', string | null>>({ logo: null, favicon: null })
/** A chosen image waiting for the reason for the change before it is uploaded. */
const pendingUpload = ref<{ kind: 'logo' | 'favicon'; file: File } | null>(null)
const uploadError = ref<string | undefined>(undefined)

function choose(kind: 'logo' | 'favicon', event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file === undefined) {
    return
  }
  const problem = imageProblem(kind, file)
  imageProblems.value[kind] = problem
  if (problem === null) {
    uploadError.value = undefined
    pendingUpload.value = { kind, file }
  }
}

async function upload(given: string | undefined): Promise<void> {
  const pending = pendingUpload.value
  if (pending === null) {
    return
  }
  uploadError.value = undefined
  action.busy.value = true
  try {
    const result = await uploadBrandingImage(pending.kind, pending.file, given ?? '')
    query.data.value = result
    void applyBrandingImages(result)
    action.notice.value = { tone: 'success', text: pending.kind === 'logo' ? 'The logo was uploaded.' : 'The favicon was uploaded.', stale: false }
    pendingUpload.value = null
  } catch (caught) {
    // A refused file or reason is named by the API's field messages; nothing else in the dialog would show them.
    const error = asApiError(caught)
    const messages = Object.values(error.fieldErrors).flat()
    uploadError.value = messages.length > 0 ? messages.join(' ') : failureText(error, pending.kind)
  } finally {
    action.busy.value = false
  }
}

/** Returns the fields to the stored branding. */
function discard(): void {
  const current = stored.value
  if (current !== null) {
    productName.value = current.productName
    primary.value = current.primaryColour
    accent.value = current.accentColour
    reason.value = ''
  }
}

const dirty = computed(
  () =>
    stored.value !== null &&
    (productName.value !== stored.value.productName || primary.value !== stored.value.primaryColour || accent.value !== stored.value.accentColour || reason.value !== ''),
)

useUnsavedChanges(() => dirty.value)

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}

function imageText(record: BrandingRecord, kind: 'logo' | 'favicon'): string {
  const set = kind === 'logo' ? record.hasLogo : record.hasFavicon
  return kind === 'logo' ? (set ? 'A logo is set: choose a file to replace it' : 'Upload a logo') : set ? 'A favicon is set: choose a file to replace it' : 'Upload a favicon'
}
</script>

<template>
  <PageHeader
    title="Branding"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Branding' }]"
  >
    <template
      v-if="stored !== null"
      #actions
    >
      <button
        type="button"
        class="button"
        :disabled="!dirty || action.busy.value"
        @click="discard"
      >
        Discard changes
      </button>
      <button
        type="submit"
        form="branding-form"
        class="button button--primary"
        :disabled="action.busy.value || colourProblems.primaryColour.length > 0 || colourProblems.accentColour.length > 0"
      >
        {{ action.busy.value ? 'Saving' : 'Save branding' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This tenant has no branding yet."
      @retry="query.reload"
    >
      <div
        v-if="stored !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <div class="branding">
          <section
            class="card branding__settings"
            aria-labelledby="settings-heading"
          >
            <h2 id="settings-heading">
              Brand settings
            </h2>
            <form
              id="branding-form"
              class="stack"
              novalidate
              aria-label="Branding"
              @submit.prevent="save"
            >
              <TextInput
                v-model="productName"
                label="Product name"
                required
                :maxlength="100"
                name="productName"
                :errors="errorsFor('productName')"
              />
              <TextInput
                v-model="primary"
                label="Primary colour (banner)"
                hint="#rrggbb"
                required
                :maxlength="7"
                name="primaryColour"
                :errors="errorsFor('primaryColour', colourProblems.primaryColour)"
              />
              <TextInput
                v-model="accent"
                label="Accent colour (buttons and links)"
                hint="#rrggbb"
                required
                :maxlength="7"
                name="accentColour"
                :errors="errorsFor('accentColour', colourProblems.accentColour)"
              />

              <section
                aria-labelledby="contrast-heading"
                :class="['checks', { 'checks--failing': failing.length > 0 }]"
              >
                <h3 id="contrast-heading">
                  Contrast checks
                </h3>
                <p
                  v-if="checks.length === 0"
                  class="hint"
                >
                  Enter valid colours to see their contrast.
                </p>
                <ul
                  v-else
                  class="checks__list"
                >
                  <li
                    v-for="item in checks"
                    :key="item.label"
                  >
                    <strong>{{ item.passes ? 'Passes' : 'Low contrast' }}:</strong>
                    {{ item.label }}, {{ item.ratio }}:1 (needs {{ item.required }}:1)
                  </li>
                </ul>
                <p
                  v-if="failing.length > 0"
                  class="checks__warning"
                  role="status"
                >
                  <AppIcon
                    name="warning"
                    :size="18"
                  />
                  <span>{{ failing.length === 1 ? 'One check is' : `${failing.length} checks are` }} below the WCAG 2.1 AA ratio. You can still save, but choose a darker accent for readable buttons and focus outlines.</span>
                </p>
              </section>

              <div class="upload">
                <label
                  class="upload__label"
                  for="branding-logo"
                >Logo</label>
                <div class="upload__zone">
                  <span
                    class="upload__text"
                    aria-hidden="true"
                  >{{ imageText(stored, 'logo') }}</span>
                  <input
                    id="branding-logo"
                    type="file"
                    accept="image/png,image/svg+xml"
                    :disabled="action.busy.value"
                    :aria-describedby="imageProblems.logo === null ? 'branding-logo-hint' : 'branding-logo-hint branding-logo-problem'"
                    @change="choose('logo', $event)"
                  >
                </div>
                <p
                  id="branding-logo-hint"
                  class="hint upload__hint"
                >
                  {{ stored.hasLogo ? 'A logo is set.' : 'No logo is set.' }} PNG or SVG, at most 512 KB. Shown in the top banner and on the sign-in page. The IFAnet logo must be used unmodified.
                </p>
                <p
                  v-if="imageProblems.logo !== null"
                  id="branding-logo-problem"
                  class="warning"
                  role="alert"
                >
                  {{ imageProblems.logo }}
                </p>
              </div>
              <div class="upload">
                <label
                  class="upload__label"
                  for="branding-favicon"
                >Favicon</label>
                <div class="upload__zone">
                  <span
                    class="upload__text"
                    aria-hidden="true"
                  >{{ imageText(stored, 'favicon') }}</span>
                  <input
                    id="branding-favicon"
                    type="file"
                    accept="image/png,image/svg+xml,image/x-icon"
                    :disabled="action.busy.value"
                    :aria-describedby="imageProblems.favicon === null ? 'branding-favicon-hint' : 'branding-favicon-hint branding-favicon-problem'"
                    @change="choose('favicon', $event)"
                  >
                </div>
                <p
                  id="branding-favicon-hint"
                  class="hint upload__hint"
                >
                  {{ stored.hasFavicon ? 'A favicon is set.' : 'No favicon is set.' }} PNG, SVG or ICO, at most 128 KB.
                </p>
                <p
                  v-if="imageProblems.favicon !== null"
                  id="branding-favicon-problem"
                  class="warning"
                  role="alert"
                >
                  {{ imageProblems.favicon }}
                </p>
              </div>

              <ChangeReasonField
                v-model="reason"
                :errors="action.errorsOf('reason')"
              />
              <p class="hint">
                Users only ever see their own tenant's branding. The sign-in page takes it from the tenant's hostname.
              </p>
            </form>
          </section>

          <section
            class="card branding__preview"
            aria-labelledby="preview-heading"
          >
            <h2 id="preview-heading">
              Preview
            </h2>
            <h3 class="preview__mode">
              Light mode
            </h3>
            <div
              class="preview"
              data-theme-scope="light"
              :style="previewStyle"
            >
              <div class="preview__banner preview__banner--tenant">
                <img
                  v-if="branding.logoUrl !== null"
                  class="preview__logo"
                  :src="branding.logoUrl"
                  alt=""
                >
                <span
                  v-else
                  class="preview__mark preview__mark--tenant"
                  aria-hidden="true"
                >{{ previewMark }}</span>
                <span class="preview__titles">
                  <strong>{{ previewName }}</strong>
                  <span>Unified Admin</span>
                </span>
                <span class="preview__nav">Dashboard</span>
                <span class="preview__nav">Cases</span>
                <span class="preview__nav">Tasks</span>
              </div>
              <div class="preview__body">
                <span class="preview__button preview__button--tenant">Primary action</span>
                <span class="preview__button preview__button--secondary">Secondary</span>
              </div>
            </div>
            <h3 class="preview__mode">
              Dark mode
            </h3>
            <div
              class="preview"
              data-theme-scope="dark"
            >
              <div class="preview__banner preview__banner--theme">
                <img
                  v-if="branding.logoUrl !== null"
                  class="preview__logo"
                  :src="branding.logoUrl"
                  alt=""
                >
                <span
                  v-else
                  class="preview__mark preview__mark--theme"
                  aria-hidden="true"
                >{{ previewMark }}</span>
                <span class="preview__titles">
                  <strong>{{ previewName }}</strong>
                  <span>Unified Admin</span>
                </span>
                <span class="preview__nav">Dashboard</span>
                <span class="preview__nav">Cases</span>
                <span class="preview__nav">Tasks</span>
              </div>
              <div class="preview__body">
                <span class="preview__button preview__button--theme">Primary action</span>
                <span class="preview__button preview__button--secondary">Secondary</span>
              </div>
            </div>
            <p class="hint">
              The colours apply to the light mode. The dark mode keeps its own palette, so a tenant's colours never lower its contrast; the product name and logo show in both.
              <template v-if="branding.logoUrl === null && stored.hasLogo">
                The saved logo shows here once it has loaded.
              </template>
            </p>
          </section>
        </div>

        <ChangeHistory
          :path="HISTORY_PATHS.branding"
          subject="the branding"
        />
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="pendingUpload !== null"
    :title="pendingUpload.kind === 'logo' ? 'Upload this logo?' : 'Upload this favicon?'"
    :message="`${pendingUpload.file.name} replaces the current ${pendingUpload.kind} for everyone in the tenant.`"
    :confirm-label="pendingUpload.kind === 'logo' ? 'Upload logo' : 'Upload favicon'"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="uploadError"
    @confirm="upload"
    @cancel="pendingUpload = null"
  />
</template>

<style scoped>
h2 {
  margin: 0 0 1rem;
  font-size: 1.0625rem;
}

h3 {
  margin: 0;
  font-size: 0.875rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.branding {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: minmax(0, 28rem) minmax(0, 1fr);
  align-items: start;
}

@media (width < 64rem) {
  .branding {
    grid-template-columns: minmax(0, 1fr);
  }
}

.branding__preview {
  display: grid;
  gap: 0.75rem;
}

.checks {
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.checks--failing {
  background: var(--status-warning-soft);
}

.checks__list {
  margin: 0;
  padding-left: 1.25rem;
  font-size: 0.8125rem;
}

.checks__warning {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin: 0;
  color: var(--text-primary);
  font-size: 0.8125rem;
}

.upload {
  display: grid;
  gap: 0.375rem;
}

.upload__label {
  font-weight: 600;
}

.upload__zone {
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.upload__text {
  font-weight: 600;
}

.warning {
  margin: 0;
  color: var(--status-warning);
  font-weight: 600;
}

.preview__mode {
  color: var(--text-secondary);
}

.preview {
  overflow: hidden;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-app);
  color: var(--text-primary);
}

.preview__banner {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.5rem;
  align-items: center;
  padding: 0.75rem 1rem;
}

.preview__banner--tenant {
  background: var(--preview-nav);
  color: var(--preview-on-nav);
}

.preview__banner--theme {
  background: var(--bg-nav);
  color: var(--text-on-nav);
}

.preview__logo {
  width: 6rem;
  height: 2rem;
  object-fit: contain;
  object-position: left;
}

.preview__mark {
  display: inline-grid;
  width: 2rem;
  height: 2rem;
  place-items: center;
  border-radius: var(--radius-control);
  font-size: 0.75rem;
  font-weight: 700;
}

.preview__mark--tenant {
  background: var(--preview-accent);
  color: var(--preview-on-accent);
}

.preview__mark--theme {
  background: var(--accent-primary);
  color: var(--text-on-accent);
}

.preview__titles {
  display: grid;
  margin-right: auto;
  font-size: 0.75rem;
}

.preview__titles strong {
  font-size: 0.9375rem;
}

.preview__nav {
  font-size: 0.875rem;
  font-weight: 600;
}

.preview__body {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 1rem;
}

.preview__button {
  display: inline-block;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-control);
  font-weight: 600;
}

.preview__button--tenant {
  background: var(--preview-accent);
  color: var(--preview-on-accent);
}

.preview__button--theme {
  background: var(--accent-primary);
  color: var(--text-on-accent);
}

.preview__button--secondary {
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-primary);
}
</style>
