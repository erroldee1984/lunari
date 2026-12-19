#!/usr/bin/env bash
# Publish an Android-only OTA update to the `production` EAS Update channel.
# Refuses to run unless on a clean, up-to-date `main`.
set -euo pipefail
cd "$(dirname "$0")/.."

message="${1:-}"
if [[ -z "${message// /}" ]]; then
  echo 'Usage: npm run update -- "short description of the update"' >&2
  exit 1
fi
shift

bash scripts/require-clean-main.sh

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
if [[ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" || -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
  echo 'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env first; without them the app cannot connect.' >&2
  exit 1
fi

echo "Checklist: if this update needs a Supabase migration, apply it first (npx supabase db push --remote) and keep it backward compatible with phones still on older code."
exec npx --yes eas-cli@28.1.1 update --channel production --platform android --message "$message" "$@"
