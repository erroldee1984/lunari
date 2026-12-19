# OTA updates and the app version in Settings

Lunari will get JavaScript and asset changes onto installed Android phones without a reinstall, through **EAS Update** with fingerprint runtime versions on a single `production` channel. Android builds stay local permanently. New APKs, needed only when native code changes, are shared as **APK releases** on the public `erroldee1984/lunari` GitHub repository through one stable link. The very bottom of Settings gets a quiet footer on phone and web: *Lunari 1.1.0 · Updated Dec 19, 2026*. It also shows *Update ready · Restart* when an OTA update has downloaded, and *New version 1.2.0 available · Download* when a newer APK release exists. Two npm scripts publish both kinds of release from a clean, up-to-date `main`. A third rolls back a bad OTA update. Supabase migrations are applied before an OTA update and must stay backward compatible with the code phones are still running.

## Terms

- **OTA update**: a new JavaScript bundle and assets downloaded by an installed APK, so the change arrives without reinstalling. *Avoid:* patch, hot update, push update.
- **APK release**: a new native build, made locally and shared as a file on a GitHub release, that people install over the old one. *Avoid:* "update" on its own; "build" for the shared file.
- **Runtime version**: the label that says which native code an APK contains. An OTA update is only delivered to APKs with the same runtime version. *Avoid:* "app version" (it is not the same thing).

## Why

The owner wants "to push updates without needing to reinstall APKs". They also want "the current version of the app and when it was updated at the very bottom of the Settings page". They decided to "keep the android build local permanently and just distribute the APKs manually via a github release link". Today every change, even a one-line JavaScript fix, means building an APK and getting each family member to install it.

## Locked decisions

