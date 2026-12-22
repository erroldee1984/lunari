# Lunari: design

Lunari is a private app for one family to track menstrual periods together. It is a single Expo (React Native) codebase. It ships as an Android app, installed from a free EAS link, and as a desktop web build. The backend is Supabase on the free tier: Postgres, Google sign-in, scheduled jobs and Edge Functions.

Each member has their own Google login. Everyone in the household sees all periods and details, and any Member can log and edit them (roles: [docs/household-roles-design.md](household-roles-design.md)). The dashboard opens with a shared month calendar showing one dot per member, followed by one card per member with their next estimated period.

All predictions come from one server-side **Predictor** that writes a `predictions` table. Version 1 is a fixed cycle: 26 days by default, editable per member. An AI predictor can later replace it behind the same table without touching any screen. Reminders begin 3 days before a predicted start and repeat daily until anyone logs the start. A planner finds **free days** (weekends, Philippine public holidays and custom days off on which none of the chosen members has a period) and ranks vacation windows inside a target date range.

The branded, clickable prototype, with phone and desktop views, is at [docs/lunari-visual.html](lunari-visual.html). The brand reference is `lunari_brand_pack/`.

## Terms

| Term | Definition | Avoid |
|---|---|---|
| **Member** | A person in the family whose periods Lunari tracks and predicts. Every member has their own login. Also the full-access **role**: only Members log, edit and set roles. | user, profile |
| **Planner (role)** | A view-only role in a household. A Planner isn't tracked and can use the Planner. Say "a Planner" for the person and "the Planner" for the feature. | viewer, guest, admin |
| **Household** | The family group whose members share one dashboard and one free-day planner. | team, group |
| **Cycle** | The span from the first day of one period to the first day of the next. 26 days by default, set per member. | period |
| **Period** | The days a member is menstruating, logged or predicted. These are the days that block activities. | cycle |
| **Predictor** | The swappable server-side component that turns a member's logged history into the next predicted period. It is "Fixed cycle v1" now and an AI model later. | algorithm, model |
| **Free day** | A weekend day, public holiday or custom day off on which no included member has a logged period, predicted period or buffer day. | safe day, clear day |
| **Plan** | An activity (swimming, a trip) with the list of members it includes. Lunari finds free days or windows for exactly those members. | event, outing |
| **Window** | A run of consecutive days inside a target date range, considered as a vacation candidate. | slot, period |
| **Sharing level** | Not a setting in v1. Joining a household means full sharing with every member (Q13, Q22). | privacy setting, permission |
| **Day log** | Per-day detail inside a period: flow intensity and symptom tags. | entry, record |

Related words used below:

- **Buffer day:** the day immediately before a predicted start and the day immediately after a predicted end.
- **Estimate:** any predicted date. It is always labelled as an estimate in the UI, per the brand voice.

## Why

In the user's words: *"I want to create a web and mobile application that my family will use to track their menstrual cycles. The app name is Lunari. The app dashboard should be able to show everyone's upcoming cycle based on a 26 day cycle. However in the future, I would like to integrate an AI analysis to help predict when the next cycle would be happening based on prior cycles, so prepare for this. I would also like to get a notification 3 days before next upcoming cycle and alerting everyday till I say that my cycle has started. I also need the app to tell me when would be the best time for us to go swimming or other activities based on the weekends or holidays that we all do not have any menstrual cycles on that day. Perhaps I can also provide a target range of dates and the app should help me identify the best dates to go on vacation."*

This design meets the stated goals as follows:

1. A shared dashboard of everyone's next period.
2. Predictions that can move from a fixed 26-day rule to AI without a rewrite.
3. Persistent reminders that stop only when the start is logged.
4. A planner for free weekend and holiday days, and for vacation windows in a chosen range.

## Locked decisions

Ratings use four axes:

- **UX:** how it feels to the person using it.
- **Correctness:** it works as intended, fits the system and is not a burden to maintain.
- **Risk:** what can go wrong and how badly, including lock-in.
- **Cost:** the recurring bill each time it runs, never build effort.

The chosen option is in bold.

### Q1: Accounts: every member has their own login, and anyone may log for anyone

**Decision:** option **B**, with one change from the user: *"I would also like everybody to have the ability to log periods for other family members."*

