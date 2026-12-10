#!/usr/bin/env bash
# Repository steps of the local gate (ADR-0015). Sourced by ci-local.sh, which provides
# step NAME FUNCTION and run_in IMAGE COMMAND [docker args...].
# Every step starts a fresh container on the same clone, so node_modules and dist
# carry over from one step to the next.

NODE_IMAGE="node:22-bookworm-slim"
PLAYWRIGHT_IMAGE="mcr.microsoft.com/playwright:v1.65.1-noble"
# The production image's base: the runtime configuration test also runs nginx -t there.
NGINX_IMAGE="nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03"

npm_ci()       { run_in "$NODE_IMAGE" "npm ci"; }
npm_audit()    { run_in "$NODE_IMAGE" "npm audit --audit-level=high"; }
lint()         { run_in "$NODE_IMAGE" "npm run lint"; }
typecheck()    { run_in "$NODE_IMAGE" "npm run typecheck"; }
# Vitest with coverage (ADR-0036; configured in vite.config.ts). The lcov report is copied to
# artifacts/ci-local/<sha12>/coverage and the overall line and branch coverage goes in the summary. Fails when
# a test fails or when no coverage report was produced; not on the figure, the threshold on new code is
# SonarQube's.
# unit_test_line FILE: "Unit tests: <files> files, <passed> passed, <failed> failed" from Vitest's summary lines; nothing when they are absent.
unit_test_line() {
  local text files passed failed
  text="$(sed 's/\x1b\[[0-9;]*m//g' "$1")"
  files="$(printf '%s\n' "$text" | sed -n 's/^ *Test Files .*(\([0-9][0-9]*\))$/\1/p' | tail -n 1)"
  passed="$(printf '%s\n' "$text" | grep -E '^ *Tests ' | tail -n 1 | grep -oE '[0-9]+ passed' | cut -d' ' -f1)"
  failed="$(printf '%s\n' "$text" | grep -E '^ *Tests ' | tail -n 1 | grep -oE '[0-9]+ failed' | cut -d' ' -f1)"
  if [ -n "$files" ] && [ -n "$passed" ]; then echo "Unit tests: $files files, $passed passed, ${failed:-0} failed"; fi
}
unit_tests() {
  local status=0
  rm -rf "$OUT/coverage" "$SRC/coverage"; mkdir -p "$OUT/coverage"
  # Vitest's own output is kept to read the counts for the summary (the quality evidence reads them), then shown.
  run_in "$NODE_IMAGE" "npx vitest run --coverage" > "$OUT/coverage/vitest-output.txt" 2>&1 || status=1
  cat "$OUT/coverage/vitest-output.txt"
  unit_test_line "$OUT/coverage/vitest-output.txt" > "$OUT/coverage/unit-tests.txt"
  cat "$OUT/coverage/unit-tests.txt"
  if [ ! -s "$SRC/coverage/lcov.info" ]; then
    echo "Coverage was requested but no report was produced (coverage/lcov.info)."; return 1
  fi
  cp "$SRC/coverage/lcov.info" "$OUT/coverage/lcov.info"
  if run_in "$TOOLS_IMAGE" "sh scripts/coverage-summary.sh /coverage/lcov.info" --entrypoint "" -v "$OUT/coverage:/coverage:ro" > "$OUT/coverage/summary.txt" 2>&1; then
    echo "Coverage: $(cat "$OUT/coverage/summary.txt")"
  else
    echo "No coverage could be computed from coverage/lcov.info:"; cat "$OUT/coverage/summary.txt"
    rm -f "$OUT/coverage/summary.txt"; status=1
  fi
  return "$status"
}
build()        { run_in "$NODE_IMAGE" "npm run build"; }
# Download size budgets (ADR-0068): the script's own tests, then the built files against performance-budgets.json.
# The script's last line is the short result for the summary.
bundle_budget() { run_in "$NODE_IMAGE" "node --test scripts/check-bundle-budget.test.mjs && node scripts/check-bundle-budget.mjs"; }
runtime_config() { run_in "$NGINX_IMAGE" "sh scripts/test-runtime-config.sh"; }
# The JSON report is copied to the artefact folder whatever the result: the quality evidence reads the accessibility results from it (ADR-0069).
e2e_smoke() {
  local status=0
  rm -f "$SRC/test-results/e2e-report.json"
  run_in "$PLAYWRIGHT_IMAGE" "CI=true npx playwright test" --ipc=host || status=$?
  if [ -s "$SRC/test-results/e2e-report.json" ]; then cp "$SRC/test-results/e2e-report.json" "$OUT/e2e-report.json"; fi
  return "$status"
}

