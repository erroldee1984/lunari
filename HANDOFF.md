# Lunari — Project Handoff

Last updated: 2026-12-12 (Asia/Manila; exact time not recorded)

This document is the complete handoff for an AI assistant or developer who has **no access to the prior Claude conversation**. It is based on the full supplied Claude Code JSONL transcript (2,219 records, approximately 6.18 MB), the prior `PROGRESS.md`, and the decisions and outputs recorded there. Treat statements about Git state and generated artifacts as the **last recorded state**, not a live check: the transcript ends on 2026-12-05.

## 1. Start Here — Immediate Instruction

**Do this first, before editing code:**

1. Open the Lunari repository root (`https://github.com/erroldee1984/lunari`; the previous local path was `/home/errol/lunari`).
2. Inspect the current branch and working tree:
   ```sh
   git status --short --branch
   git log -1 --oneline
   git branch -vv
   ```
3. Compare the actual state with the last recorded state below. Expected last-recorded state:
   - branch: `chore/local-android-builds`
   - commits: `a06dd9b` (`Build Android locally instead of on EAS cloud`) plus `HANDOFF.md` and `PROGRESS.md` committed on top for this PR
   - changes were committed locally; no push and no PR for this branch yet (`main` is clean and aligned with `origin/main` at `1654bba`)
4. **Run `/no-mistakes` on `chore/local-android-builds` and review its findings.** This is the immediate next action left by the previous assistant. The owner deliberately wants to use no-mistakes to validate work and create PRs rather than having an assistant push/open PRs automatically.
5. If the current environment (for example Gemini/Antigravity) cannot invoke the installed no-mistakes skill, do not push or create a PR as a workaround. Report that limitation and ask the owner how they want to proceed. The previous transcript only establishes no-mistakes as installed in the owner's Claude/agent setup.
6. Do not start issue #2 until this PR has been reviewed and merged.

The owner has already installed and smoke-tested `build/lunari-preview.apk` using `npm run install:android` and confirmed it updates the existing installation and opens.

**No source file was known to be half-edited at the stopping point.** The local-build workflow changes were committed as `a06dd9b`, followed by `HANDOFF.md` and `PROGRESS.md` committed on top for inclusion in the PR. `build/lunari-preview.apk` is a generated, Git-ignored artifact; it was built and smoke-tested by the owner. Recheck the actual tree before relying on this.

## 2. Original Product Request

The owner started with this request in `/grill-with-ui`:

> I want to create a web and mobile application that my family will use to track their menstrual cycles. The app name is Lunari. The app dashboard should be able to show everyone's upcoming cycle based on a 26 day cycle. However in the future, I would like to integrate an AI analysis to help predict when the next cycle would be happening based on prior cycles, so prepare for this. I would also like to get a notification 3 days before next upcoming cycle and alerting everyday till I say that my cycle has started.
>
> I also need the app to tell me when would be the best time for us to go swimming or other activities based on the weekends or holidays that we all do not have any menstrual cycles on that day. Perhaps I can also provide a target range of dates and the app should help me identify the best dates to go on vacation.

The product is **Lunari**, a family cycle-tracking and activity/vacation-planning app. It is intended for Android and the web, using one shared Expo codebase.

## 3. User Requirements and Decisions

These are user decisions from the grill interview and follow-up conversation. Preserve them; do not silently replace them with common defaults.

### Accounts, household and sharing
- Each family member has their own login.
- Sign-in: Google.
- A person can create a household or join using a six-character invite code/link.
- Any household member can log a period for any other household member.
- The user chose full household sharing: everyone can see and edit everyone's period dates, daily flow, symptoms and notes.
- This full-sharing choice conflicts with the `lunari_brand_pack/` privacy guidance ("no family member should see another's details without explicit permission"). The user explicitly chose full sharing after the conflict was raised. The design doc records it as a risk. Do not quietly change it to private-by-default.
- Anyone in the household can change any member's colour.

### Cycles, period logs and prediction
- Default cycle length: 26 days, **per member and configurable**, not a single fixed household setting.
- Log period start and end dates.
- Also log daily flow (light/medium/heavy), symptom tags and an optional note.
- Initial predictor is fixed-cycle/rules-based, but it must be behind one server-side Predictor step so an AI predictor can replace it later using historical cycles without changing the app contract.
- Dashboard shows everyone's upcoming cycle status.

