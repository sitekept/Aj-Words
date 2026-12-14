# Anonymous Usage Events Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record, anonymously and invisibly, when Mila is opened and which exercise (format, language, family, list) is started and ended, and read the figures with `npm run usage`.

**Architecture:** A pure module builds events and manages a capped offline queue; a thin hook owns the browser side (env gate, listeners, `fetch` to PostgREST); `VocabularyApp` calls it at the exercise entry and exit points. Rows land in a write-only Supabase table; a Node script reads them with the service-role key.

**Tech Stack:** TypeScript (strict), React 19, Next.js 16, Node's built-in test runner, plain `fetch` (no supabase-js on this path), Postgres / PostgREST.

**Spec:** `docs/superpowers/specs/2026-12-14-usage-events-design.md` — read it first; `CLAUDE.md` holds the repo rules.

## Global Constraints

- **Nothing a user can see changes.** No new text, element, class or style. The French baseline captures and both e2e passes stay green with no reference touched (`--update-snapshots` is never passed).
- Storage keys are exactly `mila.usage.device` and `mila.usage.queue`. **Never** a key starting with `ajwords.v1.` or `worddeck.v1.`: `lib/locale.ts` would take a new visitor for a French tester and skip the language screen.
- Env vars are exactly `NEXT_PUBLIC_USAGE_URL`, `NEXT_PUBLIC_USAGE_KEY` (client) and `USAGE_SERVICE_KEY` (script only). Never read `NEXT_PUBLIC_SUPABASE_*` here; never import `lib/supabase-client.ts` or `@supabase/supabase-js`.
- Tracking is on only when `NEXT_PUBLIC_ANALYTICS === "1"` **and** both client vars are set. It does not depend on `canEditLibrary` or `isCloudEnabled()`.
- Never send: a score, an answer, card content, the id or title of a list created in the app (send the literal `local`).
- Every storage and network failure is swallowed; nothing is logged to the console in production, nothing is shown.
- Queue cap: 200 events, oldest dropped first. Re-open rule: 30 minutes hidden.
- No user-facing string is added, so no i18n entry. Script output is French, « tu », like `scripts/stats.mjs`.
- Commit only when the maintainer says so; never push (repo rule: ship on explicit go). The « Commit » steps below prepare the message; ask before running them if not already authorized.

## Review Focus

1. **A brand-new visitor with tracking on** must still get the language screen — test in Task 1 (keys outside the app prefixes) and Task 3 (hand check).
2. **Storage full or blocked (Safari private mode)**: the app works, events are sent from memory or lost silently — Task 1 tests.
3. **Offline for days**: the queue stays ≤ 200 and flushes in one batch when back online, with each event's own `at` — Task 1 tests.
4. **A corrupted `mila.usage.queue`** (not JSON, not an array, foreign objects): read as empty, overwritten — Task 1 test.
5. **✕ then resume, or « Annuler » after the summary**: never two `exercise_end` for one run, never an end with no run open — Task 1 tests (`RunTracker`).

---

### Task 1: The pure module — `lib/usage-events.ts`

**Files:**
- Create: `lib/usage-events.ts`
- Test: `lib/usage-events.test.ts`

**Interfaces:**
- Produces:

```ts
export const USAGE_DEVICE_KEY = "mila.usage.device";
export const USAGE_QUEUE_KEY = "mila.usage.queue";
export const USAGE_QUEUE_CAP = 200;
export const USAGE_REOPEN_MS = 30 * 60 * 1000;

export type UsageFormat = QuizMode | "flashcards" | "mock";
export type UsageEnded = "finished" | "left";
export interface UsageExercise {
  format: UsageFormat;
  family: LibraryChoice;        // "amirnet" | "yael" | "perso"
  listId: string;               // already reduced by usageListId
}
export interface UsageEvent {   // the row, snake_case as the table
  device: string; kind: "open" | "exercise_start" | "exercise_end";
  format: UsageFormat | null; locale: Locale; family: LibraryChoice | null;
  list_id: string | null; ended: UsageEnded | null; build: string; at: string;
}
export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

/** A bundled list keeps its id, a mock keeps `mock:<exam>:<run>`, anything else is "local". */
export const usageListId = (listId: string, isBundled: boolean): string;
/** Stored id, else a fresh one written back; storage failure ⇒ the fresh one, unsaved. */
export const readDeviceId = (store: KeyValueStore | null, newId: () => string): string;
export const readQueue = (store: KeyValueStore | null): UsageEvent[];      // never throws
export const appendToQueue = (queue: UsageEvent[], event: UsageEvent): UsageEvent[]; // capped
export const writeQueue = (store: KeyValueStore | null, queue: UsageEvent[]): void;  // never throws
export const isUsageEvent = (value: unknown): value is UsageEvent;
export const shouldReopen = (hiddenAt: number | null, now: number): boolean;
/** One run at a time: start() returns the events to emit, end() returns [] when no run is open. */
export const createRunTracker = (): {
  start(exercise: UsageExercise, resumed: boolean): Array<Pick<UsageEvent,"kind"|"format"|"family"|"list_id"|"ended">>;
  end(ended: UsageEnded): Array<Pick<UsageEvent,"kind"|"format"|"family"|"list_id"|"ended">>;
};
```

