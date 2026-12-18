#!/usr/bin/env bash
set -euo pipefail
umask 077

: "${SCRATCH_DB_URL:?Set SCRATCH_DB_URL to the disposable scratch database}"
: "${BACKUP_AGE_IDENTITY:?Set BACKUP_AGE_IDENTITY to the path of the private age key}"
archive=${1:?Pass the encrypted backup file}

# Reject a database with existing accounts or Lunari data before restoring.
empty=$(psql -XqAt --no-password --dbname="$SCRATCH_DB_URL" -v ON_ERROR_STOP=1 -c \
  'select not exists (select 1 from auth.users) and not exists (select 1 from auth.identities) and not exists (select 1 from public.households)')
if [[ "$empty" != t ]]; then
  echo 'Use an empty, migrated scratch database.' >&2
  exit 1
fi

workdir=$(mktemp -d)
trap 'rm -rf -- "$workdir"' EXIT
# Authenticate the complete archive before writing anything to the database.
age --decrypt --identity "$BACKUP_AGE_IDENTITY" --output "$workdir/backup.dump" "$archive"
# The hosted session pooler can ignore PGOPTIONS. Set the replication role in
# the restore transaction, and only emit COMMIT after pg_restore succeeds.
{
  printf '%s\n' 'BEGIN;' 'SET LOCAL session_replication_role = replica;'
  pg_restore --data-only --no-owner --no-privileges --exit-on-error --file=- "$workdir/backup.dump" &&
    printf '%s\n' 'COMMIT;'
} | psql -Xq --no-password --dbname="$SCRATCH_DB_URL" -v ON_ERROR_STOP=1 --file=-