- Every member signs in with their own account.
- Any member of the household can create, edit and end a period for any other member.
- Every period and day log records `logged_by` and `updated_by`. The app shows who logged an entry ("last logged by Lyn").
- Reminders go to members' own devices (see Q5).

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. One admin account (the user) records everyone; only the admin gets reminders | mixed | good | mixed | good |
| **B. Every member has their own login (amended: anyone may log for anyone)** | mixed | good | good | good |
| C. Hybrid: admin-managed members without logins, claimable later | good | mixed | good | good |

Rejected options:

- **A lost** because reminders would reach only one phone, while each member needs their own nudge.
- **C was the recommendation.** It works on day one before everyone has installed the app. The user preferred real logins for everyone from the start.

The amendment captures C's main benefit, someone else logging for a member, without C's ownership-transfer rules. Its weakest axis is UX: every member must install the app and sign in before they get reminders. A member who never signs in can still be tracked, because others log for them, but receives no notifications.

### Q2: Platform: Expo (React Native) for native apps plus a web build

**Decision: B. Expo / React Native**, one codebase:

- an Android app (see Q15);
- a desktop web build via Expo web (react-native-web), drawn in the prototype's *Desktop web* view.

Push notifications go through Expo Push (FCM on Android).

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. PWA, web push for reminders | mixed | good | mixed | good |
| **B. Expo / React Native: native apps plus web from the same code** | good | good | good | mixed |
| C. Web app only, reminders by email or chat message | mixed | mixed | good | good |

Rejected options:

- **A was the recommendation**, to avoid app stores and Apple's fee. Once Q15 established the family is all Android, B's cost concern largely disappeared: Android installs from a free EAS link. B also gives more dependable notifications with action buttons (*Started today*, *Not yet*).
- **C lost** because email or chat reminders cannot carry one-tap actions and are easy to miss.

The weakest remaining axis is cost. If anyone later moves to iPhone, they need the Apple Developer Program ($99/year) and TestFlight.

### Q3: Where the data lives (resolved by Q4)

**Decision: A. a managed backend**, with the user's note: *"A, but I would like to use a free option like MongoDB free tier for now."* Q4 followed up on the MongoDB wish, and the user then chose **Supabase on its free tier**. The final answer is a managed backend on Supabase free.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Managed backend (Supabase: Postgres, auth, row-level security, scheduled functions), free tier** | good | good | mixed | good |
| B. Self-hosted on a home server (Postgres + API in Docker), via a tunnel | mixed | good | mixed | good |
| C. Device-only storage, synced peer-to-peer | poor | poor | mixed | good |

Rejected options:

- **B lost** because reminders and remote access would depend on the home network and server staying up.
- **C lost** because it cannot run server-side reminders or a reliable shared dashboard.

A's weakest axis is risk. Health data sits with a third party (encrypted at rest), and free-tier terms can change. Supabase's Postgres is portable, and Supabase can be self-hosted later if needed.

### Q4: Backend stack: Supabase free tier

**Decision: C. Supabase free tier**, which supersedes the MongoDB Atlas idea from Q3. Supabase provides:

- Postgres with row-level security;
- Supabase Auth, with Google sign-in (Q17);
- Edge Functions for the Predictor (Q7) and push sending;
- scheduled jobs (`pg_cron` / scheduled functions) for reminders and nightly recomputation.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. MongoDB Atlas M0 + TypeScript API on Vercel Hobby (one daily cron) + Better Auth in MongoDB | good | good | mixed | good |
| B. MongoDB Atlas M0 + the same API, sign-in through Clerk | good | good | mixed | good |
| **C. Supabase free tier (Postgres + auth + scheduled jobs in one service)** | good | good | mixed | good |

Rejected options:

- **A was the recommendation** only because the user had asked for MongoDB. MongoDB Atlas M0 is just a database; Atlas App Services, which used to provide auth, functions and triggers, reached end of life in 2025. A therefore needed a separate API host, a separate auth library and our own wiring.
- **B lost for the same reason, and adds a second vendor holding identities.**

C bundles all three pieces in one free service. Its weakest axis is risk:

