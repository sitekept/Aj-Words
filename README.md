# Mila

(Formerly « AJ Words ». The repository, the package name and the `ajwords.*` / `worddeck.*` storage keys keep the old name on purpose — see CLAUDE.md.)

A premium, offline-first vocabulary learning PWA. Build word lists, drill them with tactile swipe flashcards, and test recall with adaptive quizzes — all on-device, no account required.

<!-- screenshot placeholder -->

## Features

- **Exam library** — a bundled library of 1037 cards in 45 lists — two exams plus personal course lists (comptabilité, Excel, micro-économie, statistiques, maths), shown in sections: **Amirnet** (English → French, with the Hebrew in the note) and **YAEL** (Hebrew → French). Vocabulary, logical connectors, verbs with prepositions, gap-fill sentences and restatement questions, all in the official exam formats (provenance in `docs/SOURCES.md`).
- **Mock exams** — « Examens blancs »: three timed mocks per exam in the official format (no shared question), answered blind and corrected at the end, each part on its own clock as on the day, with pause and stop, plus « Examen complet » with every card at the official pace. Answers count toward each list's progress.
- **Light & dark** — follows the system by default; a topbar button forces light or dark.
- **Exam home** — a first-visit « Bienvenue » screen asks what you revise (AMIRNET, YAEL or « Listes personnalisées »); the choice is remembered on the device and can be changed at any time (« Changer d'examen »). The library then shows that exam's lists by kind of exercise: words, connectors, sentence completion (and restatement, once lists exist).
- **Local word lists** — create, edit, and organize your own vocabulary lists in the browser (full build), or paste tab-separated terms from Quizlet.
- **Swipe flashcards** — tactile pointer-driven deck; swipe right to mark *mastered*, left for *learning*. Resumes where you left off, per list.
- **Adaptive quizzes** — six modes (written, multiple choice, mixed, test, full review, and the timed **Chrono examen**), plus the mock exams. Weak, due, and recently-missed words surface first; every mode, full review included, feeds the spaced-repetition schedule. In the practice modes a missed word comes back a few questions later in the same session (practice only — it is neither scored nor recorded twice). Gap-fill sentences can be answered by multiple choice, and connectors of the same logical relation are never offered as distractors for each other.
- **Strict spelling, word by word** — a written answer must be spelled exactly (a one-letter typo is a miss); accents, case, punctuation and Hebrew final letters are still forgiven, and synonyms and optional parentheses are accepted. A miss is corrected word by word (right, misspelled, wrong, missing or extra word); « J'avais raison » overrides it in the practice modes.
- **« Je ne sais pas »** — in every quiz mode but the mock exams (answered blind): shows the answer, counts as wrong, brings the word back later in practice, and restarts its schedule from zero (Leitner box 0, fresh FSRS state).
- **Distraction-free exercises** — quizzes, flashcards and the score take the whole screen: just the logo and the exercise, left through a ✕ « Quitter l'exercice ».
- **Rewards** — confetti at the end of a quiz or a flashcards deck (none with reduced motion), a reward line on the score, and a word of encouragement every ten words in the practice modes and flashcards.
- **Chrono examen** — on exam lists only: a series of questions at the real exam's pace with a countdown. It survives a reload with the time actually left; at time-up the unanswered questions count against the score but are not recorded to your review schedule.
- **FSRS scheduling** — a modern spaced-repetition algorithm (FSRS-5) decides when each card is due, on top of the Leitner mastery scale.
- **Progress & mastery tracking** — per-word attempts, streaks, and a derived `new → learning → mastered` status, plus per-list test history.
- **Installable PWA** — works offline once installed.
- **Curated library mode** — an optional build (`NEXT_PUBLIC_CURATED_LIBRARY=1`) where the bundled lists are the only lists: every path that adds or edits content is hidden. Used for the beta, so testers study a library the maintainer controls.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript (strict) · lucide-react.

By default there is **no backend and no database** — all state lives in the browser's `localStorage`. An **optional** cloud-sync layer (Supabase) can be switched on to carry your lists between devices without exporting a file; it stays completely off unless configured (see [Cloud sync](#cloud-sync-optional)).

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

The dev script intentionally pins the dev server to Webpack with `--webpack` (Next 16 defaults to Turbopack; the production `build` still uses it). To test on a phone over your LAN, run `npm run dev:host` and open `http://<your-machine-ip>:3000`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server (Webpack). |
| `npm run dev:host` | Same, bound to `0.0.0.0` for LAN/phone testing. |
| `npm run build` | Production build. |
| `npm run start` | Serve the production build. |
| `npm run lint` | Run ESLint (`next` core-web-vitals + typescript configs). |
| `npm test` | Run pure logic tests with Node's built-in test runner. |
| `npm run e2e` | Playwright suite — two sequential passes (authoring build, then curated). Builds and serves production itself on port 3000, so nothing may be listening there. |
| `npm run build:curated` | Production build with the curated library locked (`NEXT_PUBLIC_CURATED_LIBRARY=1`). |
| `npm run stats` | Print the number of users over the last 10, 20 and 30 days, from Vercel Web Analytics (see [Usage statistics](#usage-statistics)). |

Pure logic tests use Node's built-in runner. Validate changes with `npm test`, `npm run lint`, `npm run build`, and manual testing in the browser.

`package.json` also carries a PostCSS override to keep Next's pinned transitive dependency on a patched `8.5.x` release; keep `npm audit` clean when changing framework dependencies.

## Data & privacy

Everything you create stays on your device in `localStorage`. There are no accounts or servers. The only telemetry is anonymous page-view counting by Vercel Web Analytics on the production deployment (no cookie, no list content or progress, URL reduced to its path) — see [Usage statistics](#usage-statistics). There is no import, export or share-by-link: the app keeps rotating local backups internally, and the bundled library is maintained by editing the repository. If the app crashes, the error page offers « Enregistrer un diagnostic », a file to attach to a bug report (not a restorable backup).

The interface is in French.

The app ships a bundled library (`lib/builtin-vocabulary-data.json`: 45 lists, 1037 cards, grouped by exam — see `lib/exams.ts`), which every install receives. Bundled lists are **content only** — no study progress travels with
them; your own progress on them lives on your device and survives app updates. Lists without an exam — personal lists shipped in the bundle (course terms, formulas…) and your own lists — are the welcome menu's third choice, « Listes personnalisées », grouped by the optional « Cours » you give each list. When the bundle is empty, a fresh install seeds a single deletable demo list instead
(`lib/demo-list.ts`).

### Curating the bundled lists

The bundle is the whole library in a `NEXT_PUBLIC_CURATED_LIBRARY=1` build. It is
authored **only by editing `lib/builtin-vocabulary-data.json` by hand** — there is no
import or generation script. Per list: an `id`, a `title`, a `language`, an `exam`
(`amirnet` or `yael`) and its `terms`. Card conventions:

- Connectors carry a logical-relation tag (opposition, concession, cause, …); other
  cards a part-of-speech tag.
- A **gap-fill** card has `____` in `translation`, the answer in `word`, and its meaning
  in `note`.
- AMIRNET lists are English → French with the Hebrew in the note; YAEL lists are
  Hebrew → French.
- **Formulas and code**: inside any card field, `$…$` is LaTeX math (rendered with
  KaTeX, offline), `` `…` `` is code, `[[fig:<name>]]` a built-in drawing (a
  distribution's shape or an economics graph — FPP, costs, supply and demand…,
  `lib/figures.ts`), `[[T:compte|débits|crédits|solde]]` an accounting T-account; `\$` is a literal dollar. A question whose
  answer holds a formula, code or a drawing is always multiple choice. Every formula must compile
  (`npm test` checks it with KaTeX).

Standing rules, all guarded by `lib/builtin-vocabulary.test.ts` (run `npm test`):

- Use the `terms` shape only. `lib/builtin-vocabulary.ts` compiles it into permanently
  fresh cards; the legacy `items` shape would carry someone's study progress.
- Every list needs a valid `exam`, or `null` for a personal list (then optionally a
  `course`), or the library would silently mis-group it.
- A **new** list needs a **new** id. Retired ids are tombstoned on load
  (`lib/retired-lists.ts`) and the list would vanish everywhere, silently.
- Before **removing** a list from the bundle, append its id to `RETIRED_BUILTIN_IDS`, or
  its stored progress overlays resurface as lists of blank cards.

One rule the tests cannot guard: **a shipped list is append-only.** Card ids are
positional (`<listId>-term-001`…) and stored progress is re-attached by id, so inserting,
reordering or deleting a card moves every later card's progress onto another word.
Fixing a typo in place is fine; to restructure a list, ship it under a new id and retire
the old one.

Testers get new lists, and cards appended to existing ones, on their next load, with
their existing progress intact.

Whatever is in the bundle is in this public repository, and readable by anyone.

## Cloud sync (optional)

You can sync your lists through a Supabase database so they appear on your phone automatically. It is **opt-in and off by default**: when the two env vars below are absent, none of this code runs, the **Sync** button never appears, and the app behaves exactly as the local-only version above.

What it does (kept deliberately simple):

- **Syncs list *content* only** — words, translations, notes, examples, alt-answers, and tags. Learning **progress** (SRS boxes, due dates, streaks, test history) is **not** synced; it stays per-device. A list pulled onto a new device starts fresh.
- **Only your own lists** upload. The bundled library already ships on every device, so they are never sent.
- **Duplicate lists are collapsed** on the way up: if two lists share (almost) all their word/translation pairs, only the one with the most words is kept.
- **No login, no code to type.** The first device signs in anonymously; to bring in your phone, open **Sync → scan the QR** with the phone's camera. The QR carries a short, single-use pairing code that expires in a few minutes.
  - Trade-off: an anonymous identity has **no recovery** — clearing browser data on every device, or losing your only device before pairing a second, orphans the cloud copy. Your local cache and the app's rotating local backups remain the safety nets.

### Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the dashboard: **Authentication → Providers → Anonymous → On**.
3. Open **SQL → New query**, paste [`supabase/schema.sql`](supabase/schema.sql), and **Run** (creates the tables and the pairing RPC).
4. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase **Settings → API**).
5. `npm run build && npm run start`. The **Sync** button now appears; the build automatically adds your Supabase origin to the Content-Security-Policy `connect-src`.

## Usage statistics

How many people use the app is measured with **Vercel Web Analytics**, on the production deployment only (`VERCEL_ENV=production`, see `lib/analytics.ts`): no script is loaded in dev, in a local `npm run start`, in Playwright or on preview deployments. It sends anonymous page views — no cookie, no list content, no progress, and the URL is cut to its path (`?list=` and any `#fragment` are stripped). Its script and beacons are same-origin (`/_vercel/insights/`), so the CSP stays `'self'`.

To read the figures:

1. Vercel → the project → **Analytics** tab → **Enable** (counting starts at the next production deployment; there is no history before that).
2. Fill `VERCEL_ANALYTICS_TOKEN`, `VERCEL_PROJECT_ID` and, for a team project, `VERCEL_TEAM_ID` in `.env.local` (see `.env.example`). They have no `NEXT_PUBLIC_` prefix: the token never reaches the app.
3. `npm run stats`:

   ```
   Utilisateurs (visiteurs uniques, estimation Vercel Web Analytics)

     10 derniers jours : 42   (310 pages vues)
     20 derniers jours : 57   (520 pages vues)
     30 derniers jours : 63   (700 pages vues)
   ```

Limits: Vercel identifies a visitor by a request hash discarded after 24 h, so a student who comes back on several days may count more than once — the figures are an estimate. Offline use of the installed PWA is not counted. The Hobby plan keeps one month of data (30 days fits; more needs Pro).

## Deployment

The app builds as a regular Next.js application — `next.config.ts` sets no
`output` mode, and its security headers (the CSP included) are served by
`async headers()`. **It must be deployed somewhere that runs Next**; copied to a
static file host, every header would be silently dropped.

Recommended: Vercel, connected to this repository.

1. Import the repository in the Vercel dashboard. The defaults are right
   (`npm run build`, framework Next.js); `engines.node` pins the runtime.
2. **Set no environment variables.** Without `NEXT_PUBLIC_SUPABASE_*` the app
   is fully local, the **Sync** button is hidden, and the CSP tightens to
   `connect-src 'self'`. See [Cloud sync](#cloud-sync-optional) to turn it on.
3. Optional: set `NEXT_PUBLIC_SITE_URL` to the deployment URL. It is only used
   as the `metadataBase` for the Open Graph share card; Vercel's own
   `VERCEL_PROJECT_PRODUCTION_URL` is used automatically when it is absent.

Beta notes:

- `app/layout.tsx` sets `robots: { index: false, follow: false }`. The link is
  meant to be handed to testers, not indexed — **remove that line** when the app
  goes public.
- Set **`NEXT_PUBLIC_CURATED_LIBRARY=1`** for the tester-facing deployment. The lists
  then come from the bundle only: no create, edit, delete or add-word. Drop the variable to unlock the app at
  public launch. It closes the path, not the door — the app is client-side with no
  server and no accounts, so it is housekeeping rather than a permission.
  It also disables cloud sync outright, whatever the env vars say: a pull adds
  lists, so sync is an inbound content path like any other.
- The build identity (version + short commit SHA) is shown at the foot of the
  library panel, so a tester can say which build a report refers to.
- Feedback goes to the address in `FEEDBACK_EMAIL` (`lib/app-version.ts`)
  through a plain `mailto:` link — the app has no backend, so there is nothing
  that could receive a submitted form. The build label and the tester's browser
  are pre-filled in the message body, since a tester cannot be expected to know
  either. Set the constant to an empty string to hide the link entirely rather
  than ship a dead one. Note the address ships in the client bundle and in this
  public repository, so it is collectable by spam crawlers.
- `.github/workflows/ci.yml` runs lint, unit tests, the production build and the
  Playwright suite on every push and pull request.

## PWA & offline

The app is installable and caches its shell for offline use. The service worker registers **only in production over HTTPS or a local network host** — in development it is deliberately unregistered (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#11-pwa-and-service-worker)). Test caching/offline behavior with `npm run build` + `npm run start`, not `npm run dev`.

## Project layout

```
app/          Next.js App Router — layout, page, manifest route, global styles
components/   React UI — VocabularyApp orchestrator, study modes, modals, ui.tsx primitives
lib/          Data layer — storage, store hook, exam registry and timer, builtin lists, Quizlet-paste parsing (+ bundled JSON)
types/        Shared TypeScript types (the data model)
public/        PWA assets — service worker, icons, manifest target
```

## Documentation

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — deep dive: data model, state/persistence, the builtin-list copy-on-write model, the quiz engine, the PWA, and flow diagrams.
- **[CLAUDE.md](CLAUDE.md)** — conventions and gotchas for contributors (and AI agents) working in this repo.
