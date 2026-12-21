#!/usr/bin/env bash
# Export the Lunari web build and deploy it to Cloudflare Workers Static Assets
# (https://lunari.erroldee.com/). Refuses to run unless on a clean, up-to-date `main`.
set -euo pipefail
cd "$(dirname "$0")/.."

bash scripts/require-clean-main.sh

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
if [[ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" || -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
  echo 'Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env first; without them the web build cannot connect.' >&2
  exit 1
fi

rm -rf dist
npx expo export --platform web
WRANGLER_HIDE_BANNER=true exec npx --yes wrangler@4.176.0 deploy "$@"