- the free tier gives no self-service backups (mitigated by Q21);
- the free tier pauses a project after about a week without activity (daily family use and the reminder job should prevent this);
- the terms could change.

### Q6: Period extent: log start and end; per-member period length; one buffer day each side

**Decision: B.**

- Members log a start date and an end date. The end can be filled in later while a period is "still going".
- Each member's period length is the mean of their completed logged periods, rounded, with a default of 5.
- While a period has no end yet, it is assumed to last the member's usual length.
- Predicted periods get one buffer day before the start and one after the end.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Log start only; every period a fixed 5 days for everyone | good | poor | mixed | good |
| **B. Log start and end; per-member length (default 5) learned from history; buffer day either side of predictions** | good | good | good | good |
| C. Log every period day individually | poor | good | good | good |

Rejected options:

- **A lost** because a fixed length makes the planner wrong for anyone whose periods are shorter or longer.
- **C lost** because tapping every day is a chore with no planning benefit over start and end.

B is best or tied on every axis. Its one cost: a forgotten end date must be corrected by someone. Until then, the member's usual length is assumed. Start and end history is exactly what a future AI Predictor needs.

### Q7: One server-side Predictor writing a `predictions` table

**Decision: B.** A single Predictor runs server-side as a Supabase Edge Function. It recomputes a member's predictions whenever one of their periods is inserted, updated or deleted (database trigger or webhook), and nightly for everyone. The dashboard, the reminders and the planner read **only** the `predictions` table. They never compute dates themselves.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Each screen computes the next period in the app | good | poor | poor | good |
| **B. One server-side Predictor writes a predictions table; everything else reads it** | good | good | good | good |
| C. Same as B, computed on demand without storing | mixed | good | mixed | mixed |

Rejected options:

- **A lost** because three features would each own a copy of the prediction logic, and swapping in AI would mean changing all three.
- **C lost** because an AI Predictor would be called on every screen view: slower, and a recurring API bill.

B is best on every axis.

**Implementation shape.** This is the AI seam.

- Predictor contract: `predict(member, history, settings) -> [{ predicted_start, predicted_end, buffer_before_days, buffer_after_days, confidence?, predictor, predictor_version }]`. It returns the next 4 cycles.
- `history` is all of the member's periods with their day logs (flow, symptoms, note).
- `settings` are the member's cycle length and period length.
- **Fixed cycle v1** (see Q8):
  - next start = last logged start + the member's cycle length;
  - end = start + period length − 1;
  - one buffer day each side;
  - the following cycles repeat at the cycle length.
- **Overdue rule:** if the predicted start has passed and no new start is logged, the estimate is held at *today* and the app shows "about N days past the estimate" until someone logs a start.
- Each prediction row stores `predictor` and `predictor_version`. A later AI Predictor can run in shadow mode: write rows with its own version, then compare them with what actually happened before switching it on.
- The AI Predictor reads history server-side, so it never needs client changes.

### Q13: Sharing: joining the household means full sharing

**Decision: A, chosen by the user against the recommendation.** Every member of the household can see and edit every member's periods. Q22 extends this to flow, symptoms and notes. Row-level security scopes all data to the household: nobody outside it can read anything. Inside the household, there are no per-member restrictions.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Joining the household means full sharing: everyone sees and can log everyone's periods** | good | good | poor | good |
| B. Each member picks a sharing level on joining (Full / Planner-only / Nothing) and can change it | good | good | good | good |
| C. Planner-only by default; full sharing switched on per member, per viewer | mixed | good | good | good |

Rejected options:

- **B was recommended.** It would have honoured the brand pack's *Product trust* rule, "Never imply that family members can see one another's details without explicit permission", while still letting most members choose Full. The user preferred no sharing settings for this family.
- **C lost** for its per-viewer complexity.

A's weakest axis is risk, here meaning "hard to undo socially" rather than "could break". A member who later wants privacy has no option short of leaving the household. Mitigations kept in the design:

- the joining screen states plainly that everything is shared with the household;
- every entry shows who logged it;
- each member can export or delete their own data (Q21).

### Q15: Distribution: everyone is on Android; free EAS install link

