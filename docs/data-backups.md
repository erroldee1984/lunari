# Lunari backups and scratch restore

The weekly backup contains Lunari's app data and the Supabase Auth users and identities needed to recover household memberships. The archive omits the imported holiday cache and Supabase-managed settings, sessions, and storage objects. Migrations recreate the schema. Set up Auth configuration and deployments separately if recovering into a new Supabase project.

## Turn on the weekly workflow

1. Apply the day-log and data-rights migrations to the intended Supabase project. Create or select an owner-controlled **private GitHub repository**. Copy [weekly-backup.yml](../ops/backups/weekly-backup.yml) to `.github/workflows/weekly-backup.yml` there and copy [dump.sh](../ops/backups/dump.sh) and the [Supabase root CA certificate](../ops/backups/supabase-ca.crt) into `ops/backups/` on its default branch. The workflow checks GitHub visibility before it can access backup credentials.
2. Run `age-keygen -o lunari-backup.agekey` on a trusted machine. Store an independent recovery copy of the private key outside GitHub. Set the GitHub repository variable `LUNARI_BACKUP_AGE_RECIPIENT` to the public key printed by `age-keygen -y lunari-backup.agekey`.
3. Put the Supabase database owner's direct or session-pooler connection string in the GitHub repository secret `LUNARI_BACKUP_DATABASE_URL`. Percent-encode special characters in the password and omit any `sslmode` or `sslrootcert` URI parameters. The workflow verifies the host using the bundled Supabase CA. Use a PostgreSQL client at least as new as the server. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supabase TLS verification](https://supabase.com/docs/guides/platform/ssl-enforcement) · [PostgreSQL pg_dump compatibility](https://www.postgresql.org/docs/current/app-pgdump.html)
4. Dispatch **Lunari weekly backup** once. Check that the Actions run has an artifact containing the `.dump.age` file and that Settings shows **Last backup** with the new date. The schedule is Sunday at 03:17 Manila time. A failed upload records a failure when the database is reachable. If the database cannot be reached, check Actions for the error. Settings flags a successful backup older than eight days as overdue.

The runner streams `pg_dump` through age and uploads only the encrypted file as a GitHub Actions artifact in the private backup repository. Artifacts expire after 35 days and count toward the account's GitHub Actions storage allowance. Keep the backup repository private. Older archives continue to contain data deleted in Settings until they expire. Before returning any restored data to normal use, reconcile deletions made since the snapshot with the owner. [GitHub artifact retention](https://docs.github.com/en/actions/tutorials/store-and-share-data) · [GitHub Actions storage allowance](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

## Restore into an empty scratch database

1. Prepare a disposable Supabase stack or isolated scratch PostgreSQL database with Supabase Auth tables and the Lunari migrations for the snapshot. Use an empty database and a role with permission to set `session_replication_role`. Use the same or a newer PostgreSQL client than the one that created the archive.
2. Download the artifact from the successful run in the private repository and extract the `.dump.age` file. Keep the encrypted archive, the age private key and the temporary restore directory on private storage. `restore-scratch.sh` decrypts and authenticates the complete archive before restoring in one transaction. Use a `TMPDIR` on encrypted storage or a private RAM filesystem for the temporary plaintext file.

   ```sh
   export SCRATCH_DB_URL='postgresql://…'
   export BACKUP_AGE_IDENTITY='/secure/path/lunari-backup.agekey'
   export TMPDIR='/secure/path/restore-temp'
   export PGSSLROOTCERT="$PWD/ops/backups/supabase-ca.crt"
   export PGSSLMODE=verify-full
   bash ops/backups/restore-scratch.sh /secure/path/lunari-backup.dump.age
   ```

3. Compare household and member counts and expected periods, flow, symptoms, notes and predictions against the snapshot. Confirm Auth identities are linked, then use the scratch app to check sign-in and household isolation before considering any further recovery. Imported holidays can be refreshed from Settings.

### Restore drill

On 2026-12-18, `dump.sh` and `restore-scratch.sh` completed a round trip from a local PostgreSQL 17.12 source to a separate empty scratch database, using connection URIs and PostgreSQL 18.7 client tools. The synthetic fixture recovered one household member and identity, a period with flow, a symptom and a note, and all four predictions. A wrong key left the target empty, and a repeat restore refused the populated target. Both workflow status writes were verified with a connection URI. The local drill used stand-ins for Supabase Auth tables, HTTP and cron and stored the encrypted archive locally.

A separate hosted Supabase scratch drill also restored a synthetic encrypted archive through the verified Session pooler. It recovered the synthetic household, Auth identity, period, flow, symptom, note and four predictions. The fixture was removed after verification, and the scratch project's Lunari cron jobs were disabled before using it for recovery drills.

On 2026-12-18 the workflow was activated in the private backup repository. Its first run, started manually, produced a 35-day encrypted artifact and recorded a successful backup in production. That artifact restored into the empty hosted scratch project through the verified Session pooler, and its row counts for households, members, Auth users and identities, periods, daily flow, symptoms and predictions matched production. No orphaned identities, members or periods were found, and the scratch project's Lunari cron jobs stayed disabled. The restored data and Auth users were then wiped, leaving the scratch project's schema and migrations ready for the next drill.
