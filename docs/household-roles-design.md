# Household management, deleting logs, and roles

Lunari gets two **roles** for each person in a household: **Member**, the full-access role whose periods are tracked, and **Planner**, a view-only role that isn't tracked and can use the Planner. Any Member can set anyone's role, people choose their role when joining, and a household always keeps at least one Member. Becoming a Planner hides a person's period data rather than deleting it; leaving the household deletes it. The rules are enforced in the database, not just hidden in the app.

People can also:

- rename themselves (only themselves) and rename the household;
- leave the household (the last Member must hand over first, and the last person leaving deletes the household);
- delete a whole period entry from its log form, or clear one day's log from the day screen, after a confirmation that names whose data it is.

Planners can add and remove custom days off, rename themselves and the household, leave, and follow Members' period reminders, which reach them without the *Started today* and *Not yet* buttons. Everything lives in the existing Settings cards. A Planner's app hides the centre *+* and every edit control, and Home shows a small *Planner · view only* label.

## Terms

- **Member**: a person in a household whose periods Lunari tracks, with their own login. It is also the name of the full-access role. *Avoid:* user, profile.
- **Planner (role)**: a view-only role in a household. A Planner isn't tracked and can use the Planner. *Avoid:* viewer, guest, admin. Don't confuse it with **the Planner** tab and feature, which keep their names. Say "a Planner" for the person and "the Planner" for the feature.
- **Role**: Member or Planner, exactly one per person per household.
- **Period entry**: one logged period (start, optional end, note) together with its day logs. *Avoid:* record, event.
- **Day log**: per-day detail inside a period: flow and symptom tags. *Avoid:* entry, record.
- **Leave (the household)**: removing yourself from your household, which deletes your data. *Avoid:* quit, exit, remove account. Leaving is not signing out.

The existing glossary in `docs/lunari-design.md` (Household, Cycle, Period, Free day, Plan, and the rest) still applies. Update its **Member** entry to mention the role, and add **Planner (role)**.

## Why

The owner asked for:

- "the ability to rename myself, rename the household name, and leave the household";
- "the ability to delete log entries";
- "the ability to assign roles. There should only be 2 roles. either a member or a planner. The planner role is a view only role and has the ability to use the Planner function of the application."

When this was written every person was a tracked member with full edit rights; roles and their enforcement have since been added (`set_member_role`, migration `20261222010000_roles.sql`). Names, deleting individual period entries or day logs, and leaving a household are available in the app (see the [README](../README.md)).

## Locked decisions

### 1. A Planner is not tracked (Q1)

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Not tracked** | **good** | **good** | **mixed** | **good** |
| B. Tracked but read-only | mixed | mixed | mixed | good |
| C. Tracking as a separate switch | mixed | good | good | good |

**Decision: A.** A Planner has:

- no periods, no card on Home, no colour shown on cards, no cycle length, and no *YOU* card;
- no reminders about themselves, though they can follow others (routine choice Q12);
- no place in Free-day blocking, and Plans can't include them.

They see everyone's cards, the calendar and History, all read-only, and they use the Planner.

Why the others lost:

- **B lost** because a tracked person would depend on others to log every period, which fights the reminder buttons.
- **C lost** because it adds a third concept when exactly two roles were asked for.
- **A's weakest axis is risk, meaning hard to undo:** the role carries two meanings at once (what you can do, and whether you're tracked). A Planner who later needs tracking switches to Member, and their data comes back (decision 4).

### 2. Leaving deletes the leaver's data (Q2)

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Delete it all** | **good** | **good** | **mixed** | **good** |
| B. Leave the data behind as a former member | mixed | mixed | poor | good |
| C. Take the data to the next household | good | mixed | mixed | good |

**Decision: A.** Leaving deletes:

- the person's member record;
- their periods, day logs and predictions;
- their reminder follows (both directions), reminder devices and reminder logs.

Other people's periods that they logged or last edited stay, with *logged by* and *updated by* cleared (the foreign keys are already `on delete set null`). Custom days off they added stay, with the added-by reference cleared or set to null.

A confirmation screen says the deletion can't be undone and offers *Export my data* first. Afterwards the person is still signed in with no household, so Lunari sends them to onboarding to create or join one.

Why the others lost:

- **B lost** because it keeps someone's health history in a group they deliberately left.
- **C lost** because carrying data across households is something no other part of Lunari does.
- **A's weakest axis is risk, meaning hard to undo:** a mistaken tap is permanent. The confirmation and the export offer guard against it.

### 3. Any Member can set anyone's role (Q4)

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Any Member sets anyone's role; at least one Member always** | **good** | **good** | **mixed** | **good** |
| B. A new Owner who alone sets roles | mixed | mixed | mixed | good |
| C. Everyone sets only their own role | mixed | good | good | good |

