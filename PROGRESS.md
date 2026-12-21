# Project Progress

Last updated: 2026-12-21 (Asia/Manila)

## Goal

Build **Lunari**, a family menstrual-cycle tracking and planning application for Android and the web. Family members should be able to sign in, join a household, record and view periods, see a shared calendar and predictions, receive reminders, and identify good dates for activities and vacations.

The initial cycle prediction uses a configurable cycle length with a 26-day default per member. The architecture must allow a future AI-assisted predictor to use historical cycles without changing the app's calling contract.

"Done" means household members can:
- Sign in with Google and create or join a household using an invite code.
- View the shared household month calendar and member cards.
- Log and edit period start/end dates for any household member.
- See logged periods, estimated periods, buffer days, and free days.
- Receive reminders three days before an expected start and daily until a start is logged, with notification actions.
- Find free activity dates using participants, weekends, Philippine public holidays, and custom days off.
- Rank vacation windows inside a user-specified date range.
- Add daily flow, symptoms, and notes; export or delete their data; and rely on a scheduled private backup.

The visual source of truth is `lunari_brand_pack/`. The product design and decisions are in `docs/lunari-design.md`; the final clickable prototype is `docs/lunari-visual.html`.

## Current Status

The design/prototype and all 13 GitHub tickets (#1–#13) are complete. Issue #1 (the branded Expo app skeleton, Supabase baseline and CI) was implemented and merged through PRs #14 and #15. The local Android build workflow is committed as `a06dd9b` on `chore/local-android-builds`; a 94 MB preview APK was successfully built and `npm run check` passed (typecheck, lint, 22 tests).

**Current state (2026-12-18):** Issues #1–#10, #12 and #13 are merged into `main` and closed on GitHub. All nine migrations are applied to production. On 2026-12-17, production had 18 Philippine holidays each for 2026 and 2027, both existing cron jobs scheduled, and the `http` extension in `private` with no client access. #8 (Planner: free days for a Plan) merged via PR #23 (`972b89d`); it needed no migration, and its branches (local and remote) were deleted. #9 (Planner: vacation finder) merged via PR #24 (`59358b6`); it needed no migration, and its branches (local and remote) were deleted. #6 (Member colours) merged via PR #25 (`6ac28fe`); it needed no migration (the schema already enforced it; a new SQL test proves it), and its branches (local and remote) were deleted. `npm run check` passes (19 suites / 164 tests, after the PR #30 smoke-test follow-ups).

**Issue #12** merged via PR #26 (`5179563`) and is closed. CI passed on the feature branch (17 Jest suites / 149 tests). The day-log migration is applied in production.

**Issue #13** merged via PR #27 (`384fcc9`) and is closed. The migration for data rights and backup status is applied in production. The weekly job is active in the owner's private repository (see Next steps).

**Issue #10** merged via PR #28 (`290b67f`) and is closed. The reminder migration is applied in production and the `lunari-reminder-push` job is active on `14,29,44,59 * * * *`. Notification actions (#11) are unblocked.

**Production finding (2026-12-17):** `pg_cron` was not installed in production and no Edge Functions are deployed. Issue #4's nightly predictions recompute was therefore never scheduled; the #7 migration installs `pg_cron` and schedules it.

## Completed

### Product discovery and design
- Completed the `/grill-with-ui` interview with 22 decisions.
- `docs/lunari-design.md`: requirements, locked decisions, glossary, data model, risks, and deferred items.
- `docs/lunari-visual.html`: clickable prototype v4, with phone and desktop layouts.
- `lunari_brand_pack/`: source of brand colors, typography, crescent logo, app icon and brand-board reference.
- User feedback incorporated:
  - Assign a distinct color to each family member.
  - Show the desktop web layout, not just the phone view.
  - Wrap holiday names inside calendar cells so calendar dimensions do not change.
  - Keep the shared month calendar at the top of Home, with member cards below it.

### Planning and project workflow
- Repository: `https://github.com/erroldee1984/lunari` (recorded as public).
- Created GitHub issues #1–#13 with the `ready-for-agent` label and native "blocked by" dependencies. A numbering/script mistake was corrected and all 13 issue titles/bodies were checked.
- Set up Matt Pocock agent skills (`to-tickets`, `implement`, `code-review`) and `docs/agents/issue-tracker.md`, `triage-labels.md`, and `domain.md`.
- Installed `no-mistakes` v1.106.1 by Kun Chen; `no-mistakes init` added a `no-mistakes` Git remote and installed the skill for the user's Claude/agent environments. Its health check passed.
- Configured `~/.no-mistakes/config.yaml` to use Claude with Sonnet for the agent that no-mistakes launches. A backup was saved as `config.yaml.bak-20261205`.
- Added global `~/.claude/CLAUDE.md` (and Antigravity rules) preferences:
  - Never push feature branches or open PRs unless the owner explicitly asks at that time; finish work as local commits and let the owner run `/no-mistakes`.
  - Once a PR merge is confirmed, switch to `main`, pull `origin/main`, and delete the merged local feature branch.
  - When `/implement` is invoked on `main` or `master`, create and switch to a feature branch first. Warn the owner before switching if the default branch has uncommitted changes.
  - Use Sonnet (`sonnet`) for Claude and Gemini Hydrogen High Thinking (`gemini-4-hydrogen-high`) for Google Gemini when running `no-mistakes`.

### Issue #1: branded Expo project setup (merged)
- Expo SDK 58 app using React Native, React, Expo Router, Android and web.
- `src/theme/tokens.ts`, `src/theme/fonts.ts`: brand tokens, Nunito Sans/Inter font setup and web fallbacks.
- `src/shell/`: responsive shell; 900px breakpoint; phone bottom navigation and desktop sidebar.
- `src/app/`: Home, Planner, History, Settings and period-log placeholder routes.
- `src/components/`: brand logo and screen/empty-state components.
- `app.json`: Lunari name/scheme, Android package `io.github.erroldee1984.lunari`, Expo project owner/ID, web output and plugins.
- `eas.json`: internal-distribution APK preview profile and production profile.
- `supabase/config.jsonc` and `supabase/migrations/20261205000000_baseline.sql`: Supabase baseline; migration creates a locked-down `private` schema.
- `.github/workflows/ci.yml`: app typecheck/lint/tests/web export and database migration validation. A gate avoids redundant push CI when a branch already has an open PR.
- `README.md`, `CLAUDE.md`, and `docs/agents/*`: setup and development guidance.
- PR #14 merged as merge commit `45dd32f`; issue #1 closed.
- PR #15 merged after CI passed. It contains Expo project initialization details in `app.json` and fixes the README's Supabase remote-push command.
- Supabase project linked and baseline migration deployed. Project ref: `njepdqoijnpumhffqalz`.
- EAS project initialized; owner reported the app installed and opened successfully on their Android phone.

### Local Android build workflow
- Owner requested local Android builds to conserve the Expo free plan's 15 monthly cloud builds until near launch.
- On `chore/local-android-builds`, commit `a06dd9b` (`Build Android locally instead of on EAS cloud`) adds:
  - `package.json`: `android:dev`, `build:android`, `install:android`.
  - `.gitignore`: ignores `build/`, `*.apk`, and `*.aab`.
  - `README.md`: local Android build instructions and explanation of the build work directory.
  - `CLAUDE.md`: no cloud EAS builds until the owner changes the policy.
- `build/lunari-preview.apk` was generated successfully (about 94 MB), signed with the same Expo-managed key as the previously installed app, and smoke-tested by the owner.
- `npm run check` passed after these changes: typecheck, lint, 4 Jest suites / 22 tests.
- The APK is ignored by Git and should not be committed.

### Issue #2: Google sign-in, households, and invite codes (merged)
- PR #17 merged into `main` (`2bc3e26`); issue #2 closed.
- `supabase/migrations/20261212000000_households_and_members.sql` + `supabase/tests/rls_households_members.sql` (wired into CI).
- Google OAuth PKCE for Android and web, create/join household with full-sharing disclosure, invite deep-link persistence across web OAuth redirects, and responsive Settings › Members + invite code/share link.

### Issue #3: period logging and History screen (merged)
- PR #18 merged into `main` (`229055f`).
- `supabase/migrations/20261213000000_periods.sql` + `supabase/tests/rls_periods.sql`: `public.periods` table with `end_date >= start_date` check, server-side trigger enforcing `logged_by_member_id` (immutable creator) and `updated_by_member_id` (last editor), household-scoped RLS policies, and Postgres RLS isolation tests.
- `src/periods/` (`types.ts`, `dates.ts`, `api.ts`, `periods-context.tsx`): ISO date validation/formatting/sorting helpers, typed Supabase CRUD wrappers, and request-sequence-guarded `PeriodsProvider`.
- `src/app/log.tsx` + `src/app/_layout.tsx`: responsive period log form (bottom sheet on phones, centred dialog on desktop) with member picker defaulting to the signed-in member, start/end dates, "Still going" switch, validation, and edit mode.
- `src/app/(tabs)/history.tsx`: newest-first household period list showing member colour/name, date range, compact `still going / N days · logged by ...` audit line, and `Log end` / `Edit` actions.

### Visual prototype alignment (merged)
- PR #19 merged into `main` (`fdced7c`): aligned Log, History, and Settings layout and behaviour with `docs/lunari-visual.html`. Added standing rule in `CLAUDE.md` to match `docs/lunari-visual.html` on every screen.

### Issue #4: Predictor v1 and member cards (merged)
- PR #20 merged into `main` (`9e18b70`); issue #4 closed.
- `src/predictor/fixed-cycle-v1.ts` + `__tests__/predictor-v1-test.ts`: pure `predict(member, history, settings)` Fixed cycle v1 contract with hand-worked unit tests covering period-length learning, ongoing-period assumption, buffer days, and overdue rule.
- `supabase/migrations/20261213010000_predictions.sql` + `20261213020000_predictions_atomic_recompute.sql` + `supabase/tests/rls_predictions.sql`: `public.predictions` table (read-only household-scoped RLS), automatic recomputation triggers on `periods` insert/update/delete and `members` cycle-setting changes with per-member `FOR UPDATE` locking and atomic `ON CONFLICT DO UPDATE` upserts, nightly `pg_cron` schedule, and Postgres RLS/trigger tests (both migrations pushed to production Supabase).
- `supabase/functions/predictor/index.ts`: swappable Supabase Edge Function implementing the Predictor v1 seam with service-role / `PREDICTOR_WEBHOOK_SECRET` or household-scoped user JWT authorization and atomic upserts.
- `src/predictions/` (`types.ts`, `api.ts`, `status.ts`, `predictions-context.tsx`): read-only `public.predictions` context and pure card status formatter (UI never computes prediction dates).
- `src/app/(tabs)/index.tsx` + `src/app/(tabs)/settings.tsx`: Home member cards (phone column, desktop 4-column row matching `docs/lunari-visual.html`) with `Log start` / `Log end` / `Edit`, plus Settings › Cycle lengths steppers for all household members.

### Issue #5: Month calendar and day details (merged)
- PR #21 merged into `main` (`4a446d3`); issue #5 closed. The no-mistakes Test step was an owner-approved exception: Jest passed, but the calendar has not been run in a live signed-in app, so it still needs an owner smoke test on web and Android.
- `src/calendar/month.ts` + `__tests__/calendar-month-test.ts`: pure Sunday-first month grid, month navigation/titles, and per-member day status (`logged` / `predicted` / `buffer` / none) from logged periods and active, current `predictions` rows (buffers from `buffer_before_days` / `buffer_after_days`); logged wins over estimates, estimates over buffers.
- `src/calendar/month-calendar.tsx`: calendar card at the top of Home: fixed equal-width columns (`flexBasis: 0`, `minWidth: 0`), fixed cell heights (48px phone / 84px desktop), filled / hollow / dashed member-colour dots, Berry today outline, Dusty Rose hover border (web), Berry selected-day outline, month navigation, and Logged / Estimate / Buffer day legend plus member colour key.
- `src/app/day.tsx` (registered as a transparent modal in `_layout.tsx`): day detail panel (bottom sheet on phone, centred dialog on desktop) with Weekend/Weekday, each member's status in prototype wording, *Log period on this day* (replaces the panel with `/log?startDate=…`) and Close.
- `src/app/log.tsx`: accepts a validated `startDate` param to prefill the start date.
- `src/predictions/status.ts`: `isPredictionCurrent` and `formatEstimateRange` are now shared with the calendar; `diffCalendarDays` moved to `src/periods/dates.ts`.
- Home calendar UI tests are in `__tests__/home-predictions-test.tsx` (`Home month calendar and day details`).

### Issue #7: Holidays, custom days off, and free days (merged)
- PR #22 merged into `main` (`29822e0`); issue #7 closed.
- No-mistakes fixes during validation: each holiday year now imports independently (one failing year keeps the other), and the `http` extension now lives in the `private` schema. The original plan to revoke its functions from client roles did not work in a real Postgres, because the migration role does not own them; CI's database test caught this.
- `supabase/migrations/20261217000000_holidays_and_days_off.sql`:
  - Installs the `http` and `pg_cron` extensions. `http` is installed in the `private` schema, which client roles cannot use.
  - `public.holidays(country, date, name, source, imported_at)` is readable by any signed-in member and has no client writes.
  - `private.import_holidays_payload` upserts one year idempotently, removes holidays Nager.Date no longer lists for that country and year, and raises on an empty payload without changing anything.
  - `private.import_holidays` fetches `date.nager.at/api/v3/PublicHolidays/{year}/{country}`. `import_holidays_for_country` covers the current and next year (Asia/Manila calendar), importing each year in its own subtransaction and raising only if both fail. `import_holidays_all` covers every household country plus PH, isolating per-country failures.
  - `public.refresh_holidays()` RPC: callable by members, with a 10-minute cooldown.
  - `public.custom_days_off`: household-scoped RLS (select, insert, delete; no update), one day off per date per household, trimmed 1–60 character label, and `household_id` / `added_by_member_id` set by a trigger.
  - pg_cron jobs: `lunari-yearly-holidays` runs Jan 1 00:05 Manila; `lunari-nightly-predictor-v1` runs 00:00 Manila.
  - The migration attempts a best-effort initial holiday import when applied.
- `supabase/tests/rls_holidays_days_off.sql`: import idempotency, the empty-payload guard, read-only holidays, the private importer and refresh guards, the cooldown, the `http` revoke, and custom-day audit fields, uniqueness, label check and household isolation.
- `src/calendar/days-off.ts` + `__tests__/days-off-test.ts`: pure `getOffDay` (weekend, holiday or custom day, with a cell name and a panel label) and the free-day rule `isFreeDay(offDay, includedStatuses)`. Planner #8 can reuse it with included members.
- `src/days-off/`: `types.ts`, `api.ts`, `country.ts` and `days-off-context.tsx` (`DaysOffProvider` in `_layout.tsx`), plus `days-off-section.tsx` for Settings › Days off: holiday country and imported years, Refresh, the custom days list with "added by" and remove, and an add form (date + label).
- Calendar:
  - Blush free days with a Berry number.
  - Dusty Rose underline on holiday and custom-day numbers (not plain weekends).
  - Desktop cells show the holiday name, or the custom label when there is no holiday, clamped to two lines with the full name in the web `title`.
  - "Free day for everyone" legend swatch.
  - The day panel names the day off (with "Philippines public holiday") and says whether it is a free day.
- `DateField` moved from `src/app/log.tsx` to `src/components/date-field.tsx`.
- Local DB verification: no Docker or Postgres here, so the migrations and all `supabase/tests/*.sql` were run in PGlite (WASM Postgres) with auth/http/cron stubs (scratchpad harness, not committed). CI's real database job is the authoritative check.

### Issue #8: Planner free days (merged)
- PR #23 merged into `main` (`972b89d`); issue #8 closed. The no-mistakes Test step was an owner-approved exception (Jest passed against mocked data; no live app run), so the Planner still needs an owner smoke test on web and Android.
- `src/planner/free-days.ts` + `__tests__/planner-free-days-test.ts`: pure `findFreeDays` returns the next 8 free days from today for the included members, built on #7's `getOffDay` / `isFreeDay`. Each result has a short label (Weekend / holiday name / custom label) and a "next day free too" flag.
  - It looks 120 days ahead, but never past the end of any included member's stored estimates (`householdCoverageEnd` in `src/calendar/month.ts`).
- `src/app/(tabs)/planner.tsx`:
  - Plan name input with Swimming / Beach day / Hiking / Vacation quick picks; nothing is saved (saved Plans are optional in the design).
  - Member checkbox chips, everyone by default.
  - Free-day rows: month/day box, bold weekday · label, "Everyone free" or names, "next day free too".
  - Empty states for nobody selected and for no free day; "Based on estimates" hint.
  - Free days / Vacation finder switch as in the prototype; the Vacation finder tab was a placeholder until #9.
  - Desktop: 360px Plan column on the left, results on the right.
- Calendar and day panel now use the same coverage rule. Days past the household's stored estimates are never shaded free; the panel says "Too far ahead to tell: estimates cover the next 4 cycles."
- Shared helpers: `src/household/group-by-member.ts` and `src/days-off/use-days-off-index.ts` (Home uses both). `dayParts` is in `src/calendar/month.ts`.

### Issue #9: Planner vacation finder (merged)
- PR #24 merged into `main` (`59358b6`); issue #9 closed. The no-mistakes Test step was an owner-approved exception (Jest passed against mocked data; no live app run), so the Vacation finder still needs an owner smoke test on web and Android.
- `src/planner/vacation.ts` + `__tests__/planner-vacation-test.ts`: pure `rankVacationWindows` (Q12). It scores every trip-length window in From–To from today on: 1 per period day (logged or estimated) + 0.5 per buffer day, per included member. It sorts by score, then most days off, then earliest start, and keeps the top 5 with starts 2+ days apart. Windows never end past the stored estimates. Results carry per-member conflicts (logged / estimated / buffer only). `describeConflict`, `describeConflictDays` and `describeWindowScore` format them.
  - Empty-state statuses: nobody, invalid dates, range in the past, range shorter than the trip, too few days left from today, range over a year, beyond the estimates.
- `src/app/(tabs)/planner.tsx`: the Vacation finder tab has From/To `DateField`s (defaults: today + 6 weeks), a 1–21 trip-length stepper (default 4), "Best windows" cards (#rank, "Sat, Dec 19 – Tue, Dec 22", a score badge, weekend/holiday days, leave days needed, clashes with the member name in bold), and an estimates hint.
- `getMembersDayStatuses` in `src/calendar/month.ts` is shared by Free days and the Vacation finder.
- Badge colours `goodSoft`/`good`/`warnSoft`/`warn` were added to the UI shades in `src/theme/tokens.ts`, taken from the prototype's `.badge.good` / `.badge.warn`.

### Issue #6: Member colours (merged)
- PR #25 merged into `main` (`6ac28fe`); issue #6 closed. The no-mistakes Test step tested 6 of 7 scenarios live in the running app; the 7th (DB rules in `supabase/tests/member_colours.sql`) was an owner-approved exception because the pipeline has no Postgres (it passed locally in PGlite and failed when the uniqueness constraint was dropped).
- No migration: `members.color` already had the 8-key check, `unique (household_id, color)`, a household-wide update policy, and `private.pick_default_member_color` on join.
- `supabase/tests/member_colours.sql`: any member can change another's colour; a taken colour fails with `unique_violation`; a non-palette colour fails the check; no cross-household updates; uniqueness is per household; a joiner gets the first free colour. A mutation run (dropping the unique constraint) makes it fail.
- `src/household/member-color-options.ts` (`getColorOptions`, with tests): the 8 options for one member, marking the current colour and who uses each taken colour.
- `src/household/member-color-swatches.tsx`: `MemberColorSwatches` (round 26px swatches, 7px apart; the current one has a tick and a white-gap ring drawn with `boxShadow`; taken ones are faded and disabled, labelled "Gold, used by Carla") and `useMemberColorChange` (saves, "Lyn is now Teal.", errors).
- `updateMemberColor` in the auth context (`updateMemberColorRow` in `src/household/api.ts`). On failure it reloads members; the unique-constraint error reads "Someone else in your household just took that colour. Pick another one."
- Settings › Members & colours lists each member with their swatches. Home cards' rings open `/colour?memberId=` (sheet on phone, dialog on desktop, hover halo on web).
- `src/components/modal-panel.tsx`: the shared sheet/dialog shell, now used by the log, day and colour panels.
- `colors.error` (`#B4234F`) is a UI shade in `tokens.ts`, replacing the literal copied across 8 screens.

### Issue #12: Day logs (merged)

- PR #26 merged into `main` (`5179563`) and closed #12 automatically. No-mistakes Review passed, Test exercised the UI test and ran database tests on local Postgres, and GitHub CI passed. Housekeeping lint could not run without dependencies in its checkout. Typecheck and lint passed locally and in CI.
- `supabase/migrations/20261218000000_day_logs.sql`: household-scoped `period_days` and `period_symptoms`, and an atomic `save_period` RPC for dates, daily flow, symptoms and note. Date-only edits still work and remove flow outside the revised period.
- `src/app/log.tsx` and `src/periods/day-log-fields.tsx`: optional daily flow, symptom chips, note, and a household visibility hint. Ongoing periods show elapsed days and keep previously recorded dates editable. Longer ranges reveal additional flow controls in batches of 10. The form sends only changed detail fields.
- `src/app/(tabs)/history.tsx` shows dated flow entries, symptoms and the note. The Predictor Edge Function loads all three in its history input. Fixed cycle v1 still uses period dates for its calculation.
- `__tests__/periods-flow-test.tsx` and `supabase/tests/rls_day_logs.sql` cover editing, clearing, date-only saves, rollback, and household isolation. Local implementation checks also ran all six SQL suites in PGlite. The migration is applied in production. A signed-in web and Android smoke test is pending.

### Issue #13: Data rights and backups (merged)

- PR #27 merged into `main` (`384fcc9`), automatically closed #13, and passed all GitHub CI checks. The local and remote feature branches were deleted.
- Settings › Your data provides member-scoped CSV export and deletion with confirmation. Web starts a CSV download. Android saves through the device's folder picker. Backup status shows the last success and flags a failure or overdue backup.
- `supabase/migrations/20261218010000_data_rights_and_backups.sql` derives the caller from the session for export and deletion, and exposes backup timestamps to signed-in household members. The backup runner records results using the database connection.
- `ops/backups/weekly-backup.yml` is a private-repository workflow template. It encrypts the `pg_dump` stream with age, uploads the encrypted file as a private GitHub Actions artifact, and expires it after 35 days. `docs/data-backups.md` describes activation, expiry and scratch recovery. The encrypted round trip passed on local PostgreSQL 17.12 with PostgreSQL 18.7 tools and synthetic data.
- `npm run check` passed (17 suites / 150 tests). The Expo web export and all seven SQL suites passed. The workflow passed `actionlint`.
- No-mistakes verified the database behavior, encrypted restore and backup status writes on disposable PostgreSQL. Settings was exercised in Jest. Its Docs step added the README link to the backup guide.

### Issue #10: Reminder push notifications (merged)

- PR #28 merged into `main` (`290b67f`), automatically closed #10, and passed all GitHub CI checks. The local and remote feature branches were deleted.
- Settings › Reminders saves the signed-in member's 24-hour reminder time and household follows. Own reminders are implicit. Android onboarding and Settings offer notification permission and battery settings. Home shows “Reminder window active until the start is logged” on applicable household cards regardless of who the viewer follows.
- `supabase/migrations/20261218020000_reminder_push.sql` schedules a 15-minute pg_cron job using the private HTTP extension and Expo Push. Daily claims use the recipient's local date and are committed before sending. The job can catch up later that same day and leaves ambiguous sends claimed to avoid duplicates. Device registrations are private, scoped to the signed-in member and installation, and removed on Android sign-out or an Expo `DeviceNotRegistered` result.
- The server uses the current first prediction and its original estimate date. A new logged start supersedes that estimate for all recipients. Registering on Android updates the member's time zone from the device. The last registering Android device determines the preference.
- `npm run check` passed (17 suites / 153 tests). All eight SQL suites passed on scratch PostgreSQL with real HTTP and pg_cron extensions, and pg_cron successfully ran the top-level procedure. Simulated Expo requests verified separate household batches, deduplication and receipts. FCM credentials, a local Android build, and device smoke tests are pending. See `docs/reminder-push.md`.
- No-mistakes verified the full app check and the scheduler against scratch PostgreSQL with simulated Expo delivery. The housekeeping checkout lacked dependencies for its separate lint step, and lint passed in the full check and in CI.

### Android push setup and smoke test (2026-12-18)

- **Firebase:** project `lunari-1b41e` with the Android app `io.github.erroldee1984.lunari`. `google-services.json` and the FCM service-account key are stored outside the repository in `~/.config/lunari-firebase/` (mode 600). The key is uploaded to Expo as the FCM V1 credential for the app (`eas credentials`, preview profile).
- **Local build:** built with `npm run build:android` on a Galaxy A06 (Android 16) connected by wireless debugging. The script now loads the Supabase values from `.env` and sets `ANDROID_HOME` and the Firebase file itself (see How to Run / Test).
- **Push test, passed:** the device registered. A direct Expo test push arrived through FCM. The real 22:14 Manila scheduler run sent "Your period is about 2 days past the estimate. Has it started?". The 22:29 run sent nothing more: one `reminder_log` row, and the Expo receipt was processed. After a new start was logged, nothing was due for today or tomorrow. Signing out removed the device registration. Not tested: a second recipient following on another phone (only one phone was available).
- **Android smoke test, passed:** the Home calendar (free-day shading, logged dot, legend), the day panel, the colour picker sheet (Teal applied at once, then restored to Berry), Planner Free days and Vacation finder, Settings › Days off (added and removed a test day off), backup status ("Last backup Dec 18, 2026"), the CSV export to Documents via the folder picker (both periods present), day logs (flow, symptoms and note saved and shown in History), and Delete my data. The deletion removed Errol's periods, day logs and predictions, and kept the membership, colour and device.
- **Test household state afterwards:** Errol and Jendric have no periods. The test periods (20 Nov and 18 Dec) were deleted by the deletion check. The phone was later signed back in as Errol with the follow-up build installed; the reminder time is still 08:00.
- **Web smoke test deferred that day:** Google refuses sign-in inside an embedded or automated browser ("This browser or app may not be secure"). It was done on 2026-12-19 through the Claude in Chrome extension; see "Web smoke test (2026-12-19)".

### Smoke-test follow-ups (merged)

- Merged via PR #30 (`f6981c5`); its branches (local and remote) were deleted. The owner asked for these after the Android smoke test. no-mistakes: Review had no findings; Test was approved as an exception, because its live run couldn't drive the phone and the owner had checked the pickers, wording and badge by hand on the Galaxy A06.
- **Notifications allowed state:** Settings › Reminders and onboarding now read the current permission when shown and whenever the app returns to the foreground. When notifications are allowed, a green badge reads "✓ Notifications allowed on this phone" and the Allow notifications button is disabled.
- **Date picker:** on Android, `DateField` opens the native date picker (`@react-native-community/datetimepicker`) and shows the date as "Fri, Nov 20, 2026". It keeps the −1d / Today / +1d shortcuts. Web keeps the browser's date input. Other native platforms aren't shipped and keep a YYYY-MM-DD text field, which the existing Jest flows (iOS by default) use. This covers the log and edit period sheet, Settings › Days off and the Planner's vacation dates.
- **Time picker:** a new `TimeField` opens a 24-hour native time picker on Android, or an `<input type="time">` on web, for the reminder time. Save time still confirms the change. Both pickers use the brand berry (`#C65F86`) through the datetimepicker config plugin in `app.json`. The time picker's CANCEL / OK buttons stay Android's default teal; the plugin cannot style them. Both pickers were checked on the Galaxy A06.
- **Wording:** "period ~1 day" is now singular, on Home cards and in Settings. Settings says where the length comes from: "(from history)", "(default)" when no period is complete, or "(set manually)".
- **Self-contained local build:** `npm run build:android` runs `scripts/build-android.sh`. It loads `.env`, defaults `ANDROID_HOME` to `~/Android/Sdk`, and defaults `GOOGLE_SERVICES_JSON` to `~/.config/lunari-firebase/google-services.json`. If the Supabase values are missing it stops; without the Firebase file it warns.
- **Checks:** `npm run check` passed (19 suites / 164 tests). New tests: `__tests__/date-field-test.tsx` (Android pickers through a mocked `DateTimePickerAndroid`), `__tests__/usual-period-length-test.ts`, and two notification-state tests in `__tests__/auth-onboarding-test.tsx`.

### Web smoke test (2026-12-19)

- **How it ran:** `npm run web` on `main` (`4f8589d`) in WSL, opened in the owner's normal Chrome on Windows. The owner signed in with Google as **Jendric**. Claude drove the page through the Claude in Chrome extension, which avoids Google's block on automated browsers. Desktop layout at about 960 px and 1570 px wide, compared with renders of `docs/lunari-visual.html` (Desktop web).
- **Passed:**
  - Home: sidebar, month calendar (holiday names, free-day shading, today outlined) and member cards.
  - Colour picker dialog (Teal applied at once, then restored to Plum; Berry shown as used by Errol Dee).
  - Day panel as a centred desktop dialog.
  - Planner Free days: the plan and who's coming change the list.
  - Vacation finder: ranking, and typed dates update the windows.
  - History: logged Dec 17–19 for Jendric with flow Medium / Heavy / Light, Cramps and a note. It appeared in History, as dots on Home and as estimates Jan 12–14 with buffer days Jan 11 and 15. The owner confirmed it on the phone as Errol (household sharing).
  - Settings › Members & colours.
  - Settings › Reminders: web shows only time and follows, with no push. Save time is needed to confirm the time; 09:15 saved and was set back to 08:00. Follow Errol Dee switched on and off.
  - Days off: added Dec 22 (shown on the calendar) and removed it.
  - Your data: "Last backup Dec 18, 2026"; Export started a CSV download (one row per flow day, with symptoms and the note).
  - Delete my data: the owner confirmed it in their own tab. It removed Jendric's periods, day logs, symptoms and predictions. Both memberships and colours (Errol Berry, Jendric Plum), both 08:00 reminder times and Errol's device registration were unchanged. Limit: Errol had no periods, so the test did not show live that another member's periods survive. `delete_my_period_data` deletes only rows for `private.current_member_id()`.
- **Issues found** (none blocking; all fixed via PR #31 and re-checked, see below):
  1. Settings shows a dev-only red banner, "Encountered two children with the same key". `RemindersSection` and `YourDataSection` are siblings that both use `key={member.id}` (`src/app/(tabs)/settings.tsx`). Both sections still render.
  2. The Vacation finder From / To date inputs cut off the year ("12/19/20…") at about 960 px.
  3. Web date inputs have no −1d / Today / +1d shortcuts. `DateField` adds them only on Android and the text fallback. The previous checklist expected them on web, so decide which is right.
  4. On web, switches ("Still going" in the period sheet, follows in Reminders) show a teal thumb when on. The code sets `thumbColor`; react-native-web needs `activeThumbColor`.
  5. Wide windows (about 1570 px): the content stays narrow and left-aligned, leaving the right side empty, whereas the prototype fills the width. Settings leaves its left column mostly empty.
  6. The colour picker's "… is now <colour>." line pushes the swatches down, so a quick second click can land on the wrong colour.
  7. Small differences: a calendar day that was clicked keeps a berry outline like today's; the reminder time shows "08:00 AM" (browser locale) where the prototype shows 08:00; no "saved" message after Save time; the Home title reads "Home" where the prototype shows "Lunari" with an avatar.
- **Expected behaviour, not a bug:** a change made in another tab or device shows after Refresh, as with colours.
- **Test household state afterwards:** no periods, predictions, follows or days off. Both members are on 08:00 reminders. Errol's phone is still registered.

### Web smoke-test fixes (merged via PR #31)

- Branch `web-smoke-test-fixes`, from `main` (`7731404`). The owner asked to fix the web issues before #11. Merged via PR #31 (`e842d19`) on 2026-12-19; its branches (local and remote) were deleted.
  1. **Duplicate key:** Settings gives `RemindersSection` and `YourDataSection` their own keys. A test fails on React's duplicate-key warning.
  2. **Cut-off dates:** `DateField` is never narrower than 170 px, and the Planner and log-sheet date rows wrap. In the 360 px Planner column, From and To now stack.
  3. **Web shortcuts:** the owner went with the recommendation, so web date fields also have −1d / Today / +1d (hidden when disabled), like Android.
  4. **Switches:** a new `BrandSwitch` (`src/components/brand-switch.tsx`) also sets react-native-web's `activeThumbColor`, so an "on" switch is a white thumb on a berry track.
  5. **Wide windows:** desktop content fills the window beside the sidebar, up to 1600 px, and is centred beyond that. Settings now matches the prototype's columns: Household, Members & colours and Account on the left; Cycle lengths, Reminders, Days off and Your data on the right.
  6. **Colour status shift:** in Settings the "… is now <colour>." line sits below the member rows. In the colour dialog it has a reserved slot, so the centred dialog keeps its height.
  7. **Smaller differences:**
     - Closing the day panel clears the selected-day outline, as the prototype's `closeSheet()` does. This reverses an earlier review fix that kept it.
     - The web reminder time is two 24-hour dropdowns (hour, minute), so it always shows 08:00.
     - Save time shows "Saved. Reminders now come at HH:MM.".
     - Home's title is "Lunari", with the signed-in member's initial in a berry avatar.
- **Checks:** `npm run check` passed (20 suites / 169 tests), and `npx expo export --platform web` built. New tests cover the web shortcuts, the 24-hour web time field, `BrandSwitch`, the duplicate key, the saved message and the cleared selection. The Home title and selection tests were updated.

### Web re-check of PR #31 (2026-12-19)

- **How it ran:** `npm run web` on `web-smoke-test-fixes` (`472ab7a`, the same tree as `main` at `e842d19`), in the owner's normal Chrome, signed in as **Jendric**, driven through Claude in Chrome. Chrome would not resize the window, so the 960 px and 1570 px checks loaded the app in a same-origin frame of exactly that width (the app lays out by the frame's width, and the sign-in carries over). The 1920 px check used the full window.
- **Result: all seven fixes passed at 960, 1570 and 1920 px.** No console errors.
  1. No duplicate-key banner on Settings.
  2. Vacation finder dates show the full year and are not clipped: From and To stack at 960 px, sit side by side at 1570 and 1920 px.
  3. −1d / Today / +1d appear and change the date in the Vacation finder, the period sheet (Started; Ended once "Still going" is off) and Days off.
  4. "Still going" and "Follow Errol Dee" are a berry track with a white thumb when on, light pink when off.
  5. Content fills the space beside the sidebar at 960 and 1570 px; at 1920 px it is capped at 1600 px and centred. Settings has the two columns as specified at every width.
  6. The "… is now <colour>." line does not move the swatches in Settings or in the Home ring dialog.
  7. Home reads "Lunari" with a berry "J" avatar; a clicked day's outline clears on Close (today keeps its own); the reminder time is 08 : 00 dropdowns; Save time shows "Saved. Reminders now come at HH:MM.".
- **Not issues:** at 960 px "Remind me at" wraps onto two lines and the Planner's results column is narrower than the Plan card. Both read fine and predate the PR.
- **Test household state afterwards:** unchanged. Errol Berry, Jendric Plum, both reminders at 08:00; no periods, predictions, follows or days off; Errol's phone still registered.

### Issue #11: Notification actions (merged via PR #32)

- Branch `issue-11-notification-actions`, from `main` (`340e79d`). It also has the alignment fixes the owner asked for in the same request. Merged via PR #32 (`36d0fad`) on 2026-12-19; its branches (local and remote) were deleted.
- **no-mistakes:**
  - Review found nothing.
  - Test was inconclusive (nothing could be driven live). The owner approved it, to be tested on the phone after merge.
  - Document updated `docs/reminder-push.md`.
  - CI found that the security-invoker RPC could not call `private.current_member_id()`. The pipeline made it `security definer`, with an explicit `private.member_in_current_household` check first, and CI then passed.
- **Buttons:** reminder pushes now carry `categoryId: periodreminder`. The app registers that category with *Started today* and *Not yet* buttons when it sets up notifications. Neither button opens the app. The prototype shows only those two buttons, so "Started on another day" lives on the member card.
- **Started today:** Android runs a background task (`expo-task-manager`, defined in the new entry `index.ts`) that calls `log_period_start_from_reminder` with the presser's local date. The function:
  - logs an open start (the audit trigger records who pressed it; prediction triggers move the estimate, so reminders stop for everyone);
  - returns the start that was already logged when a start exists from 10 days before to 1 day after, so a second recipient or a repeat press creates no duplicate.
  The task then dismisses the reminder and posts "Period start logged" (or "Already logged"). If the call fails, the reminder stays and "Could not log the start" asks to try again.
- **Not yet:** dismisses the reminder. The next day's reminder still comes (one per recipient per day, as before).
- **In the app:** a press while Lunari is open is answered by a response listener, which also refreshes periods and predictions.
  - The listener never answers a press that Android replays when Lunari starts. The background task already handled it, and a failed one would otherwise log a start dated the launch day.
  - A failed Started today can be pressed again.
  - Each tap on a confirmation opens Home.
- **Tapping a reminder** (or the confirmation) opens Home on that member's card (`/?member=<id>`): it scrolls to the card and outlines it in Berry for 6 seconds.
- **Started on another day:** member cards in the reminder window show this link next to *Log start*. It opens the log form for that member with yesterday as the start date.
- **Alignment:** in Settings, the Reminders and Your data cards now use the same card and row pattern as the other Settings cards:
  - card padding 14 / 6 with the same shadow;
  - rows padded 10 px top and bottom, controls centred;
  - Reminders shows the time zone under "Remind me at";
  - the 24-hour dropdowns, the Android time field and Save time all share one 32 px height.
  A style review of the other screens found no other misaligned rows. This was checked in code, not in a browser.
- **Review fixes:** `/code-review` found these, and they are fixed:
  - replay, retry and repeat-tap handling in the listener;
  - a failure to set up the buttons no longer blocks device registration;
  - the card outline now ends on a timer instead of changing the route.
  The 10-day "already logged" window stays: cycles are at least 18 days, and any logged start moves the prediction on.
- **Migration:** `20261219000000_notification_actions.sql`, with tests in `supabase/tests/notification_actions.sql` (run in CI). Applied to production on 2026-12-19, together with a new local APK (`expo-task-manager` is a new native module).
- **Checks:** `npm run check` passed (22 suites / 191 tests). Web and Android bundles export from `index.ts`. New tests cover parsing, the buttons, the answers and confirmations, the in-app listener (tap, launch tap once, foreground press, replayed press, background press), the member card link and the card outline.

### Phone test of #11 and the silent-push fix (2026-12-19)

- **Setup:**
  - `20261219000000_notification_actions.sql` was applied to production (`db push --remote`). The function, its grants and the push category were checked live.
  - A local APK was built and installed on the Galaxy A06 over wireless adb.
  - A test period for Errol (Nov 26–30) put him in the reminder window.
- **Passed:**
  - **Started today with Lunari closed:** the press ran in the background task. The start was logged for Dec 19 by Errol, the reminder was dismissed and "Period start logged" appeared. The estimate moved to Jan 14, so no reminder was due any more.
  - **Tapping the confirmation:** it opened Home, scrolled to Errol's card and outlined it.
  - **Started on another day:** it opened the log form for Errol, starting Dec 18.
- **Failed:**
  - The 11:44 reminder arrived while Lunari was closed and had **no buttons**. It carried the tag `FCM-Notification`: Android shows a push with a title itself while the app is in the background or closed, so the category is never applied. The 11:29 reminder only had buttons because Lunari was running.
  - Two test pushes confirmed it. A title in `data` plus top-level `channelId` / `categoryId` was still shown by Android, with an empty title.
  - A silent push (`data` and `contentAvailable` only) woke the background task with Lunari closed (`TaskService: Finished task 'lunari-reminder-actions'`), with the Expo data in `data.dataString`.
- **Fix:** merged via PR #33 (`7a11cc8`); branch `reminder-silent-push` deleted (local and remote).
  - Migration `20261219010000_reminder_silent_push.sql` sends reminders as silent data pushes, with the text in `data.reminderTitle` and `data.reminderBody`.
  - The background task shows the reminder as a local notification with the `periodreminder` category, identified as `reminder-<reminderId>`.
  - The in-app notification handler hides the empty silent push.
  - Device setup still tolerates a category registration failure (retrying on the next sync), but now fails if registering the background task fails so reminders are not silently dropped.
  - New tests cover reading the push, showing it with the category, the handler, and task registration failure during device setup.
  - Phones need the matching build: an older build receives the push but shows nothing.
- **Verified on the Galaxy A06 (APK from this branch):** reminder with buttons while killed; *Not yet* while killed (dismissed, app stays closed, nothing logged); app open shows one notification with buttons and no blank one; *Started today* logs one period.
- **After merge (2026-12-19):** `20261219010000_reminder_silent_push.sql` was applied to production; `private.send_reminder_batch` was checked live to send `contentAvailable` pushes. A fresh APK from `main` was installed.
  - **Real cron reminder while Lunari was closed:** passed. The 13:44 run sent a silent push (Expo receipt `ok`); the background task showed "Lunari reminder" with *Started today* and *Not yet* (`reminder-<id>`, `actions=2`). *Not yet* dismissed it, Lunari stayed closed and nothing was logged.
  - **Testing note:** `adb shell am force-stop` puts the app in Android's stopped state, and FCM delivers nothing to it until it is opened again (the 13:29 push arrived only when Lunari was next launched). Close Lunari by swiping it from Recents or with `adb shell am kill` when testing closed-app delivery.
- **Production test data cleaned up:** Errol's test periods deleted (no periods or active predictions remain), his reminder time set back to 08:00, and the 2026-12-19 `reminder_log` rows cleared.
- **Owner checks (2026-12-19):** a reminder button press while Lunari was in the background but still running, and the Settings alignment from PR #32 on web, both passed.

### Issue #34: Version footer at the bottom of Settings (merged via PR #38)

- Merged via PR #38 (`ff583a3`) on 2026-12-19; issue #34 closed; branch `issue-34-version-footer` deleted (local and remote). No migration.
- **no-mistakes:** passed cleanly with no test exception (`58e5f3c` added the `Your data` presence guard to the desktop web placement test).
- Added `expo-application` (`~58.1.2`) so Android reads the installed APK's `nativeApplicationVersion` while web reads `Constants.expoConfig?.version`.
- `app.config.js` stamps `extra.builtAt` (`new Date().toISOString()`) when the APK or web bundle is built. *(Note for #35: `@expo/fingerprint`'s default `balanced` preset does not skip `extra`, so when `runtimeVersion: { policy: 'fingerprint' }` is enabled, check whether `extra.builtAt` needs `SourceSkips.ExpoConfigExtraSection` in `fingerprint.config.js` to keep fingerprints stable across `eas update` runs.)*
- `src/updates/app-version.ts` + `src/updates/version-footer.tsx`: quiet centred footer (`Lunari 1.0.0 · Updated Dec 19, 2026`) rendered at the very bottom of `src/app/(tabs)/settings.tsx` below *Your data* on both phone and desktop web, using only theme tokens (`colors.plumSoft`, `fonts.body.regular`, `spacing.xs`/`spacing.sm`), with vertical spacing ready for the second-line action link in #35/#37.
- `__tests__/version-footer-test.tsx`: covers date/line formatting, Android vs web version reading, Settings rendering on Android phone and desktop web below *Your data*, and `app.config.js` `extra.builtAt` stamping. `npm run check` passes (26 suites / 214 tests).

### Issue #35: OTA updates through EAS Update (merged via PR #39, phone-verified)

- Merged via PR #39 (`b4746c3`) on 2026-12-19; issue #35 closed; branch `issue-35-ota-updates` deleted (local and remote). No migration.
- **no-mistakes:** passed cleanly with no test exception (`8abf0d1` hardened OTA guards & footer restart, `252fb9a` fixed overlapping `act` in the double-tap test, `e9e1b10` aligned OTA docs and test lint globals).
- Installed `expo-updates` (`~58.0.24`), set `runtimeVersion: { policy: "fingerprint" }` and `updates.url` in `app.json`, and set `channel: "production"` on the `preview` profile in `eas.json`.
- Added `fingerprint.config.js` to include `ExpoConfigExtraSection` alongside the default balanced skips so `extra.builtAt` from `app.config.js` does not change the runtime fingerprint between builds and OTA updates (verified deterministic hash with `@expo/fingerprint`).
- Added `scripts/require-clean-main.sh`, `scripts/load-android-env.sh` (shared by `build-android.sh` and `ota-update.sh` so both export the same `.env` and `GOOGLE_SERVICES_JSON` for identical fingerprints), `scripts/ota-update.sh` (`npm run update -- "message"`), and `scripts/ota-rollback.sh` (`npm run update:rollback`). Both target Android only and refuse to run off a clean, up-to-date `main`; `ota-update.sh` publishes to `production` and fails closed when `GOOGLE_SERVICES_JSON` is missing, while `ota-rollback.sh` passes `--platform android` only (interactive branch selection or `[GROUPID]`).
- Updated `src/updates/version-footer.tsx`: web renders the static version/build-date footer without touching `expo-updates`; native reads `Updates.useUpdates()`, shows `currentlyRunning.createdAt` on OTA launches (falling back to `extra.builtAt` on embedded launches), and renders a berry *Update ready · Restart* button when `isUpdatePending` is true that calls `Updates.reloadAsync()` (ref-guarded against double taps, with matching `Restarting…` label and accessibility label).
- Updated `CLAUDE.md` to mark local Android builds as permanent and document the OTA scripts and the migrations-first, backward-compatible rule.
- Tests: `__tests__/version-footer-test.tsx` (embedded, OTA, pending/restart, rapid-tap/error-recovery, and web isolation states) and `__tests__/ota-scripts-test.js` (all refusal paths, missing `GOOGLE_SERVICES_JSON`, and happy paths). `npm run check` passed (27 suites / 229 tests) and `npx expo export --platform web` built.
- **Verified on Galaxy A06 (2026-12-19):**
  - Built `build/lunari-preview.apk` (93 MB) via `npm run build:android` on `main`. Confirmed in `AndroidManifest.xml` that `eas build --local` automatically baked `expo-channel-name: "production"`, `EXPO_UPDATES_CHECK_ON_LAUNCH: "ALWAYS"`, and `EXPO_UPDATES_LAUNCH_WAIT_MS: 0` (no `app.json` fallback header needed), and registered embedded update `1d03e3c5-4aaa-4f05-9f98-152f43fd47cb`.
  - Installed and launched on Galaxy A06: checked EAS Update (`NoUpdatesAvailable`) and rendered `Lunari 1.0.0 · Updated Dec 19, 2026` centred below *Your data*.
  - Published live OTA update `01a28e55-d2a4-7354-ba36-0be59caf3b9b` (group `e9be8bf6-4d4e-47f1-a815-0f03578db31e`, runtime version `5588cc3c7f58d8777c63419b3c8ab3f5db35e101`) via `npm run update -- "Verify OTA updates on Android (#35)" --environment production`.
  - Relaunched Lunari: matched runtime version, downloaded (`DownloadCompleteWithUpdate`, `isUpdatePending=true`), showed centred berry *Update ready · Restart* in Settings, and tapping *Restart* reloaded cleanly (`restartCount=1`, `isUpdatePending=false`) with the button cleared.
  - **Follow-up note for #36:** Expo SDK 58 prompts for `--environment` in `eas update` unless passed; add `--environment production` to `scripts/ota-update.sh` (or pass it by default) so `npm run update -- "message"` runs non-interactively.

### Issue #36: APK releases on GitHub (merged via PR #40, v1.1.0 published & verified)

- Merged via PR #40 (`e4aa74a`) on 2026-12-19; branch `issue-36-apk-releases` deleted (local and remote); issue #36 closed. No migration.
- **v1.1.0 release & phone check (2026-12-19, after #37 merged):**
  - Ran `npm run release:android -- 1.1.0`: built `build/lunari-preview.apk` (92.8 MB) locally, registered embedded update `736ecee6-da43-4358-9145-1818d1a986a7`, committed `Release v1.1.0` (`964e338`), tagged `v1.1.0`, pushed `main` and `v1.1.0`, and published GitHub Release `v1.1.0` with `lunari.apk`.
  - Verified `https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk` returns HTTP 200 (`97,356,801` bytes, `filename=lunari.apk`, unauthenticated) and GitHub `releases/latest` API returns `tag_name: "v1.1.0"`.
  - Installed `v1.1.0` on Galaxy A06: Settings showed `Lunari 1.1.0 · Updated Dec 19, 2026` (and no new-APK notice). Published a subsequent OTA update (`01a28ee2-7726-75d0-8c8d-09fb602ed03e`, runtime version `738f632008c4db0188a3b8400d60b1771782b710`) via `npm run update -- "Verify OTA updates on v1.1.0 (#36)"` (non-interactive). Relaunching downloaded it (`DownloadCompleteWithUpdate`, `isUpdatePending=true`), displayed *Update ready · Restart*, and tapping *Restart* applied it cleanly.
- Added `scripts/bump-version.js` (semver bump helper updating `app.json` and `package.json`, rejecting invalid/non-increasing versions) and `scripts/release-android.sh` (`npm run release:android -- <patch|minor|major|X.Y.Z>`):
  - Enforces clean, up-to-date `main` (`require-clean-main.sh`), authenticated `gh`, unused `v<version>` tag (locally and on `origin`, failing closed on `git ls-remote` errors), and `GOOGLE_SERVICES_JSON` via `scripts/load-android-env.sh`.
  - Bumps version (restoring both index and working tree via `git checkout HEAD -- app.json package.json` in `trap` if the build or commit fails), builds locally via `scripts/build-android.sh`, prepares the temp `lunari.apk` copy before committing `Release v<version>`, tags `v<version>`, pushes `main` and the tag, and uploads the APK as `lunari.apk` (printing a retry `gh release create` command if upload fails after pushing) so `https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk` always serves the latest release. Leaves APKs out of git and publishes no OTA update.
- Added `--environment production` to `scripts/ota-update.sh` (SDK 58 non-interactive fix discovered during #35 phone testing).
- Verified `eas build:version:get --platform android --profile preview` (`versionCode - 1`): `appVersionSource: "remote"` manages `versionCode` separately from `app.json`'s `expo.version` (`versionName`), so version bumps do not conflict.
- Verified with `@expo/fingerprint`: editing `expo.version` (`1.0.0` → `1.1.0`) does not change the runtime fingerprint (`ExpoConfigVersions` is skipped in `fingerprint.config.js`).
- Updated `CLAUDE.md` and `README.md` (family install/update section with stable APK link, owner releases & OTA updates section, version codes/fingerprints note, migrations-first rule, and updated `src/` list).
- Tests: `__tests__/release-android-test.js` (13 tests covering version bumping, all refusal paths including remote tag lookup failure and missing `GOOGLE_SERVICES_JSON`, rollback of index/working tree on failed build or commit, retry command on failed `gh release create`, and happy-path release) and updated `__tests__/ota-scripts-test.js`. `npm run check` passed on `6a8a5bc` (28 suites / 238 tests); `8b1a078` added 4 tests.
- **Pending after merge:** run `npm run release:android -- 1.1.0` on `main` to publish the first `v1.1.0` APK release, verify the stable latest link downloads `lunari.apk`, install `v1.1.0` on the phone, and verify it receives a subsequent OTA update.

### Issue #37: New-APK notice in the Settings footer (merged via PR #41)

- Merged via PR #41 (`594d41e`) on 2026-12-19; issue #37 closed; branch `issue-37-new-apk-notice` deleted (local and remote). No migration.
- **no-mistakes:** passed cleanly with no test exception (`129303f` switched test assertions to independent contract literals; `c91d918` documented the new-APK notice in `README.md`).
- `src/updates/apk-release-check.ts`: Android-only daily check against `https://api.github.com/repos/erroldee1984/lunari/releases/latest` (no auth), strict semver parsing/comparison stripping leading `v`, and 24-hour AsyncStorage throttle (`lunari.apk_release_check.v1`, lazily imported so non-Android and test modules don't load AsyncStorage eagerly). Stores `{ checkedAt, latestVersion }` so failures/rate limits retry next day and the notice clears immediately once the installed APK catches up.
- `src/updates/app-version.ts`: added `readInstalledApkVersion()` reading `Application.nativeApplicationVersion` directly on Android (no `expoConfig.version` fallback).
- `src/updates/use-new-apk-notice.ts` + `src/app/_layout.tsx`: `useApkReleaseCheckOnStartup()` starts the Android check once on app launch; `useNewApkNotice()` subscribes via `useSyncExternalStore`.
- `src/updates/version-footer.tsx`: renders a berry *New version X.Y.Z available · Download* link opening `https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk`, ordered below *Update ready · Restart* when both exist; never runs on web.
- Tests: `__tests__/apk-release-check-test.ts` (8 tests covering newer/equal/older/malformed versions, failed/rate-limited requests, 24h throttle, and platform guard) and `__tests__/version-footer-test.tsx` (Download link, Restart-before-Download ordering, and web isolation). `npm run check` passes (29 suites / 253 tests).

### Issue #50: Android keyboard visibility (implemented and phone-verified)

- Android form scrolling follows the focused input in onboarding, Planner and Settings. The shared sheet shrinks above the keyboard so Android scrolls the focused input into view. Long period notes scroll inside the field. Settings uses the same form scrolling for future rename fields (#43).
- On the Galaxy A06, the previous APK left **Your name** below the keyboard (field y=1302–1400, keyboard y=928). The local APK kept it visible in Create, Join and the invite-link flow, along with **Household name** and **Invite code or link**. The **Create household** and **Join with code** labels share a vertical center when one wraps.
- Phone checks also covered Planner's **Plan name**, Settings' **Day off label**, and the note opened from the main log button and from the calendar day panel. The note stayed visible through six lines of typing. Closing the keyboard restored the sheet actions. The `Keyboard QA` test household was created with approval, and the log and Settings drafts were discarded.
- Local captures are in the ignored `build/issue-50/` directory. The final local preview APK was built for the Galaxy A06's arm64-v8a architecture. `npm run check` passed (29 suites, 253 tests), and the web export built. The changes are committed on `fix/android-keyboard-visibility`.
- Adds native dependencies (`react-native-keyboard-controller`, `react-native-reanimated`, `react-native-worklets`), so shipping this change requires an APK release (`npm run release:android`) rather than an OTA update.

## In Progress

- [#44 Delete a period entry and clear a day's log](https://github.com/erroldee1984/lunari/issues/44) is implemented on `feat/period-log-deletion`. Both actions confirm the member and date before changing anything. The existing period delete cascades to logs and triggers prediction recomputation. The day screen can save dated symptoms and clear the selected date's flow and symptoms without changing the period, note or other dates. Existing period-wide tags remain undated, while dated symptoms appear in History and personal data exports. `npm run check` passed (29 suites, 264 tests), and the period predictions and day log SQL tests passed in local PGlite. Apply the additive migration before deploying the app changes.

- [#43 Rename yourself and the household](https://github.com/erroldee1984/lunari/issues/43) is implemented on `feat/household-renaming`. Settings edits names in the existing cards and shares saved names through the household state. The additive migration keeps household rename access for everyone in the household and limits member renames to the caller's own row. `npm run check` passed (29 suites, 257 tests), the web export built, and the household permissions and member colour SQL tests passed locally in PGlite. Apply the migration before deploying the app changes.

- All planned tickets (#1–#13 and #34–#37) are implemented, merged, verified, and closed. `v1.1.0` is published on GitHub Releases (`https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk`) and verified to receive OTA updates.
- #11 Notification actions merged via PR #32 and its silent-push fix via PR #33 (see above). Both migrations are applied, and a real cron reminder showed its buttons with Lunari closed. The smoke-test follow-ups merged via PR #30. The Android push test and Android smoke test passed on 2026-12-18 (see above). The web smoke test passed on 2026-12-19 with seven minor issues (see above). Their fixes merged via PR #31 and passed a web re-check the same day. The weekly backup is active in a dedicated private repository (Sunday 03:17 Manila). Its first run on 2026-12-18 recorded success in production, and its encrypted artifact restored into the hosted scratch project with counts matching production. The backup template and restore-script changes (GitHub artifact storage, bundled Supabase CA, pooler-safe restore) merged via PR #29 (`e3ea533`); its branches (local and remote) were deleted. The restored data was then wiped from the scratch project, which keeps its schema and nine migrations.

## Next Steps

1. Optional: check that a reminder reaches a second recipient who follows the member, on a second Android phone or an emulator.
2. Keep Android builds local permanently (`npm run build:android`). Never run cloud Expo builds (`eas build` without `--local`).

## Key Decisions

- **One Expo codebase for Android and web:** Expo SDK 58, React Native, React and Expo Router. Desktop is a responsive layout, not a separate app/ticket.
- **Responsive layout:** switch at 900px; phone uses bottom tabs, desktop uses a sidebar.
- **Branding:** `lunari_brand_pack/` is the visual source of truth. Runtime brand values live in `src/theme/tokens.ts`; fonts are Nunito Sans and Inter with system fallbacks.
- **Backend:** Supabase Free, selected over MongoDB Atlas Free because MongoDB's former Atlas App Services (authentication/server/scheduled jobs) had been shut down; Supabase provides database, auth and server-side functionality together.
- **Database CLI:** Supabase CLI v3.5.0; config file is `supabase/config.jsonc`. Remote deployment must use `npx supabase db push --remote`.
- **Cycle defaults:** 26 days by default, configurable per member.
- **Prediction architecture:** one server-side Predictor step so the fixed-cycle v1 can later be replaced with AI-assisted prediction using historical data.
- **Period data:** record start and end dates; also record daily flow, symptom tags and an optional note.
- **Sharing:** each family member has a login, but any household member can log for another member. User chose full sharing of dates, flow, symptoms and notes across the household, despite the brand-pack privacy guidance. Preserve this as an explicit product decision and risk, not an accidental omission.
- **Reminders:** each member can follow their own and selected other members' periods; remind three days before predicted start, then daily until start is logged; notification actions are "Started today" and "Not yet"; never send twice in one day.
- **Activity planning:** use weekends, Philippine public holidays and custom days off. Each Plan specifies participants; everyone is the default. Show activity suggestions only when requested (no unsolicited automatic weekend suggestions).
- **Vacation planning:** user supplies a target date range and trip length; rank the top five candidate windows by fewest period-conflict days (buffer days count half), then most weekend/holiday days; name the member(s) with a clash.
- **Dashboard/calendar:** shared month calendar first, member cards below. Per-member dots: solid for logged days, hollow for predicted days, dashed for buffer days; free days shaded; today outlined. Holiday names wrap to two lines so calendar cell dimensions stay fixed.
- **Calendar marks for an ongoing period (Issue #5):** an ongoing period shows filled (logged) dots up to today only; later days up to the member's usual period length show hollow estimate dots, because those days are not logged yet. This is the same usual-length assumption the Predictor and member cards make. It deliberately differs from the prototype, which fills the whole assumed length. Stale, inactive or orphaned prediction rows are hidden (same `isPredictionCurrent` rule as member cards).
- **Holidays import runs inside Postgres (Issue #7):** the `http` extension makes the Nager.Date call from a SECURITY DEFINER function, scheduled yearly by `pg_cron` and refreshable from Settings (10-minute cooldown). This avoids deploying an Edge Function or storing secrets. One custom day off per date per household.
- **Vacation finder (Issue #9):** windows start no earlier than today and never end past the stored estimates (the coverage rule below). Period and buffer counts are member-days, as in the prototype. A buffer-only window reads "N buffer days" rather than "0 period days + N buffer". The prototype's green/amber badge colours are UI shades in `tokens.ts` (not brand-pack values).
- **Estimate coverage (Issue #8):** the Predictor stores 4 cycles, about 3–4 months. No day is called free past the end of an included member's stored estimates (last estimate + buffer), in the Planner or on the calendar. A member with no logged periods never limits it. A member with logged periods but no current estimate blocks everything until the server recomputes.
- **Calendar cell names (Issue #7):** when a holiday and a custom day off share a date, the cell shows the holiday name, as the prototype does. The day panel shows both.
- **Member colours:** eight brand-compatible colours (Berry, Plum, Lavender, Teal, Coral, Gold, Sky, Sage); unique within a household; a member colour is consistent across devices. Anyone in the household can change anyone's colour, from Settings › Members & colours or by tapping a member's ring on Home. Other devices see a change after a refresh (Settings › Refresh).
- **Authentication:** Google sign-in plus a six-character household invite code/link.
- **Platforms:** family uses Android; web is also required. No iOS target was specified; initial Android distribution was by APK.
- **Build quota:** local EAS builds are permanent (`npm run build:android`, never cloud builds); JS/asset updates ship via EAS Update (`npm run update`).
- **Development workflow:** feature branches, `npm run check`, `/no-mistakes`; never auto-push or auto-open PRs. Never hand-edit generated `android/` or `ios/` directories; use Expo config/config plugins.

## Rejected Approaches

- **MongoDB Atlas Free as the complete backend:** rejected after learning its former Atlas App Services authentication/server/scheduled-job product had been shut down. Supabase Free chosen as integrated backend.
- **One fixed 26-day cycle for everyone:** replaced with a 26-day default configurable by each member.
- **Private-by-default period details:** considered because of the brand-pack privacy guidance, but user explicitly chose household-wide visibility/editing for period dates, flow, symptoms and notes. Record the privacy tension as a risk.
- **Automatic activity suggestions:** rejected; only show suggestions when the user asks.
- **All-or-nothing vacation result:** rejected; rank date windows and identify who has a conflict.
- **Separate desktop web ticket/codebase:** rejected; same Expo app, responsive shell and desktop acceptance criteria for every feature.
- **Expo cloud builds:** not used; Android builds stay local permanently.
- **`/tmp` as the local EAS build work directory:** failed because WSL's `/tmp` is a 4.4 GB RAM disk and Gradle ran out of space. The build script now uses `~/.cache/lunari-eas-build` on the home disk.
- **Automatic feature-branch push/PR:** explicitly disallowed by the owner unless they ask at that time.

## Known Issues

- Reminders (#10), day logs (#12) and data rights (#13) are deployed. They passed the Android smoke test on 2026-12-18 and the web smoke test on 2026-12-19. The web test found seven minor issues, listed in its section; all were fixed via PR #31 and re-checked on web. Notification actions (#11) are deployed and passed on the Android phone on 2026-12-19, including a real reminder with Lunari closed.
- Google OAuth and the household/members migration for Issue #2 have been live-tested on web with two accounts; Android `lunari://auth/callback` and `lunari://join/<CODE>` deep-link behaviour is covered by unit tests and awaits optional local-APK device smoke testing.
- Production push delivery was verified on a real Android phone on 2026-12-18. AI prediction is still pending.
- Supabase Free does not provide user-restorable backups and can pause an inactive project after about a week. The weekly backup workflow runs in the owner's private repository. The public source repository holds only the template and documentation.
- Philippine special non-working holidays may be announced at short notice; custom days off are intended to cover these.
- The brand pack's privacy recommendation conflicts with the user's full-sharing choice. This is a deliberate risk that should be visible in onboarding and revisited only with the owner's direction.
- The GitHub repository was recorded as public. Do not commit secrets, OAuth credentials, Supabase connection strings, private backups, or generated APKs.

## How to Run / Test

Run commands from the repository root.

```sh
# Install dependencies
npm install

# Start the Expo development server
npx expo start

# Start the web target
npx expo start --web

# Run typecheck, lint and tests
npm run check

# Run tests only
npm test -- --runInBand

# Build the Android preview APK locally (does not use Expo cloud-build quota)
npm run build:android

# Install the generated APK on a connected Android device
npm run install:android

# Start a native Android development build (emulator or device)
npm run android:dev

# Push Supabase migrations to the linked remote project (Supabase CLI v3)
npx supabase db push --remote
```

Local Android builds require the Android SDK (including NDK), JDK 17 and `ANDROID_HOME` pointing to the SDK. On the `smoke-test-follow-ups` branch and after it merges, `npm run build:android` (`scripts/build-android.sh`) sets these itself. It loads `.env` and defaults `ANDROID_HOME` and `GOOGLE_SERVICES_JSON` (see README). To install on the phone over Wi-Fi, run `adb pair <ip:port>`, then `adb connect <ip:port>`, then `npm run install:android`.
 The recorded WSL environment had Android SDK platform 37, build-tools 36/37, NDK 27.1, JDK 17 and `adb` installed. The local EAS build uses `~/.cache/lunari-eas-build`, not `/tmp`.

Do not run a cloud EAS build (`eas build` without `--local`) unless the owner explicitly changes the local-build policy.

## Important Historical Errors and Fixes

- **Supabase remote push error:** owner ran `npx supabase db push` and got:
  ```text
  Target: local stack (127.0.0.1:54322) · default; pass --remote for lunari (njepdqoijnpumhffqalz)
  failed to connect to postgres: failed to connect to `host=127.0.0.1 user=postgres database=postgres`: dial error (connect ECONNREFUSED 127.0.0.1:54322)
  Make sure Docker is running, then run: supabase start
  To use the linked project instead, pass --remote.
  ```
  Correct command: `npx supabase db push --remote`. Owner later confirmed "db push worked".
- **Local EAS build disk exhaustion:** `/tmp` was a 4.4 GB RAM disk. Gradle failed with `No space left on device`. Set the build work directory to `~/.cache/lunari-eas-build` (about 931 GB free in the recorded environment); the rerun completed successfully.
- **First local build background task:** one attempt stopped when the Claude session ended; another failed with exit code 1 from disk exhaustion. The final rerun completed with exit code 0 and produced `build/lunari-preview.apk`.
- **Local APK without Supabase settings (2026-12-18):** the app opened on "Connect Supabase to start", because `eas build --local` leaves out git-ignored files, including `.env`. Fixed for that build by sourcing `.env` into the shell before `npm run build:android`. An earlier attempt failed with "SDK location not found" because `ANDROID_HOME` wasn't set in the non-login shell. A third trap: the failed build left the old 6 December APK in `build/`, and it was installed by mistake. Check the APK's timestamp and look for `BUILD SUCCESSFUL` in the log before installing. `scripts/build-android.sh` now sets these values itself.