### Reminders
- Start reminders three days before the predicted period start.
- Continue daily until that person's period start is logged.
- Notification actions: **Started today** and **Not yet**.
- "Started today" logs the start directly from the notification and stops reminders for everyone following that member. "Not yet" asks again tomorrow.
- Reminders apply to the user's own period and members they choose to follow.
- Never send more than one reminder per day.
- Android onboarding should explain notification permission and battery-optimization exemption, because battery saving can delay/drop notifications.

### Calendar and family member colours
- Home starts with a shared **month calendar at the top**, then member cards directly below. The user explicitly said: "I like both A and B. Let's have the calendar show first at the top then the cards right below the calendar."
- Per-member dots:
  - solid/filled = logged period day
  - hollow = predicted day
  - dashed = buffer day
- Free days for everyone are shaded; today is outlined.
- Tap a day to see each member's status and offer a way to log a period on that date.
- Each family member has a distinct colour. User asked: "I want to be able to assign a color for each family member."
- Eight brand-compatible choices in the prototype: Berry, Plum, Lavender, Teal, Coral, Gold, Sky and Sage. A colour cannot be used twice in one household; same member colour is consistent across devices.
- Calendar holiday names must wrap inside day cells (up to two lines) so the calendar dimensions do not change. The user specifically requested this after seeing the desktop prototype. Very long names can be truncated after two lines with full text on hover.
- Show the desktop web layout, not just the phone layout. User explicitly asked: "Can you show me a visual of how this would look like on a desktop web."
- Responsive app: phone bottom navigation; desktop sidebar.

### Activity and vacation planning
- Activity planning considers weekends, Philippine public holidays and user-added custom days off.
- User explicitly identified the country as the **Philippines** (not Singapore; the assistant initially guessed Singapore and user corrected/answered with Philippines).
- Each Plan/activity lists who is coming; everyone is the default.
- Show activity suggestions only when requested. User rejected automatic suggestions/unsolicited weekend notifications.
- Vacation finder accepts a target date range and trip length.
- Return top five candidate date windows ranked by fewest period-conflict days (buffer days count half), then most weekend/holiday days. List whose period conflicts with each window.
- Do not assume a completely conflict-free multi-day trip always exists.

### Platforms, branding and distribution
- User requested both web and mobile.
- Family members use Android; no iOS target was required. Android distribution was initially intended as a free install link.
- User explicitly instructed: "when creating the application visualization please use @lunari_brand_pack/ branding package for references". `lunari_brand_pack/` is the source of truth for colours, fonts, crescent logo, app icon and style reference.
- A branded phone and desktop prototype was produced (v4).

### Data rights and backups
- User chose a weekly backup approach after Supabase Free's lack of user-restorable backups was explained.
- Data export as CSV (including day logs) and delete-my-data with confirmation are part of issue #13.
- Weekly GitHub Action backup must store backups in private storage. Database connection strings/secrets must be GitHub Secrets and never committed to the public repo.
- Supabase Free may pause an inactive project after about a week; the weekly backup needs to be checked for successful execution and actual restore.

## 4. Prototype Feedback and Conversation-Only Context

The following feedback was explicitly provided during the visual interview:
1. "I want to be able to assign a color for each family member."
2. "Can you show me a visual of how this would look like on a desktop web."
3. "On the calendar, let's have the holiday text wrap so the calendar size does not change."
4. On the dashboard layout: "I like both A and B. Let's have the calendar show first at the top then the cards right below the calendar."

The prototype was iterated to v4:
- v1: phone Home/calendar, period logging, Planner, History, Settings and simulated reminder panel.
- v2: member colour selection in Home cards and Settings; eight unique palette choices.
- v3: desktop web switch, sidebar navigation, desktop calendar and responsive dialogs.
- v4: fixed-width calendar columns and holiday labels wrapping to two lines.

Other conversation preferences:
- User said "tickets looks good" after reviewing the 13-ticket plan.
- User initially requested committing and pushing the design work; later, after seeing how no-mistakes works, explicitly changed the standing rule: **do not automatically push branches or create PRs**. Finish work as local commits and let the owner run `/no-mistakes` to review, push and create PRs. They asked to add this to the global `~/.claude/CLAUDE.md`.
- User wants `/no-mistakes` to use **Sonnet** as its agent model every time. This was configured in `~/.no-mistakes/config.yaml` and documented globally.
- User requires `/implement` never to start work on `main`/`master`. If invoked there, create a feature branch and switch first; warn the user if the default branch has uncommitted changes.
- User wanted local Android builds because the Expo free plan has a 15-build monthly limit. Do not use cloud EAS builds until the project is near the finish line and the owner explicitly authorizes it.
- The user asked whether `main` contained uncommitted/unpushed work. The last recorded answer was: `main` clean, exactly matches `origin/main`, no ahead/behind commits, no uncommitted changes, nothing stashed. The local Android work was on its own feature branch.

