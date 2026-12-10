#!/bin/sh
# Checks the Trivy ignore file (ADR-0034) before a scan uses it. Fails when an entry is not
# documented or is past its review date, so an accepted finding can never outlive its review.
#
# Every finding id in the file must be preceded by its own comment block with these four fields:
#
#   # finding: CVE-2026-12345 in openssl 3.0.15 (base image mcr.microsoft.com/dotnet/aspnet:8.0.33)
#   # reason: no fixed package in the base image yet; the vulnerable code path is not used
#   # compensating-control: what limits the exposure until the fix is taken
#   # review-by: 2027-01-31
#   CVE-2026-12345
#
# The review date is an ISO date (YYYY-MM-DD, UTC). On that date the entry is still valid; from
# the day after, the check fails until the entry is reviewed (date moved, with the reason updated)
# or removed. Each entry is mirrored in the exceptions register of the Technical Specification.
#
# Usage: scripts/check-trivyignore.sh [ignore-file] [today]
#   ignore-file  default .trivyignore; a missing file is an error
#   today        default the current UTC date; for testing the check only
# POSIX sh and awk only: it runs on the GitHub runner, in the local gate's tools image and in
# the Trivy image alike.
set -eu

FILE="${1:-.trivyignore}"
TODAY="${2:-$(date -u +%Y-%m-%d)}"

if [ ! -f "$FILE" ]; then
  echo "Trivy ignore file not found: $FILE" >&2
  exit 1
fi

awk -v today="$TODAY" -v file="$FILE" '
function reset() { finding = ""; reason = ""; control = ""; review = "" }
function field(line, name) {
  sub("^#[ \t]*" name ":[ \t]*", "", line)
  sub("[ \t]+$", "", line)
  return line
}
BEGIN { reset(); errors = 0; entries = 0 }
{ sub(/\r$/, "") }
/^[ \t]*$/ { reset(); next }
/^#[ \t]*finding:/              { finding = field($0, "finding"); next }
/^#[ \t]*reason:/               { reason = field($0, "reason"); next }
/^#[ \t]*compensating-control:/ { control = field($0, "compensating-control"); next }
/^#[ \t]*review-by:/            { review = field($0, "review-by"); next }
/^#/ { next }
{
  id = $1
  entries++
  problem = ""
  if (finding == "") problem = problem " no \"# finding:\" line;"
  if (reason == "")  problem = problem " no \"# reason:\" line;"
  if (control == "") problem = problem " no \"# compensating-control:\" line;"
  if (review == "") {
    problem = problem " no \"# review-by:\" line;"
  } else if (review !~ /^[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]$/) {
    problem = problem " review-by \"" review "\" is not a YYYY-MM-DD date;"
  } else if (review < today) {
    problem = problem " review date " review " has passed (today " today ");"
  }
  if (problem != "") {
    printf "%s:%d: %s:%s\n", file, NR, id, problem
    errors++
  } else {
    printf "%s:%d: %s accepted until %s\n", file, NR, id, review
  }
  # The fields document one entry; the next id needs its own block.
  reset()
}
END {
  if (errors > 0) {
    printf "%d of %d Trivy ignore entries are undocumented or past their review date.\n", errors, entries
    printf "Review each one: fix the finding, or renew the entry with its reason, compensating control and a new review date (ADR-0034).\n"
    exit 1
  }
  printf "Trivy ignore file %s: %d entries, all documented and within their review date.\n", file, entries
}
' "$FILE"
