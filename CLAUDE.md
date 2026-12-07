# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Documentation map

- **`README.md`** — human onboarding: features, quick start, scripts.
- **`docs/ARCHITECTURE.md`** — deep dive with diagrams: data model, persistence, the builtin-list copy-on-write model, list load/merge, quiz engine, PWA.
- **`CLAUDE.md`** (this file) — conventions and gotchas for working in the repo.

## Commands

```bash
npm run dev            # Dev server (Webpack, not Turbopack — the --webpack flag is intentional)
npm run dev:host       # Same, bound to 0.0.0.0 for testing on a phone over the LAN
npm run build          # Production build
npm run start          # Serve the production build
npm run lint           # eslint (next core-web-vitals + typescript configs)
npm test               # Node built-in test runner for pure logic
npm run e2e            # Playwright end-to-end suite (builds + serves production itself)

npm run build:curated # Production build with the curated library locked (NEXT_PUBLIC_CURATED_LIBRARY=1)
```

Pure logic has unit tests via Node's built-in runner (`npm test`, equivalent to `node --test lib/*.test.ts`) — no test framework or dependencies; Node strips the TypeScript types natively. Test files are excluded from `tsconfig`/eslint. Also verify changes via `npm run lint`, `npm run build`, and manual testing in the browser.

```bash
node --test lib/srs.test.ts                        # one file
node --test --test-name-pattern "promotes" lib/    # one test by name
```

### End-to-end tests (Playwright)

