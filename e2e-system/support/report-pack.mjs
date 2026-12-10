// Writes the evidence pack of an end-to-end system test run (plan, section 9) from Playwright's JSON report:
//   summary.md        the result of every case of the plan's catalogue, grouped by section, with the totals and the defects found
//   results.json      Playwright's full JSON report (kept as written)
//   junit.xml         the JUnit report (kept as written)
//   report/           the HTML report (kept as written)
//   screenshots/      the evidence screenshots, named <case>_<n>_<step>.png
//   failures/         per failed case: the error, and the failure screenshot and trace
//   accessibility.json every accessibility scan's findings, by screen
//   environment.json  what ran: commits, images, versions, seed version, start and end
//   test-plan.md      the plan the run was made against, when the meta repository is checked out beside this one
//
// Usage: node e2e-system/support/report-pack.mjs <pack directory> <environment json file>
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const [, , packArgument, environmentArgument] = process.argv
if (packArgument === undefined || environmentArgument === undefined) {
  console.error('Usage: node report-pack.mjs <pack directory> <environment json file>')
  process.exit(2)
}

// The pack is a folder of this repository's test-evidence/ (scripts/e2e-system.sh), and the environment file is in
// the pack. Both are resolved to their real paths, links included, and anything else is refused.
function inside(base, candidate, what) {
  const real = realpathSync(candidate)
  if (real !== base && !real.startsWith(base + sep)) {
    throw new Error(`${what} ${candidate} is outside ${base}`)
  }
  return real
}

const evidenceRoot = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'test-evidence'))
const pack = inside(evidenceRoot, packArgument, 'The pack directory')
const environmentFile = inside(pack, environmentArgument, 'The environment file')

const report = JSON.parse(readFileSync(join(pack, 'results.json'), 'utf8'))
const environment = JSON.parse(readFileSync(environmentFile, 'utf8'))
const plan = join(environment.metaRepository ?? '', 'docs', 'testing', 'e2e-test-plan.md')
if (environment.metaRepository !== undefined && existsSync(plan)) {
  copyFileSync(plan, join(pack, 'test-plan.md'))
}

const SECTIONS = [
  ['ACC', '6.1 Sign-in, landing and access'],
  ['PLT', '6.2 Admin Portal: tenant onboarding'],
  ['USR', '6.3 User administration'],
  ['MD', '6.4 Master data'],
  ['POL', '6.5 Policies and payment updates'],
  ['NB', '6.6 New Business case'],
  ['SRV', '6.7 Servicing and quotes cases'],
  ['QUO', '6.7 Servicing and quotes cases'],
  ['MEM', '6.8 IFAnet membership'],
  ['COM', '6.9 Commissions calculator and rate sets'],
  ['DSH', '6.10 Dashboards, reports and datasets'],
  ['REP', '6.10 Dashboards, reports and datasets'],
  ['AUD', '6.11 Audit trail'],
  ['A11Y', '6.12 Accessibility'],
  ['ALC', '6.13 Case allocation'],
  ['NTF', '6.14 Notification preferences'],
]

function* specs(suite) {
  for (const child of suite.suites ?? []) {
    yield* specs(child)
  }
  for (const spec of suite.specs ?? []) {
    yield spec
  }
}

const RESULT = { passed: 'Passed', failed: 'Failed', timedOut: 'Failed', interrupted: 'Not run', skipped: 'Not run' }
const shotsDir = join(pack, 'screenshots')
const failuresDir = join(pack, 'failures')
mkdirSync(shotsDir, { recursive: true })
mkdirSync(failuresDir, { recursive: true })

