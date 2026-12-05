# Lunari

A private app for one family to track menstrual periods together: a shared calendar of everyone's next estimated period, reminders, and a planner for free weekends, holidays and vacation dates.

- Design: [docs/lunari-design.md](docs/lunari-design.md)
- Clickable prototype: [docs/lunari-visual.html](docs/lunari-visual.html)
- Brand: [lunari_brand_pack/](lunari_brand_pack/)
- Work items: GitHub issues on this repository

## Stack

- **App:** Expo (React Native) with Expo Router: one codebase for the Android app and the desktop web build.
- **Backend:** Supabase (Postgres with row-level security, Google sign-in, Edge Functions, scheduled jobs).
- **Android distribution:** Expo Build (EAS) internal distribution: an APK shared as an install link, no Play Store.

## Develop

Requirements: Node 24 or later and npm.

```sh
npm install
npm run web        # desktop web build at http://localhost:8081
npm run android    # Android (emulator or device)
npm run check      # typecheck + lint + tests
```

Code lives in `src/`: routes in `src/app/` (Expo Router), the navigation shell in `src/shell/`, shared UI in `src/components/`, brand tokens in `src/theme/`. Tests live in `__tests__/`.

## Database

Migrations live in `supabase/migrations/` and are applied in order from a clean database. Running the database locally needs Docker.

```sh
npm run db:start   # local Postgres with all migrations applied
npm run db:reset   # rebuild from scratch
npm run db:lint    # schema lint
```

CI starts a clean database and applies every migration on each push.

## One-time setup (needs the project owner's accounts)

These steps need logins that can't live in the repository:

1. **Supabase project.** Create a free project at supabase.com, then link and push migrations:
   ```sh
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push --remote   # without --remote, CLI v3 targets a local database
   ```
2. **Expo account and Android install link.**
   ```sh
   npx eas-cli@latest login
   npx eas-cli@latest init                       # adds the project id to app.json
   npx eas-cli@latest build -p android --profile preview
   ```
   The build page gives an install link and QR code for family phones. By default anyone with that link can download the APK; turn on sign-in for internal builds in the Expo project settings if you want to restrict it.
