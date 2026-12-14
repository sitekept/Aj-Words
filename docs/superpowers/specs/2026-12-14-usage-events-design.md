# Anonymous usage events — design

Date: 2026-12-14. Status: approved in conversation by the maintainer (scope and
approach); the implementation calls marked « my call » are Claude's.

## Intent

The maintainer wants to know **how often** Mila is used and **in which format**:
does a student come back, which lists and exercise formats are used, in which
language. Not *who*, and not *how well*: no identity, no score.

A back office (a private dashboard) may come later. This change is the
collection only, shaped so that the dashboard can be built on the data
accumulated from day one.

## Goals

- Count active devices per day / week, and how many come back after 1, 7, 30 days.
- Break exercises down by format, language, family (AMIRNET / YAEL / courses) and list.
- Read the figures from the command line (`npm run usage`).

## Non-goals

- Accounts, sign-in, Google, e-mail, names.
- Scores, answers, mastered words, any measure of performance.
- A dashboard UI (later, separate project).
- A custom domain.

## Anti-goals (a failure even if it works)

- **A tester notices anything**: a new screen, button, text, prompt, a slower
  page, an error when offline. The French page stays identical to the byte and
  to the pixel (the baseline captures must stay green, untouched).
- A new visitor is no longer asked for their language (see Constraints).
- Cloud sync wakes up in the testers' build.
- Card content, list titles typed by a user, or anything personal leaves the device.

## Approaches considered

1. **A write-only table in the existing Supabase project** — chosen. The project
   and its public key already exist; the data stays with the maintainer; nothing
   third-party loads on a tester's device; a later back office reads the same table.
   Cost: the reading side is ours to build (a script now, a dashboard later).
2. **PostHog** — ready-made dashboards, but a third-party script on every
   tester's device, a foreign origin in the CSP, data at a third party.
3. **Vercel Web Analytics custom events** — no stable visitor (a hash dropped
   after 24 h), so it cannot answer « does a student come back ». Ruled out.

## Design

### What is sent

One row per event, to the table `usage_events`:

| column | value |
|---|---|
| `device` | a random UUID drawn silently on first use (`crypto.randomUUID()`) |
| `kind` | `open` · `exercise_start` · `exercise_end` |
| `format` | a `QuizMode` (`written`, `choice`, `mixed`, `test`, `full-review`, `exam`), `flashcards`, or `mock` — null on `open` |
| `locale` | `fr` · `he` |
| `family` | `amirnet` · `yael` · `perso` — null on `open` |
| `list_id` | the id of a **bundled** list, `mock:<exam>:<run>` for a mock exam, the literal `local` for a list created in the app — null on `open` |
| `ended` | on `exercise_end` only: `finished` · `left` |
| `build` | the build identity of `lib/app-version.ts` |
| `at` | the device's clock when the event happened (ISO), since an offline event is sent later |

- `open`: once when the app is ready (language known), and again when the page
  becomes visible after 30 minutes or more in the background.
- `exercise_start`: when a quiz, a flashcards deck or a mock exam is entered
  (`startQuiz`, `startMock`, `startFlashcards`, and a resumed session on reload
  does **not** count again — my call: one start per run).
