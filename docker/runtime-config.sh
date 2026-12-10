#!/bin/sh
# Writes the environment's sign-in configuration at container start, before nginx starts
# (installed as /docker-entrypoint.d/40-ifalink-runtime-config.sh; README, "Sign-in configuration"):
#
#   $IFALINK_RUNTIME_DIR/config.json  served as /config.json, read by the application
#   $IFALINK_RUNTIME_DIR/csp.conf     the Content-Security-Policy header, included by nginx.conf
#
# Both come from the same variables, so the policy always allows exactly the authority and the API
# the application is configured to call. A missing or malformed variable stops the container: the
# image never serves a site whose sign-in cannot work or whose policy is wider than it needs.
#
#   IFALINK_AUTH_AUTHORITY           required  https authority, e.g. https://<subdomain>.ciamlogin.com/<directory id>/
#   IFALINK_AUTH_CLIENT_ID           required  application (client) ID, a GUID
#   IFALINK_AUTH_API_SCOPE           required  the API's delegated scope
#   IFALINK_API_BASE_URL             required  the API origin (https, no path), or "same-origin"
#   IFALINK_AUTH_KNOWN_AUTHORITIES   optional  comma-separated host names (default: the authority's host)
#
# No value here is secret: a single-page application has none.
set -eu

OUT="${IFALINK_RUNTIME_DIR:-/tmp/ifalink-runtime}"

fail() {
  echo "ifalink runtime configuration: $1" >&2
  exit 1
}

matches() {
  printf '%s' "$1" | grep -Eq "$2"
}

AUTHORITY="${IFALINK_AUTH_AUTHORITY:-}"
CLIENT_ID="${IFALINK_AUTH_CLIENT_ID:-}"
API_SCOPE="${IFALINK_AUTH_API_SCOPE:-}"
API_BASE_URL="${IFALINK_API_BASE_URL:-}"
KNOWN_AUTHORITIES="${IFALINK_AUTH_KNOWN_AUTHORITIES:-}"

HOST='[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*'

# The patterns also guarantee that no value can carry a quote, backslash, space, semicolon or
# newline into the JSON or the header.
matches "$AUTHORITY" "^https://${HOST}(:[0-9]{1,5})?(/[A-Za-z0-9._~-]+)*/?\$" \
  || fail "IFALINK_AUTH_AUTHORITY is required: an https address"
matches "$CLIENT_ID" '^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$' \
  || fail "IFALINK_AUTH_CLIENT_ID is required: the application (client) ID"
matches "$API_SCOPE" '^[A-Za-z0-9][A-Za-z0-9:/._~-]*$' \
  || fail "IFALINK_AUTH_API_SCOPE is required: the API scope"
if [ "$API_BASE_URL" = "same-origin" ]; then
  API_ORIGIN=""
else
  matches "$API_BASE_URL" "^https://${HOST}(:[0-9]{1,5})?/?\$" \
    || fail "IFALINK_API_BASE_URL is required: an https origin without a path, or same-origin"
  API_ORIGIN="${API_BASE_URL%/}"
fi
if [ -n "$KNOWN_AUTHORITIES" ]; then
  matches "$KNOWN_AUTHORITIES" "^${HOST}(,${HOST})*\$" \
    || fail "IFALINK_AUTH_KNOWN_AUTHORITIES must be comma-separated host names"
fi

# https://host[:port] of the authority.
AUTHORITY_ORIGIN=$(printf '%s' "$AUTHORITY" | sed -E 's#^(https://[^/]+).*$#\1#')

CONNECT_SRC="'self' $AUTHORITY_ORIGIN"
FRAME_SRC="$AUTHORITY_ORIGIN"
KNOWN_JSON=""
if [ -n "$KNOWN_AUTHORITIES" ]; then
  OLD_IFS=$IFS
  IFS=,
  for host in $KNOWN_AUTHORITIES; do
    case " $CONNECT_SRC " in
      *" https://$host "*) ;;
      *)
        CONNECT_SRC="$CONNECT_SRC https://$host"
        FRAME_SRC="$FRAME_SRC https://$host"
        ;;
    esac
    KNOWN_JSON="$KNOWN_JSON${KNOWN_JSON:+,}\"$host\""
  done
  IFS=$OLD_IFS
fi
if [ -n "$API_ORIGIN" ] && [ "$API_ORIGIN" != "$AUTHORITY_ORIGIN" ]; then
  CONNECT_SRC="$CONNECT_SRC $API_ORIGIN"
fi

mkdir -p "$OUT"

{
  printf '{\n'
  printf '  "authority": "%s",\n' "$AUTHORITY"
  printf '  "clientId": "%s",\n' "$CLIENT_ID"
  printf '  "apiScope": "%s",\n' "$API_SCOPE"
  if [ -n "$KNOWN_JSON" ]; then
    printf '  "knownAuthorities": [%s],\n' "$KNOWN_JSON"
  fi
  printf '  "apiBaseUrl": "%s"\n' "$API_ORIGIN"
  printf '}\n'
} > "$OUT/config.json.tmp"

# connect-src: MSAL fetches the authority's metadata and token endpoint; the API is called with fetch.
# frame-src: MSAL renews tokens in a hidden frame of the authority when a refresh token no longer
# serves, so only the authority may be framed. Everything else stays as strict as before.
POLICY="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src $CONNECT_SRC; frame-src $FRAME_SRC; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
printf 'add_header Content-Security-Policy "%s" always;\n' "$POLICY" > "$OUT/csp.conf.tmp"

mv "$OUT/config.json.tmp" "$OUT/config.json"
mv "$OUT/csp.conf.tmp" "$OUT/csp.conf"
echo "ifalink runtime configuration: written to $OUT"
