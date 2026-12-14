#!/usr/bin/env bash
# Shows kooki's Amplify plan usage (backend state, BCU-hours, last used) and recent keep-alive runs.
# Usage: scripts/check-usage.sh [app-name]
set -euo pipefail
APP="${1:-kooki}"

echo "== Amplify app: ${APP} =="
aws amplifygen3 app get --app "$APP"

if command -v gh >/dev/null 2>&1; then
  echo
  echo "== Keep-alive (last 3 runs) =="
  gh run list --workflow keepalive.yml --limit 3 || true
fi

echo
echo "Plan allowances (compute, transfer): https://console.aws.amazon.com/amplifygen3/plan/usage"
