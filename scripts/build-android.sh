#!/usr/bin/env bash
# Local Android preview build (never an Expo cloud build).
# `eas build --local` leaves out git-ignored files such as .env, so the public
# Supabase settings and the Firebase config are passed in through the environment.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck disable=SC1091
. ./scripts/load-android-env.sh

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "Android SDK not found at $ANDROID_HOME. Set ANDROID_HOME." >&2
  exit 1
fi

export EAS_LOCAL_BUILD_WORKINGDIR="$HOME/.cache/lunari-eas-build"
exec npx --yes eas-cli@28.1.1 build --platform android --profile preview --local --output build/lunari-preview.apk