### 1. OTA updates are delivered through EAS Update

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. EAS Update (Expo's hosted service)** | **good** | **good** | **mixed** | **good** |
| B. Self-hosted Expo Updates protocol server | good | mixed | poor | mixed |
| C. No OTA updates; in-app "new APK" button only | poor | good | good | good |

**Decision: A.** Add `expo-updates` (install with `npx expo install expo-updates`). Publish with `eas update` from the owner's machine. Publishing is not a build, so it never uses the 15 cloud builds a month, and cloud builds stay banned. The free plan has unlimited updates, 1,000 monthly active users, 100 GiB of bandwidth and 20 GiB of storage. That is far above one household.

- **B lost** because it means writing and running a server that has to speak a signed manifest protocol correctly. If that server breaks, phones stop getting updates.
- **C lost** because it doesn't do what was asked: every change would still mean a reinstall.
- **A's weakest axis is risk, meaning lock-in that is hard to undo rather than breakage.** Updates depend on Expo's service and the `erroldee1984` Expo account. Leaving later means an APK release pointed at another server.

### 2. APK releases live on the public `lunari` repo, behind one stable link

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Public repo releases, stable latest link** | **good** | **good** | **mixed** | **good** |
| B. Private repo releases | poor | good | good | good |
| C. Public releases, versioned links per release | mixed | good | mixed | good |

**Decision: A.** Each APK release is a GitHub release tagged `v<version>` on `erroldee1984/lunari`, with the asset named exactly `lunari.apk`. Shared link: `https://github.com/erroldee1984/lunari/releases/latest/download/lunari.apk`, which always points at the newest APK. Lunari also uses this link for its *Download* action (routine choice Q9).

- **B lost** because every family member would need a GitHub account with access just to install.
- **C lost** because a new link per release means re-sending links, and the app could not point at a stable address.
- **A's weakest axis is risk:** anyone with the link can download the APK. That's acceptable because the APK holds only values that are public by design (the Supabase anon key and the Firebase Android config). All data stays behind Google sign-in and household rules (RLS).
- The repository rule stays: no secrets in the repo, and never commit APKs. They go only into release assets.

### 3. Runtime version uses the fingerprint policy

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Fingerprint** | **good** | **good** | **good** | **good** |
| B. App version (`runtimeVersion` from `version`) | good | mixed | poor | good |
| C. Manual string | good | mixed | poor | good |

**Decision: A.** Set `"runtimeVersion": { "policy": "fingerprint" }` in `app.json`. Expo hashes the native side of the project (packages with native code, config plugins, native `app.json` settings), so the runtime version changes by itself exactly when an APK release is needed. Builds and OTA updates are made on the same machine, so the hash is computed the same way both times.

- **B and C lost** because both rely on remembering to bump a number after a native change. Forgetting once sends an incompatible OTA update and breaks Lunari on launch on every family phone until they reinstall.
- **A is best on every axis.** The one thing to know is that fingerprint is strict: an unrelated native tweak still forces an APK release.

### 4. The version number goes up once per APK release

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. One number per APK release** | **good** | **good** | **good** | **good** |
| B. A new number for every OTA update too | good | mixed | mixed | good |
| C. APK version plus a short update code | mixed | good | good | good |

**Decision: A.** `version` in `app.json` goes up (for example 1.0.0 → 1.1.0) only when an APK release is published, and the GitHub release tag matches it (`v1.1.0`). OTA updates are told apart by the Updated date and time (routine choice Q6). The first APK release with `expo-updates` is **v1.1.0**.

- **B lost** because, depending on how the fingerprint treats `version`, bumping it per OTA update might quietly force an APK release each time. It would also break the version ↔ release-tag comparison the new-APK check relies on.
- **C lost** because it adds a code nobody in the family will read.
- **A is best on every axis.**
- **To verify during build:** whether editing `version` changes the fingerprint. If it does, that's expected under A, because `version` only changes alongside an APK release. To keep the footer and the new-APK check correct, the displayed version must come from the native app (`expo-application` `nativeApplicationVersion`), not from the OTA update's config.

### 5. Publishing is done by npm scripts, only from `main`

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Two npm scripts on the owner's machine** | **good** | **good** | **good** | **good** |
| B. Plain commands documented in README | mixed | mixed | mixed | good |
| C. GitHub Actions publishes an OTA update on every merge | good | mixed | poor | mixed |

**Decision: A**, plus the rollback script from routine choice Q11:

- `npm run update -- "message"`: `eas update --channel production --platform android --message "<message>"`.
- `npm run release:android`:
  - bumps `version`;
  - builds the APK locally through the existing `scripts/build-android.sh` (`eas build --local`, never a cloud build);
  - tags `v<version>` and creates the GitHub release with the APK uploaded as `lunari.apk` (`gh release create`);
  - after a successful APK release, publishes nothing over the air. New code reaches new APKs through the build itself.
- `npm run update:rollback`: republishes the previous OTA update to `production`.
- Every script refuses to run unless the checkout is `main`, clean, and level with `origin/main`. Running a release script is a deliberate action by the owner, done after a PR merges.
- Channel: one channel, `production`, set on the `preview` build profile in `eas.json` (`"channel": "production"`). That profile stays the only APK profile, and `eas build --local` reads the channel from it. Confirm this during build; the documented fallback is `updates.requestHeaders: { "expo-channel-name": "production" }` in app config.
- OTA updates target Android only. The web app isn't hosted.

Why the others lost:

- **B lost** because typed commands skip the safety checks. The `main` check matters most: an OTA update from a feature branch would push unreviewed code to every phone.
- **C lost** because it would ship every merge straight to the family, including PROGRESS-only merges and work merged for later testing. It would also put an Expo token in a public repo's CI.
- **A is best on every axis.** The trade is that publishing stays a step the owner remembers after a merge.

### 6. Migrations first, and always backward compatible

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Migrations first, always backward compatible** | **good** | **good** | **good** | **good** |
| B. Migrations first, breaking changes allowed | poor | mixed | poor | good |
| C. OTA update first, then migrate | mixed | poor | poor | good |

**Decision: A.** Phones can run different code at the same time:

- phones that haven't restarted since an OTA update downloaded;
- phones on an older APK that no longer gets OTA updates.

All of them share one production database. So:

- Apply the Supabase migration (`npx supabase db push --remote`) **before** publishing the OTA update that needs it.
- A migration may add things (tables, columns, functions, new function versions) but must not remove, rename, or change the signature of anything code still in use calls.
- Removals happen in a later release, once no supported code calls the old thing.
- Write this rule into `CLAUDE.md` and into the checklist the release scripts print.

Why the others lost:

- **B lost** because it breaks phones on older code until people restart or reinstall.
- **C lost** because it publishes code that calls functions not yet in the database.
- **A is best on every axis.** The cost is the occasional two-step change. It fits the add-only style Lunari's migrations already use (`create or replace`, new migrations rather than edited ones).

## Routine choices

- **Web footer (Q3):** the same footer on web, showing the version and the date the web bundle was built (stamped at bundle time). There are no OTA actions on web.
- **When an OTA update takes effect (Q5):** keep the `expo-updates` default. Check on launch (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`), download in the background, and apply on the next start from closed. Once an update has downloaded (`useUpdates().isUpdatePending`), the footer adds *Update ready · Restart*. Tapping it calls `Updates.reloadAsync()`. There is no Home banner and no waiting at launch.
- **What "Updated" means (Q6):** when the running code was published. Use the running OTA update's `createdAt` (`Updates.createdAt` / `useUpdates().currentlyRunning.createdAt`). On an embedded launch (`isEmbeddedLaunch`, no OTA update applied yet), use the APK's build time, stamped into the app config at build time. It's the same on every phone running the same code. Device download and install times are not used, because Android has no reliable install time for side-loaded APKs (`getLastUpdateTimeAsync` is documented for Play Store updates).
- **New-APK notice (Q9):** at most once a day, on start, Lunari fetches `https://api.github.com/repos/erroldee1984/lunari/releases/latest` (no sign-in; 60 requests an hour per network). It compares `tag_name` (minus the leading `v`) with `nativeApplicationVersion`. If the release is newer, the footer shows *New version X.Y.Z available · Download*, opening the stable APK link. Failures (offline, rate limit) show nothing and retry the next day. Android only. There is no Home banner.
- **Bad OTA update (Q11):** rely on `expo-updates`' built-in launch-crash fallback, plus `npm run update:rollback` to republish the previous update. There are no staged rollouts.
- **Footer look (Q12):** quiet centred text below the last card (*Your data*), at the very bottom of the Settings scroll. It uses the small muted-plum hint style from `src/theme/tokens.ts`: *Lunari 1.1.0 · Updated Dec 19, 2026*. Any action (*Update ready · Restart* or *New version 1.2.0 available · Download*) appears as a berry link on a second line. The same layout is used on phone and web. `docs/lunari-visual.html` has no footer, so this is a new, minimal element.

## Verified facts

Checked in the codebase and the Expo SDK 58 docs, not asked:

- Lunari has no `expo-updates` today. `expo-constants` is installed; `expo-application` is not.
- `app.json` has `version: "1.0.0"`, an EAS `projectId` (`ce8eeb8e-…`) and `owner: erroldee1984`. There is no `runtimeVersion` and no `updates.url` yet; `eas update:configure` writes both.
- `eas.json` has `appVersionSource: "remote"`, a `preview` profile (internal distribution, APK) and a `production` profile with `autoIncrement`. The `preview` profile has no channel yet. `appVersionSource: "remote"` manages `versionCode` remotely; check that it doesn't fight the `version` bump in `release:android`.
- `npm run build:android` runs `scripts/build-android.sh`, which runs `eas-cli@28.1.1 build --platform android --profile preview --local`.
- The web app isn't hosted anywhere (local only).
- `expo-updates` defaults: check on launch, `fallbackToCacheTimeout: 0`, and a downloaded update applies on the next cold start. `reloadAsync()` applies it now. The Updates API has `updateId`, `createdAt` and `isEmbeddedLaunch`, and `useUpdates()` gives `currentlyRunning`, `isUpdateAvailable` and `isUpdatePending`.
- Local release builds have the full Updates API. Expo's pages don't explicitly cover `eas build --local` with EAS Update, so confirm it with the first APK release.
- `expo-application` gives `nativeApplicationVersion` (Android version name) and `nativeBuildVersion` (`versionCode`). `getLastUpdateTimeAsync()` is documented for Play Store updates.
- The Settings screen (`src/app/(tabs)/settings.tsx`) ends with `RemindersSection` then `YourDataSection` inside `<Screen>`. The footer goes after `YourDataSection`.

## Risks

- **One-time manual install:** phones on today's APK have no `expo-updates`. Every family member installs the v1.1.0 APK release by hand once.
- **Old APKs fall silent:** once the fingerprint changes, older APKs stop getting OTA updates. The footer notice covers this, but only when GitHub is reachable and the person opens Settings.
- **Expo dependency:** updates rely on Expo's hosted service and account. The free plan has no overage; it caps at 1,000 monthly active users.
- **No update signing:** OTA updates are served over HTTPS from Expo, without end-to-end code signing. Anyone with the Expo account can publish to phones, so protect that account (two-factor authentication).
- **Fingerprint drift:** if the build and publish environments differ (a different machine, a different `node_modules`), the fingerprints may not match and updates won't reach phones. Publish from the same machine that builds, after `npm ci`.
- **Channel on local builds:** unconfirmed until the first APK release. Verify that a published update reaches it before telling the family.
- **Backward compatibility is a discipline:** the migration rule in locked decision 6 only works if it's followed. Breaking it breaks phones on older code.

## Deferred

None.

## Open threads

None. Follow-ups to do while building, not decisions:

- Update the `CLAUDE.md` rule from "Android builds are local only **for now**" to permanent, and add the OTA, APK-release and migration-compatibility rules.
- Update the auto-memory note about local builds to say they are permanent.
- Add a README section for the family covering how to install from the stable link, and for the owner covering the release scripts.
