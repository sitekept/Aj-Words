-- Mila anonymous usage events — Supabase schema.
-- Run once in the Supabase SQL editor (Dashboard → SQL → New query → Run).
-- Safe to run again: every statement is idempotent.
--
-- What this creates:
--   * public.usage_events — one row per event: the app opened, an exercise
--     started, an exercise ended (finished or left).
--
-- Anonymous by design: a random device id, no score, no answer, no card content,
-- and the literal 'local' for a list created in the app.
--
-- The app (the public anon key) can only INSERT, and only the nine event
-- columns: every table privilege is revoked from anon and authenticated, then
-- anon gets back a column-level INSERT (so id and received_at stay the
-- server's). Nobody can read, update or delete through the API with that key;
-- `npm run usage` reads with the service-role key, which bypasses row level
-- security.

create table if not exists public.usage_events (
  id          bigint generated always as identity primary key,
  device      text        not null,
  kind        text        not null,
  format      text,
  locale      text        not null,
  family      text,
  list_id     text,
  ended       text,
  build       text        not null,
  at          timestamptz not null,
  received_at timestamptz not null default now(),

  constraint usage_events_kind_check
    check (kind in ('open', 'exercise_start', 'exercise_end')),
  constraint usage_events_format_check
    check (format is null or format in
      ('written', 'choice', 'mixed', 'test', 'full-review', 'exam', 'flashcards', 'mock')),
  constraint usage_events_locale_check
    check (locale in ('fr', 'he')),
  constraint usage_events_family_check
    check (family is null or family in ('amirnet', 'yael', 'perso')),
  constraint usage_events_ended_check
    check (ended is null or ended in ('finished', 'left')),
  constraint usage_events_device_check
    check (char_length(device) between 8 and 64),
  constraint usage_events_list_id_check
    check (char_length(list_id) <= 80),
  constraint usage_events_build_check
    check (char_length(build) <= 40)
);

alter table public.usage_events enable row level security;

-- Insert only: no select, update or delete policy exists for anyone.
drop policy if exists "usage_events_insert" on public.usage_events;
create policy "usage_events_insert" on public.usage_events
  for insert to anon
  with check (true);

-- Nothing for anon or authenticated but a column-level INSERT: received_at and
-- id stay owned by the server (their defaults).
revoke all on public.usage_events from anon, authenticated;
grant insert (device, kind, format, locale, family, list_id, ended, build, at)
  on public.usage_events to anon;

create index if not exists usage_events_at_idx on public.usage_events (at);
create index if not exists usage_events_device_at_idx on public.usage_events (device, at);
