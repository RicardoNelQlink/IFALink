// Download size budgets of the web gate (ADR-0068). Node standard library only.
// Usage: node scripts/check-bundle-budget.mjs [DIST_DIR] [BUDGET_FILE]   (defaults: dist, performance-budgets.json)
// Measures each built .js and .css file with gzip and compares it with performance-budgets.json: the files
// dist/index.html loads (module scripts, modulepreload links, stylesheets) together against the first page limit,
// every other file in dist/assets against the chunk limit or its named exception. 1 KB is 1024 bytes.
// Exits 1 on a breach, a missing dist, an index.html that lists no files, or an exception that matches no chunk.
// The last line is the short result, which the gate copies into its summary.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const KB = 1024
const distDir = process.argv[2] ?? 'dist'
const budgetFile = process.argv[3] ?? 'performance-budgets.json'

const kb = (bytes) => (bytes / KB).toFixed(1)
const fail = (message) => {
  console.log(message)
  console.log(`Bundle budget: FAILED, ${message}`)
  process.exit(1)
}
const gzipSize = (file) => gzipSync(readFileSync(file)).length

// The name without its content hash. Vite appends "-" and eight characters of [A-Za-z0-9_-], so the hash can
// itself hold hyphens: the last eight characters before the extension are taken, never the text after the last "-".
const baseName = (file) => /^(.+)-[A-Za-z0-9_-]{8}\.(?:js|css)$/.exec(file)?.[1] ?? file.replace(/\.(?:js|css)$/, '')

if (!existsSync(distDir)) fail(`${distDir} does not exist: run the build first.`)
if (!existsSync(join(distDir, 'index.html'))) fail(`${join(distDir, 'index.html')} does not exist.`)
const budgets = JSON.parse(readFileSync(budgetFile, 'utf8'))
const firstPageLimit = budgets.firstPageKb * KB
const exceptions = budgets.exceptions ?? []

// The files index.html loads.
const html = readFileSync(join(distDir, 'index.html'), 'utf8')
const firstPage = new Set()
const missing = []
for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
  const attribute = (name) => new RegExp(String.raw`\b${name}\s*=\s*["']([^"']*)["']`, 'i').exec(tag)?.[1]
  const isScript = /^<script/i.test(tag)
  const rel = new Set((attribute('rel') ?? '').toLowerCase().split(/\s+/))
  let reference
  if (isScript) reference = attribute('src')
  else if (rel.has('modulepreload') || rel.has('stylesheet')) reference = attribute('href')
  if (reference === undefined || /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(reference)) continue
  const path = reference.split(/[?#]/)[0].replace(/^(?:\.?\/)+/, '')
  if (existsSync(join(distDir, path))) firstPage.add(path.replaceAll('\\', '/'))
  else missing.push(path)
}
if (missing.length > 0) fail(`index.html loads files that are not in ${distDir}: ${missing.join(', ')}.`)
if (firstPage.size === 0) fail(`${join(distDir, 'index.html')} lists no script or stylesheet.`)

const breaches = []
const firstPageTotal = [...firstPage].reduce((sum, path) => sum + gzipSize(join(distDir, path)), 0)
console.log(`First page: ${firstPageTotal} bytes (${kb(firstPageTotal)} KB) gzip in ${firstPage.size} files, limit ${budgets.firstPageKb} KB`)
if (firstPageTotal > firstPageLimit) {
  breaches.push(`First page is ${kb(firstPageTotal)} KB, over its limit of ${budgets.firstPageKb} KB.`)
}

// Every other .js and .css file in dist/assets is a chunk.
const assetsDir = join(distDir, 'assets')
const files = existsSync(assetsDir) ? readdirSync(assetsDir).filter((file) => /\.(?:js|css)$/.test(file)) : []
const matched = new Set()
const chunks = files
  .filter((file) => !firstPage.has(`assets/${file}`))
  .map((file) => {
    const name = baseName(file)
    const exception = exceptions.find((candidate) => candidate.name === name)
    if (exception) matched.add(exception.name)
    const limitKb = exception ? exception.limitKb : budgets.chunkKb
    return { file, size: gzipSize(join(assetsDir, file)), limitKb, limit: limitKb * KB, named: exception !== undefined }
  })
  .sort((a, b) => b.size - a.size)

console.log('Largest chunks:')
for (const chunk of chunks.slice(0, 5)) {
  console.log(`  ${chunk.file}: ${chunk.size} bytes (${kb(chunk.size)} KB), limit ${chunk.limitKb} KB${chunk.named ? ' (named exception)' : ''}`)
}
for (const chunk of chunks) {
  if (chunk.size > chunk.limit) breaches.push(`${chunk.file} is ${kb(chunk.size)} KB, over its limit of ${chunk.limitKb} KB.`)
}
for (const exception of exceptions) {
  if (!matched.has(exception.name)) breaches.push(`The exception for ${exception.name} matches no chunk: remove it from ${budgetFile}.`)
}

const largest = chunks[0]
const largestText = largest ? `${baseName(largest.file)} ${kb(largest.size)} KB of ${largest.limitKb} KB` : 'none'
const shortResult = `first page ${kb(firstPageTotal)} KB of ${budgets.firstPageKb} KB, largest chunk ${largestText}`
if (breaches.length > 0) {
  console.log('Breaches:')
  for (const breach of breaches) console.log(`  ${breach}`)
  console.log(`Bundle budget: FAILED, ${breaches.length} breach${breaches.length === 1 ? '' : 'es'} (${shortResult})`)
  process.exit(1)
}
console.log(`Bundle budget: ${shortResult}, within budget`)
