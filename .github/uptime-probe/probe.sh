#!/usr/bin/env bash
# Independent uptime probe (audiokit decision 0104). Runs outside Railway and Sentry.
#
# Calls the public readiness URLs of the API and billing. A failed URL is tried three times, so one
# dropped request is not a failure. Any URL still failing makes the run fail. When the previous
# scheduled run failed too (PROBE_PREVIOUS=failure), that is two in a row: open one issue for Nate,
# unless one is already open. It reads no secrets and changes nothing but that issue.
#
# Environment (all optional):
#   PROBE_API_URL, PROBE_BILLING_URL   the URLs to call
#   PROBE_PREVIOUS                     conclusion of the previous scheduled run (failure, success, none)
#   PROBE_RETRY_SLEEP                  seconds between tries (default 10)
#   PROBE_GH                           the gh command (default gh); tests replace it
#   PROBE_RUN_URL                      link to this run, for the issue body
set -u

api_url="${PROBE_API_URL:-https://api.audiokit.ai/v1/ready}"
billing_url="${PROBE_BILLING_URL:-https://billing.audiokit.ai/ready}"
previous="${PROBE_PREVIOUS:-none}"
retry_sleep="${PROBE_RETRY_SLEEP:-10}"
gh_cmd="${PROBE_GH:-gh}"
issue_label="uptime-probe"

failures=()

check() {
  local name="$1" url="$2" code="000" try
  for try in 1 2 3; do
    code="$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$url" 2>/dev/null || true)"
    code="${code:-000}"
    if [ "$code" = "200" ]; then
      echo "ok: $name answered 200"
      return 0
    fi
    echo "try $try: $name answered $code"
    [ "$try" -lt 3 ] && sleep "$retry_sleep"
  done
  failures+=("$name: HTTP $code")
  return 1
}

check "API ($api_url)" "$api_url"
check "billing ($billing_url)" "$billing_url"

if [ "${#failures[@]}" -eq 0 ]; then
  echo "all checks passed"
  exit 0
fi

echo "FAILED: ${failures[*]}"
if [ "$previous" != "failure" ]; then
  echo "first failure in a row: no issue yet"
  exit 1
fi

echo "second failure in a row"
open="$("$gh_cmd" issue list --state open --label "$issue_label" --json number --jq 'length' 2>/dev/null || echo "")"
if [ -z "$open" ]; then
  echo "could not list issues; not opening one blind"
  exit 1
fi
if [ "$open" != "0" ]; then
  echo "an uptime issue is already open; not opening another"
  exit 1
fi

"$gh_cmd" label create "$issue_label" --color B60205 --description "Opened by the uptime probe" >/dev/null 2>&1 || true
"$gh_cmd" label create "to:nate" --color 5319E7 >/dev/null 2>&1 || true
"$gh_cmd" label create "blocking" --color D93F0B >/dev/null 2>&1 || true

body="The independent uptime probe got no healthy answer on two scheduled runs in a row.

$(printf -- '- %s\n' "${failures[@]}")

Run: ${PROBE_RUN_URL:-unknown}

The probe checks every 30 minutes and opens no second issue while this one is open. Close it once the services answer again."
"$gh_cmd" issue create \
  --title "[uptime probe] AudioKit API or billing is not answering" \
  --body "$body" \
  --label "$issue_label" --label "to:nate" --label "blocking" \
  --assignee natehouk
exit 1
