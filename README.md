# Lunari

A private app for one family to track menstrual periods together: a shared calendar of everyone's next estimated period, reminders, and a planner for free weekends, holidays and vacation dates.

- Design: [docs/lunari-design.md](docs/lunari-design.md)
- Clickable prototype: [docs/lunari-visual.html](docs/lunari-visual.html)
- Brand: [lunari_brand_pack/](lunari_brand_pack/)
- Work items: GitHub issues on this repository

## Stack

- **App:** Expo (React Native) with Expo Router: one codebase for the Android app and the desktop web build.
- **Backend:** Supabase (Postgres with row-level security, Google sign-in, Edge Functions, scheduled jobs).
- **Android distribution:** locally built APK releases shared via GitHub Releases ([latest APK](https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk)), with over-the-air (OTA) JavaScript updates through EAS Update. No Play Store.
- **Web hosting:** Cloudflare Workers Static Assets (`wrangler.jsonc`) at https://lunari.erroldee.com/.

## For the family: installing and updating Lunari on Android

1. **First install (or when a new APK is needed):** open the stable download link on your Android phone:
   - https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk
2. Tap the downloaded `lunari.apk` file to install it. If Android asks, allow your browser to install apps from this source. Installing a newer `lunari.apk` updates Lunari in place without losing your sign-in.
3. **Day-to-day updates:** normal updates arrive automatically in the background when you open Lunari, and take effect the next time you open the app from closed. You can also check the bottom of **Settings**: when an update has finished downloading, tap **Update ready · Restart** to apply it right away. When a newer APK release is available (checked at most once a day on Android), the bottom of **Settings** shows **New version X.Y.Z available · Download** (below **Update ready · Restart** if both are shown), opening the same link above.

In **Settings**, tap the household name to rename it, or **Edit name** on your own member row to change your name. Anyone in the household can rename the household; each person can change only their own name. Names are trimmed and must contain 1–80 characters.

Everyone in a household is a **Member** (full access) or a **Planner** (view-only). Whoever creates the household is a Member; people joining choose **I track my cycle** (Member) or **I’m just planning** (Planner). **Settings › Members & colours** shows each person's role; any Member can tap it to switch anyone's role, including their own, and a household always keeps at least one Member. A Planner can view everyone's tracked data, use the Planner, manage custom days off, rename themselves and the household, set their reminder time and follow Members (their reminders have no **Started today** or **Not yet** buttons), and leave, but the app hides logging and editing and the database refuses them. A Planner isn't tracked: their own periods, day logs and estimates are hidden from everyone, don't block Free days or vacation windows, trigger no reminders, and can't be followed. Nothing is deleted, so switching them back to Member restores it all, and **Export my data**, **Delete my data** and leaving still cover the hidden data. Only another Member can make a Planner a Member again. The only Member can't leave while Planners remain.

To delete a period, open it for editing from Home or History and tap **Delete** at the top of the form. This also deletes its day logs. To clear only a date's flow and dated symptoms, open the date on the Home calendar and tap **Clear this day**; the period, its note, other dates, and period-wide symptoms remain. The same day panel lets you log or edit dated symptoms. Existing period-wide symptoms remain editable on the period form. Either deletion requires confirmation and cannot be undone; Cancel leaves the data unchanged. Members can use these actions for anyone in the household; Planners can't.

To leave the household, open **Settings › Account** and tap **Leave household** next to **Sign out**. If you are the only Member while Planners remain, Lunari explains that you must make someone else a Member first instead of confirming. Otherwise, an inline confirmation explains that your periods, day logs, predictions, and reminder settings will be deleted and cannot be undone, offers **Export my data** first, and warns if you are the last person that the household, its invite code, and its custom days off will also be deleted. **Cancel** leaves everything unchanged. Confirming keeps you signed in with no household and returns you to onboarding to create or join one again; other members' periods and custom days off stay.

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

