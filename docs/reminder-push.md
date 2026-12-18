# Android reminder setup

1. In Firebase, register the Android app with package `io.github.erroldee1984.lunari`. Enable Firebase Cloud Messaging and download its Android client config as `google-services.json`. Keep the file outside the public repository, at `~/.config/lunari-firebase/google-services.json`, which the build script uses by default, or set `GOOGLE_SERVICES_JSON` to its path.
2. Configure FCM V1 for the existing Expo project using `npx --yes eas-cli@28.1.1 credentials --platform android`. Upload the FCM service account key to Expo credentials. Keep the key out of the app and repository. [Expo FCM credentials](https://docs.expo.dev/push-notifications/fcm-credentials/)
3. Apply the pending migrations in order with `npx supabase db push --remote` when authorized. The reminder migration schedules `lunari-reminder-push` every 15 minutes and uses the same private PostgreSQL HTTP extension as the holiday importer. An Edge Function deployment is unnecessary for reminders.
4. Build with `npm run build:android` and install with `npm run install:android`. The build script loads `.env` and the Firebase config itself. Use a physical Android device signed into a test household. Enable notifications and follow the Battery settings prompt in onboarding or Settings.

## Smoke test

- Log a test member's earlier period so Fixed cycle v1 estimates a start in the next three days. Set a reminder time near the next 15-minute run. Confirm the member gets a notification and the Home card shows the reminder indicator.
- Follow the member from a second account on a second installation, pick a local reminder time, and confirm it receives its own alert. If possible, give the devices different time zones and check the recipient's reminder time is used.
- Let a repeat job run on the same date and verify it does not send again. Log the tracked member's start from either account and confirm the next job sends no more reminders about that estimate.
- Verify sign-out removes only the current installation. Expo `DeviceNotRegistered` errors, whether returned in a ticket or a receipt, also remove the matching stale registration.

Database owners can inspect `cron.job` and `cron.job_run_details` for the scheduler and `private.reminder_log` for daily claims. The job checks every 15 minutes, including at 23:59 local time, so a configured time can wait up to 14 minutes for the next run. A claim is committed before the push request. Push batches are scoped to one household. Failed or ambiguous send attempts are left claimed for that local day to prevent duplicate notifications. The next day's reminder can still run, and checking receipts never repeats a send. Expo's ticket and receipt are delivery diagnostics. [Expo push delivery and receipts](https://docs.expo.dev/push-notifications/sending-notifications/)

The last registered Android device time zone becomes the member's preferred time zone. Allowing notifications is optional during onboarding. Web can change reminder preferences, while push delivery goes to registered Android devices. Reminder notifications carry *Started today* and *Not yet* buttons on Android, which need migration `20261219000000_notification_actions.sql` and a build that includes `expo-task-manager`. The code is in `src/reminders/notification-actions.ts`.