`start` while a run is open first ends the open one as `left`, then starts; `resumed: true` opens the run without emitting `exercise_start`. Import `QuizMode`/`isQuizMode` from `./quiz-modes.ts`, `LibraryChoice`/`isLibraryChoice` from `./exam-choice.ts`, `Locale`/`isLocale` from `./locale.ts` (relative imports with `.ts`, as every `lib/` module tested by Node does).

- [ ] **Step 1: Write the failing tests** in `lib/usage-events.test.ts` (`node:test`, `node:assert/strict`), one `test()` per line below:

```ts
// keys
assert.ok(!APP_STORAGE_PREFIXES.some((p) => USAGE_DEVICE_KEY.startsWith(p) || USAGE_QUEUE_KEY.startsWith(p)));
// usageListId
assert.equal(usageListId("amirnet-mots-1-v2", true), "amirnet-mots-1-v2");
assert.equal(usageListId("mock:amirnet:1", false), "mock:amirnet:1");
assert.equal(usageListId("list-1734-abc", false), "local");
// readDeviceId: stored id reused; absent ⇒ newId() written under USAGE_DEVICE_KEY;
//   store null ⇒ newId(); setItem throwing ⇒ newId() returned, no throw;
//   a stored value that is not a non-empty string ≤ 64 chars ⇒ replaced.
// readQueue: null store, missing key, "not json", "{}", [1, {…bad}] ⇒ only valid events kept ([] when none)
// appendToQueue: 200 events + 1 ⇒ length 200, first dropped, new one last; input array not mutated
// writeQueue: setItem throwing ⇒ no throw
// isUsageEvent: rejects unknown kind / format / locale / family, list_id over 80 chars, at not ISO-parsable
// shouldReopen(null, now) === false; (now - 29*60_000, now) === false; (now - 30*60_000, now) === true
// RunTracker:
//   start(x,false) ⇒ [exercise_start]; end("finished") ⇒ [exercise_end finished]; end("left") ⇒ []
//   end("left") with no run ⇒ []
//   start(x,true) ⇒ []; end("left") ⇒ [exercise_end left with x's format/family/list_id]
//   start(a,false); start(b,false) ⇒ second call returns [exercise_end left for a, exercise_start for b]
```

- [ ] **Step 2: Run** `node --test lib/usage-events.test.ts` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the interface above. `isUsageEvent` is the single validator: `readQueue` filters with it.
- [ ] **Step 4: Run** `node --test lib/usage-events.test.ts` — Expected: all pass. Then `npm test` — Expected: no other failure.
- [ ] **Step 5: Commit** — `feat(usage): pure event model and offline queue`.

---

### Task 2: Database and reading script

**Files:**
- Create: `supabase/usage-events.sql`, `scripts/usage.mjs`, `lib/usage-report.ts`, `lib/usage-report.test.ts`
- Modify: `package.json` (script `"usage": "node scripts/usage.mjs"`), `.env.example` (the three vars, commented like the existing ones)

**Interfaces:**
- Consumes: `UsageEvent` (Task 1).
- Produces: `summarizeUsage(events: UsageEvent[], now: Date, days: number): UsageSummary` in `lib/usage-report.ts`, where

```ts
interface UsageSummary {
  devices: number; newDevices: number; returningDevices: number;
  activeByDay: Array<{ day: string; devices: number }>;        // YYYY-MM-DD, UTC, oldest first, every day of the window
  returnedAfter: { d1: number; d7: number; d30: number };       // share 0..1 of devices first seen ≥ N days ago that were active on a later day ≥ N days after their first
  avgActiveDaysPerWeek: number;                                 // per device, over the window
  exercises: number;
  byFormat: Record<string, number>; byLocale: Record<string, number>;
  byFamily: Record<string, number>; byList: Array<{ listId: string; starts: number }>; // most used first
  finishedShare: number;                                        // exercise_end finished / exercise_start, 0 when no start
}
```