## 5. Product Design and Architecture

### Design and source files
- `docs/lunari-design.md` — primary product specification, decisions, data model, risks and deferred items.
- `docs/lunari-visual.html` — clickable prototype v4.
- `lunari_brand_pack/` — brand reference package.
- `CLAUDE.md` — project development instructions and conventions.
- `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, `docs/agents/domain.md` — agent/issue workflow and domain glossary.

### Technology
- Expo SDK 58.
- React Native 0.88.1; React 19.3.
- Expo Router (`src/app`), typed routes.
- Jest with `jest-expo`; `@testing-library/react-native` v14.
- ESLint flat config via `eslint-config-expo/flat`.
- Google fonts from `@expo-google-fonts` subpath imports.
- Supabase CLI 3.5.0; config is `supabase/config.jsonc`.
- EAS local builds for Android. Preview profile is internal distribution and APK.
- GitHub Actions CI.

### Domain glossary
Use these terms consistently: **Member, Household, Cycle, Period, Predictor, Free day, Plan, Window, Day log**.

### Planned data model
The design document identifies tables/entities including:
`households`, `members`, `follows`, `periods`, `period_days`, `period_symptoms`, `predictions`, `holidays`, `custom_days_off`, `plans`, `push_tokens`, and `reminder_log`.

The baseline migration currently only creates a locked-down `private` schema; do not mistake it for the complete product schema.

### Important implementation conventions
- Expo SDK 58 documentation takes precedence over memory or older Expo patterns.
- Add packages with `npx expo install` when appropriate.
- Run `npm run check`.
- Do not hand-edit generated `android/` or `ios/` directories; use Expo config/config plugins.
- Brand values belong in `src/theme/tokens.ts` and should match `lunari_brand_pack/tokens/`.
- Use the domain glossary and agent docs.
- Keep each issue a complete vertical slice across database, server logic, UI and tests.
- Do not add an isolated desktop ticket: every feature should work on phone and desktop.

## 6. GitHub Plan and Issue Breakdown

Repository: `https://github.com/erroldee1984/lunari` (the transcript says it is public).

All 13 tickets were published as GitHub issues #1–#13 with `ready-for-agent` and native "blocked by" links. A shell-array off-by-one mistake initially mismatched titles/bodies; it was corrected, issue #13 created, and all 13 issue titles and bodies were verified.

1. **#1 Project setup: branded Expo app, Supabase project and CI** — completed and merged.
2. **#2 Google sign-in, create a household, join with an invite code** — next product feature; blocked by #1.
3. **#3 Log a period for any member, and the History screen** — blocked by #2.
4. **#4 Predictor v1 and member cards** — blocked by #3.
5. **#5 Month calendar with member dots and day details** — blocked by #4.
6. **#6 Member colours** — blocked by #2.
7. **#7 Holidays, custom days off, and free days on the calendar** — blocked by #5.
8. **#8 Planner: free days for a Plan** — blocked by #7.
9. **#9 Planner: vacation finder** — blocked by #8.
10. **#10 Reminder push notifications** — blocked by #4.
11. **#11 Notification actions: Started today / Not yet** — blocked by #10.
12. **#12 Day logs: flow, symptoms and note** — blocked by #3.
13. **#13 Data rights and backups** — blocked by #12.

Planned dependency order:
- Start with #1, then #2.
- After #2, #3, #6 and #12 can run in parallel.
- After #4, reminders (#10–#11) and calendar/planner (#5, #7–#9) form independent lines.
- #13 follows #12.

## 7. Completed Work and Git History

### Initial design and repository
- `/grill-with-ui` completed; 22 questions answered.
- Design doc and prototype written.
- Initial repo commit `fb90861` pushed to `main`.
- User supplied Git author identity during setup: `Errol Dee <erroldee1984@gmail.com>`. This is Git metadata, not a secret.
- Matt Pocock skills configured; setup commit `d47256b` was merged into `main`.
- `no-mistakes` v1.106.1 installed and initialized. It adds a Git remote named `no-mistakes` alongside `origin`; command `no-mistakes axi` drives its local gate. It checks a separate repo copy, reviews code, runs tests/docs/lint, then can push, open a PR and watch CI. It expects committed feature-branch work, not work on `main`.
- no-mistakes config was set to use `claude` with Sonnet. A backup file was saved at `~/.no-mistakes/config.yaml.bak-20261205`.
- Global Claude instructions are at `~/.claude/CLAUDE.md`.