`e2e/*.spec.ts` + `playwright.config.ts` cover the real browser flows: list
creation, written/choice quizzes (strict per-word spelling: a one-letter typo
is a miss with a `.diff-word-misspelled` chip, a missing word a
`.diff-word-missing` one, accents/case/synonyms still accepted, "J'avais
raison" override — `written-quiz.spec.ts`, `strict-spelling.spec.ts`),
« Je ne sais pas » (written, choice and Chrono examen, no override, retry,
box 0 in storage, reload before « Suivant », « Je ne sais pas » on the score —
`dont-know.spec.ts`), the logo-only exercise view (no topbar or library in
quiz/flashcards/score, « Quitter l'exercice » — `exercise-view.spec.ts`),
rewards (the toast after the 10th word in a practice quiz, none in « Me
tester », confetti on the score and flashcards summary, none under reduced
motion, an encouragement and no confetti below 50 % — `rewards.spec.ts`),
« Quitter l'examen » in the Chrono examen (cancel keeps the question, confirm
drops the series, time-up with the dialog open —
`exam-quit.spec.ts`), the in-session retry of missed cards
(`quiz-retry.spec.ts`), reverse direction, cloze, flashcards
(undo/shuffle/progress, gap-fill faces), the timed « Chrono examen » (offered
only on exam lists, four-option gap-fill, time-up, reload resume, late answers
rejected, urgent countdown — `exam-mode.spec.ts`), restatement and
hand-written options (choice-only, no « Quiz écrit » on a restatement list,
authored completion options, the 3 × 120 s Amirnet restatement chrono,
sentence-first flashcards — `restatement.spec.ts`), the mock exams (three
per exam plus the full exam, blind answering, score and last result, reload
resume, no shared question, per-part clocks, pause, stop) and the light/dark theme (`mock-exams.spec.ts`),
the welcome screen and the **absence** of any sources footer (`exam-home.spec.ts`), the **absence** of any
import/export/share path (`no-import-export.spec.ts`, incl. an inert legacy
`#share=` link), mid-quiz reload resume, and a production offline smoke test
through the service worker.

- `npm run e2e` is **two sequential passes** —
  `playwright test && E2E_CURATED=1 playwright test` — because the app ships in
  two shapes (see **App mode** below) and both builds write to `.next`:
  - default — the authoring build; every spec except `curated-library.spec.ts`.
  - `E2E_CURATED=1` — `npm run build:curated`, what beta testers get;
    `curated-library.spec.ts` only.
  The config builds and serves production itself on port 3000 both times, so
  nothing may be listening there. It must be the **production** server: the SW
  only registers in production, and dev actively unregisters it (see the PWA
  section below). `reuseExistingServer` is **false**, deliberately: the two
  passes serve different builds on the same port, so reusing a leftover server
  silently tests the wrong one — that has already cost one bogus failure.
- Run it before merging anything that touches components, the quiz engine,
  persistence, or `public/sw.js`. Each pass runs two projects: `desktop`
  (1440x1000) and `mobile` (390x844, touch) in the default pass — below 760px
  the library panel and detail panel swap instead of sitting side by side, and
  below 520px the topbar actions lose their labels — and `curated` /
  `curated-mobile` in the `E2E_CURATED=1` pass.
- One-time setup on a new machine: `npx playwright install chromium`.
- The `e2e/` dir is excluded from `tsconfig.json` and ignored by eslint;
  Playwright transpiles the specs itself. `playwright-report/` and
  `test-results/` are gitignored.
- Writing specs: question order is **random** (the session pool is shuffled),
  so specs never assume order — they read the displayed prompt and look the
  answer up in a word→translation map (`e2e/helpers.ts`). The helpers also
  absorb two re-render races: `QuizRunner` rebuilds and reshuffles its
  questions in a mount effect (`readPrompt` waits for a stable prompt), and
  "Next" commits asynchronously (`nextQuestion` waits for the feedback panel
  to clear).

## Architecture

Mila (formerly « AJ Words ») is a **fully client-side** vocabulary-learning PWA: Next.js 16 App Router, React 19, TypeScript (strict). There are no API routes and no server data logic; an **optional, opt-in** Supabase cloud-sync layer is the only backend, and it is dormant unless env vars are set (see "Cloud sync" below). The single route (`app/page.tsx`) renders one big client component, `components/VocabularyApp.tsx`, which owns all view state (a `view` enum: home / list / flashcards / quiz / score) and orchestrates every child. The `@/*` path alias maps to the repo root.

All persistence is **browser localStorage**, under these keys:
- `worddeck.v1.lists` — local lists in full plus compact progress overlays for touched builtin lists
- `ajwords.v1.ui` — last-selected list id (also mirrored to the `?list=` URL param)
- `ajwords.v1.flashcards` — per-list flashcard resume index
- `ajwords.v1.quizSessions` — in-progress quiz sessions (resume after reload)
- `ajwords.v1.exam` — the exam chosen on the welcome screen (`amirnet` | `yael`; absent ⇒ the welcome screen asks), read/written only through `lib/exam-choice.ts`
- `ajwords.v1.mockResults` — the last result of each mock exam (`lib/mock-exam-results.ts`)
- `ajwords.v1.theme` — `light` | `dark`; absent ⇒ « Système » (`lib/theme.ts`)

### Data layer (the important part)

`lib/vocabulary-storage.ts` is a pure, framework-free module holding the data model, all normalization, and all progress math. `lib/useVocabularyStore.ts` wraps it in a React hook that hydrates from localStorage on mount and autosaves on every change. **Put data logic in the storage module and expose it through the hook** — components never touch localStorage directly (except the flashcard-position and UI-state helpers inside `VocabularyApp.tsx`).

Types live in `types/vocabulary.ts`. A `WordList` has `items: VocabularyItem[]` plus `testHistory`. Status is one of `new | learning | mastered`.

Two small modules the storage module depends on:
- `lib/quiz-modes.ts` — the **single source of truth** for `QuizMode` (`QUIZ_MODES` array + `isQuizMode`/`normalizeQuizMode` guards). `types/vocabulary.ts` merely re-exports the type. Adding or removing a mode starts here, then `QuizRunner.tsx`, then the docs.
- `lib/vocabulary-persistence.ts` — `createPersistedLists`, the **write side** of the builtin-list model and the mirror of `mergeBuiltinListWithLocalState`. Local lists are stored whole; builtin lists are diffed against their canonical baseline and stored as a compact overlay of only the items whose progress actually changed (dropped entirely when nothing changed). It's generic over the list type and takes `isPublicListId`/`getBuiltinList` as arguments, so it stays free of imports from the storage module.

### Builtin ("public") lists vs. local lists — copy-on-write

`lib/builtin-vocabulary-data.json` is the **curated library**: the lists every install receives, compiled into typed `WordList`s by `lib/builtin-vocabulary.ts`. In a `NEXT_PUBLIC_CURATED_LIBRARY=1` build (see **App mode** below) they are the only lists that can exist.

The data file supports two shapes, and the difference matters:

- **`terms`** → `makeItems`, which hard-codes fresh cards (`status: "new"`, `box: 0`, no attempts). **Always use this.**
- **`items`** → `makeSnapshotItems`, which preserves whatever progress the JSON carries. This is how 19 lists once shipped with their owner's real study history for every tester to inherit. `lib/builtin-vocabulary.test.ts` fails if this shape appears in the bundle.

The bundle is **17 lists / 617 cards** (the `-v2` library, Dec 2026, plus « Mots ilan Berenstein »), each carrying an `exam` and a `section` (see **Exams** below): AMIRNET (English → French; four « Mots » lists, connectors, two gap-fill lists, two restatement lists) and YAEL (Hebrew → French; מילות קישור connectors, verbs + prepositions, academic words, two gap-fill lists, two restatement lists, and « Mots ilan Berenstein » `yael-mots-ilan-berenstein`, the geometry & trigonometry vocabulary sheet of the Bar-Ilan olim mechina, filed under YAEL « Mots »). Words are chosen from the Ministry of Education's English Bands lists and the vocabulary of NITE's own documents; **no NITE item is copied** (its material forbids it), the exercises are written in the official format, and `docs/SOURCES.md` lists the exact documents (maintainer-only: the app no longer shows sources). The Hebrew should be reviewed by a native speaker before wide release. Card conventions: connectors carry a **relation tag** (`lib/relation-tags.ts`) and cards a POS tag (« verbe », « nom », « adjectif »…); a **gap-fill** card has `____` in `translation`, the answer in `word`, its meaning in `note`. Since Dec 2026 the Psychometric test has no English section and AMIRNET is the English exam — that is why the English content lives under it.

`seedLists` in `lib/vocabulary-storage.ts` seeds the deletable demo list (`lib/demo-list.ts`) **only when the bundle is empty** — a bundled list needs no seeding, and in a curated build the demo could not be deleted anyway.

**The bundle is authored only by editing `lib/builtin-vocabulary-data.json` by hand.** No import, export or script path feeds it any more. Standing rules, all guarded by `lib/builtin-vocabulary.test.ts`: `terms` shape only; a **new** list needs a **new** id (retired ids are tombstoned on load); a list must be added to `RETIRED_BUILTIN_IDS` **before** being removed; every list needs a valid `exam` (an unknown one is dropped silently by `normalizeExamId`, which would quietly mis-group the list — hence the test); `distractors` must all survive `authoredDistractors` (≥3, none dropped as a folded duplicate or the answer); a non-cloze card with distractors only in a `section: "restatement"` list, and every card of such a list restatement-shaped (`isRestatementItem` — the runtime's own predicate). One rule **no test can guard: a shipped list is append-only.** Card ids are positional (`<listId>-term-NNN`, `makeItems`) and overlays re-attach progress by id, so inserting, reordering or deleting a card silently moves every later card's progress onto another word. Edit a card's text in place, append new cards at the end, or ship a restructured list under a new id and tombstone the old one. See **Retired builtin lists** below, and `README.md#curating-the-bundled-lists`.

Builtin lists are treated as **shared/read-only**:

- `isPublicListId` / `isBuiltinListId` gate behavior anywhere a list could be mutated.
- A public list **cannot be deleted**, and any edit to it (rename, add/edit/delete a word) does **not** mutate it. Instead the store calls `createLocalCopy` to fork a brand-new local list (fresh id, title suffixed "(local copy)") and switches the user to it. Every mutator in `useVocabularyStore.ts` returns `{ copied: boolean, listId }` so the UI can react to the fork.
- On load, `mergeBuiltinListWithLocalState` re-applies the user's stored per-item progress onto the canonical builtin definitions — so word content always comes from the JSON, but attempts/streaks/status survive. Non-public lists load verbatim.

When you change the data model, update **both** the runtime path (`vocabulary-storage.ts` `normalize*`) and the build-time path (`lib/builtin-vocabulary.ts`), which independently parse/validate the same shapes. `WordList.exam` is the worked example: omitted from the list when absent (`normalizeList` spreads it conditionally, so a list without one round-trips unchanged), and a builtin takes it from the canonical bundle, not from stored state.

### Exams (`lib/exams.ts`)

Pure registry (`EXAM_IDS`: `amirnet`, `yael`; `EXAMS` gives each a French `label`, `secondsPerQuestion`, `seriesLength`), same shape as `quiz-modes.ts`: adding an exam starts here, then `ListLibrary`. A list's optional `exam` field drives two things: `groupListsByExam` sections the library panel (one section per exam in `EXAM_IDS` order, then « Mes listes »; the headings are dropped when only « Mes listes » exists, keeping the flat look), and the « Chrono examen » mode is offered only on lists that have one.

**Exam home.** The first screen asks which exam the student prepares: `components/ExamPicker.tsx` (« Bienvenue », one large card per exam — its display name, language and description live in the component's `EXAM_CHOICES`, typed by `ExamId`) replaces **both** panels while no exam is chosen, so it reaches phones too. The choice is stored under `ajwords.v1.exam` (`lib/exam-choice.ts`, never throws, validated with `isExamId`). Once chosen, `ListLibrary` gets `exam` and shows only that exam's lists, grouped by `groupListsBySection` (`lib/list-sections.ts`: section label + description as headings, `LIST_SECTIONS` order, empty sections not rendered), then « Mes listes » — lists with **no** exam are never hidden by the choice, so the maintainer can still author. « Changer d'examen » (in the library, above the sections) reopens the picker with the current exam marked and an « Annuler ». An open list always wins over the picker, and opening a list of the **other** exam (a `?list=` link, the remembered list, any `showList`) switches the stored exam to that list's exam rather than showing a library without it. With no exam (only reachable with a list open) the library falls back to one group per exam (`groupListsByExam`).

**Mock exams (`lib/mock-exams.ts`).** The library opens with « Examens blancs »: per exam, three fixed mocks in the **official format only** (AMIRNET: the official scored parts minus reading comprehension — 4 + 4 sentence completions, 3 + 3 restatements, 4 completions, 18 questions in 24 min; YAEL: one series of 22 completion/restatement questions, 55 s each) plus « Examen complet » — every card of the exam, at the official pace of each card's section (~5 h 52 for AMIRNET), reshuffled per run. The pool is the **bundled** lists only, in both builds (a local copy of a bundled list keeps its card ids, so it would ask them twice; `examPool` also skips a card id already seen). Within each part the pool is dealt round-robin to the three mocks, so they **share no question** and « Examen blanc 1 » is the same exam every time (both unit-tested). `buildMockExam` returns a **virtual list** (`id` `mock:<exam>:<run>`, which is also its quiz-session key) plus `sourceListIds`; `VocabularyApp` runs it through `QuizRunner` in `exam` mode with an `examPlan` (`title`, `sections`, `ordered`) and writes each attempt to the card's **own list** (`recordQuizProgress(sourceListId, …)`) — no `testHistory` entry; the last score goes to `ajwords.v1.mockResults`. With an `examPlan` the run is **blind**: no verdict, no coloured options, the next question comes right after « Valider »; everything is corrected on the score screen. **Each part has its own clock** (`lib/exam-sections.ts`; AMIRNET mock: 4 completions / 4 min, 4 / 4 min, 3 restatements / 6 min, 3 / 6 min, 4 completions / 4 min — each kind is dealt once per mock and the parts take its share in turn, so no card repeats; YAEL: one part; « Examen complet »: one part per list section): the deadline is the current part's, time left on a part is not carried over, and a part that runs out is lost (its unanswered questions count). Each part after the first **starts paused on its full budget** and waits for « Commencer la partie ». A running part keeps its clock while the app is closed. **Pause** (`QuizSessionState.pausedRemaining`, persisted) stops the clock and hides the question; the ✕ « Quitter l'exercice » pauses too (the session is saved synchronously, since the view unmounts) and the card reads « En pause ». « Arrêter l’examen » (confirmed in a modal) ends the run: answers are scored, the rest counts as unanswered (`QuizOutcome.stopped`, « Examen arrêté » on the score). None of this touches the per-list « Chrono examen ». Reading comprehension, part of both real exams, has no content and so no place in the mocks. A confirmation modal states the rules before the clock starts. The heading uses `.mock-exams-title`, not `.library-section-title`, which the specs count as list sections. Covered by `lib/mock-exams.test.ts` and `e2e/mock-exams.spec.ts`.

**No sources in the app.** The « Sources » footer (`components/SourcesFooter.tsx`, `lib/sources.ts`) was **removed in Dec 2026** at the maintainer's request, from the library and the welcome screen alike; the provenance lives in `docs/SOURCES.md` for the maintainer. Don't reintroduce it without asking.

**E2E.** `gotoHome` (`e2e/helpers.ts`) seeds `ajwords.v1.exam = amirnet` through `seedExamChoice` (an init script that only writes when the key is absent), so the other specs never see the welcome screen; `e2e/exam-home.spec.ts` covers it. A spec that navigates with a bare `page.goto("/")` on a fresh context lands on the welcome screen, not on « Listes de mots ».

### Retired builtin lists (`lib/retired-lists.ts`)

A builtin list is never stored whole: `createPublicListOverlay` writes a compact **progress overlay** holding only the items whose progress changed, and only their `id` + progress fields — no `word`, no `translation`. Re-inflating that overlay depends on the canonical builtin still existing. Drop the builtins and `isPublicListId` goes permanently false, so those overlays fall through the "local lists" filter in `mergeStoredLists` and resurface as **real, editable lists of blank cards**, which `saveLists` then rewrites in full.

`isRetiredBuiltinList` drops them on load, inside `mergeStoredLists` — the single funnel used by both `loadLists` and `loadListsFromBackup` (the rotating backups hold the lists in full, so they are a second resurrection path). It matches on two things:

- `RETIRED_BUILTIN_IDS`, a **permanent tombstone list** of all 36 ids ever bundled (19 plus 3 duplicate Darija lists shipped in `d207199` and dropped in `77298ec`, plus the `starter-en-fr-v1` starter list, plus the 13 lists of the first AMIRNET/YAEL library, replaced by the `-v2` lists). **Never remove an entry**, and append to it before removing any list from the bundle.
- A shape check: a list whose every card has neither a word nor a translation. This catches overlays whose ids were never enumerated. `items.length > 0` is required, or a list the user just created and has not filled in would be eaten too.

**`isRetiredBuiltinList` takes an `isLiveBuiltin` predicate, and it is not optional.** The overlay of a list that *still ships* has exactly the same textless shape as an orphaned one, so the shape check alone deleted every user's progress on every bundled list, on every load, silently — it only stopped mattering while the bundle was empty. `mergeStoredLists` passes `isPublicListId`; the tombstone still wins, because data stored under a reused id belongs to the old list. Covered by `lib/retired-lists.test.ts` and end to end by `e2e/curated-library.spec.ts`.

Consequence to keep in mind: a list arriving through `importLists` in `useVocabularyStore.ts` (now used only by cloud sync) that carries a retired id with real content is re-ided on the way in (keeping the title — there is no original to tell it apart from), or the tombstone filter would delete it on the next reload.

### Progress & status derivation

Mastery is driven by a **Leitner box** (`lib/srs.ts`) for status, and **FSRS** (`lib/fsrs.ts`) for scheduling. Each `VocabularyItem` carries `box` + `dueAt` (+ optional `stability`/`difficulty`). The two mutators `applyAttemptsToItems` (quiz) and `applyFlashcardAssessmentToItems` (swipe) advance `box` via `scheduleNext` **and** compute the next FSRS state to set `dueAt` — **`box` still owns status, FSRS owns `dueAt`** (see the ADR in `docs/ARCHITECTURE.md` §7). `status` is **always derived, never trusted** — `deriveStatusFromBox` returns `new` (no attempts), `mastered` (`box >= MASTERED_BOX`), else `learning`. Legacy items are migrated in `normalizeItem` (`inferSrsFromLegacy` for box; FSRS state inferred from box, **never touching an existing `dueAt`**). Test results are also appended to `list.testHistory` (capped at 30 entries). **Adding a card field?** Extend `lib/item-content.ts` (it fans out to five parse sites automatically) **and** the hand-written mirror — `useVocabularyStore.updateWord` (re-assigns each field explicitly, so a missed one is silently dropped on every edit). The build-time path `lib/builtin-vocabulary.ts` is the other place to check.

### Quiz engine (`components/QuizRunner.tsx`)

Modes: `written | choice | mixed | test | full-review | exam` (the mock exams are `exam` runs with an `examPlan`, see **Exams**). Question selection is **spaced-repetition-aware**: `getSessionItems` prioritizes items that are **due** (`isDue` against `dueAt`), which re-includes mastered-but-due cards; it falls back to non-mastered then all so a session is never empty, ordered most-overdue-first with `getAdaptivePriority` as a tiebreak. `full-review` shuffles everything and, like every mode, writes results back to the SRS (decision and rationale in `docs/ARCHITECTURE.md`). Multiple-choice requires ≥4 distinct answers (`canUseChoice`; gap-fill cards use `canUseClozeChoice`), else falls back to written. Written answers go through `lib/answer-matching.ts`, which is **strict on spelling** (Dec 2026): `checkAnswer` is `correct` only on an exact folded match with an accepted variant — there is **no typo tolerance** (the old `correct-typo` verdict and `typoToleranceFor` are gone; `AnswerVerdict` is `correct | incorrect`). Folding still forgives what is not spelling: case, accents/niqqud, quotes, whitespace, edge punctuation (also per word) and Hebrew final letters (ך→כ, ם→מ, …, so either keyboard form matches). Accepted variants: synonyms separated by `,` `;` `/`, optional parentheticals (both « (se) rendre compte » → « rendre compte » and « se rendre compte »), `altAnswers`. `matchedAnswer` is the closest single variant, never the whole synonym list. On a written miss `diffWords` aligns the answer **word by word** (Levenshtein over words) and `QuizRunner`'s `AnswerWordDiff` renders one chip per word in `.answer-diff`: `.diff-word-match`, `.diff-word-misspelled` (letter diff of what was typed → the right spelling; « similar » = letter distance ≤ max(1, ⌊len/3⌋)), `.diff-word-wrong` (struck, then the expected word), `.diff-word-missing`, `.diff-word-extra`, plus an sr-only sentence. « J'avais raison » (practice modes, written only) is the escape hatch: it turns the miss into a correct answer. `levenshtein` is shared with `lib/quiz-options.ts`. Choice answers are exact; a distractor sharing a synonym with the answer is never offered (`buildOptions`).

**« Je ne sais pas ».** An outline `type="button"` next to « Valider », in every quiz mode except the mock exams (blind answering: there an unanswered question already counts as missed), for written and choice questions — not in flashcards. It records a miss flagged `QuizAttempt.dontKnow` (omitted when false, carried through all three attempt normalizers: `vocabulary-storage.ts`, `quiz-session-storage.ts`, `builtin-vocabulary.ts`, so it survives a reload before « Suivant »), drops whatever was typed or selected, and shows « Réponse : X » + « Pas de souci — ce mot repart de zéro. » (« … regarde bien la réponse. » on a retry, which records nothing) — no diff, no « J'avais raison ». In the SRS it is harsher than a miss: `scheduleOutcome(box, "unknown")` (`lib/srs.ts`) gives **box 0**, and `advanceSchedule` resets FSRS with `initialState(1)`. It counts wrong in the score, retries like any practice miss, and the score screen shows « Je ne sais pas » instead of « Pas de réponse ». In-progress sessions persist via `lib/quiz-session-storage.ts`, and `recordQuizProgress` is applied per finalized attempt.

**Gap-fill and distractors (`lib/quiz-options.ts`).** A card whose `translation` contains `____` is a gap-fill ("cloze"); it always grades `word`, whatever the direction, and can be multiple choice. Distractors are drawn in tiers: other gap-fill answers first, then plain words, and candidates sharing a logical-relation tag with the target (`lib/relation-tags.ts`: opposition, concession, cause… — near-synonymous connectors would show two correct answers) last. Part-of-speech tags deliberately do **not** count as relations: same-POS distractors are good ones. Ordinary cards never draw gap-fill sentences as distractors.

**Authored options and restatement (`lib/quiz-options.ts`).** A card with at least three usable `distractors` (`authoredDistractors`: trimmed, distinct and never the answer, compared folded) has **authored options** (`hasAuthoredOptions`): a choice question offers `word` plus three of them, shuffled, and draws nothing from other cards; `supportsChoice` is true whatever the list size; it is always asked `translation` → `word`, whatever the direction toggle. A gap-fill card with authored options keeps its gap-fill display. A **non-cloze** card with authored options is a **restatement** card (`isRestatementItem`: `translation` = the original sentence, `word` = the restatement that keeps its meaning, `note` = optional explanation). **The rule is the card shape, not `list.section`**, so it holds for retries, resumed sessions, cloud-synced lists and lists without a section. A restatement card is **choice-only in every mode** (`getQuestionType`'s `choiceOnly`; its retry stays choice). On resume, `hydrateQuestions` keeps a card's saved options only if they contain the answer **and**, for a card with authored options, all come from its current `word` + authored distractors (`savedOptionsMatchCard`); otherwise a restatement card or a choice question with authored options gets fresh options (never degraded to written), its eyebrow reads « Choisis la phrase de même sens », and it is never drawn as a distractor for another card, nor counted by `canUseChoice`/`canUseClozeChoice`. Long options use `.choice-grid-sentences` (one full-width option per row, `/* Restatement options */` in `app/globals.css`). `ListDetail` hides « Quiz écrit » and the direction toggle on a choice-only list — decided **from the cards** (every card `isRestatementItem`), never from `section`, so it cannot disagree with `QuizRunner`; the « Quiz écrit » / « Test mixte » help says restatement cards stay choice when a list mixes them with others. Choice grading stays exact string equality; « J'avais raison » stays written-only. Cards without distractors behave exactly as before.

**Chrono examen (`exam` mode).** Offered only for lists with an `exam` (`ListDetail`). The pace is `examPaceFor(list.exam, list.section)` (`lib/exams.ts`): the section's official pace when it has its own (`SECTION_PACES` — Amirnet restatement: series of 3, 120 s each), else the exam default in `EXAMS` (Amirnet 8 × 60 s, YAEL 22 × 55 s). `getExamSeries` builds a series of `seriesLength` questions (SRS-ordered pool first, topped up from the rest of the list), choice wherever the card allows it, `secondsPerQuestion` each. The clock is an **absolute deadline** (epoch ms) stored in the quiz session (`QuizSessionState.deadline`) and recomputed from `Date.now()` on every tick (`lib/exam-timer.ts`), so a reload resumes with the time really left and nothing drifts; `resolveDeadline` keeps a saved deadline only when the saved questions really resume. An answer after the deadline is rejected even between ticks. At time-up the run finishes once: **unanswered questions are not recorded to the SRS** (no attempt exists) but **count in the score** (`total`, optional `TestHistoryEntry.unanswered`, shown on `ScoreScreen`). Like `test`, no « J'avais raison » override. The countdown turns urgent under one minute and the polite live region speaks only twice (last minute, time-up). Details in `docs/ARCHITECTURE.md` §8.

**« Quitter l'examen » (Chrono examen).** A per-list `exam` run (no `examPlan`) shows an outline `.exam-quit` button in the study header next to the ✕ (`canAbandon`); the ✕ keeps its behaviour (a pause: the session stays resumable). The mock exams have « Arrêter l’examen » instead (see **Exams**). It opens a `Modal` « Quitter l'examen ? » in « tu » (« La série s’arrête ici et ne sera pas notée. Les réponses déjà validées restent comptées dans tes révisions. Le chrono continue de tourner pendant ce temps. ») with « Continuer l'examen » (secondary; Escape / « Fermer » do the same) and « Quitter » (danger). The clock keeps running behind the dialog; time-up still ends the run normally and unmounts it. Confirming runs `QuizRunner`'s `abandonRun` → `onAbandon` (offered only when that prop is passed): a deadline already passed goes to time-up instead; otherwise `finishedRef` is set, `finalizePending` records an answer already checked but not « Suivant »-ed, and `onFinish` is **never** called. `VocabularyApp`: for `exam`, `clearQuizSession` + back to the list (no `testHistory` entry, the next « Chrono examen » is a fresh series; finalized answers stay in the SRS). **E2E:** match it with `exact: true` — the dialog's « Quitter » is a substring of both « Quitter l'examen » and « Quitter l'exercice ».

**In-session retry (`lib/quiz-retry.ts`).** In the practice modes (`written`, `choice`, `mixed`, `full-review`) a missed card comes back `RETRY_GAP` (3) questions later — at the end if fewer remain — at most twice per session; `test` and `exam` never retry. It is queued on « Suivant » (so « J'avais raison » clears the miss first) and is **practice only**: kept out of `attempts`, never sent to `onAttemptFinalized`, absent from the score and `testHistory`. The same `itemId` can therefore appear more than once in `questions` — never key anything on it alone. Persisted as `QuizSessionQuestion.retry`; shown with an « À revoir » badge (`.quiz-retry-badge`). The mock exams (`exam` mode) never retry either. Details in `docs/ARCHITECTURE.md` §8.

### Exercise view (« logo only »)

`VocabularyApp` computes `inExercise = (selectedList || mockRun) && view ∈ {quiz, flashcards, score}`. While true the screen belongs to the exercise: `header.app-topbar` (Accueil / Synchroniser / Nouvelle liste) is replaced by `header.exercise-topbar` holding only `BrandLogo`, **not** a button or link (a stray tap cannot abandon a session); `.app-shell-exercise` + `.workspace.exercise-mode` hide `.library-panel` at every width (and the footer inside it) and center the exercise in a ~720px column. Every study header (quiz, its empty state, flashcards, the flashcards summary, score) leads with an `IconButton` ✕ `.study-exit`, label « Quitter l'exercice », wired to `onBack`; the list and mode titles are `sr-only` (the `h1` stays for assistive technology); the counter `.study-count` and the Chrono timer stay visible. The score screen has a labelled way out too — « Retour à la liste » (mock exam: « Retour aux listes ») next to « Recommencer » — and no percentage chip any more (the ring says it). **E2E:** leave an exercise with `getByRole("button", { name: "Quitter l'exercice", exact: true })`. Never match « Retour » by substring: it also hits « Retourner » (the flashcard flip) and « Retour à la liste ». Covered by `e2e/exercise-view.spec.ts` on desktop and mobile.

### Rewards

- **Confetti** (`components/Confetti.tsx`): a dependency-free canvas burst (~2.6 s, the app's palette read from `:root`, 120 pieces, 200 for « big »), `canvas.confetti-canvas` portalled to `<body>`, `aria-hidden`, `pointer-events: none`, and **not rendered at all** under `prefers-reduced-motion` (decided after mount). It fires once on mount: on `ScoreScreen` when `celebrate` is set (a run that just ended, never a result reopened from the history; mock exams included) and on the flashcards summary — **never for a low score** (below). « big » when the score is ≥ 80 %, or ≥ 80 % « Acquis » in flashcards, or the whole list is mastered.
- **Reward words**: `.score-reward` on the score (≥ 90 « Impressionnant ! », ≥ 70 « Très beau travail ! », else « Bien joué, ça progresse ! »), `.score-gained` « +N mot(s) acquis » for cards this run moved to mastered (fresh runs only: `masteredAtStart` is null for a resumed run or a history review), `.flashcard-summary-reward` on the flashcards summary.
- **Low score** (`LOW_SCORE_THRESHOLD = 50` in `lib/motivation.ts`, strictly below; `isLowScore`): no confetti and no reward headline, but `encouragementFor(percent, random)` — pure, one of ten `ENCOURAGEMENT_PHRASES` in « tu », null from 50 % up — plus a concrete next step. Score (quiz, Chrono examen, mock exam; the ring's rounded percent): `.score-encouragement` with `.score-encouragement-phrase` and `.score-encouragement-nudge` (missed words → « Repasse les mots à revoir plus bas, puis relance une série / retente un examen avec « Recommencer ». »; only unanswered → « Je ne sais pas » to pass a hard question). Flashcards (under half of the pass « Acquis », unrounded): `.flashcard-summary-encouragement`, nudge « Refais un tour avec « Recommencer »… ». The random roll is drawn once in a `useState` initializer, so the phrase never changes while the screen is up. Calm styling (teal left rule on a soft panel, no red).
- **Every ten words** (`lib/motivation.ts`, `components/MotivationToast.tsx`): `motivationFor(count, previous)` is pure — a phrase on 10, 20, 30…, null otherwise, never the previous phrase's template. `useMotivationToast` shows it in `.motivation-toast` inside a permanently mounted `.motivation-toast-region` (`role="status"`, polite) for ~3 s, fixed over the logo, `pointer-events: none`. Quiz: counted on « Suivant » as the run's **recorded** attempts (« Je ne sais pas » included, retries never, so the count survives a reload with the session), in the **practice modes only** (`written`, `choice`, `mixed`, `full-review`) — never in `test` or `exam` (mock exams included). Flashcards: cards assessed in this pass, derived from the resume index (« Annuler » cannot cheer the same ten twice). The last question/card gets the score/summary instead of a toast.

### Flashcards (`components/FlashcardMode.tsx`)

Pointer-event swipe deck: swipe right = "mastered", left = "learning" (thresholds at top of file). A tap (or click, or Enter) on the card flips it: the stage takes **pointer capture only once a gesture moves past 8 px** — capturing on pointerdown retargets the pointerup to the stage, so the click never reached the card button and tapping never flipped it. A drag suppresses the click that follows its release. Sentence cards (gap-fill, restatement) carry `.flashcard-sentences`: both faces share one grid cell instead of being absolutely positioned, so the card grows with a long sentence and its note. Resume index is persisted per-list and restored on entry. A gap-fill card is shown the other way round, like its quiz question: the sentence with its blank on the front, the word and its meaning (`note`) on the back. A restatement card (`isRestatementItem`) turns the same way: « Phrase » (the original `translation`) on the front, « Même sens » (`word`) and its `note` on the back; its distractors are not shown. There is **no** « Je ne sais pas » in flashcards (« À revoir » already means it). The deck is an exercise view (see above), cheers every ten cards and ends on a summary with confetti (see **Rewards**).

### Import / export — removed

There is **no user-facing import, export or share-by-link in either build**: no topbar « Exporter » / « Importer », no file input, no `#share=` fragment or modal (`lib/share-link.ts` is gone), no `scripts/import-phone-export.mjs` / `npm run import:phone`, no backup offer on « Réinitialiser la progression», no export button in the storage-full messages. Reason: the maintainer alone manages the lists (the bundle is hand-edited, see above), and an export nobody can import back is a dead end. A legacy `#share=` link is inert (asserted by `e2e/no-import-export.spec.ts`).

What stays, deliberately:
- `createExportPayload` / `parseExportPayload` (+ `lib/export-format.ts`): the format of the **rotating local backups** (`lib/local-backup.ts`, restored through `loadListsFromBackup`). Don't delete them as "dead import code".
- `store.importLists`: used by **cloud sync** pulls only.
- **Quizlet paste** (`lib/vocabulary-import.ts`): tab-separated `word\ttranslation` lines in the authoring-mode list form.
- The rescue download in `app/error.tsx`, in both modes, as « Enregistrer un diagnostic » — a file to attach to a report, not a backup (nothing can restore it).

## App mode (`lib/app-mode.ts`)

`CURATED_LIBRARY` / `canEditLibrary`, from `NEXT_PUBLIC_CURATED_LIBRARY` (inlined by Next at build time). Absent ⇒ **authoring**: the full app, and what `npm run dev`, `npm test` and 20 of the 21 spec files use. `=1` ⇒ **curated library**: the bundled lists are the only lists — `VocabularyApp` filters the library (and `selectedList`) to `isPublicListId`, so local lists left in storage by an earlier build (the old demo list) stay stored but out of sight, since a tester could neither edit nor delete them.

`VocabularyApp` reads the constant once and threads a `canEdit` prop into `ListLibrary` and `ListDetail`, so those components stay pure. What it hides: the topbar's « Nouvelle liste », per-list edit/delete, per-word edit/delete, « Ajouter un mot », « Modifier/Supprimer la liste », and the welcome panel's « Créer une liste ». Both empty states lose their call to action, and so does the welcome copy (plus `APP_DESCRIPTION` in `app/layout.tsx`, which is the page description and the share card's subtitle). Import, export and share are gone from **both** builds, so they are no longer part of what the flag hides. The exam welcome screen is the same in both builds and offers no creation path (asserted by `curated-library.spec.ts`).

**Two labels, one action — and that is how the first leak shipped.** The welcome panel's creation button says « Créer une liste », not « Nouvelle liste ». Gating the topbar and asserting only on its label let the welcome CTA reach production live in `7dc8d70`; the panel is `display:none` below 760px, so the `curated-mobile` project could not see it either. When you add a path that touches list content, search for the **action**, not for a label you remember.

**Cloud sync is gated on the mode too** — `lib/useCloudSync.ts` does `isCloudEnabled() && canEditLibrary`. A pull adds lists, so sync is an inbound content path like any other, and leaving it to the deployment's env vars is not enough: this project shipped a beta with `NEXT_PUBLIC_SUPABASE_*` set by accident, which gave every tester an anonymous identity and uploaded their lists.

Deliberately kept: « Réinitialiser la progression » (progress, not content) and every study mode, « Chrono examen » included. The error page's download is « Enregistrer un diagnostic » in both modes, and the storage-full messages carry no "exportez vos listes" advice — pointing at a button that is not there is the hollow offer that code was written to fix.

Two reasons it is a flag and not a deletion: the maintainer needs the editing UI to author the bundled lists, and 14 of the 21 spec files build their fixtures through « Nouvelle liste » (`createListWithTerms`, which pastes Quizlet-style terms). It is also **not a permission** — client-side app, no server, no accounts: it closes the path, not the door.

## PWA & the dev service-worker gotcha

`app/manifest.ts` is a Next metadata route serving `/manifest.webmanifest`; `public/sw.js` is the service worker (cache-first for manifest/icons, stale-while-revalidate for `/_next/static/*`, network-first for navigations, cache name `aj-words-v*`).

**The service worker only registers in production over HTTPS or LAN hosts.** In development the opposite happens — *two* mechanisms actively unregister any SW and delete `aj-words*` caches: an effect in `VocabularyApp.tsx` and an inline script in `app/layout.tsx`. This intentionally prevents a stale SW from breaking the dev preview, so:
- Any caching/offline change must be verified with `npm run build` + `npm run start`, not `npm run dev`.
- If you bump cache behavior, bump `CACHE_NAME` in `public/sw.js`.

## Horizon 3 modules (differentiators)

- `lib/fsrs.ts` — FSRS-5 scheduler (pure). Drives `dueAt` only; `box` stays the mastery scale. See the ADR in `docs/ARCHITECTURE.md` §7.
- The activity heatmap and daily goal (`ActivityHeatmap`, `lib/activity-log.ts`, `lib/daily-goal.ts`) were **removed in Dec 2026** at the maintainer's request: the library panel shows only the lists. Devices that used them keep the inert keys `ajwords.v1.activityLog` / `ajwords.v1.dailyGoal`; nothing reads them. Don't reintroduce a review journal without asking.
- `lib/exams.ts` + `lib/exam-timer.ts` + `lib/relation-tags.ts` — the exam library; see **Exams** and **Quiz engine**.
- `lib/mock-exams.ts` + `lib/exam-sections.ts` + `lib/mock-exam-results.ts` — the mock exams; see **Exams**.
- `lib/motivation.ts` + `components/Confetti.tsx` + `components/MotivationToast.tsx` — rewards; see **Rewards**.

## Cloud sync (optional, opt-in)

Off by default. `lib/supabase-client.ts` `isCloudEnabled()` gates the whole feature on `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`; absent them, every sync call is a no-op, the **Sync** button is hidden, and `npm test`/`npm run e2e`/offline all behave exactly as the local-only app. Setup lives in `supabase/schema.sql` + `README.md#cloud-sync-optional`.

- **Scope is content only.** `lib/cloud-sync.ts` `toCloudList`/`itemToCloud` strip **all** progress (SRS box/dueAt/streaks/FSRS/testHistory) — only word/translation/note/example/altAnswers/tags sync. A pulled list is rebuilt with `normalizeList` (progress reset to fresh). **Builtin lists never upload** (`isPublicListId` filter); they already ship in the bundle.
- **Dedup rule** (`lib/list-dedupe.ts`, unit-tested): before upload, lists whose word|translation **pairs** are contained in a larger one (containment ≥ 0.9) collapse to the largest. Keyed on the *pair*, so the builtin "בחני מילים"/"השלמת משפטים" exercise pairs (0 identical pairs) are never merged.
- **Identity = anonymous auth + QR pairing, no login/no typed code.** `lib/device-pairing.ts` writes a short single-use code + the session into `device_pairings`; the new device opens `#pair=<code>` (a URL fragment, never the query string), redeems it via the `redeem_device_pairing` SECURITY DEFINER RPC, and adopts the session. Only the short code rides in the QR. `components/SyncDeviceModal.tsx` renders it with `qrcode-generator` (zero-dep, GIF data URL). **Trade-off:** anonymous identity has no recovery (documented in README).
- **Wiring**: `lib/useCloudSync.ts` (layered on the store, never mutating it) signs in / pairs, pulls + merges newer-or-absent lists by `updatedAt`, then debounces an **upsert-only** push (never deletes — a failed sync can't lose data). `next.config.ts` injects the Supabase origin into CSP `connect-src` at build time when the env var is set.

## Other notes

- `components/InstallAppGuide.tsx` is « Ajouter l’app sur ton téléphone » in the hero (the `ExamPicker` intro and the desktop welcome panel): a closed `<details>` with Safari (iPhone) and Chrome (Android) steps, the tab preselected from the user agent, hidden by CSS under `display-mode: standalone`. Its step labels mirror the browsers' own menu wording — re-check them when iOS/Chrome rename those entries.
- **Brand: Mila.** The app was renamed from « AJ Words » in Dec 2026, **front end only**. Kept on purpose under the old name: the localStorage keys (`worddeck.v1.*`, `ajwords.v1.*` — renaming them would orphan every tester's progress), the service-worker cache prefix `aj-words-v*` and the dev cleanup that matches it, the package name and the repository. User-facing text says « Mila ».
- **Mila design system** (`app/globals.css`): tokens in `:root` (cream `--bg`, ink `--text`, `--line` borders, tomato `--tomato` / `--primary`, `--mint`, `--honey`), and a « Mila — visual layer » block at the **end** of the file that restyles components (2px borders, solid "chunky" shadows, large radii) without touching layout or breakpoints. **White text only on `--primary` (#d63c1c, 4.65:1)** — the bright `--tomato` (#ff5a36) is for marks, rings and illustrations, never behind text. Status: mint = acquis, honey = en cours / à revoir. Font: Nunito, self-hosted through `@fontsource-variable/nunito` (CSP `font-src 'self'`; `next/font/google` would need the network at build time).
- **Theme** (`lib/theme.ts`): « Système » by default (follows `prefers-color-scheme`, live), or forced light/dark by the topbar button (Système → Clair → Sombre). The resolved theme is `<html data-theme>`, set **before the first paint** by `THEME_INIT_SCRIPT` (inline in `app/layout.tsx`, hence `suppressHydrationWarning` on `<html>`), which also rewrites `<meta name="theme-color">`. Dark mode is tokens only (`:root[data-theme="dark"]` in `globals.css`): never hard-code a light colour in a component rule — add a token. The one deliberate exception is the white behind the sync QR code.
- `components/Mascot.tsx` (moods `neutral` / `happy` / `oops`) is decorative and `aria-hidden`; keep it to key moments (library greeting, the « Réviser » button, the welcome visual, the quiz verdict in `.answer-feedback`). `components/BrandLogo.tsx` is the same bubble as a logo; the PWA icons in `public/icons/`, `public/apple-touch-icon.png` and `app/icon.png` are rendered from it — regenerate them (headless Chromium screenshot of the SVG) if the mark changes, and bump `CACHE_NAME`.
- Mode buttons in `ListDetail` carry a one-line `ModeHint` that is `aria-hidden`, so each button's accessible name stays exactly its label (« Cartes mémo », « Réviser (3) »…) — `startMode` in `e2e/helpers.ts` matches those names with `exact: true`. The library greeting's button is « Commencer », not « Commencer par <titre> », so it never collides with specs that find a list card by its title.
- `components/ui.tsx` holds the shared design-system primitives (`Button`, `IconButton`, `Modal`, `TextField`, and the `cx` class-name helper) — reuse these rather than hand-rolling buttons/inputs. `Modal` **portals to `document.body`**, so it renders above any local stacking context (e.g. opened from deep inside the library panel).
- `next.config.ts` defines `allowedDevOrigins` (private-network ranges for phone testing), security headers, and explicit no-cache headers for `/sw.js`. Its `script-src` adds `'unsafe-eval'` **in development only** (`NODE_ENV === "development"`): React Refresh evaluates code as a string, so without it `npm run dev` dies on an `EvalError` and never hydrates — the page just sits on the loading screen. Never let that keyword reach the production CSP; check with `curl -sI http://localhost:3000/ | grep -i content-security` after `npm run build && npm run start`.
- `package.json` has a PostCSS override because Next pins a vulnerable transitive version; verify `npm audit` when touching framework dependencies.
- `eslint.config.mjs` disables `react-hooks/set-state-in-effect` — the store's hydration pattern depends on setting state inside effects.
- **The UI is in French.** Strings are hardcoded in place — there is no i18n layer, deliberately. Translate the *values* of the label maps (`StatusBadge`, `STATUS_FILTERS`, `modeTitles`/`modeLabels`/`questionTypeLabels`) and never their keys: those are persisted `status` / `QuizMode` data and also feed CSS classes and storage keys. User-facing strings also live in `lib/vocabulary-storage.ts` (storage-full messages, `"Liste sans titre"`, the `" (copie locale)"` suffix). Dates go through `UI_LOCALE` (`lib/formatting.ts`), pinned to `fr-FR` so a device set to English does not render half the interface in English. Pluralisation uses `n <= 1`, not `n === 1`: **zero is singular in French**. The copy always addresses the learner with **« tu »**, never « vous » (« Choisis », « ta progression »), and avoids gendered agreement with the learner; `lib/tutoiement.test.ts` scans `components/`, `app/` and `lib/` (card data and `lib/sources.ts` excluded) for « vous / votre / vos » and « -ez » verbs outside comments.
- Text that can be Hebrew gets `dir="auto"` (prompts, options, notes, flashcard faces) so mixed-script content lays out correctly; add it to any new element that renders card content.
- The e2e specs select by visible French text, so any label change breaks them. `getByRole("button", { name })` matches the accessible name, which for `IconButton` comes from its `label` prop — renaming one silently breaks specs that never mention the component. Beware `title` on a `Button`: it wins the accessible-name computation, which is why the study-mode descriptions live in a `<details>` rather than in tooltips.
- `lib/app-version.ts` exposes the build identity (injected by `next.config.ts` from `package.json` + `VERCEL_GIT_COMMIT_SHA`) and `FEEDBACK_EMAIL`. The "Donner mon avis" link is a `mailto:` with the build and the browser pre-filled in the body — there is no backend to post a form to. An empty `FEEDBACK_EMAIL` hides the link rather than shipping a dead one, and the link must NOT carry `target="_blank"`: browsers hand a `mailto:` to the mail client and leave an empty tab behind.
- The working tree accumulates **cloud-sync conflict copies** named `<name> 2.ts` / `CLAUDE 2.md` (iCloud/Dropbox duplicates). They are stale snapshots, not real modules: `tsconfig.json` excludes `**/* ?.ts(x)`, eslint ignores them, and the `lib/*.test.ts` test glob doesn't match them. (The exclude uses `?`, not `[0-9]` — TypeScript globs support `*` and `?` but not character classes — and it covers ` 2` through ` 9`, because iCloud does produce copies past ` 2`, including inside `.next/`, where they break `tsc`.) Never edit one and never treat one as the source of truth — delete them instead. If you find a symbol only in a `* 2.ts` file, it was removed from the real one on purpose.
