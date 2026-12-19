# Lunari

A private app for one family to track menstrual periods together: a shared calendar of everyone's next estimated period, reminders, and a planner for free weekends, holidays and vacation dates.

- Design: [docs/lunari-design.md](docs/lunari-design.md)
- Clickable prototype: [docs/lunari-visual.html](docs/lunari-visual.html)
- Brand: [lunari_brand_pack/](lunari_brand_pack/)
- Work items: GitHub issues on this repository

## Stack

- **App:** Expo (React Native) with Expo Router: one codebase for the Android app and the desktop web build.
- **Backend:** Supabase (Postgres with row-level security, Google sign-in, Edge Functions, scheduled jobs).
- **Android distribution:** Expo Build (EAS) internal distribution APK (built locally and shared directly; see [Android builds](#android-builds-local)), no Play Store.

## Develop

Requirements: Node 24 or later and npm.

Copy `.env.example` to `.env` and fill in your Supabase URL and anon key (`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`) before starting the app.

```sh
npm install
cp .env.example .env
npm run web        # desktop web build at http://localhost:8081
npm run android    # Android (emulator or device)
npm run check      # typecheck + lint + tests
```

Code lives in `src/`: routes in `src/app/` (Expo Router), auth, household, period, prediction, predictor, calendar, days-off and data-rights logic in `src/auth/`, `src/household/`, `src/periods/`, `src/predictions/`, `src/predictor/`, `src/calendar/`, `src/days-off/`, `src/data-rights/`, and `src/lib/`, the navigation shell in `src/shell/`, shared UI in `src/components/`, and brand tokens in `src/theme/`. Tests live in `__tests__/`.

## Database

Migrations live in `supabase/migrations/` and are applied in order from a clean database. Running the database locally needs Docker.

```sh
npm run db:start   # local Postgres with all migrations applied
npm run db:reset   # rebuild from scratch
npm run db:lint    # schema lint
```

CI starts a clean database, applies every migration, lints the schema, and runs the database RLS tests in `supabase/tests/` on each push.

## One-time setup (needs the project owner's accounts)

These steps need logins that can't live in the repository:

1. **Supabase project.** Create a free project at supabase.com, then link and push migrations:
   ```sh
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push --remote   # without --remote, CLI v3 targets a local database
   ```
   The migrations enable the `http` and `pg_cron` extensions and schedule two jobs: a nightly predictions recompute and a yearly import of public holidays from `date.nager.at`. After the first push, import holidays once with **Settings › Days off › Refresh** (or `select private.import_holidays_all();` in the SQL editor).

   Enable the **Google** provider in Supabase Auth and add `lunari://auth/callback` and your web `/auth/callback` URL (for example `http://localhost:8081/auth/callback`) to the allowed redirect URLs.
2. **Weekly backups.** Follow [docs/data-backups.md](docs/data-backups.md) to run the encrypted backup workflow from a private repository.
3. **Expo account.** Log in once on the machine that builds (`npx eas-cli@latest login`). The project is already registered (`app.json` holds its id).
4. **Android reminders.** Follow [docs/reminder-push.md](docs/reminder-push.md) to configure Firebase and test push delivery with a local build.

## Android builds (local)

**All Android builds run on this machine permanently** (cloud builds are not used). A local build still uses the Expo-managed signing key, so its APK installs over any earlier Lunari build on family phones, and it does not use the Expo cloud build quota.

Needs the Android SDK (with NDK) and JDK 17. `scripts/build-android.sh` uses `ANDROID_HOME`, or `~/Android/Sdk` when it is unset.

```sh
npm run build:android     # release APK -> build/lunari-preview.apk (eas build --local, preview profile)
npm run install:android   # install it on the phone connected over USB or wireless debugging
npm run android:dev       # debug build + live reload on an emulator or device (expo run:android)
```

- A local build leaves out git-ignored files, so `scripts/load-android-env.sh` (shared with `scripts/ota-update.sh`) loads `.env` (the Supabase URL and anon key) into the build itself and exports `GOOGLE_SERVICES_JSON` (default `~/.config/lunari-firebase/google-services.json`). If `.env` is incomplete the build stops. Without the Firebase file the build warns that push reminders and fingerprint matching require it.
- The build works in `~/.cache/lunari-eas-build` (about 5 GB while it runs), not EAS's default `/tmp`, which is a small RAM disk on WSL and fills up.
- Share `build/lunari-preview.apk` with family phones directly (USB, or a file link you control); local builds don't produce an Expo install link.
- `android:dev` signs with a debug key, so it can't install over the family build on the same phone. Use an emulator for it, or uninstall Lunari first.
- Never run `eas build` without `--local`.

## OTA updates (Android)

JavaScript and asset updates go to installed APKs on the `production` channel through EAS Update (design: [docs/ota-updates-design.md](docs/ota-updates-design.md)).

```sh
npm run update -- "short description"   # publish an Android-only OTA update to production
npm run update:rollback                 # roll back an Android OTA update (interactive or pass [GROUPID])
```

- Both scripts require a clean working tree on `main`, level with `origin/main`.
- `npm run update` loads `.env` and `GOOGLE_SERVICES_JSON` via `scripts/load-android-env.sh` and stops if `GOOGLE_SERVICES_JSON` is missing so the runtime fingerprint matches local APK builds.
- `npm run update:rollback` passes `--platform android` only; select the `production` branch interactively or pass a specific `[GROUPID]`.
- Apply any required Supabase migration (`npx supabase db push --remote`) **before** publishing the OTA update, and keep migrations backward compatible with phones still running older code.