# Image scan (ADR-0034).
# Builds the production image from the committed revision with its own Dockerfile and scans it with
# Trivy: fails on a HIGH or CRITICAL finding that has a fix, honouring .trivyignore, whose
# entries are checked first (scripts/check-trivyignore.sh). The image is removed afterwards.
# Pinned by version and digest; change only by pull request, together with .github/workflows/security.yml.
TRIVY_IMAGE="aquasec/trivy:0.76.1@sha256:790fd66d1697395d8693d1acaa1ea702406a20f109b6fc7bac8db623eca6c06c"
# The vulnerability database is cached in a named volume between runs; Trivy refreshes it when it is out of date.
TRIVY_ARGS=(-v ifalink-trivy-cache:/root/.cache/trivy -v /var/run/docker.sock:/var/run/docker.sock)

# build_image TAG DOCKERFILE: docker build of the clone. Proxy settings are passed as build arguments.
# With CI_LOCAL_CA_BUNDLE the build stages (every stage but the last) are built from a copy of the
# Dockerfile that trusts the extra CA first. The final stage, which is what is scanned and shipped, keeps
# its instructions; only its RUN steps see the extra CA, through a bind mount and SSL_CERT_FILE for that
# step alone, so no certificate is written into the image.
build_image() {
  # --pull and --no-cache: the image scanned is built fresh from the current base image and package index. A cached
  # `apk upgrade` layer would otherwise keep packages that the repository has since fixed (IFALink-yc1).
  local tag="$1" dockerfile="$2" args=(--network host --pull --no-cache -t "$1") v
  for v in HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy; do
    [ -n "${!v:-}" ] && args+=(--build-arg "$v")
  done
  if [ -n "${CI_LOCAL_CA_BUNDLE:-}" ]; then
    mkdir -p "$WORK/ci-local-ca"
    cp "$CI_LOCAL_CA_BUNDLE" "$WORK/ci-local-ca/ci-local-extra.crt"
    awk -v last="$(grep -c -i -E '^FROM[[:space:]]' "$SRC/$dockerfile")" '
      toupper($1) == "FROM" { n++ }
      n == last && toupper($1) == "RUN" && $2 !~ /^--/ {
        sub(/^[Rr][Uu][Nn][[:space:]]+/, "RUN --mount=type=bind,from=ci-local-ca,source=ci-local-extra.crt,target=/tmp/ci-local-extra.crt SSL_CERT_FILE=/tmp/ci-local-extra.crt ")
        print
        next
      }
      { print }
      toupper($1) == "FROM" && n < last {
        print "COPY --from=ci-local-ca ci-local-extra.crt /usr/local/share/ca-certificates/ci-local-extra.crt"
        print "ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/ci-local-extra.crt"
        print "RUN if command -v update-ca-certificates >/dev/null; then update-ca-certificates >/dev/null 2>&1; fi"
      }' "$SRC/$dockerfile" > "$WORK/ci-local-ca.Dockerfile"
    args+=(--build-context "ci-local-ca=$WORK/ci-local-ca" -f "$WORK/ci-local-ca.Dockerfile")
  else
    args+=(-f "$SRC/$dockerfile")
  fi
  docker build "${args[@]}" "$SRC"
}

