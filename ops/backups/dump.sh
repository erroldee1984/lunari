#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${PGDATABASE:?Set PGDATABASE to the source database connection string}"
: "${BACKUP_AGE_RECIPIENT:?Set BACKUP_AGE_RECIPIENT to an age public key}"
archive=${1:?Pass an encrypted output filename}

# Versioned migrations recreate the schema. Keep members' auth identities with
# the app data so that household memberships can be restored. Holidays are a cache.
pg_dump --no-password --format=custom --data-only --no-owner --no-privileges \
  --table='public.*' --table=auth.users --table=auth.identities \
  --exclude-table-data=public.holidays \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" --output "$archive"
