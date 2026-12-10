#!/usr/bin/env sh
# Regenerates tests/TRACEABILITY.md (API) or TRACEABILITY.md (web) from the specification and the
# test names (E15-R03). Needs python3 (standard library only) and the meta repository's docs/spec:
#   scripts/traceability.sh [--spec DIR] [--check]
# DIR defaults to $IFALINK_SPEC, else ../docs/spec (the meta repository is the parent folder in a
# developer workspace). --check fails when the committed file differs from a fresh run.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
if ! command -v python3 >/dev/null 2>&1; then
  echo "traceability: python3 is required" >&2
  exit 2
fi
PYTHONDONTWRITEBYTECODE=1 exec python3 "$here/traceability.py" "$@"
