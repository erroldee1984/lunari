#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${BACKUP_DB_URL:?Set BACKUP_DB_URL to the source database connection string}"
: "${BACKUP_AGE_RECIPIENT:?Set BACKUP_AGE_RECIPIENT to an age public key}"
archive=${1:?Pass an encrypted output filename}

# Versioned migrations recreate the schema. Keep members' auth identities with
# the app data so that household memberships can be restored. Holidays are a cache.
pg_dump --no-password --dbname="$BACKUP_DB_URL" --format=custom --data-only --no-owner --no-privileges --strict-names \
  --table='public.*' --table=auth.users --table=auth.identities \
  --exclude-table-data=public.holidays \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$archive"