**Decision: A.** Any Member can change any person's role, their own included. Planners can't change roles, even their own: to become tracked again, a Member switches them. The database refuses any change that would leave the household with **no Members**. Role changes are visible to everyone through the role chips in Settings.

Why the others lost:

- **B lost** because it adds a third kind of person, plus hand-over and leaving rules, for one household. It also breaks the equal, full-sharing trust Lunari is built on.
- **C lost** because a Planner who wants to be tracked couldn't become one, since Planners can't set roles.
- **A's weakest axis is risk:** any Member can make someone else a Planner, which stops their tracking. It's visible, not blocked, and decision 4 makes sure no data is lost.

### 4. Becoming a Planner hides data; becoming a Member again restores it (Q7)

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Kept but hidden** | **good** | **good** | **good** | **good** |
| B. Deleted | mixed | good | poor | good |
| C. Blocked while they have periods | poor | good | good | good |

**Decision: A.** When a Member becomes a Planner, their periods and day logs stay stored but disappear from the app: no card, no calendar marks, no History entries. Their predictions stop counting (the dashboard, Free days and the Planner ignore them), their own reminders stop, and Plans can't include them.

Switching back to Member brings everything back and recomputes their predictions. The hidden data is still theirs: *Export my data* includes it, and *Delete my data* and Leave both delete it.

Why the others lost:

- **B lost** because someone else can change your role (decision 3), so deleting on role change would let one tap by another person wipe years of health data.
- **C lost** because it turns a role change into a cleanup chore.
- **A is best on every axis.**
- **Implementation note:** prefer filtering by role (predictions, reminders, dashboard queries and RLS read paths exclude non-Members' tracked data) over moving rows, so switching back is instant and lossless.

### 5. View-only is enforced in the database (Q10)

| Option | User experience | Technical correctness | Risk | Recurring cost |
|---|---|---|---|---|
| **A. Enforced in the database and hidden in the app** | **good** | **good** | **good** | **good** |
| B. Only hidden in the app | good | poor | poor | good |

**Decision: A.** Row-level security and the security-definer RPCs check the caller's role.

**Only Members may:**

- insert, update or delete periods, `period_days` and `period_symptoms`;
- change cycle length or period length override;
- change anyone's colour (added during implementation: a Planner is view-only, and colours were on neither list);
- set roles;
- log from reminders (`log_period_start_from_reminder`, `save_period`);
- delete anyone's period entry or day log.

**Everyone, Members and Planners alike, may:**

- read the household's visible data;
- rename themselves (own row only, see routine choice Q8);
- rename the household;
- add and remove custom days off;
- set their own reminder time and follows (follows only target Members);
- leave;
- export and delete their own data.

The app hides everything a Planner can't use. Add a SQL test per role for every rule above.

- **B lost** because the APK is public and the Supabase anon key is in it. A rule that only exists in the interface isn't a rule, and every Lunari rule so far is enforced by row-level security.
- **A is best on every axis.** The cost is a database test per role.

## Routine choices

- **Deleting log entries (Q3):** two actions, both behind a confirmation. Predictions recompute after each, as they already do on any period change.
  - *Delete period* on a period's log form (reached from History or Home; the *Delete* button in the form's header), which deletes the period entry and its day logs.
  - *Clear this day* on the day screen, which deletes that day's flow and symptoms and leaves the period.
  - No swipe-to-delete in History.
- **Joining picks the role (Q5):** the join screen asks *I track my cycle* (Member) or *I'm just planning* (Planner). It can be changed later by a Member (decision 3). The household creator always starts as a Member. Keep the existing `join_household(text, text, text)` signature working and add a new RPC or overload that takes the role. The OTA migration rule forbids changing an RPC signature phones still call, and the old one defaults to Member.
- **What a Planner can change (Q6):**
  - add and remove custom days off;
  - rename themselves;
  - leave the household;
  - rename the household. The owner chose this beyond my recommendation, which was to keep household renaming for Members.
