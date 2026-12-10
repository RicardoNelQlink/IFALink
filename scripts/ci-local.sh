#!/usr/bin/env bash
# The pre-merge verification gate (ADR-0015).
#
# Verifies a committed revision, never the working tree: the commit is cloned into a
# temporary directory and every step runs in a pinned Linux container on the local
# Docker engine. Writes artifacts/ci-local/<sha12>/summary.md and one log per step.
# Exit code 0 only if every step passed.
#
# Trust: the steps file and the test suites come from the commit being verified, and the
# containers can reach the Docker engine (Testcontainers needs it), so running the gate is
# running that commit's code with your Docker rights. Run it only on commits you or a
# reviewer have read; never on an unreviewed branch from outside the team.
#
# Usage: scripts/ci-local.sh [ref] [base-branch]
#   ref          commit to verify (default HEAD)
#   base-branch  branch the pull request targets (default development)
#
# Environment (all optional):
#   CI_LOCAL_CA_BUNDLE  PEM file of extra CA certificates to trust inside the containers
#                       (for a network that inspects TLS); HTTPS_PROXY, HTTP_PROXY and
#                       NO_PROXY are passed through when set.
#   CI_LOCAL_KEEP=1     keep the temporary clone for inspection.
#   CI_LOCAL_MODE       developer (the default) or release (IFA-005). A developer verification runs what it can and
#                       names in the summary every check it could not make (the SonarQube analysis without its
#                       settings); its result is "PASSED (developer verification)" at best, never a release
#                       verification. A release verification (the release candidate before the PROD release and
#                       handover, E15) needs every check: any check it could not make leaves it INCOMPLETE (exit code
#                       3). A failed check is FAILED in both modes (exit code 1).
#   CI_LOCAL_SONAR_HOST_URL  address of the Deis SonarQube server. With CI_LOCAL_SONAR_TOKEN it turns on the last
#                       step, the SonarQube analysis with the Vitest coverage report, which fails when the
#                       project's quality gate fails (ADR-0036). Without both the step is reported as skipped.
#   CI_LOCAL_SONAR_TOKEN     your own SonarQube analysis token. Read from the environment only: it is passed to the
#                       container as an environment variable, never written to a file, a log or the artefacts.
#   CI_LOCAL_SONAR_PR   the pull request number: the analysis is then a pull request analysis of the branch
#                       being verified against base-branch. Without it, a branch analysis of that branch. The
#                       branch is the ref given to the gate, or the checked-out branch for HEAD.
#
# The unit tests run with coverage (ADR-0036): the lcov report is in artifacts/ci-local/<sha12>/coverage and the
# overall line and branch coverage in the summary.
#
# Containers (IFALink-kc6, as IFALink-Api's IFALink-4d0): every container the run starts is named
# ci-local-<sha12>-<pid>-... and labelled ifalink.ci-local.run=ci-local-<sha12>-<pid>, this run's own value. When the
# run ends, normally or on INT or TERM (a tool timeout, Ctrl-C), the containers carrying this run's label are removed
# with their anonymous volumes; containers of another run, whose label differs, are never touched. The docker client
# does not pass a signal on to its container (--sig-proxy=false): it ends, and the run removes the
# container. A step that reads a container's output through a pipe (sonarqube) handles a TERM sent to this script
# alone when that container ends; a TERM sent to the whole process group, as a tool timeout or Ctrl-C does, is
# handled at once. A run killed with KILL cannot clean up: remove its containers with
#   docker ps -aq --filter label=ifalink.ci-local.run=ci-local-<sha12>-<pid> | xargs -r docker rm -f -v
set -uo pipefail

REF="${1:-HEAD}"
BASE="${2:-development}"
REPO_ROOT="$(git rev-parse --show-toplevel)"
SHA="$(git -C "$REPO_ROOT" rev-parse --verify "$REF^{commit}")" || { echo "Unknown ref: $REF" >&2; exit 2; }
SHORT="${SHA:0:12}"
OUT="$REPO_ROOT/artifacts/ci-local/$SHORT"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/ci-local-$SHORT-XXXXXX")"
mkdir -p "$OUT"