- [ ] **Step 1: Write the failing tests** in `lib/usage-report.test.ts`: an empty list gives zeros and a full `activeByDay`; two devices over three days (one returning the next day, one seen once) give `devices 2`, `returnedAfter.d1 0.5`; `byList` sorted by `starts` descending then `listId`; only `exercise_start` rows count in `by*`; events outside the window are ignored except to decide « new vs returning » (a device with an event before the window is returning).
- [ ] **Step 2: Run** `node --test lib/usage-report.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `summarizeUsage`.**
- [ ] **Step 4: Write `supabase/usage-events.sql`**: table `public.usage_events` (`id bigint generated always as identity primary key`, `device text not null`, `kind text not null`, `format text`, `locale text not null`, `family text`, `list_id text`, `ended text`, `build text not null`, `at timestamptz not null`, `received_at timestamptz not null default now()`); `check` constraints: `kind in ('open','exercise_start','exercise_end')`, `format` null or one of the eight formats, `locale in ('fr','he')`, `family` null or one of the three, `ended` null or `in ('finished','left')`, `char_length(device) between 8 and 64`, `char_length(list_id) <= 80`, `char_length(build) <= 40`; `alter table … enable row level security`; one policy `usage_events_insert` `for insert to anon with check (true)`; **no** other policy; `grant insert on public.usage_events to anon` and `revoke select, update, delete` from `anon, authenticated`; indexes on `(at)` and `(device, at)`. Idempotent (`if not exists`, `drop policy if exists`), with a header comment in the style of `supabase/schema.sql`.
- [ ] **Step 5: Write `scripts/usage.mjs`** on the model of `scripts/stats.mjs`: loads `.env.local`, needs `NEXT_PUBLIC_USAGE_URL` and `USAGE_SERVICE_KEY` (a French message listing what is missing, exit 1), fetches `GET <url>/rest/v1/usage_events?select=device,kind,format,locale,family,list_id,ended,build,at&at=gte.<60 days ago>&order=at.asc` with `apikey` + `Authorization: Bearer` and `Range` paging by 1000, imports `summarizeUsage` from `../lib/usage-report.ts`, prints the 7- and 30-day summaries as aligned text. Bundled list titles: resolve `listId` to its French title through `getBuiltinList` from `../lib/builtin-vocabulary.ts`, falling back to the id.
- [ ] **Step 6: Run** `npm test` — Expected: pass. Run `npm run usage` with no key — Expected: the French « il manque » message, exit code 1.
- [ ] **Step 7: Commit** — `feat(usage): table, summary and npm run usage`.

---

### Task 3: The browser side and the call sites

**Files:**
- Create: `lib/useUsageTracking.ts`, `lib/usage-config.ts`, `lib/usage-config.test.ts`
- Modify: `next.config.ts` (connect-src), `components/VocabularyApp.tsx`, `components/FlashcardMode.tsx`

**Interfaces:**
- Consumes: everything Task 1 produces; `isAnalyticsEnabled` (`lib/analytics.ts`); `APP_BUILD_LABEL` (`lib/app-version.ts`).
- Produces:

```ts
// lib/usage-config.ts — pure, takes its inputs so it is testable
export const usageEndpoint = (env: { analytics?: string; url?: string; key?: string }):
  { url: string; key: string } | null;   // null unless analytics === "1" and url parses as https and key is non-empty; url → `${origin}/rest/v1/usage_events`
export const USAGE_ENDPOINT = usageEndpoint({ analytics: process.env.NEXT_PUBLIC_ANALYTICS, url: process.env.NEXT_PUBLIC_USAGE_URL, key: process.env.NEXT_PUBLIC_USAGE_KEY });