- **Who can rename whom (Q8):** see the [README](../README.md) for current rename permissions. Planners have the same household rename permission.
- **The last Member leaving (Q9):** the last Member can't leave while Planners remain. They're told to make someone a Member first, and the database refuses it too. The last person in a household can leave, and the household is then deleted: its name, its invite code (so nobody can join it later) and its custom days off.
- **Whose periods a Member can delete (Q11):** anyone's, the same as editing, behind a confirmation that names the person and the date, such as *Delete Carla's period starting Dec 3?*. Deletion can't be undone.
- **Planner reminders (Q12):** a Planner can follow Members and set their own reminder time. Their reminders carry the text only, with no *Started today* or *Not yet*. Each reminder push carries `data.canLog`, `false` for a Planner, and the same silent-push background task then shows it without actions (migration `20261223010000_planner_reminders.sql`). The server also refuses a Planner's *Started today*, per decision 5.
- **Settings layout (Q13):** everything stays in the existing cards, following the card-and-row look of `docs/lunari-visual.html`.
  - Tap the household name row to rename the household.
  - Your own row in the members list has *Edit name*.
  - Each person's row shows a *Member* or *Planner* chip, which Members can tap to switch.
  - Planners' rows show no colour swatch or cycle stepper.
  - *Leave household* is a quiet red text button next to *Sign out* at the bottom, opening the confirmation from decision 2.
- **A Planner's app (Q14):** the same tabs with the centre *+* hidden, opening on Home.
  - Log, edit, *Delete period* and *Clear this day* are hidden everywhere.
  - There's no *YOU* card for the Planner.
  - A small *Planner · view only* label sits under the household name on Home.

## Verified facts

Checked in the code, not asked:

- **No owner or admin exists.** All Members in a household are equal. Everyone can read the household's periods and any Member can edit them (full sharing; `docs/lunari-design.md` lets someone log for another member).
- **The database already allows renaming and deleting:**
  - `households.name` is updatable by anyone in the household (`grant update (name, holiday_country)` plus the `households_update_own` policy);
  - `members.display_name` is restricted to the caller's own row by the rename trigger;
  - periods can be deleted by any Member (`grant select, delete on public.periods`, `periods_delete_household`);
  - `period_days` and `period_symptoms` have delete policies, and day logs cascade from periods.
- **Data deletion in the app:** delete-period, clear-day, *Leave household* (see the [README](../README.md)), and *Delete my data* (`delete_my_period_data()`, which deletes all of the caller's periods and predictions).
- **Roles:** `members.role` (`member` by default, or `planner`) is chosen when joining (`join_household_with_role`, migration `20261223000000_join_with_role.sql`) and afterwards changes only through `set_member_role(uuid, text)`. The period and day-log write policies, a trigger on cycle settings and colours, and `log_period_start_from_reminder` refuse Planners. `leave_household()` and `set_member_role` refuse to leave a household without a Member.
- **Hidden data (decision 4):** the read policies on periods, day logs and predictions, the existing-row checks on period and day-log writes, and `private.due_reminders` leave out Planners (`private.tracked_member_in_household`). Adding or reassigning a period to a Planner, new follows of one, and *Started today* for one are refused, scoped to the caller's household. A trigger recomputes predictions on switching back (migration `20261222020000_hide_planner_data.sql`).
- **Tables:** `members` has `household_id`, a unique `auth_user_id`, `display_name`, `color`, `cycle_length`, `period_length_override`, `reminder_time` and `timezone`. Plans aren't stored (the Planner works them out in the app). Custom days off are stored in `public.custom_days_off`.
- **RPCs:** `create_household`, `join_household` (always a Member; kept for older app versions), `join_household_with_role`, `preview_household_invite`, `leave_household`, `set_member_role`, `save_period`, `log_period_start_from_reminder`, `set_my_reminder_time`, `set_my_reminder_follow`, `get_my_reminder_follows`, `register_reminder_device`, `unregister_reminder_device`, `export_my_period_data`, `delete_my_period_data`, `get_backup_status` and `refresh_holidays`.
- **Release rules (OTA design):** migrations are applied before OTA updates and may only add things. So:
  - the role column defaults to `member` (every existing person becomes a Member);
  - existing RPC signatures stay working;
  - phones on older code keep working, and a Planner on an old APK sees buttons the database then refuses.

## Risks

- **Role changes by others:** a Member can make someone a Planner, stopping their tracking and reminders. It's visible and reversible (decision 4) but not blocked.
- **Irreversible deletes:** Leave, *Delete period* and *Clear this day* can't be undone. Confirmations name what and whose; Leave offers export first.
- **Hidden-but-stored data:** a Planner's former periods still exist. Every read path (Home, calendar, History, the Planner, predictions, reminders, export) must apply the role filter consistently, or hidden data leaks into views or Free-day blocking. Cover each with tests.
- **Old app versions:** until everyone runs code that knows roles, a Planner on an old APK sees logging buttons that fail with a permission error. The app should show that error politely.
- **Planner renaming the household:** the owner allowed this, so a Planner can change a shared name. It's visible to all, not blocked.
- **Planners removing custom days off:** a Planner can remove a day off a Member added, changing Free days for everyone. It's visible, not blocked.

## Deferred

None.

## Open threads

None.
