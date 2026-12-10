#!/usr/bin/env bash
# The end-to-end system test run (e2e-system/README.md; the plan is docs/testing/e2e-test-plan.md in the meta repository).
#
# Builds the API test host (IFALink-Api, tests/Support/E2eHost) and the production build of this application, starts the host
# (PostgreSQL 16 and Azurite in disposable containers, the API, the test issuer), runs the suite of playwright.system.config.ts
# and writes the evidence pack to test-evidence/<date>_<time>_api-<commit>_web-<commit>/. The host is stopped and its
# containers removed at the end, whatever the result. Nothing here reaches a deployed environment.
#
# Settings (environment):
#   IFALINK_API_DIR   the IFALink-Api checkout (default ../IFALink-Api)
#   IFALINK_META_DIR  the meta repository checkout, for the copy of the plan in the pack (default ..)
#   E2E_CHROMIUM      a Chromium executable to use instead of Playwright's own download
#   E2E_GREP          run only the cases whose title matches (passed to playwright --grep)
#
# Exit status: Playwright's (0 when every test passed), or 2 when the environment could not be started.
set -euo pipefail

web="$(cd "$(dirname "$0")/.." && pwd)"
api="$(cd "${IFALINK_API_DIR:-$web/../IFALink-Api}" && pwd)"
meta="$(cd "${IFALINK_META_DIR:-$web/..}" && pwd)"
api_commit="$(git -C "$api" rev-parse --short=12 HEAD)"
web_commit="$(git -C "$web" rev-parse --short=12 HEAD)"
[ -z "$(git -C "$api" status --porcelain --untracked-files=no)" ] || api_commit="$api_commit-modified"
[ -z "$(git -C "$web" status --porcelain --untracked-files=no)" ] || web_commit="$web_commit-modified"
started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
pack="$web/test-evidence/$(date +%Y-%m-%d_%H%M)_api-${api_commit}_web-${web_commit}"
mkdir -p "$pack"
log="$pack/host.log"

echo "Building the API test host ($api_commit)."
dotnet build "$api/tests/Support/E2eHost/IFALink.E2eHost.csproj" -c Release --nologo -v quiet >"$pack/host-build.log" 2>&1 || { tail -20 "$pack/host-build.log"; exit 2; }
echo "Building the web application ($web_commit)."
(cd "$web" && npm run build >"$pack/web-build.log" 2>&1) || { tail -20 "$pack/web-build.log"; exit 2; }

echo "Starting the host."
(cd "$api" && exec dotnet tests/Support/E2eHost/bin/Release/net10.0/IFALink.E2eHost.dll) >"$log" 2>&1 &
host=$!
stop_host() {
  if kill -0 "$host" 2>/dev/null; then
    kill -INT "$host" 2>/dev/null || true
    for _ in $(seq 1 30); do kill -0 "$host" 2>/dev/null || return 0; sleep 1; done
    kill -KILL "$host" 2>/dev/null || true
  fi
}
trap stop_host EXIT
for _ in $(seq 1 120); do
  grep -q '^READY ' "$log" && break
  kill -0 "$host" 2>/dev/null || { echo "The host stopped before it was ready:"; tail -30 "$log"; exit 2; }
  sleep 2
done
grep -q '^READY ' "$log" || { echo "The host was not ready within four minutes."; tail -30 "$log"; exit 2; }
ready="$(grep '^READY ' "$log" | head -1 | cut -d' ' -f2-)"

echo "Running the suite; evidence in $pack"
status=0
(cd "$web" && E2E_OUTPUT="$pack" npx playwright test --config playwright.system.config.ts ${E2E_GREP:+--grep "$E2E_GREP"}) || status=$?
finished="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

node - "$pack/environment.json" <<EOF
const fs = require('node:fs')
const ready = ${ready}
const read = (file) => { try { return fs.readFileSync(file, 'utf8') } catch { return '' } }
const seed = /SEED_VERSION = '([^']+)'/.exec(read('$web/e2e-system/baseline.setup.ts'))
const plan = /^Version ([0-9.]+)/m.exec(read('$meta/docs/testing/e2e-test-plan.md')) ?? /\*\*Version\*\*\s*\|?\s*([0-9.]+)/.exec(read('$meta/docs/testing/e2e-test-plan.md'))
const pkg = JSON.parse(read('$web/package.json'))
fs.writeFileSync(process.argv[2], JSON.stringify({
  startedAt: '$started',
  finishedAt: '$finished',
  apiCommit: '$api_commit',
  webCommit: '$web_commit',
  seedVersion: seed ? seed[1] : 'unknown',
  planVersion: plan ? plan[1] : undefined,
  metaRepository: '$meta',
  postgresImage: ready.postgresImage,
  azuriteImage: ready.azuriteImage,
  playwright: pkg.devDependencies['@playwright/test'],
  browser: process.env.E2E_CHROMIUM ? 'Chromium (' + process.env.E2E_CHROMIUM + ')' : 'Chromium (Playwright)',
  node: process.version,
  dotnet: require('node:child_process').execSync('dotnet --version').toString().trim(),
  identity: 'Local test issuer (plan section 3.2); Entra External ID not used',
  scanResults: 'Uploads recorded as clean by the host (plan section 3.3)',
  reportingRefresh: 'Run by the host on request (plan section 3.3)',
}, null, 2))
EOF
node "$web/e2e-system/support/report-pack.mjs" "$pack" "$pack/environment.json"
echo "Summary: $pack/summary.md"
exit "$status"