**Decision: A.** The family all uses Android phones. Builds go out through EAS internal distribution as an install link. There is no Play Store listing, and Apple's fee does not apply.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Everyone on Android: free EAS install link, no store listing** | good | good | good | good |
| B. At least one iPhone: Apple Developer Program + TestFlight, EAS link for Android | good | good | good | mixed |
| C. At least one iPhone, no Apple fee: iPhone members use the web build, email reminders | mixed | mixed | mixed | good |

Rejected options:

- **B and C** only apply if someone uses an iPhone, which nobody does today.

A is best on every axis. If an iPhone joins later, B is the path. The web build already works for them without push in the meantime.

## Routine choices

- **Q5: who gets reminders (B).** Each member always gets reminders about their own period. A member can also follow other members (for example, a parent follows a younger member) to get the same reminders about them. Reminders about a member stop for everyone as soon as *anyone* logs that member's start.
- **Q8: cycle length for Fixed cycle v1 (B).**
  - Each member has a cycle length, default 26 days, and any member can edit it in Settings.
  - Averaging the last 6 logged cycles is deferred to a possible second Predictor, to be compared with v1 using the stored predictor versions.
- **Q9: what counts as an activity day (A).** Weekends, plus public holidays imported yearly, plus custom days off the household adds (school breaks, leave days, each with a label and who added it).
- **Q10: holiday country.**
  - **Philippines** public holidays, from the free Nager.Date API (`date.nager.at`, endpoint `/api/v3/PublicHolidays/{year}/PH`), imported yearly into a `holidays` table, with a manual refresh.
  - The Philippines often proclaims special non-working days at short notice. These are added as custom days off, or by a re-import.
- **Q11: who must be free (B).** Each Plan picks who is coming, default everyone. A day counts only if every included member has no logged period, no predicted period and no buffer day on it.
- **Q12: vacation finder ranking (B).** Inputs: a from date, a to date and a trip length in days (1–21). For every window of that length inside the range:
  - **Score:** 1 per period day (logged or predicted) and 0.5 per buffer day, summed over included members and days.
  - **Sort order:** score ascending, then the number of weekend or holiday days descending (fewer leave days needed), then the earliest start.
  - **Shown:** the top 5 windows, spread out so that starts are at least 2 days apart. Each shows "Everyone free" or "N period days + M buffer", how many weekend or holiday days it has, the leave days needed, and each conflict by name ("Carla: Dec 28 · buffer only").
  - **No perfect window:** the best-ranked windows are still shown.
- **Q14: reminder behaviour (A).**
  - **Timing:** from 3 days before the predicted start, one push per day at the member's reminder time (default 08:00, in the member's time zone), until anyone logs the start.
  - **Actions:** for Members, the notification has *Started today*, which logs a start dated today straight from the notification, and *Not yet*, which does nothing and asks again tomorrow. Planners get the text only (see [docs/household-roles-design.md](household-roles-design.md)).
  - **Wording:** before the date, "estimated to start in about N days (date)". On the day, "may start today (estimate)". After the date, "about N days past the estimate. Has it started?"
  - **Corrections:** a "started on another day" path in the app handles a start that was not logged on the day.
  - **No cap:** reminders never stop on their own.
  - **Delivery:** a Supabase scheduled job runs every 15 minutes and sends due reminders through Expo Push, keeping a `reminder_log` so no member gets two on the same day.
