#!/usr/bin/env bash
# Roll back an Android OTA update (`eas update:rollback` lets you pick the
# `production` branch/update interactively, or pass a specific [GROUPID]).
# Refuses to run unless on a clean, up-to-date `main`.
set -euo pipefail
cd "$(dirname "$0")/.."

bash scripts/require-clean-main.sh

echo "Checklist: rolling back Android OTA updates; make sure the live database schema remains compatible with the previous update."
exec npx --yes eas-cli@28.1.1 update:rollback --platform android "$@"