# This run's containers: their name prefix and label value (IFALink-kc6).
RUN_ID="ci-local-$SHORT-$$"
RUN_LABEL="ifalink.ci-local.run=$RUN_ID"
CONTAINER_SEQ=0

# remove_run_containers: removes every container carrying this run's label, with its anonymous volumes. Repeated
# briefly, so that a container whose creation was already under way when the run was stopped is removed as well.
remove_run_containers() {
  local ids=() attempt
  for attempt in 1 2 3; do
    mapfile -t ids < <(docker ps -aq --filter "label=$RUN_LABEL" 2>/dev/null)
    if [ "${#ids[@]}" -eq 0 ]; then
      [ "$attempt" -gt 1 ] && break
    else
      docker rm -f -v "${ids[@]}" >/dev/null 2>&1
    fi
    sleep 1
  done
}

cleanup() {
  remove_run_containers
  [ "${CI_LOCAL_KEEP:-0}" = 1 ] || rm -rf -- "$WORK"
}

# on_signal STATUS: stops this run's background jobs (the docker client of the running step), then exits; the EXIT
# trap removes the containers.
on_signal() {
  local pids=()
  trap '' INT TERM
  echo "Interrupted: removing the containers of $RUN_ID." >&2
  read -ra pids <<< "$(jobs -p | tr '\n' ' ')"
  [ "${#pids[@]}" -gt 0 ] && kill "${pids[@]}" 2>/dev/null
  exit "$1"
}
trap cleanup EXIT
trap 'on_signal 130' INT
trap 'on_signal 143' TERM

# Pinned images. Change only by pull request.
GITLEAKS_IMAGE="zricethezav/gitleaks:v8.21.2"
TOOLS_IMAGE="alpine/git:v2.47.2"

git clone -q --no-hardlinks "$REPO_ROOT" "$WORK/src" \
  || { echo "Could not clone $REPO_ROOT for the verification." >&2; exit 2; }
# The clone carries the checkout's branches and tags only. A commit named through another ref (a remote-tracking
# branch such as origin/feature/x) is fetched by its identifier. The run stops unless the clone is at the commit
# asked for: it never verifies another commit in its place.
git -C "$WORK/src" checkout -q --detach "$SHA" 2>/dev/null \
  || { git -C "$WORK/src" fetch -q "$REPO_ROOT" "$SHA" 2>/dev/null && git -C "$WORK/src" checkout -q --detach "$SHA"; } \
  || { echo "Commit $SHA could not be checked out in the temporary clone. Create a local branch at it, or fetch it, and run again." >&2; exit 2; }
[ "$(git -C "$WORK/src" rev-parse HEAD)" = "$SHA" ] \
  || { echo "The temporary clone is not at $SHA; nothing was verified." >&2; exit 2; }
# The attribution guard compares against the pull request's base branch.
git -C "$WORK/src" fetch -q "$REPO_ROOT" "+refs/remotes/origin/$BASE:refs/remotes/origin/$BASE" 2>/dev/null \
  || git -C "$WORK/src" fetch -q "$REPO_ROOT" "+refs/heads/$BASE:refs/remotes/origin/$BASE" 2>/dev/null \
  || { echo "Base branch $BASE not found locally; fetch it first." >&2; exit 2; }
SRC="$WORK/src"

DOCKER_ENV=()
for v in HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy; do
  [ -n "${!v:-}" ] && DOCKER_ENV+=(-e "$v")
done
CA_MOUNT=()
if [ -n "${CI_LOCAL_CA_BUNDLE:-}" ]; then
  CA_MOUNT=(-v "$CI_LOCAL_CA_BUNDLE:/usr/local/share/ca-certificates/ci-local-extra.crt:ro"
            -e NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/ci-local-extra.crt
            -e SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt)
fi
# Trust the extra CA inside a container before the step's own command runs.
TRUST_CA='if [ -f /usr/local/share/ca-certificates/ci-local-extra.crt ] && command -v update-ca-certificates >/dev/null; then update-ca-certificates >/dev/null 2>&1; fi'

# run_args: the arguments every container of this run is started with (IFALink-kc6): a name unique within the run
# (the shell and a counter), this run's label, a stop timeout, and no signal passed on.
run_args() {
  CONTAINER_SEQ=$((CONTAINER_SEQ + 1))
  RUN_ARGS=(--name "$RUN_ID-$BASHPID-$CONTAINER_SEQ" --label "$RUN_LABEL" --stop-timeout 10 --sig-proxy=false)
}

