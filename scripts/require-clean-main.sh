#!/usr/bin/env bash
# Shared guard for OTA update, rollback, APK release, and web deploy scripts.
# Refuses to continue unless the current repo is on `main`, has a clean
# working tree, and is level with `origin/main`.
set -euo pipefail

branch="$(git symbolic-ref --quiet --short HEAD 2>/dev/null || true)"
if [[ "$branch" != "main" ]]; then
  echo "Refusing to run: must be on branch 'main' (currently on '${branch:-detached HEAD}')." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Refusing to run: working tree has uncommitted or untracked changes." >&2
  exit 1
fi

if ! git fetch --quiet origin main; then
  echo "Refusing to run: could not fetch origin/main." >&2
  exit 1
fi

local_head="$(git rev-parse HEAD)"
remote_head="$(git rev-parse origin/main)"
if [[ "$local_head" != "$remote_head" ]]; then
  ahead="$(git rev-list --count origin/main..HEAD)"
  behind="$(git rev-list --count HEAD..origin/main)"
  echo "Refusing to run: local main is not level with origin/main (ahead ${ahead}, behind ${behind})." >&2
  exit 1
fi
