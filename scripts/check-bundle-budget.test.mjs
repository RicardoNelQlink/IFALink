// Tests of scripts/check-bundle-budget.mjs (ADR-0068), run with `node --test scripts/`. Each case builds a small dist in a
// temporary folder. Random bytes do not compress, so a file of N random bytes is about N bytes gzipped.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'check-bundle-budget.mjs')
const KB = 1024
const folders = []
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

const budgets = { firstPageKb: 10, chunkKb: 4, exceptions: [{ name: 'Big', limitKb: 8, reason: 'a test exception' }] }

// dist(firstPage, others, options): firstPage and others map a file name in dist/assets to its size in bytes.
function dist(firstPage, others = {}, { budget = budgets, html } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'bundle-budget-'))
  folders.push(root)
  const dir = join(root, 'dist')
  mkdirSync(join(dir, 'assets'), { recursive: true })
  const write = (name, size) => writeFileSync(join(dir, 'assets', name), randomBytes(size))
  for (const [name, size] of Object.entries(firstPage)) write(name, size)
  for (const [name, size] of Object.entries(others)) write(name, size)
  const tags = Object.keys(firstPage).map((name) =>
    name.endsWith('.css')
      ? `<link rel="stylesheet" href="/assets/${name}">`
      : `<script type="module" src="/assets/${name}"></script>`,
  )
  writeFileSync(join(dir, 'index.html'), html ?? `<!doctype html><html><head>${tags.join('')}</head><body></body></html>`)
  writeFileSync(join(root, 'budgets.json'), JSON.stringify(budget))
  return { dir, budgetFile: join(root, 'budgets.json') }
}

const run = ({ dir, budgetFile }) => spawnSync(process.execPath, [script, dir, budgetFile], { encoding: 'utf8' })

test('passes when the first page and every chunk are within budget', () => {
  const result = run(dist({ 'index-abcd1234.js': 5 * KB, 'index-abcd1234.css': 2 * KB }, { 'Small-abcd1234.js': 3 * KB, 'Big-abcd1234.js': 1 * KB }))
  assert.equal(result.status, 0, result.stdout)
  assert.match(result.stdout, /Bundle budget: first page 7\.\d KB of 10 KB, largest chunk Small 3\.\d KB of 4 KB, within budget/)
})

test('fails when the first page is over its budget', () => {
  const result = run(dist({ 'index-abcd1234.js': 9 * KB, 'index-abcd1234.css': 3 * KB }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /First page is 12\.\d KB, over its limit of 10 KB/)
})

test('counts modulepreload links as the first page', () => {
  const folder = dist({ 'index-abcd1234.js': 6 * KB, 'vendor-abcd1234.js': 6 * KB }, {}, {
    html: '<script type="module" src="/assets/index-abcd1234.js"></script><link rel="modulepreload" href="/assets/vendor-abcd1234.js">',
  })
  const result = run(folder)
  assert.equal(result.status, 1)
  assert.match(result.stdout, /First page is 12\.\d KB/)
})

test('fails when another chunk is over the chunk limit', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Other-abcd1234.js': 5 * KB }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /Other-abcd1234\.js is 5\.\d KB, over its limit of 4 KB/)
})

test('a named exception allows a chunk up to its own limit', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Big-abcd1234.js': 6 * KB }))
  assert.equal(result.status, 0, result.stdout)
  assert.match(result.stdout, /Big-abcd1234\.js: .* limit 8 KB \(named exception\)/)
})

test('a named exception fails a chunk over its own limit', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Big-abcd1234.js': 9 * KB }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /Big-abcd1234\.js is 9\.\d KB, over its limit of 8 KB/)
})

test('fails when an exception matches no chunk', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Small-abcd1234.js': 1 * KB }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /The exception for Big matches no chunk/)
})

test('fails when dist is missing', () => {
  const result = spawnSync(process.execPath, [script, join(tmpdir(), 'bundle-budget-no-such-dist')], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stdout, /does not exist/)
})

test('fails when index.html lists no files', () => {
  const result = run(dist({}, { 'Big-abcd1234.js': 1 * KB }, { html: '<!doctype html><html><body></body></html>' }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /lists no script or stylesheet/)
})

test('matches an exception whose hash contains hyphens', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Big-8ExlIMV-.js': 6 * KB, 'Big-a-b-c-d-.css': 1 * KB }))
  assert.equal(result.status, 0, result.stdout)
  assert.match(result.stdout, /Big-8ExlIMV-\.js: .* limit 8 KB \(named exception\)/)
})

test('does not match an exception by a shorter prefix of the name', () => {
  const result = run(dist({ 'index-abcd1234.js': 2 * KB }, { 'Big-abcd1234.js': 1 * KB, 'Big-Other-abcd1234.js': 6 * KB }))
  assert.equal(result.status, 1)
  assert.match(result.stdout, /Big-Other-abcd1234\.js is 6\.\d KB, over its limit of 4 KB/)
})