Code lives in `src/`: routes in `src/app/` (Expo Router), domain logic in `src/auth/`, `src/household/`, `src/periods/`, `src/predictions/`, `src/predictor/`, `src/calendar/`, `src/days-off/`, `src/planner/`, `src/reminders/`, `src/data-rights/`, `src/updates/`, and `src/lib/`, the navigation shell in `src/shell/`, shared UI in `src/components/`, and brand tokens in `src/theme/`. Tests live in `__tests__/`.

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

   Enable the **Google** provider in Supabase Auth and add `lunari://auth/callback` and your web `/auth/callback` URL (for example `http://localhost:8081/auth/callback` and `https://lunari.erroldee.com/auth/callback`) to the allowed redirect URLs.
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

- A local build leaves out git-ignored files, so `scripts/load-android-env.sh` (shared with `scripts/ota-update.sh` and `scripts/release-android.sh`) loads `.env` (the Supabase URL and anon key) into the build itself and exports `GOOGLE_SERVICES_JSON` (default `~/.config/lunari-firebase/google-services.json`). If `.env` is incomplete the build stops. Without the Firebase file the build warns that push reminders and fingerprint matching require it.
- The build works in `~/.cache/lunari-eas-build` (about 5 GB while it runs), not EAS's default `/tmp`, which is a small RAM disk on WSL and fills up.
- Share new APKs through GitHub Releases using `npm run release:android` (see below); local builds don't produce an Expo install link, and APKs are never committed to git.
- `android:dev` signs with a debug key, so it can't install over the family build on the same phone. Use an emulator for it, or uninstall Lunari first.
- Never run `eas build` without `--local`.

## Releases, OTA updates, and web deploys (owner)

All release, OTA, and web deploy scripts require a clean working tree on `main`, level with `origin/main`. OTA design: [docs/ota-updates-design.md](docs/ota-updates-design.md).

```sh
npm run update -- "short description"             # publish an Android-only OTA update to production
npm run update:rollback                           # roll back an Android OTA update (interactive or pass [GROUPID])
npm run release:android -- <patch|minor|major|X.Y.Z>  # bump version, build APK locally, tag v<version>, upload lunari.apk
npm run deploy:web                                # export web build and deploy to https://lunari.erroldee.com/
```

- **Web deploys (`npm run deploy:web`):** requires `.env` (`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`) and a logged-in Wrangler session (`npx wrangler@4.176.0 login`). Cleans and exports `dist/` via `expo export --platform web` and deploys it to Cloudflare Workers Static Assets with pinned `wrangler@4.176.0` using `wrangler.jsonc` (SPA fallback).
- **OTA updates (`npm run update`):** use for JavaScript and asset changes. Loads `.env` and `GOOGLE_SERVICES_JSON` via `scripts/load-android-env.sh` and stops if `GOOGLE_SERVICES_JSON` is missing so the runtime fingerprint matches local APK builds. Passes `--environment production` for Expo SDK 58.
- **Rolling back (`npm run update:rollback`):** passes `--platform android` only; pick the `production` branch interactively or pass a specific `[GROUPID]`.
- **APK releases (`npm run release:android`):** use only when native code, native dependencies, or `app.json` native config changes (or for the first v1.1.0 release with `expo-updates`). Loads `.env` and `GOOGLE_SERVICES_JSON` via `scripts/load-android-env.sh` and stops if `GOOGLE_SERVICES_JSON` is missing so push reminders work and the runtime fingerprint matches OTA updates. Bumps `version` in `app.json` and `package.json`, runs `scripts/build-android.sh`, commits `Release v<version>`, tags `v<version>`, pushes `main` and the tag, and creates a GitHub Release with the APK uploaded as `lunari.apk` (so https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk always serves the latest APK). Leaves the APK out of git and publishes no OTA update (the new code is already in the APK).
- **Version codes & fingerprints:** `eas.json` uses `appVersionSource: "remote"`, which manages Android `versionCode` remotely on EAS (separate from `app.json`'s `expo.version` / `versionName`), so bumping `version` does not conflict with EAS. Editing `expo.version` does not change the runtime fingerprint (`ExpoConfigVersions` is skipped in `fingerprint.config.js`).
- **Migrations first, always backward compatible:** apply any required Supabase migration (`npx supabase db push --remote`) **before** publishing the OTA update or APK release that needs it. Migrations may only add things (tables, columns, functions, new versions); never remove, rename, or change the signature of anything still called by phones on older code.