- **Q16: dashboard (user's own answer).** The shared month calendar comes first, at the top. Member cards follow directly below it. Each card shows:
  - the member's status: "Next period in about N days · est. Dec 9–13" with an *estimate* tag, "On period · day 3", or "about N days past the estimate";
  - a reminder indicator when daily reminders are active;
  - cycle length, usual period length and who last logged;
  - a *Log start* or *Log end* button.

  There is no timeline and no "next free days" panel on the dashboard. Free days live in the Planner.
- **Q17: sign-in and joining (A).**
  - Sign in with Google through Supabase Auth.
  - The first member creates the household. Others join with a 6-character invite code or a share link, and choose their role: *I track my cycle* (Member) or *I'm just planning* (Planner).
  - One household per member in v1.
- **Q18: activity suggestions (A).** Only when asked: open the Planner, set up a Plan, see the days. There are no proactive suggestion pushes.
- **Q19: calendar marks (A).**
  - One small dot per member under the date: filled for logged, hollow ring for predicted, faint dashed ring for buffer.
  - Free days (for all members) get a Blush background.
  - Holidays and custom days off are underlined. On desktop their name shows in the cell.
  - Today has a Berry outline.
  - Tapping a day opens a panel listing each member's status that day, whether it is a free day, and a *Log period on this day* button.
- **Q20: extra logging for the future AI (A + B + C).**
  - An optional free-text note per period.
  - Flow intensity per day (Light / Medium / Heavy).
  - Symptom tags can be period-wide or dated; existing period-wide tags are not assigned to dates. The prototype offers Cramps, Headache, Bloating, Tired, Mood swings, Back pain and Acne.
  - All of these are optional.
- **Q21: backups and data rights (A).**
  - A weekly GitHub Action in a private repository runs `pg_dump` against the Supabase database and stores the dump somewhere private the user owns. The connection string is a GitHub secret.
  - The in-app *Export my data* (CSV of the member's periods and day logs) and *Delete my data* (with confirmation) are available to each member.
  - Settings shows the last backup time.
- **Q22: visibility of flow, symptoms and notes (A, against the recommendation).** Same as dates: everyone in the household sees and can edit them.
- **Visual feedback: member colours.**
  - Each member has a colour, chosen from 8 brand-compatible options: Berry `#C65F86`, Plum `#705260`, Lavender `#8E7CC3`, Teal `#3F8F8C`, Coral `#D9785F`, Gold `#B8892E`, Sky `#4F86C6`, Sage `#6E9A5B`.
  - It is changed by tapping the member's ring on Home, or in *Settings → Members & colours*.
  - A colour already used by another member is unavailable, so dots stay distinct.
  - The colour is stored on the member and is the same on every device. Any Member can change anyone's colour (Q13; Planners are view-only).
- **Visual feedback: desktop web layout.** The web build uses:
  - a left sidebar (logo, *Log a period*, Home, Planner, History, Settings);
  - the calendar first, with larger cells, then the member cards in a row of four;
  - the Planner in two columns (Plan on the left, results on the right);
  - Settings in two columns;
  - centred dialogs instead of bottom sheets.
- **Visual feedback: calendar sizing.** Calendar columns have fixed, equal widths (`minmax(0, 1fr)`). Holiday names wrap onto at most two lines inside the cell and are trimmed after that, with the full name on hover, so the calendar never resizes.
- **Branding.** Every UI surface follows `lunari_brand_pack/`:
  - colours: Baby Pink `#F8C6D6`, Blush `#FCE8EF`, Dusty Rose `#EFA5BE`, Berry `#C65F86` for primary actions, Muted Plum `#705260` for text, Warm Ivory `#FFF9FA` for backgrounds;
  - fonts: Nunito Sans for headings and Inter for body text;
  - radii: 12, 18 and 28 px, and pill;
  - primary buttons Berry with white text; secondary buttons white with a Berry outline;
  - the crescent symbol and app icon from `logos/` and `app-assets/`;
  - copy that is warm, plain and always labels predictions as estimates.
- **Screens** (as in the prototype): Home, Planner, History (every logged period, newest first, with who logged it, flow, symptoms and note), Settings, and a global *Log a period* action.
  - Settings covers the invite code, members and colours, cycle lengths, the reminder time and follows, custom days off, the holiday country, backup status, and export and delete.

### Data model (Postgres, all tables scoped to a household by row-level security)

- `households(id, name, invite_code, holiday_country default 'PH', created_at)`
- `members(id, household_id, auth_user_id, display_name, role default 'member', color, cycle_length default 26, period_length_override null, reminder_time default '08:00', timezone default 'Asia/Manila', created_at)`
- `follows(follower_member_id, followed_member_id)`. A member's own reminders are implicit.
- `periods(id, member_id, start_date, end_date null, note null, logged_by_member_id, updated_by_member_id, created_at, updated_at)`
- `period_days(period_id, date, flow null check in ('light','medium','heavy'))`
- Period-wide and dated symptom tables: see `supabase/migrations/20261221010000_period_log_deletion.sql` and earlier migrations for their schema.
- `predictions(id, member_id, cycle_index, predicted_start, predicted_end, buffer_before_days, buffer_after_days, days_late, confidence null, predictor, predictor_version, based_on_period_id, computed_at, is_active)`
- `holidays(country, date, name, source, imported_at)`
- `custom_days_off(id, household_id, date, label, added_by_member_id)`
- `plans(id, household_id, name, member_ids uuid[], created_by_member_id)`. Saved Plans are optional; the planner also works without saving.
- `push_tokens(member_id, expo_push_token, device_label, updated_at)`
- `reminder_log(member_id_recipient, member_id_about, date, sent_at, action null)`

The free-day check and the vacation ranking run on the client from `predictions`, `periods`, `holidays` and `custom_days_off`. The data is small, a few members over a few months. They are pure functions with unit tests.

## Verified facts

- The repository was empty at design time: no commits yet. Everything is greenfield.
- `date.nager.at` lists the Philippines (`PH`) among its available countries. Its 2026 public-holiday list for PH includes New Year's Day, Chinese New Year (Feb 17), Maundy Thursday (Apr 2) and Good Friday (Apr 3), among others. Checked 2026-12-05.
- The brand pack `lunari_brand_pack/` contains:
  - `README.md`, with the palette, typography, UI direction, voice and the *Product trust* section;
  - `tokens/lunari.css` and `tokens/lunari-design-tokens.json`, with colours, radii 12/18/28/999 px and spacing 4/8/16/24/32 px;
  - `logos/lunari-symbol-original-upscaled.png` (1072×824) and `logos/lunari-wordmark-lockup.png`;
  - `app-assets/lunari-app-icon-1024.png`;
  - `brand-board/lunari-brand-board.png`.

## Risks

- **Full sharing goes against the brand's privacy promise (Q13, Q22).** The brand pack says members should never see one another's details without explicit permission. The design shares dates, flow, symptoms and notes with the whole household by default, with no opt-out short of leaving. Keep the consent statement on the joining screen honest. If a member asks for privacy later, B from Q13 (sharing levels) is the ready-made fix and needs only row-level security rule changes.
- **Free-tier dependence.**
  - Supabase free projects pause after about a week of inactivity, and there are no self-service backups.
  - Free-tier terms can change.
  - Q21's weekly dump is the safety net; check it actually runs and restores.
- **Health data with a third party.** Supabase stores the data, encrypted at rest. The backup dumps must be stored privately and ideally encrypted. The GitHub repository holding the Action must be private.
- **Notification delivery on Android.** Battery optimisation on some Android brands can delay or drop scheduled pushes. During onboarding, ask members to exempt Lunari from battery optimisation and to allow notifications. Also show the reminder state in the app (the 🔔 indicator on the member card), so a missed push is not the only signal.
- **Predictions are estimates.** A fixed 26-day rule will be off for some members.
  - The buffer day and the "estimate" labelling reduce over-promising.
  - The planner may still suggest a day that a period then lands on.
  - Per-member cycle lengths (Q8) and, later, the AI Predictor improve this.
- **Holiday data gaps.** The Philippines proclaims special non-working days late. The yearly import can miss them until someone adds a custom day off or re-imports.
- **Time zones.** Reminders use each member's time zone. A member who travels will get reminders at home-time unless the app updates the time zone from the device.
- **Members who never install the app.** They can be tracked through others' logs but receive no reminders.
- **Expo web parity.** Some native-only modules (notifications, secure storage) behave differently on web. The web build gets no push reminders; it is a viewing and logging surface.

## Deferred

No question was deferred. These items were explicitly left for later, with what would bring them back:

- **AI Predictor.** Prepared by Q7's contract and stored predictor versions. Revisit once each member has roughly 6 or more logged cycles.
- **Averaging Predictor (Q8 option C).** A natural second Predictor, to be compared against Fixed cycle v1 before switching.
- **iPhone support (Q15 option B).** Reopens if anyone in the family uses an iPhone.
- **Per-member sharing levels (Q13 option B, Q22 option B).** Reopens if any member wants privacy.
- **Proactive activity suggestions (Q18 options B and C).** Reopens if planning only on request proves too passive.

## Open threads

None. Every question was answered. The three pieces of feedback on the visual (member colours, a desktop web view, wrapping holiday names) were all applied and are recorded under Routine choices.