const rows = []
const accessibility = []
for (const suite of report.suites ?? []) {
  for (const spec of specs(suite)) {
    const match = /^([A-Z0-9]+-\d+)\s+([PN]):\s*(.*)$/.exec(spec.title)
    if (match === null) {
      continue
    }
    const [, id, type, title] = match
    for (const test of spec.tests) {
      const result = test.results.at(-1)
      if (result === undefined) {
        continue
      }
      // A case marked "fixme" or skipped with a reason is reported as not run, with the reason.
      const status = test.status === 'expected' && result.status === 'skipped' ? 'skipped' : result.status
      const annotations = [...(test.annotations ?? []), ...(result.annotations ?? [])]
      const reason = annotations.map((item) => item.description).filter(Boolean).join('; ')
      const safe = `${id}_${title.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 60)}`
      let shots = 0
      for (const attachment of result.attachments ?? []) {
        if (attachment.name.startsWith('evidence: ')) {
          // An attachment given as a body is embedded in the JSON report; one given as a file has its path.
          const step = attachment.name.slice('evidence: '.length).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 50)
          const target = join(shotsDir, `${id}_${String(shots + 1).padStart(2, '0')}_${step}.png`)
          if (attachment.body !== undefined) {
            writeFileSync(target, Buffer.from(attachment.body, 'base64'))
            shots += 1
          } else if (attachment.path !== undefined && existsSync(attachment.path)) {
            copyFileSync(attachment.path, target)
            shots += 1
          }
        }
        if (attachment.name.startsWith('a11y: ')) {
          const body = attachment.body === undefined ? (attachment.path !== undefined && existsSync(attachment.path) ? readFileSync(attachment.path, 'utf8') : '[]') : Buffer.from(attachment.body, 'base64').toString('utf8')
          accessibility.push({ case: id, screen: attachment.name.slice('a11y: '.length), violations: JSON.parse(body) })
        }
      }
      let failure = ''
      if (RESULT[status] === 'Failed') {
        const dir = join(failuresDir, safe)
        mkdirSync(dir, { recursive: true })
        const errors = (result.errors ?? []).map((error) => (error.message ?? '').replace(/\u001b\[[0-9;]*m/g, ''))
        writeFileSync(join(dir, 'error.txt'), errors.join('\n\n'))
        for (const attachment of result.attachments ?? []) {
          if (attachment.path !== undefined && existsSync(attachment.path) && (attachment.name === 'screenshot' || attachment.name === 'trace')) {
            copyFileSync(attachment.path, join(dir, basename(attachment.path)))
          }
        }
        failure = (errors[0] ?? '').split('\n')[0]?.slice(0, 200) ?? ''
      }
      rows.push({ id, type, title, result: RESULT[status] ?? status, persona: '', durationMs: result.duration, screenshots: shots, failure, reason })
    }
  }
}

writeFileSync(join(pack, 'accessibility.json'), JSON.stringify(accessibility, null, 2))

const order = (id) => {
  const [area, number] = id.split('-')
  const index = SECTIONS.findIndex(([prefix]) => prefix === area)
  return (index < 0 ? 99 : index) * 1000 + Number(number)
}
rows.sort((a, b) => order(a.id) - order(b.id))

const count = (result) => rows.filter((row) => row.result === result).length
const cases = new Set(rows.map((row) => row.id))
const failedCases = new Set(rows.filter((row) => row.result === 'Failed').map((row) => row.id))
const escape = (text) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ')

const lines = []
lines.push('# IFALink end-to-end system test: evidence summary', '')
lines.push(`Run: ${environment.startedAt} to ${environment.finishedAt}  `)
lines.push(`API commit: \`${environment.apiCommit}\`; web commit: \`${environment.webCommit}\`; seed version ${environment.seedVersion}  `)
lines.push(`Test plan: version ${environment.planVersion ?? 'see test-plan.md'}`, '')
lines.push('| Result | Tests | ', '| --- | --- |')
lines.push(`| Passed | ${count('Passed')} |`, `| Failed | ${count('Failed')} |`, `| Not run | ${count('Not run')} |`, `| Total | ${rows.length} |`, '')
lines.push(`Catalogue cases run: ${cases.size}; cases with a failed test: ${failedCases.size}.`, '')
lines.push('The environment and the settings that differ from production are in `environment.json` and section 3 of the plan. A failed test is a finding to triage (plan, section 8), not by itself a defect.', '')

let section = ''
for (const row of rows) {
  const name = SECTIONS.find(([prefix]) => prefix === row.id.split('-')[0])?.[1] ?? 'Other'
  if (name !== section) {
    section = name
    lines.push('', `## ${name}`, '', '| ID | Type | Test | Result | Evidence | Notes |', '| --- | --- | --- | --- | --- | --- |')
  }
  const notes = row.result === 'Failed' ? row.failure : row.reason
  lines.push(`| ${row.id} | ${row.type} | ${escape(row.title)} | ${row.result} | ${row.screenshots > 0 ? `${row.screenshots} screenshot(s)` : '-'} | ${escape(notes)} |`)
}

const findings = accessibility.flatMap((scan) => scan.violations.map((violation) => ({ ...violation, screen: scan.screen })))
lines.push('', '## Accessibility findings', '')
if (findings.length === 0) {
  lines.push('No violation found on the screens scanned.')
} else {
  lines.push('| Screen | Rule | Impact | Elements |', '| --- | --- | --- | --- |')
  for (const finding of findings) {
    lines.push(`| ${escape(finding.screen)} | ${finding.id}: ${escape(finding.help)} | ${finding.impact} | ${escape((finding.targets ?? []).join(', ')).slice(0, 300)} |`)
  }
}
writeFileSync(join(pack, 'summary.md'), lines.join('\n') + '\n')
writeFileSync(join(pack, 'cases.json'), JSON.stringify(rows, null, 2))
console.log(`Evidence pack written to ${pack}: ${String(count('Passed'))} passed, ${String(count('Failed'))} failed, ${String(count('Not run'))} not run.`)
