#!/usr/bin/env bash
# Build a local Android APK release, bump version, tag v<version>, and upload
# it to GitHub Releases as `lunari.apk` (stable latest link).
# Refuses to run unless on a clean, up-to-date `main`.
set -euo pipefail
cd "$(dirname "$0")/.."

target="${1:-}"
if [[ -z "${target// /}" ]]; then
  echo 'Usage: npm run release:android -- <patch|minor|major|X.Y.Z>' >&2
  exit 1
fi
shift
if [[ $# -gt 0 ]]; then
  echo "Unexpected arguments: $*" >&2
  exit 1
fi

bash scripts/require-clean-main.sh

if ! command -v gh >/dev/null 2>&1; then
  echo "Refusing to release: GitHub CLI (gh) is not installed." >&2
  exit 1
fi
if ! gh auth status >/dev/null 2>&1; then
  echo "Refusing to release: GitHub CLI (gh) is not authenticated. Run 'gh auth login'." >&2
  exit 1
fi

next_version="$(node scripts/bump-version.js --print-only "$target")"
tag="v${next_version}"

if git rev-parse -q --verify "refs/tags/${tag}" >/dev/null 2>&1; then
  echo "Refusing to release: tag ${tag} already exists locally." >&2
  exit 1
fi
remote_tag="$(git ls-remote --tags origin "refs/tags/${tag}")"
if [[ -n "$remote_tag" ]]; then
  echo "Refusing to release: tag ${tag} already exists on origin." >&2
  exit 1
fi

# shellcheck disable=SC1091
. ./scripts/load-android-env.sh
if [[ -z "${GOOGLE_SERVICES_JSON:-}" ]]; then
  echo "Refusing to release: missing Firebase config (GOOGLE_SERVICES_JSON)." >&2
  exit 1
fi

echo "Checklist: if this release needs a Supabase migration, apply it first (npx supabase db push --remote) and keep it backward compatible with phones still on older code."
echo "Preparing APK release ${tag}..."

tmp_dir=""
committed=false
cleanup() {
  if [[ -n "$tmp_dir" && -d "$tmp_dir" ]]; then
    rm -rf "$tmp_dir"
  fi
  if [[ "$committed" == false ]]; then
    git checkout HEAD -- app.json package.json 2>/dev/null || true
  fi
}
trap cleanup EXIT

node scripts/bump-version.js "$target" >/dev/null

bash scripts/build-android.sh

apk_source="build/lunari-preview.apk"
if [[ ! -f "$apk_source" ]]; then
  echo "Refusing to release: expected APK at ${apk_source} was not created." >&2
  exit 1
fi

tmp_dir="$(mktemp -d)"
cp "$apk_source" "${tmp_dir}/lunari.apk"
stable_apk_url="https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk"
release_title="Lunari ${tag}"
release_notes="Android APK release ${tag}. Download the latest APK at ${stable_apk_url}"

git add app.json package.json
git commit -m "Release ${tag}"
committed=true

git tag -a "$tag" -m "$release_title"
git push origin main "$tag"

if ! gh release create "$tag" "${tmp_dir}/lunari.apk" \
  --title "$release_title" \
  --notes "$release_notes"; then
  {
    echo "Release ${tag} was pushed to origin, but 'gh release create' failed."
    echo "Retry uploading the APK with:"
    echo "  tmp_dir=\"\$(mktemp -d)\" && cp \"${apk_source}\" \"\${tmp_dir}/lunari.apk\" && gh release create \"${tag}\" \"\${tmp_dir}/lunari.apk\" --title \"${release_title}\" --notes \"${release_notes}\" && rm -rf \"\${tmp_dir}\""
  } >&2
  exit 1
fi

echo "Released ${tag}: ${stable_apk_url}"
echo "No OTA update was published; the new code is already embedded in this APK."