# trivy_image TAG: scans a local image through the Docker engine (run_in trusts the extra CA first).
trivy_image() {
  run_in "$TRIVY_IMAGE" "trivy image --skip-version-check --no-progress --severity HIGH,CRITICAL --ignore-unfixed --ignorefile .trivyignore --exit-code 1 $1" \
    --entrypoint "" "${TRIVY_ARGS[@]}"
}

image_scan() {
  local tag="ifalink-web:ci-local-$SHORT" status=0
  run_in "$TOOLS_IMAGE" "sh scripts/check-trivyignore.sh .trivyignore" --entrypoint "" || return 1
  echo "== $tag (Dockerfile)"
  if build_image "$tag" Dockerfile; then
    trivy_image "$tag" || { echo "$tag: Trivy reported findings."; status=1; }
  else
    echo "$tag: the image did not build."; status=1
  fi
  docker image rm "$tag" >/dev/null 2>&1
  return "$status"
}

# SonarQube analysis (ADR-0034, ADR-0036).
# The last step. Runs only when CI_LOCAL_SONAR_HOST_URL and CI_LOCAL_SONAR_TOKEN are set; otherwise it is
# reported as skipped. The SonarScanner CLI image analyses the clone with sonar-project.properties (project key,
# sources, the lcov report of the unit-tests step) and waits for the quality gate: the step fails when the gate
# fails. With CI_LOCAL_SONAR_PR it is a pull request analysis against the base branch; without it, a branch
# analysis of the branch being verified. The token reaches the container through the environment only
# (docker run -e SONAR_TOKEN, which the scanner reads; no value on any command line); it is never written to a
# file, and any occurrence in the output is masked in the log.
# Pinned by version and digest; change only by pull request.
SONAR_SCANNER_IMAGE="sonarsource/sonar-scanner-cli:12.2.0.4256_8.1.0@sha256:a3f4215076706c95a17a68c19322ee916e40a3acd081a8c1a1e839e0194afa57"

sonar_enabled() { [ -n "${CI_LOCAL_SONAR_HOST_URL:-}" ] && [ -n "${CI_LOCAL_SONAR_TOKEN:-}" ]; }

# sonar_branch: the branch being verified (the ref given to the gate, or the checked-out branch for HEAD).
sonar_branch() {
  local branch=""
  if git -C "$REPO_ROOT" show-ref --verify --quiet "refs/heads/$REF"; then
    branch="$REF"
  elif [ "$REF" = HEAD ]; then
    branch="$(git -C "$REPO_ROOT" symbolic-ref --quiet --short HEAD)"
  fi
  [ -n "$branch" ] || { echo "Cannot tell which branch $REF is: run the gate on a branch (scripts/ci-local.sh <branch>)." >&2; return 1; }
  echo "$branch"
}

# mask_token: copies its input to its output with the analysis token replaced.
mask_token() {
  awk 'BEGIN { t = ENVIRON["CI_LOCAL_SONAR_TOKEN"] }
       { if (t != "") while ((i = index($0, t)) > 0) $0 = substr($0, 1, i - 1) "***" substr($0, i + length(t)); print }'
}

sonarqube() {
  local branch
  case "${CI_LOCAL_SONAR_PR:-}" in *[!0-9]*) echo "CI_LOCAL_SONAR_PR must be a pull request number, got '$CI_LOCAL_SONAR_PR'"; return 1;; esac
  branch="$(sonar_branch)" || return 1
  [ -s "$SRC/coverage/lcov.info" ] || { echo "No coverage report from the unit-tests step: the analysis needs it."; return 1; }
  # Expanded inside the container, which runs as root to trust the extra CA and read the clone. With
  # CI_LOCAL_CA_BUNDLE (mounted by run_in) the CA is added to the system and Java trust stores, and a PKCS12 copy
  # is passed as the scanner's trust store for a Java runtime the server provides.
  local cmd='set -e
