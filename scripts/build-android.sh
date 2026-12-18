#!/usr/bin/env bash
# Local Android preview build (never an Expo cloud build).
# `eas build --local` leaves out git-ignored files such as .env, so the public
# Supabase settings and the Firebase config are passed in through the environment.
set -euo pipefail
cd "$(dirname "$0")/.."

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

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "Android SDK not found at $ANDROID_HOME. Set ANDROID_HOME." >&2
  exit 1
fi

export GOOGLE_SERVICES_JSON="${GOOGLE_SERVICES_JSON:-$HOME/.config/lunari-firebase/google-services.json}"
if [[ ! -f "$GOOGLE_SERVICES_JSON" ]]; then
  echo "Warning: no Firebase config at $GOOGLE_SERVICES_JSON; this build cannot receive push reminders." >&2
  unset GOOGLE_SERVICES_JSON
fi

export EAS_LOCAL_BUILD_WORKINGDIR="$HOME/.cache/lunari-eas-build"
exec npx --yes eas-cli@28.1.1 build --platform android --profile preview --local --output build/lunari-preview.apk
