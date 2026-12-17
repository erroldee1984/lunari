# Lunari backups and scratch restore

The weekly backup contains Lunari's app data and the Supabase Auth users and identities needed to recover household memberships. The archive omits the imported holiday cache and Supabase-managed settings, sessions, and storage objects. Migrations recreate the schema. Set up Auth configuration and deployments separately if recovering into a new Supabase project.

## Turn on the weekly workflow

1. Apply the day-log and data-rights migrations to the intended Supabase project. Create or select an owner-controlled **private GitHub repository**. Copy [weekly-backup.yml](../ops/backups/weekly-backup.yml) to `.github/workflows/weekly-backup.yml` there and copy [dump.sh](../ops/backups/dump.sh) to `ops/backups/dump.sh` on its default branch. The workflow checks GitHub visibility before it can access backup credentials.
2. Create a private Amazon S3 bucket with all four **Block Public Access** settings enabled. Set a lifecycle rule that expires archives under `lunari/` after 35 days and aborts incomplete multipart uploads. If bucket versioning is enabled, expire noncurrent versions as well. Give the workflow credential `s3:GetBucketPublicAccessBlock` on the bucket and `s3:PutObject` and `s3:AbortMultipartUpload` under `lunari/`. Keep download permissions with the account used for restore.
3. Run `age-keygen -o lunari-backup.agekey` on a trusted machine. Store the private key somewhere you can recover independently of GitHub and the S3 bucket. Set the GitHub repository variable `LUNARI_BACKUP_AGE_RECIPIENT` to the public key printed by `age-keygen -y lunari-backup.agekey`. Set `LUNARI_BACKUP_BUCKET` and `LUNARI_BACKUP_AWS_REGION` to the private bucket and region.
4. Set GitHub secrets `LUNARI_BACKUP_AWS_ACCESS_KEY_ID` and `LUNARI_BACKUP_AWS_SECRET_ACCESS_KEY` to the restricted upload credential. Put the Supabase database owner's direct or session-pooler connection string in `LUNARI_BACKUP_DATABASE_URL`. Use TLS with hostname verification and percent-encode any special characters in the password. The workflow defaults to system CA verification. Use a PostgreSQL client at least as new as the server. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [PostgreSQL pg_dump compatibility](https://www.postgresql.org/docs/current/app-pgdump.html)
5. Dispatch **Lunari weekly backup** once. Check that the private bucket contains the `.dump.age` object and that Settings shows **Last backup** with the new date. The schedule is Sunday at 03:17 Manila time. A failed upload records a failure when the database is reachable. If the database cannot be reached, check Actions for the error. Settings flags a successful backup older than eight days as overdue.

The runner streams `pg_dump` through age and uploads only the encrypted file. It uses no GitHub Actions artifacts. Deleting data in Settings removes it from the live app and future backups. Older archives continue to contain it until they expire. Before returning any restored data to normal use, reconcile deletions made since the snapshot with the owner.

## Restore into an empty scratch database

1. Prepare a disposable Supabase stack or isolated scratch PostgreSQL database with Supabase Auth tables and the Lunari migrations for the snapshot. Use an empty database and a role with permission to set `session_replication_role`. Use the same or a newer PostgreSQL client than the one that created the archive.
2. Download a `.dump.age` object using the owner's read credential. Keep the encrypted archive, the age private key and the temporary restore directory on private storage. `restore-scratch.sh` decrypts and authenticates the complete archive before restoring in one transaction. Use a `TMPDIR` on encrypted storage for the temporary plaintext file.

   ```sh
   export SCRATCH_DB_URL='postgresql://…'
   export BACKUP_AGE_IDENTITY='/secure/path/lunari-backup.agekey'
   export TMPDIR='/secure/path/restore-temp'
   bash ops/backups/restore-scratch.sh /secure/path/lunari-backup.dump.age
   ```

3. Compare household and member counts and expected periods, flow, symptoms, notes and predictions against the snapshot. Confirm Auth identities are linked, then use the scratch app to check sign-in and household isolation before considering any further recovery. Imported holidays can be refreshed from Settings.

### Restore drill

On 2026-12-18, `dump.sh` and `restore-scratch.sh` completed a round trip from a local PostgreSQL 17.12 source to a separate empty scratch database, using connection URIs and PostgreSQL 18.7 client tools. The synthetic fixture recovered one household member and identity, a period with flow, a symptom and a note, and all four predictions. A wrong key left the target empty, and a repeat restore refused the populated target. Both workflow status writes were verified with a connection URI. The local drill used stand-ins for Supabase Auth tables, HTTP and cron, and used a local encrypted file for the S3 object. The first restore of a real S3 archive against a scratch Supabase project remains part of activation.