if [ -f /usr/local/share/ca-certificates/ci-local-extra.crt ]; then
  cp /usr/local/share/ca-certificates/ci-local-extra.crt /etc/pki/ca-trust/source/anchors/ci-local-extra.crt
  update-ca-trust
  mkdir -p /tmp/ci-local-ssl
  keytool -importkeystore -noprompt -srckeystore "$JAVA_HOME/lib/security/cacerts" -srcstorepass changeit \
    -destkeystore /tmp/ci-local-ssl/truststore.p12 -deststoretype PKCS12 -deststorepass changeit >/dev/null
  set -- -Dsonar.scanner.truststorePath=/tmp/ci-local-ssl/truststore.p12 -Dsonar.scanner.truststorePassword=changeit
fi
git config --global --add safe.directory /src 2>/dev/null || true
if [ -n "$SONAR_PR" ]; then
  set -- "$@" "-Dsonar.pullrequest.key=$SONAR_PR" "-Dsonar.pullrequest.branch=$SONAR_BRANCH" "-Dsonar.pullrequest.base=$SONAR_BASE"
else
  set -- "$@" "-Dsonar.branch.name=$SONAR_BRANCH"
fi
sonar-scanner "$@"'
  (
    export SONAR_TOKEN="$CI_LOCAL_SONAR_TOKEN" SONAR_HOST_URL="$CI_LOCAL_SONAR_HOST_URL" SONAR_BRANCH="$branch" \
      SONAR_PR="${CI_LOCAL_SONAR_PR:-}" SONAR_BASE="$BASE"
    run_in "$SONAR_SCANNER_IMAGE" "$cmd" --entrypoint "" --user root -e SONAR_TOKEN -e SONAR_HOST_URL -e SONAR_BRANCH \
      -e SONAR_PR -e SONAR_BASE -v ifalink-sonar-cache:/opt/sonar-scanner/.sonar/cache
  ) 2>&1 | mask_token
}

run_repository_steps() {
  local sonar_result
  step npm-ci npm_ci
  step npm-audit npm_audit
  step lint lint
  step typecheck typecheck
  step unit-tests unit_tests
  step build build
  step bundle-budget bundle_budget
  step runtime-config runtime_config
  step e2e-smoke e2e_smoke
  step image-scan image_scan
  if sonar_enabled; then
    step sonarqube sonarqube
    sonar_result="$(grep -oE 'QUALITY GATE STATUS: [A-Z_]+' "$OUT/sonarqube.log" | tail -n 1)"
    sonar_result="${sonar_result:-no quality gate result (see sonarqube.log)}"
  else
    printf '%-40s skipped\n' sonarqube
    RESULTS+=("| sonarqube | skipped | 0s |")
    SKIPPED+=("sonarqube (CI_LOCAL_SONAR_HOST_URL and CI_LOCAL_SONAR_TOKEN not set)")
    sonar_result="skipped: CI_LOCAL_SONAR_HOST_URL and CI_LOCAL_SONAR_TOKEN are not set (a pull request cannot merge without a passed quality gate; a release verification is INCOMPLETE without it)"
  fi
  EXTRA_SUMMARY="Coverage (Vitest, src/; lcov report in artifacts/ci-local/$SHORT/coverage): $(cat "$OUT/coverage/summary.txt" 2>/dev/null || echo 'no report')"
  EXTRA_SUMMARY+=$'\n\n'"$(cat "$OUT/coverage/unit-tests.txt" 2>/dev/null || true)"
  EXTRA_SUMMARY+=$'\n\n'"$(grep -E '^Bundle budget: ' "$OUT/bundle-budget.log" | tail -n 1 || true)"
  EXTRA_SUMMARY+=$'\n\n'"SonarQube: $sonar_result"
}
