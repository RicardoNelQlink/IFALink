import pluginVue from 'eslint-plugin-vue'
import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'

/**
 * A percentage is written for display only by src/format/percent.ts, which states the unit the API sends (a fraction or a
 * percentage) and rounds by text. Appending "%" anywhere else is how the PP rate read 0.125% for 12.5% (UX-01) and the
 * broker's share 1% for 100%. These selectors refuse a template literal ending in "%" and a "+ '%'" concatenation, in
 * script and in Vue template expressions.
 */
const PERCENT_MESSAGE =
  'Write percentages with src/format/percent.ts: percentFromFraction when the API sends a fraction (0.125 is 12.5%), percentFromValue when it sends a percentage, cssPercent for a CSS length (UX-01).'
const PERCENT_RULES = [
  { selector: 'TemplateElement[tail=true][value.raw=/%$/]', message: PERCENT_MESSAGE },
  { selector: "BinaryExpression[operator='+'] > Literal[value='%']", message: PERCENT_MESSAGE },
]

export default defineConfigWithVueTs(
  {
    ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'playwright-report-deployed/**', '.smoke-auth/**', 'test-evidence/**', 'e2e-system/.state/**', 'test-results/**', 'artifacts/**', 'coverage/**'],
  },
  pluginVue.configs['flat/recommended'],
  vueTsConfigs.strictTypeChecked,
  {
    files: ['src/**/*.ts', 'src/**/*.vue'],
    ignores: ['src/format/**', 'src/**/*.spec.ts', 'src/test/**'],
    rules: {
      'no-restricted-syntax': ['error', ...PERCENT_RULES],
      'vue/no-restricted-syntax': ['error', ...PERCENT_RULES],
    },
  },
)
