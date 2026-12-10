#!/usr/bin/env bash
# Fails if any tracked file, staged change or commit message in the range mentions
# AI assistance. The repository is delivered to the client.
# Usage: scripts/check-attribution.sh [base-ref]   (default base: origin/main)
set -euo pipefail

BASE="${1:-origin/main}"
PATTERN='(claude|anthropic|noreply@anthropic\.com|co-authored-by|generated with|copilot|chatgpt|openai|gpt-[0-9]|ai[- ]assist|ai[- ]generated|llm)'

# Binary files (designs, images, PDFs) are skipped: compressed bytes produce false matches.
# Package lock files are skipped for the same reason: their base64 content hashes are random
# text that can contain the short patterns by chance. They hold no prose.
# Paths that are allowed to contain the words, because they configure the tooling itself.
EXCLUDE=(':!scripts/check-attribution.sh' ':!scripts/hooks/**' ':!docs/standards/**' ':!.github/workflows/ci.yml' ':!.github/workflows/pr-text.yml' ':!.gitignore' ':!README.md' ':!KIT-README.md' ':!**/packages.lock.json' ':!**/package-lock.json')

fail=0

echo "Checking tracked files..."
if git grep -I -n -i -E "$PATTERN" -- . "${EXCLUDE[@]}" ; then
  echo "ERROR: attribution or AI references found in tracked files." >&2
  fail=1
fi

echo "Checking staged changes..."
if git diff --cached -U0 -- . "${EXCLUDE[@]}" | grep -i -E "^\+.*$PATTERN" ; then
  echo "ERROR: attribution or AI references found in staged changes." >&2
  fail=1
fi

if git rev-parse --verify "$BASE" >/dev/null 2>&1; then
  echo "Checking commit messages since $BASE..."
  if git log "$BASE"..HEAD --format='%H%n%an <%ae>%n%cn <%ce>%n%B' | grep -i -E "$PATTERN" ; then
    echo "ERROR: attribution or AI references found in commit messages or authors." >&2
    fail=1
  fi
fi

if [ "$fail" -ne 0 ]; then
  echo
  echo "Remove the references and amend the commits before pushing. See CONTRIBUTING.md." >&2
  exit 1
fi
echo "Attribution guard passed."
