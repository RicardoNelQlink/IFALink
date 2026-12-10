#!/bin/sh
# Tests docker/runtime-config.sh, the container-start step that writes /config.json and the
# Content-Security-Policy: renders sample (fake) values and asserts the exact header and file, and
# checks that missing or malformed values stop the container. Where nginx is installed (the nginx
# image), also checks that nginx accepts nginx.conf with the rendered header.
# Usage: sh scripts/test-runtime-config.sh   (from the repository root)
set -eu

SCRIPT="docker/runtime-config.sh"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
FAILURES=0

check() {
  # check NAME EXPECTED ACTUAL
  if [ "$2" = "$3" ]; then
    echo "ok   $1"
  else
    echo "FAIL $1"
    echo "  expected: $2"
    echo "  actual:   $3"
    FAILURES=$((FAILURES + 1))
  fi
}

render() {
  # render DIR [VAR=value ...]: runs the script with only the given variables.
  dir="$1"
  shift
  env -i PATH="$PATH" IFALINK_RUNTIME_DIR="$dir" "$@" sh "$SCRIPT" > "$dir.log" 2>&1
}

AUTHORITY='https://example-tenant.ciamlogin.com/00000000-0000-4000-8000-0000000000aa/'
CLIENT_ID='00000000-0000-4000-8000-0000000000c1'
SCOPE='api://00000000-0000-4000-8000-0000000000c2/access'
API='https://api.ifalink-dev.example.test'

# 1. Separate API origin.
render "$WORK/full" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" \
  IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API/" || cat "$WORK/full.log"
check "renders with every required value" "yes" "$([ -f "$WORK/full/csp.conf" ] && echo yes || echo no)"
check "content security policy" \
  "add_header Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://example-tenant.ciamlogin.com https://api.ifalink-dev.example.test; frame-src https://example-tenant.ciamlogin.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'\" always;" \
  "$(cat "$WORK/full/csp.conf")"
check "config.json" \
  "{ \"authority\": \"$AUTHORITY\", \"clientId\": \"$CLIENT_ID\", \"apiScope\": \"$SCOPE\", \"apiBaseUrl\": \"$API\" }" \
  "$(tr -s ' \n' ' ' < "$WORK/full/config.json" | sed 's/ $//')"
if command -v node > /dev/null; then
  if node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$WORK/full/config.json"; then
    check "config.json is valid JSON" "valid" "valid"
  else
    check "config.json is valid JSON" "valid" "invalid"
  fi
fi
case "$(cat "$WORK/full/csp.conf")" in
  *unsafe-inline* | *unsafe-eval* | *"*"*) check "no unsafe source or wildcard" "none" "found" ;;
  *) check "no unsafe source or wildcard" "none" "none" ;;
esac

# 2. API on the same origin, extra known authority.
render "$WORK/same" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" \
  IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL=same-origin \
  IFALINK_AUTH_KNOWN_AUTHORITIES='example-tenant.ciamlogin.com,login.example.test' || cat "$WORK/same.log"
check "same-origin API renders" "yes" "$([ -f "$WORK/same/csp.conf" ] && echo yes || echo no)"
check "same-origin policy names only the authorities" \
  "connect-src 'self' https://example-tenant.ciamlogin.com https://login.example.test; frame-src https://example-tenant.ciamlogin.com https://login.example.test;" \
  "$(sed -E 's/.*(connect-src[^;]*; frame-src[^;]*;).*/\1/' "$WORK/same/csp.conf")"
check "same-origin config" "\"apiBaseUrl\": \"\"" "$(grep apiBaseUrl "$WORK/same/config.json" | sed 's/^ *//')"
check "known authorities in config" "\"knownAuthorities\": [\"example-tenant.ciamlogin.com\",\"login.example.test\"]," \
  "$(grep knownAuthorities "$WORK/same/config.json" | sed 's/^ *//')"

# 3. Refusals: the container must not start, and nothing is written.
refuse() {
  # refuse NAME [VAR=value ...]
  name="$1"
  shift
  dir="$WORK/refused-$(printf '%s' "$name" | tr -c 'A-Za-z0-9' '-')"
  if render "$dir" "$@"; then
    check "refuses: $name" "exit 1" "exit 0"
  elif [ -e "$dir/csp.conf" ] || [ -e "$dir/config.json" ]; then
    check "refuses: $name" "nothing written" "files written"
  else
    check "refuses: $name" "exit 1" "exit 1"
  fi
}

refuse "nothing set"
refuse "authority missing" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API"
refuse "client id missing" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API"
refuse "scope missing" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_API_BASE_URL="$API"
refuse "api missing" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE"
refuse "plain http authority" IFALINK_AUTH_AUTHORITY='http://login.example.test/' IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API"
refuse "client id not a GUID" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID='web' IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API"
refuse "api with a path" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API/v1"
refuse "header injection in api" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="https://api.example.test; script-src *"
refuse "quote in authority" IFALINK_AUTH_AUTHORITY='https://login.example.test/"x' IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API"
refuse "space in scope" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE='a b' IFALINK_API_BASE_URL="$API"
refuse "wildcard known authority" IFALINK_AUTH_AUTHORITY="$AUTHORITY" IFALINK_AUTH_CLIENT_ID="$CLIENT_ID" IFALINK_AUTH_API_SCOPE="$SCOPE" IFALINK_API_BASE_URL="$API" IFALINK_AUTH_KNOWN_AUTHORITIES='*.example.test'

# 4. nginx accepts the configuration with the rendered header (only where nginx is installed).
if command -v nginx > /dev/null; then
  mkdir -p /tmp/ifalink-runtime
  cp "$WORK/full/csp.conf" "$WORK/full/config.json" /tmp/ifalink-runtime/
  printf 'pid %s/nginx.pid;\nerror_log stderr;\nevents {}\nhttp {\n  include %s/nginx.conf;\n}\n' "$WORK" "$(pwd)" > "$WORK/nginx-main.conf"
  if nginx -t -q -c "$WORK/nginx-main.conf"; then
    check "nginx accepts the configuration" "valid" "valid"
  else
    check "nginx accepts the configuration" "valid" "invalid"
  fi
else
  echo "skip nginx -t (nginx not installed here)"
fi

if [ "$FAILURES" -ne 0 ]; then
  echo "$FAILURES runtime configuration check(s) failed." >&2
  exit 1
fi
echo "Runtime configuration checks passed."
