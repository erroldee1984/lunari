-- Lunari baseline migration.
--
-- Later tickets add the app tables (households, members, periods, predictions,
-- ...; see docs/lunari-design.md, data model). Rules every migration follows:
--   * every app table in `public` enables row-level security and is scoped to
--     the caller's household;
--   * helper functions used by RLS policies live in the `private` schema, which
--     is not exposed through the Data API.

create schema if not exists private;

revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

comment on schema private is
  'Internal helpers for Lunari (RLS helper functions). Not exposed through the Data API.';