### Issue #1 and PRs
- Feature branch `issue-1-project-setup`.
- PR #14: `https://github.com/erroldee1984/lunari/pull/14`; merged with merge commit `45dd32f`; issue #1 closed.
- PR #15: `https://github.com/erroldee1984/lunari/pull/15`; merged after all CI checks passed. It added Expo project ID/owner in `app.json` and corrected Supabase README command.
- Supabase project ref: `njepdqoijnpumhffqalz`.
- Owner reported `eas init` complete, `db push` worked and the app installed/opened on their Android phone.

### Current/last branch: local Android builds
- Branch: `chore/local-android-builds`.
- Commits: `a06dd9b` — `Build Android locally instead of on EAS cloud`, plus `HANDOFF.md` and `PROGRESS.md` committed on top for inclusion in the PR.
- Changes committed:
  - `package.json`: scripts:
    ```json
    "android:dev": "expo run:android",
    "build:android": "EAS_LOCAL_BUILD_WORKINGDIR=\"$HOME/.cache/lunari-eas-build\" npx --yes eas-cli@28.1.1 build --platform android --profile preview --local --output build/lunari-preview.apk",
    "install:android": "adb install -r build/lunari-preview.apk"
    ```
  - `.gitignore`: `build/`, `*.apk`, `*.aab`.
  - `README.md`: local Android build instructions and reason for work-dir override.
  - `CLAUDE.md`: Android builds local only; no cloud Expo build until owner approves.
  - `HANDOFF.md` and `PROGRESS.md`: cross-assistant handoff context, product decisions, and project progress committed on top of `a06dd9b`.
- The build script uses `~/.cache/lunari-eas-build` as the EAS build working directory because WSL `/tmp` is only a 4.4 GB RAM disk.
- Local Android preview APK generated: `build/lunari-preview.apk`, about 94 MB. It uses the same Expo-managed signing key as the app already installed on the owner's phone, so `npm run install:android` updates that installation.
- APK was installed and smoke-tested by the owner.
- `npm run check` passed: typecheck, lint, 4 Jest suites / 22 tests.
- Last assistant reported `main` clean and matching `origin/main`; no uncommitted/unpushed work in `main`.
- The local-build branch was not pushed and no PR was opened, following the owner's new standing instruction.
- No incomplete source file was identified in the final transcript. Verify live state.

## 8. Exact Stopping Point and Outstanding Work

At the end of the transcript (2026-12-05 16:39 UTC):
- The local Android build completed successfully with exit code 0.
- It generated `build/lunari-preview.apk` (94 MB).
- `npm run check` passed (typecheck, lint, 22 tests).
- Commit `a06dd9b` was created on `chore/local-android-builds`.
- The branch was **not pushed**; no PR was opened.
- The owner had not installed the APK.
- The owner had asked whether `main` contained uncommitted/unpushed changes; the assistant answered no, `main` was clean and in sync with `origin/main`.
- No issue #2 implementation had started.
- The assistant explicitly stopped at a state ready for `/no-mistakes`.

Current state (2026-12-12):
- The owner installed and smoke-tested `build/lunari-preview.apk`.
- `HANDOFF.md` and `PROGRESS.md` were committed on `chore/local-android-builds` on top of `a06dd9b` for inclusion in this PR.
- Running `/no-mistakes` on `chore/local-android-builds` to validate, push, and open the PR; issue #2 begins after this PR is merged.

No source file was recorded as partially written or left in a known incomplete state. The generated APK is an untracked-in-Git/ignored output artifact, not an incomplete source file. The prior background build attempts:
- One build was terminated when the previous Claude session ended.
- A subsequent attempt failed with exit code 1 because `/tmp` ran out of space.
- The final retry used `~/.cache/lunari-eas-build` and succeeded.

## 9. Commands, Errors and Outputs That Matter

### Project commands
```sh
npm install
npx expo start
npx expo start --web
npm run check
npm test -- --runInBand
npm run build:android
npm run install:android
npm run android:dev
npx supabase db push --remote
```

