#!/bin/sh
# Overall line and branch coverage from the Vitest lcov report (ADR-0036).
# Usage: scripts/coverage-summary.sh LCOV_FILE
# Prints one line, for example
#   lines 89.4% (8674 of 9699), branches 83.2% (8125 of 9767)
# and fails when the report is missing or holds no line. POSIX sh and awk only, so it runs in the gate's
# tools image.
set -eu
[ -s "${1:-}" ] || { echo "No coverage report: ${1:-none given}." >&2; exit 1; }

awk -F: '
  /^LF:/ { lines += $2 }   /^LH:/ { covered += $2 }
  /^BRF:/ { branches += $2 } /^BRH:/ { taken += $2 }
  END {
    if (lines == 0) { print "The coverage report holds no line." > "/dev/stderr"; exit 1 }
    printf "lines %.1f%% (%d of %d), branches %.1f%% (%d of %d)\n", 100 * covered / lines, covered, lines, branches ? 100 * taken / branches : 0, taken, branches
  }
' "$1"