# docker_run ARGS...: docker run with this run's arguments, waited for in the background so that INT and TERM are
# handled at once rather than when the container ends.
docker_run() {
  local pid
  run_args
  docker run "${RUN_ARGS[@]}" "$@" &
  pid=$!
  wait "$pid"
}

# run_in IMAGE COMMAND [extra docker args...]: runs COMMAND with bash (or sh) in IMAGE, source at /src.
run_in() {
  local image="$1" cmd="$2"; shift 2
  docker_run --rm --network host "${DOCKER_ENV[@]}" "${CA_MOUNT[@]}" \
    -v "$SRC:/src" -w /src "$@" "$image" sh -c "$TRUST_CA; $cmd"
}

MODE="${CI_LOCAL_MODE:-developer}"
case "$MODE" in developer|release) ;; *) echo "CI_LOCAL_MODE must be developer or release, got '$MODE'" >&2; exit 2;; esac

RESULTS=()
FAILED=0
# Checks a step could not make, each named in the summary.
SKIPPED=()
# step NAME FUNCTION: runs FUNCTION, logs to $OUT/<name>.log, records the result.
step() {
  local name="$1" fn="$2" start end status
  start=$(date +%s)
  printf '%-40s ' "$name"
  if "$fn" > "$OUT/$name.log" 2>&1; then status=passed; else status=FAILED; FAILED=1; fi
  end=$(date +%s)
  printf '%s (%ss)\n' "$status" "$((end - start))"
  RESULTS+=("| $name | $status | $((end - start))s |")
}

# ---- Steps common to every repository ------------------------------------------

attribution_guard() { run_in "$TOOLS_IMAGE" "apk add --no-cache bash >/dev/null && git config --global --add safe.directory /src && bash scripts/check-attribution.sh origin/$BASE" --entrypoint ""; }
secret_scan()       { docker_run --rm -v "$SRC:/src" "$GITLEAKS_IMAGE" detect --source /src --redact --verbose --exit-code 1; }

# ---- Repository steps --------------------------------------------------------------

# shellcheck source=scripts/ci-local.steps.sh
. "$SRC/scripts/ci-local.steps.sh"

echo "Verifying $SHA against origin/$BASE ($MODE verification)"
step attribution-guard attribution_guard
step secret-scan secret_scan
run_repository_steps

# The result (IFA-005): a failed check fails both modes; a check not made leaves a release verification INCOMPLETE and is
# named in a developer one, whose PASSED is never a release verification.
if [ "$FAILED" != 0 ]; then
  RESULT=FAILED; EXIT=1
elif [ "$MODE" = release ] && [ "${#SKIPPED[@]}" -gt 0 ]; then
  RESULT="INCOMPLETE (release verification: a required check was not made)"; EXIT=3
elif [ "$MODE" = release ]; then
  RESULT="PASSED (release verification)"; EXIT=0
elif [ "${#SKIPPED[@]}" -gt 0 ]; then
  RESULT="PASSED (developer verification; ${#SKIPPED[@]} check(s) not made, listed below; not a release verification)"; EXIT=0
else
  RESULT="PASSED (developer verification; not a release verification)"; EXIT=0
fi

{
  echo "## Local gate summary"
  echo
  echo "- Commit: \`$SHA\`"
  echo "- Base: \`origin/$BASE\`"
  echo "- Finished: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "- Mode: $MODE verification"
  echo "- Result: $RESULT"
  if [ "${#SKIPPED[@]}" -gt 0 ]; then
    echo "- Not verified: $(IFS=';'; echo "${SKIPPED[*]}" | sed 's/;/; /g')"
  else
    echo "- Not verified: nothing"
  fi
  echo
  echo "| Step | Result | Duration |"
  echo "| --- | --- | --- |"
  printf '%s\n' "${RESULTS[@]}"
  [ -n "${EXTRA_SUMMARY:-}" ] && { echo; echo "$EXTRA_SUMMARY"; }
} > "$OUT/summary.md"

echo
cat "$OUT/summary.md"
echo
echo "Logs: $OUT"
exit $EXIT