### Supabase error the owner encountered
Owner ran:
```sh
npx supabase db push
```
CLI tried the local database at `127.0.0.1:54322` and returned:
```text
Target: local stack (127.0.0.1:54322) · default; pass --remote for lunari (njepdqoijnpumhffqalz)
failed to connect to postgres: failed to connect to `host=127.0.0.1 user=postgres database=postgres`: dial error (connect ECONNREFUSED 127.0.0.1:54322)
Make sure Docker is running, then run: supabase start
To use the linked project instead, pass --remote.
```
This was not a bad Supabase link. The project was linked correctly; CLI v3 defaults to local DB. Correct command:
```sh
npx supabase db push --remote
```
Owner confirmed: "db push worked".

### Local Android build disk-space failure
- Default EAS local build temp directory was `/tmp`.
- On the owner's WSL environment, `/tmp` was a 4.4 GB RAM disk.
- Gradle failed with `No space left on device`.
- Fix: run the EAS local build with its work directory at `~/.cache/lunari-eas-build` (home disk had about 931 GB free in the recorded environment).
- Final retry succeeded (exit code 0), producing the 94 MB APK.
- A background task that attempted to restart the build failed with exit code 1 due to the disk-space issue; a later background task completed with exit code 0 after the work-directory change.

### Validation outputs
- `npm run check`: passed after local-build changes — typecheck, lint, 4 Jest suites, 22 tests.
- Expo health check during issue #1: all 20 checks passed.
- Android and web bundles compiled during issue #1.
- CI database job validated the baseline migration on a clean database; applied migrations = 1, migration files = 1.
- Web UI was inspected at phone and desktop sizes and matched the prototype.

### Technical gotchas/fixes recorded
- Supabase CLI v3 config is `supabase/config.jsonc`; remote push needs `--remote`.
- `@testing-library/react-native` v14 `render` and `fireEvent` are async; tests must `await` them.
- `expo-router/testing-library` provides `renderRouter`.
- `BottomTabBarProps` in the SDK did not expose `navigation`; use `navigateToTab(route.key)`.
- `expo-asset` was required for vector-icons tests.
- ESLint uses `eslint-config-expo/flat`.
- Fonts use `@expo-google-fonts` subpath imports.
- Expo app uses typed routes.
- Do not hand-edit generated native directories.

## 10. Known Risks and Open Questions

- Full household sharing of intimate cycle data is the user's chosen behavior, but conflicts with the brand pack's privacy guidance. It should be clearly disclosed during joining/onboarding.
- Supabase Free has no self-service restorable backups and can pause after inactivity. Weekly private backups must be implemented, monitored and restore-tested.
- Android battery optimization may delay reminders; onboarding should prompt users to exempt Lunari.
- Philippine public holidays can change or be announced at short notice; custom days off are the fallback.
- User expects AI-based cycle analysis later, but initial predictor is simple rules-based logic. Keep the server-side interface replaceable.
- The repository was public in the transcript. Treat secrets, OAuth credentials, Supabase connection strings and backup artifacts as private; never commit them.
- No evidence in the transcript that issue #2 or any core domain feature is implemented yet.

## 11. User Workflow Rules — Treat as Standing Instructions

1. **No automatic push or PR:** never push a feature branch or open a PR unless the owner explicitly asks at that time. Finish work as local commits and let the owner run `/no-mistakes`.
2. **No implementation on default branch:** if `/implement` is invoked on `main` or `master`, create/switch to a feature branch first. Warn before switching if there are uncommitted changes on the default branch.
3. **no-mistakes model:** the owner requested Sonnet for the agent model that no-mistakes launches. This was configured in Claude's `~/.no-mistakes/config.yaml`; this may not transfer to Gemini/Antigravity.
4. **Local Android builds:** use `eas build --local` only. Do not consume Expo's 15 monthly cloud builds until the owner explicitly says the project is close to launch and approves cloud builds.
5. **Branding:** use `lunari_brand_pack/` as the visual source of truth.
6. **Quality:** use `npm run check`; follow Expo SDK 58 docs; add Expo-compatible packages with `npx expo install`; do not hand-edit generated native directories.
7. **No surprise product changes:** preserve the decisions in this document and `docs/lunari-design.md`. Ask before changing full-sharing behavior, reminder behavior, planning rules or platform/build policy.

## 12. References

- GitHub repository: https://github.com/erroldee1984/lunari
- PR #14: https://github.com/erroldee1984/lunari/pull/14
- PR #15: https://github.com/erroldee1984/lunari/pull/15
- Supabase project ref: `njepdqoijnpumhffqalz`
- Main design: `docs/lunari-design.md`
- Prototype: `docs/lunari-visual.html`
- Brand source: `lunari_brand_pack/`
- Project guidance: `CLAUDE.md`, `docs/agents/`