// lib/useUsageTracking.ts
export const useUsageTracking = (locale: Locale | null, ready: boolean): {
  startExercise(exercise: UsageExercise, resumed: boolean): void;
  endExercise(ended: UsageEnded): void;
};
```

- [ ] **Step 1: Write the failing tests** in `lib/usage-config.test.ts`: null when `analytics` is not `"1"`, when `url` or `key` is missing or empty, when `url` is not a URL or not `https:`; `{ url: "https://abc.supabase.co/rest/v1/usage_events", key: "k" }` for `https://abc.supabase.co/` and for `https://abc.supabase.co/some/path`.
- [ ] **Step 2: Run** `node --test lib/usage-config.test.ts` — Expected: FAIL. Implement `lib/usage-config.ts`. Run again — Expected: PASS.
- [ ] **Step 3: Implement `useUsageTracking`.** When `USAGE_ENDPOINT` is null every method is a no-op and **no storage key is touched**. Otherwise: device id via `readDeviceId(localStorage, () => crypto.randomUUID())` (guard `localStorage` access in try/catch); emits `open` once when `ready` becomes true with a non-null `locale`, and again on `visibilitychange` → visible when `shouldReopen`; each emit appends to the queue (`readQueue` → `appendToQueue` → `writeQueue`) then flushes; flush = one `fetch(url, { method: "POST", keepalive: true, headers: { apikey, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(batch) })`, the sent events removed from the stored queue only on `response.ok`, one flush in flight at a time, every rejection caught and ignored; also flush on `online`, on becoming visible, on `pagehide`. A response with status 400–499 other than 408/429 means the batch will never be accepted: drop it (or a bad row would block the queue forever). Hold the `RunTracker` in a ref; `locale` read at emit time from a ref.
- [ ] **Step 4: `next.config.ts`** — add the origin of `NEXT_PUBLIC_USAGE_URL` to `connectSrc`, computed like `supabaseOrigin` (same try/catch, null when unset), and extend the comment above it. Unset ⇒ the header is byte-identical to today's.
- [ ] **Step 5: `components/FlashcardMode.tsx`** — add two optional props, `onComplete?: () => void` (called once each time the summary opens) and `onRestart?: () => void` (called when the summary's « Recommencer » starts a new pass). No markup change.
- [ ] **Step 6: `components/VocabularyApp.tsx`** — `const usage = useUsageTracking(locale, appReady)`. A helper `exerciseOf(list, format)` builds `{ format, family: libraryChoiceOf(list), listId: usageListId(list.id, isPublicListId(list.id)) }`. Call sites:
  - `startQuiz`: `usage.startExercise(exerciseOf(selectedList, mode), Boolean(session))`.
  - `startMock`: `usage.startExercise({ format: "mock", family: examId, listId: mock.id }, Boolean(session))`.
  - `startFlashcards`: `usage.startExercise(exerciseOf(list, "flashcards"), false)`; `onRestart` the same.
  - `onFinish` (both `QuizRunner`s) and flashcards `onComplete`: `usage.endExercise("finished")`.
  - `onBack` / `onAbandon` of both `QuizRunner`s and of `FlashcardMode`, and both `ScoreScreen` `onBack`s: `usage.endExercise("left")` (a no-op after `finished`, by the tracker).
  - `onRepeat` of both `ScoreScreen`s: `startExercise(…, false)` with the same exercise as the run that just ended.
  - `reviewTest` (a result reopened from the history) calls nothing.
  - Any other path that leaves an exercise view (`goHome`, a language change committed under an exercise, opening another list): find them by searching every `setView(` whose previous view can be `quiz` / `flashcards` / `score`, and end the run as `left` there. Prefer one effect — `useEffect` on `inExercise` turning false → `usage.endExercise("left")` — over scattering calls, and then drop the redundant explicit `left` calls above.
- [ ] **Step 7: Verify nothing moved.** Run, in order, with port 3000 free:
  - `npm run lint` — Expected: clean. `npm test` — Expected: pass. `npm run build` — Expected: success.
  - `npm run e2e` — Expected: both passes green.
  - `npx playwright test --config docs/hebrew-version/baseline/playwright.visual.config.mjs` — Expected: 82 passed, no file under `baseline/snapshots/` modified (`git status --short docs/hebrew-version/baseline` unchanged).
  - `npm run build && npm run start`, then `curl -sI http://localhost:3000/ | grep -i content-security` — Expected: `connect-src 'self'` only, no `unsafe-eval`.
- [ ] **Step 8: Check the real path by hand** (needs the maintainer's table from Task 2; skip and say so if it is not there): `NEXT_PUBLIC_ANALYTICS=1 NEXT_PUBLIC_USAGE_URL=… NEXT_PUBLIC_USAGE_KEY=… npm run build && npm run start`; in a fresh browser profile open `http://localhost:3000/` — Expected: **the language screen appears** (Review Focus 1); choose French, run one flashcards deck to its summary and one quiz left with ✕; in the network panel one or more `POST …/usage_events` answered 201; offline → start a quiz → online: the queued rows are sent. Then `npm run usage` shows 1 device and the two exercises.
- [ ] **Step 9: Commit** — `feat(usage): send anonymous usage events from the app`.

---

### Task 4: Documentation

**Files:**
- Modify: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `README.md`

- [ ] **Step 1: `CLAUDE.md`** — add `npm run usage` to Commands; add the two `mila.usage.*` keys after the localStorage key list, with the reason they are outside the app prefixes; a « Usage events » bullet next to the Vercel Web Analytics one in **Other notes**: what is sent, the triple gate, the dedicated env vars and why not `NEXT_PUBLIC_SUPABASE_*`, write-only table, no supabase-js, « never a score, never a local list's id », and that it runs in the curated build while cloud sync stays off; correct the sentence « an optional, opt-in Supabase cloud-sync layer is the only backend ».
- [ ] **Step 2: `docs/ARCHITECTURE.md`** — a short section (event model, queue, flush triggers, table, reading), following the numbering in place.
- [ ] **Step 3: `README.md`** — under « Usage statistics »: the three setup steps of the spec (« What the maintainer must do ») and `npm run usage`.
- [ ] **Step 4: Run** `npm test` (the « tu » scan and the escapes scan read these trees) — Expected: pass.
- [ ] **Step 5: Commit** — `docs(usage): anonymous usage events`.