- `exercise_end`: `finished` when the run reaches its score or summary, `left`
  when the student quits (✕, « Quitter l'examen », « Arrêter l’examen »).
  No score, no count of right answers.

### The device id and the queue — storage keys outside the app's prefixes

`lib/locale.ts` infers « an existing French tester » from **any** key starting
with `ajwords.v1.` or `worddeck.v1.` and then skips the language screen. So the
two new keys must not use those prefixes:

- `mila.usage.device` — the UUID.
- `mila.usage.queue` — events waiting to be sent (JSON array, capped at 200,
  oldest dropped first).

Storage failures are swallowed: no id ⇒ an in-memory id for the visit.

### Sending

- Plain `fetch` to PostgREST (`POST <url>/rest/v1/usage_events`, `apikey` header,
  `Prefer: return=minimal`, `keepalive: true`). **No supabase-js, no auth call**:
  no Supabase user is created, no session is stored.
- An event is appended to the queue, then the queue is flushed as one batch.
  Flush on: a new event, `online`, the page becoming visible, `pagehide`.
  A failed flush leaves the queue intact; nothing is ever shown to the user.
- The service worker already lets cross-origin requests through untouched.

### When it is on

`isUsageEnabled()` is true only when all hold (my call):

- the build is the Vercel **production** deployment (`NEXT_PUBLIC_ANALYTICS === "1"`,
  the existing gate) — so `npm run dev`, a local `next start`, Playwright, the
  baseline captures and preview deployments send and store nothing;
- `NEXT_PUBLIC_USAGE_URL` and `NEXT_PUBLIC_USAGE_KEY` are set.

**Dedicated env vars, not `NEXT_PUBLIC_SUPABASE_*`** (my call): those switch
cloud sync on, and a production build that had them set by accident once gave
every tester an anonymous identity and uploaded their lists. Usage tracking is
independent of `canEditLibrary` (it runs in the curated build, where sync stays
off) and of `isCloudEnabled()`.

`next.config.ts` adds the origin of `NEXT_PUBLIC_USAGE_URL` to `connect-src`,
exactly as it does for the sync origin.

### Database

`supabase/usage-events.sql`, run once by the maintainer:

- table `usage_events` (columns above, plus `id bigint identity`, `received_at
  timestamptz default now()`);
- RLS on; **one policy: insert for `anon`**, with `check` constraints on every
  column (enumerated values, length limits); **no select / update / delete
  policy**, so the public key can only add rows;
- indexes on `(at)` and `(device, at)`.

### Reading

`npm run usage` (`scripts/usage.mjs`), with `USAGE_SERVICE_KEY` (the Supabase
service-role key) in `.env.local` — never `NEXT_PUBLIC_`. It prints, for the last
7 / 30 days: active devices per day and week, new vs returning, return after
1 / 7 / 30 days, average active days per device per week, and exercises by
format, by language, by family, by list (most to least used).

### Code shape

- `lib/usage-events.ts` — pure and framework-free: event building, validation,
  queue (append, cap, take a batch), the 30-minute rule. Storage and `fetch` are
  passed in, so it is unit-tested with Node's runner (`lib/usage-events.test.ts`).
- `lib/useUsageTracking.ts` — the thin browser side: reads the env gate, owns the
  listeners (`online`, `visibilitychange`, `pagehide`), exposes `track(...)`.
- `components/VocabularyApp.tsx` — calls `track` at the entry and exit points
  above. No rendered output changes.

## What the maintainer must do (Claude cannot)

1. Run `supabase/usage-events.sql` in the Supabase SQL editor.
2. Set `NEXT_PUBLIC_USAGE_URL` and `NEXT_PUBLIC_USAGE_KEY` (the project URL and
   its public anon key) on Vercel, **Production** only, and redeploy.
3. Put `USAGE_SERVICE_KEY` in `.env.local` to read the figures.

## Known limits

- A student on a phone and a computer counts as two devices; clearing the
  browser's data makes a new device.
- A device's clock can be wrong; `received_at` is kept beside `at`.
- No notice is shown in the app (maintainer's decision, 2026-12-14). A one-line
  mention can be added later; it would change the French page deliberately.

## Verification

- `npm test`, `npm run lint`, `npm run build`.
- `npm run e2e` (both passes) and the French baseline captures: green, no
  reference touched — tracking is off in all of them, which is the point.
- By hand, against the real table: a production-like build with the three
  conditions forced locally, one exercise, rows visible with `npm run usage`.

## Left to the builder

The exact SQL `check` expressions, the wording of the script's output (French,
like `npm run stats`), and the doc updates (`CLAUDE.md`, `docs/ARCHITECTURE.md`,
`README.md`).
