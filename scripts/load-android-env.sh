#!/usr/bin/env bash
# Shared environment setup for local Android builds and Android OTA updates.
# Sourced (not executed) so exported variables reach eas-cli.
# Keeping GOOGLE_SERVICES_JSON identical across build and update ensures
# @expo/fingerprint computes the exact same runtimeVersion for both.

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

export GOOGLE_SERVICES_JSON="${GOOGLE_SERVICES_JSON:-$HOME/.config/lunari-firebase/google-services.json}"
if [[ ! -f "$GOOGLE_SERVICES_JSON" ]]; then
  echo "Warning: no Firebase config at $GOOGLE_SERVICES_JSON; push reminders and fingerprint matching require it." >&2
  unset GOOGLE_SERVICES_JSON
fi
