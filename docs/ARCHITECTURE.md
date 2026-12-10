# Architecture

A deep dive into how AJ Words is structured: the data model, where state lives, the
non-obvious flows (builtin lists, copy-on-write, progress merging), the quiz engine,
and the PWA layer. For a quick start and feature overview see the
[README](../README.md); for contributor/agent conventions see [CLAUDE.md](../CLAUDE.md).

## Contents

1. [Overview and principles](#1-overview-and-principles)
2. [Layered architecture](#2-layered-architecture)
3. [Data model](#3-data-model)
4. [State and persistence](#4-state-and-persistence)
5. [Builtin lists and copy-on-write](#5-builtin-lists-and-copy-on-write)
   - [5.1 Retired builtin lists](#51-retired-builtin-lists)
6. [List load and progress merge](#6-list-load-and-progress-merge)
7. [Progress and mastery](#7-progress-and-mastery)
8. [Quiz engine](#8-quiz-engine)
9. [Flashcards](#9-flashcards)
10. [Import and export (removed)](#10-import-and-export-removed)
11. [PWA and service worker](#11-pwa-and-service-worker)
12. [Component map](#12-component-map)
13. [Configuration notes](#13-configuration-notes)
14. [Testing](#14-testing)

---

## 1. Overview and principles

AJ Words is a **fully client-side** vocabulary-learning PWA built on Next.js 16 (App
Router), React 19, and TypeScript (strict). There is **no backend, no database, and no
API routes** — every byte of user data lives in the browser's `localStorage`.

The whole app is one route. [`app/page.tsx`](../app/page.tsx) renders a single client
component, [`components/VocabularyApp.tsx`](../components/VocabularyApp.tsx), which owns
all view state via a `view` enum (`home` · `list` · `flashcards` · `quiz` · `score`) and
orchestrates every child component. The `@/*` import alias maps to the repo root
(`tsconfig.json`).

Guiding constraints:

- **Data logic is centralized and pure.** All normalization and progress math lives in
  [`lib/vocabulary-storage.ts`](../lib/vocabulary-storage.ts), a framework-free module.
  Components never read or write `localStorage` directly for vocabulary data — they go
  through the [`useVocabularyStore`](../lib/useVocabularyStore.ts) hook.
- **Status is derived, never trusted.** A word's `new`/`learning`/`mastered` status is
  always recomputed from its counters; stored status is only an output.
- **Bundled lists are shared and read-only**, with copy-on-write on first edit (see
  [§5](#5-builtin-lists-and-copy-on-write)).

## 2. Layered architecture

```mermaid
flowchart TD
  P["app/page.tsx"] --> VA["VocabularyApp.tsx"]
  VA --> Views["ListDetail / FlashcardMode / QuizRunner / ScoreScreen"]
  VA --> Hook["useVocabularyStore.ts"]
  Hook --> Lib["vocabulary-storage.ts (pure logic)"]
  Lib --> LS[("localStorage")]
  Lib --> Builtin["builtin-vocabulary.ts + .json"]
```

- **UI layer** — `VocabularyApp` plus the view/modal components in `components/`.
- **Store layer** — `useVocabularyStore` holds the React state, hydrates on mount, and
  autosaves on change. It exposes intent-level mutators (`addWord`, `updateList`,
  `recordQuizProgress`, …) and never leaks `localStorage` details upward.
- **Storage layer** — `vocabulary-storage.ts` is pure functions over plain objects:
  load/save, normalization, progress math, export/import payloads.
- **Seed data** — `builtin-vocabulary.ts` compiles the bundled
  `builtin-vocabulary-data.json` into typed `WordList`s.

## 3. Data model

All types are defined in [`types/vocabulary.ts`](../types/vocabulary.ts).

| Type | Key fields | Notes |
| --- | --- | --- |
| `WordList` | `id`, `title`, `language?`, `exam?`, `section?`, `course?`, `items[]`, `testHistory[]`, `createdAt`, `updatedAt` | Top-level container. `exam` is an `ExamId` from [`lib/exams.ts`](../lib/exams.ts) (`amirnet` \| `yael`); `section` a `ListSection` from [`lib/list-sections.ts`](../lib/list-sections.ts); `course` free text normalized by [`lib/courses.ts`](../lib/courses.ts), used only on lists without an exam. Each is omitted when absent, and a builtin takes them from the bundle. |
| `VocabularyItem` | `id`, `word`, `translation`, `note?`, `example?`, `altAnswers?`, `tags?`, `status`, `attempts`, `correctCount`, `wrongCount`, `correctStreak`, `wrongStreak`, `lastTestedAt?`, `lastWrongAt?`, `box`, `dueAt`, `stability?`, `difficulty?`, `createdAt`, `updatedAt` | `status` is `new \| learning \| mastered`, always derived from `box`. `box` is the Leitner mastery scale; `dueAt` is scheduled by **FSRS** from `stability`/`difficulty` (see [§7](#7-progress-and-mastery)). |
| `TestHistoryEntry` | `id`, `mode`, `attempts[]`, `correctCount`, `total`, `score`, `createdAt`, `unanswered?` | One completed quiz; `score` is a 0–100 percentage. `unanswered` (exam mode only) counts questions the clock cut off: they have no attempt but are part of `total`. |
| `QuizAttempt` | `itemId`, `questionType`, `prompt`, `correctAnswer`, `userAnswer`, `isCorrect`, `options?`, `dontKnow?` | `questionType` is `written \| choice`; `options` only for choice. `dontKnow: true` marks « Je ne sais pas » (always also `isCorrect: false`; omitted when false) — see [§7](#7-progress-and-mastery). |
| `ListProgress` | `total`, `mastered`, `learning`, `fresh` | **Derived** (via `getProgress`), never stored. |

`QuizMode` is `written | choice | mixed | test | full-review | exam | mock-exam` (single source: [`lib/quiz-modes.ts`](../lib/quiz-modes.ts)). A `mock-exam` run is never stored anywhere ([§8](#examen-de-test-mock-exam-mode)).

### LocalStorage keys

| Key | Shape | Written by |
| --- | --- | --- |
| `worddeck.v1.lists` | `WordList[]` — local lists in full, plus compact progress overlays for touched builtin lists | `saveLists` (via the store) |
| `ajwords.v1.ui` | `{ selectedListId }` — last opened list (also mirrored to the `?list=` URL param) | `VocabularyApp` |
| `ajwords.v1.flashcards` | `{ [listId]: { nextIndex, updatedAt } }` — per-list flashcard resume position | `VocabularyApp` |
| `ajwords.v1.quizSessions` | `{ [listId:mode]: QuizSessionState }` — in-progress quiz, resumed after reload; exam runs also store their absolute `deadline` | `lib/quiz-session-storage.ts` |
| `ajwords.v1.quizPrefs` | `{ [listId]: { direction } }` — per-list quiz direction | `lib/quiz-preferences.ts` |

## 4. State and persistence

[`useVocabularyStore`](../lib/useVocabularyStore.ts) is the single source of truth for
list data:

- **Hydrate on mount** — an effect calls `loadLists()` once and sets `hydrated`.
- **Autosave on change** — a second effect calls `saveLists(lists)` whenever `lists`
  changes (guarded by `hydrated` so the initial empty state doesn't clobber storage).
  Public lists are compacted before persistence: untouched bundled lists are omitted,
  and touched bundled lists store only per-item progress overlays plus test history.
- **Intent-level mutators** — `addList`, `updateList`, `deleteList`, `addWord`,
  `updateWord`, `deleteWord`, `recordQuizProgress`, `recordFlashcardProgress`,
  `addTestHistory`, `importLists`. The mutators that can touch a builtin list return
  `{ copied: boolean, listId }` so the UI can react to a copy-on-write fork.

`VocabularyApp` keeps the remaining **UI** state (current view, selected list, modal
state, in-flight quiz attempts) and manages the two UI-only `localStorage` keys directly
through small helpers (`readPreferredListId`/`writePreferredListId`,
`readFlashcardPosition`/`writeFlashcardPosition`).

## 5. Builtin lists and copy-on-write

> **Current state:** the bundle ships **17 lists / 617 cards** for two exams (see
> [§5.2](#52-exams-and-the-library-sections)), so builtin lists are live. The old
> starter list was retired (its id is among the tombstones of
> [§5.1](#51-retired-builtin-lists)). The bundle is authored **only** by editing
> [`lib/builtin-vocabulary-data.json`](../lib/builtin-vocabulary-data.json) by hand — no
> import or generation script feeds it. `terms` shape only, a new list needs a new id, a
> list is added to `RETIRED_BUILTIN_IDS` before being removed, and every list needs a
> valid `exam`; all guarded by `lib/builtin-vocabulary.test.ts`. The deletable demo
> list ([`lib/demo-list.ts`](../lib/demo-list.ts)) is seeded only when the bundle is
> empty.

This is the central non-obvious concept. The app once shipped 19 pre-seeded lists
(Darija + Hebrew Quizlet units) with their owner's progress; the bundle now holds the exam library, in
[`lib/builtin-vocabulary-data.json`](../lib/builtin-vocabulary-data.json), compiled into
typed `WordList`s by [`lib/builtin-vocabulary.ts`](../lib/builtin-vocabulary.ts). Builtin
lists are treated as **shared / read-only**:

- `isPublicListId` (= `isBuiltinListId`) gates every place a list could be mutated.
- A builtin list **cannot be deleted**, and any edit to it (rename, add/edit/delete a
  word) does **not** mutate it. Instead the store calls `createLocalCopy` to fork a
  brand-new local list — fresh `id`, title suffixed `" (local copy)"` — and switches the
  user to it.
- Every affected mutator returns `{ copied, listId }`; when `copied` is `true`,
  `VocabularyApp` selects the new list and shows a "Created a local copy…" notice.

```mermaid
flowchart TD
  E["User edits a public list"] --> C{"isPublicListId?"}
  C -- no --> M["mutate in place + touchList"] --> R1["return copied: false"]
  C -- yes --> F["createLocalCopy: new id + '(local copy)' title"]
  F --> P["prepend new list to state"]
  P --> R2["return copied: true + new listId"]
  R2 --> N["UI: show notice + select copy"]
```

The same rule applies to `store.importLists` (now used only by cloud sync): an incoming
list whose `id` matches a builtin id is turned into a local copy rather than overwriting
the shared definition.

### 5.1 Retired builtin lists

Removing a list from the bundle (or emptying it) is **not** a safe operation on its own, and this is the trap it hides.

A builtin list is never stored whole. `createPublicListOverlay`
([`lib/vocabulary-persistence.ts`](../lib/vocabulary-persistence.ts)) writes a compact
**progress overlay**: only the items whose progress changed, and only their `id` plus
progress fields — no `word`, no `translation`. Re-inflating that overlay depends on the
canonical builtin definition still existing. Remove a builtin and `isPublicListId`
becomes permanently false for its id, so those overlays fall through the "local lists" filter in
`mergeStoredLists` and surface as **real, editable lists of blank cards** — which
`saveLists` then rewrites in full, making the damage permanent, and which `cloud-sync`
would happily upload.

[`lib/retired-lists.ts`](../lib/retired-lists.ts) drops them on the way in, from inside
`mergeStoredLists` — the single funnel shared by `loadLists` and `loadListsFromBackup`.
The backup path matters: the rotating local backups store the lists in **full**, so they
are a second, nastier resurrection route.

`isRetiredBuiltinList` matches on two things, and needs both:

| Check | Catches | Why the other one is not enough |
| --- | --- | --- |
| `RETIRED_BUILTIN_IDS` (36 ids) | Any stored state for a list that was once bundled, including a full-content copy restored from a backup | The shape check waves a full-content restore straight through |
| Shape: every card has neither word nor translation | Orphaned overlays whose ids were never enumerated | Enumeration missed 3 ids once already (`d207199` → `77298ec`) |

The id set is a **permanent tombstone list**: never remove an entry, and append to it
before removing any list from the bundle. The shape check requires `items.length > 0`,
or it would also delete a list the user just created and has not filled in yet.

One consequence worth remembering: a list arriving through `importLists` (cloud sync) with
a retired id carries real content. `importLists`
([`lib/useVocabularyStore.ts`](../lib/useVocabularyStore.ts)) therefore assigns those a
fresh id on the way in — keeping the title, since unlike a copy-on-write fork there is no
original left to distinguish it from. Without that, the tombstone filter would delete the
list on the next reload.

### 5.2 Exams and the library sections

[`lib/exams.ts`](../lib/exams.ts) is a pure registry: `EXAM_IDS` (`amirnet`, `yael`) and
`EXAMS`, giving each exam a French `label`, `secondsPerQuestion` and `seriesLength`
(pacing from NITE: Amirnet 60 s, series of 8; YAEL 55 s, series of 22). `normalizeExamId`
is applied by both parse paths (`builtin-vocabulary.ts` for the bundle, `normalizeList`
for stored lists), which omit the key when it is absent so a list without an exam
round-trips unchanged.

`groupListsByExam` splits lists into one group per exam (in `EXAM_IDS` order) followed by a
« Listes personnalisées » group (every list without an exam: bundled personal lists, which
carry `"exam": null` in the data file, and lists created in the app); `ListLibrary` renders
one section per group, and drops the headings when only « Listes personnalisées » exists and
no list in it has a course.
Inside « Listes personnalisées », lists are sub-grouped by their optional free-text `course`
(`lib/courses.ts` `groupListsByCourse`: alphabetical, case/accent-insensitive, then « Autres
listes »), once at least one list has a course. The exam also gates the « Chrono examen » mode
([§8](#8-quiz-engine)).

**Bundle content.** AMIRNET: English → French with the Hebrew in `note` (six vocabulary
units, logical connectors, two gap-fill lists). YAEL: Hebrew → French (connectors,
verbs + prepositions, nouns/adjectives, gap-fill). Conventions: connectors carry a
relation tag ([`lib/relation-tags.ts`](../lib/relation-tags.ts)), other cards a
part-of-speech tag; a gap-fill card has `____` in `translation`, the answer in `word`
and its meaning in `note`. Since Dec 2026 the Psychometric test has no English section,
and AMIRNET is the English exam.

## 6. List load and progress merge

Word **content** for builtin lists always comes from the bundled JSON, but a user's
**progress** on those words must survive reloads. `loadLists` reconciles the two:

```mermaid
flowchart TD
  S[("localStorage: worddeck.v1.lists")] --> PA["parse + normalize"]
  B["builtin lists (from JSON)"] --> MAP{"for each builtin id"}
  PA --> MAP
  MAP -- "stored exists" --> MG["mergeBuiltinListWithLocalState: JSON words + stored progress"]
  MAP -- "no stored" --> KEEP["use builtin as-is"]
  PA --> LOC["local-only lists pass through"]
  MG --> OUT["combined lists"]
  KEEP --> OUT
  LOC --> OUT
```

- `mergeBuiltinListWithLocalState` rebuilds each builtin list from its canonical JSON
  items, then overlays the stored per-item counters/status/timestamps where the item id
  matches. Words added or removed in the JSON therefore win; the user's stats follow
  along by id.
- Local (non-public) lists are returned verbatim.
- The result is `[...publicLists, ...localLists]`.

> **Maintenance note:** the runtime path (`vocabulary-storage.ts` `normalize*`) and the
> build-time path ([`builtin-vocabulary.ts`](../lib/builtin-vocabulary.ts))
> independently parse and validate the same shapes. Change one and you almost certainly
> need to change the other.

## 7. Progress and mastery

Mastery is driven by a **Leitner spaced-repetition engine**
([`lib/srs.ts`](../lib/srs.ts)). Each `VocabularyItem` carries a `box` (0…`MAX_BOX`) and a
`dueAt` date. `scheduleNext` promotes a card one box on a correct answer — each box has a
longer interval (`LEITNER_INTERVALS`, in days) — and demotes it one box, due immediately,
on a miss. `scheduleOutcome(box, outcome, now)` wraps it for the three review outcomes
(`ReviewOutcome`: `correct | wrong | unknown`): **`unknown`** — « Je ne sais pas » in a
quiz — sends the card straight back to **box 0**, due now, however far along it was.

| Box             | 0 | 1 | 2 | 3 | 4  | 5  | 6  | 7   |
| --------------- | - | - | - | - | -- | -- | -- | --- |
| Interval (days) | 0 | 1 | 3 | 7 | 16 | 35 | 75 | 150 |

Boxes 6–7 exist purely to keep spacing out mature cards — the mastery threshold is
unchanged at `MASTERED_BOX` (box ≥ 5), so they don't affect status, only how often a
long-mastered word comes back for review (instead of every 35 days forever).

`status` is **always derived** from the box by `deriveStatusFromBox`, never read from input:

- `attempts <= 0` → `new`
- `box >= MASTERED_BOX (5)` → `mastered`
- otherwise → `learning`

```mermaid
stateDiagram-v2
  [*] --> new
  new --> learning: first attempt (box 0 to 1)
  learning --> mastered: reach box 5 (5 correct in a row)
  mastered --> learning: wrong answer (box down one)
  learning --> learning: wrong answer (box down one)
  mastered --> learning: « Je ne sais pas » (box 0)
  learning --> learning: « Je ne sais pas » (box 0)
```

A « Je ne sais pas » card cannot go back to `new`: it has attempts, so box 0 derives
`learning`.

Two functions apply outcomes (counters **and** the Leitner schedule), then re-derive status:

- **`applyAttemptsToItems`** — folds `QuizAttempt`s onto the matching items; called per
  finalized attempt during a quiz. The outcome is `unknown` when `attempt.dontKnow`,
  else `correct` / `wrong`; the counters treat `unknown` exactly like a miss.
- **`applyFlashcardAssessmentToItems`** — applies a single swipe: `mastered` counts as a
  correct answer (promote one box), `learning` as a miss (demote one box).

> **`full-review` writes to the SRS like every other mode — by design.** A miss during a
> full review is genuine evidence of forgetting, so hiding it from the scheduler would let
> the schedule drift from reality (the same reasoning behind Anki's filtered decks
> rescheduling by default). A "casual review (no SRS impact)" toggle was considered and
> deferred.

Items saved before the SRS engine are migrated on load in `normalizeItem` via
`inferSrsFromLegacy` (box derived from the old streak counters, `dueAt` set to now so
nothing stays hidden).

Completed quizzes are also appended to `list.testHistory`, **capped at the 30 most recent
entries** (`addTestHistory` slices to 30).

### ADR: FSRS schedules `dueAt`; the Leitner box stays the mastery scale

**Context.** The Leitner engine above spaces cards on six boxes (plus two "mature"
boxes to 150 days). The product audit found the gap to FSRS is real — roughly 20–30 %
fewer reviews for the same retention — but secondary to *having* an SRS at all. Once
the fundamentals were in place, closing that gap became worthwhile.

**Decision.** [`lib/fsrs.ts`](../lib/fsrs.ts) implements FSRS-5 (19 default weights,
request retention 0.9) as pure functions: `nextState(prev, grade, elapsedDays)` and
`intervalDays(stability)`. It drives **`dueAt` only**. The `box` counter is unchanged —
it still moves ±1 per outcome (« Je ne sais pas » aside, below) and remains the single source of `status`
(`deriveStatusFromBox`), `ProgressSummary`, and everything the tests assert. Concretely,
the two write sites (`applyAttemptsToItems`, `applyFlashcardAssessmentToItems`) advance
`box` via `scheduleNext` exactly as before, then overwrite `dueAt` with
`now + intervalDays(nextStability)` and store the new `stability`/`difficulty`.

**Grade mapping.** A wrong answer → *Again*; a correct answer → *Good*; a flashcard
`learning` swipe → *Again*, `mastered` → *Good*. *Hard* and *Easy* are reserved (a
boolean attempt can't distinguish them). There is no "small typo" verdict to soften a
grade any more: written answers are strict ([§8](#8-quiz-engine)).

**« Je ne sais pas » (Dec 2026).** An admitted unknown is not a slip, so it is treated as
a card never learned rather than as one *Again* review: `advanceSchedule` takes the
outcome, and for `unknown` it sets box 0 (`scheduleOutcome`) and replaces the FSRS state
with `initialState(1)` (stability ≈ 0.4 days) instead of calling `nextState`, which would
keep part of the stability the card had built. It is the one place the Leitner box moves
by more than one step; status stays derived from it. Flashcards have no such outcome:
their « À revoir » swipe stays a plain miss.

**Migration.** `stability`/`difficulty` are optional. `normalizeItem` infers them lazily
for pre-FSRS cards (`stability ≈ the card's Leitner interval`, `difficulty` seeded from
misses) and **never touches an existing `dueAt`**; a brand-new card gets no FSRS state
until its first review, which initializes it. The bundled JSON carries no FSRS fields —
`builtin-vocabulary.ts` does not require them.

**Rollback.** `scheduleNext` remains exported; repointing the two write sites back to its
`dueAt` restores pure Leitner scheduling without a data change.

## 8. Quiz engine

[`components/QuizRunner.tsx`](../components/QuizRunner.tsx) builds a session up front with
`buildQuestions(list, mode, direction)`:

```mermaid
flowchart TD
  I["list.items"] --> Q{"mode == full-review?"}
  Q -- yes --> SH["shuffle all items"]
  Q -- no --> DUE["due items first (isDue), else non-mastered, else all"]
  DUE --> SO["sort most-overdue first, getAdaptivePriority tiebreak"]
  SH --> QT["per index: getQuestionType"]
  SO --> QT
  QT --> AU{"≥ 3 authored distractors?"}
  AU -- "yes, restatement" --> AOPT["always choice: word + 3 authored"]
  AU -- "yes, gap-fill" --> CH
  AU -- no --> CH{"choice and ≥ 4 distinct answers?"}
  CH -- yes --> OPT["buildOptions: 1 correct + 3 distractors"]
  CH -- no --> WR["written"]
```

- **Selection (`getSessionItems`)** — `full-review` shuffles everything; all other modes
  prioritize cards that are **due** for review (`isDue` against `dueAt`), which re-includes
  mastered-but-due cards. It falls back to non-mastered, then to all, so a session is never
  empty, ordering the pool most-overdue-first with `getAdaptivePriority` as a tiebreak.
- **Question type (`getQuestionType`)** — `written` is always written; `choice` is
  multiple-choice when possible; `mixed`/`test` alternate by index; `exam` and
  `mock-exam` are choice wherever the card allows it. Multiple choice requires at least 4 distinct answers in the
  graded direction (`canUseChoice`; gap-fill cards use `canUseClozeChoice`), otherwise it
  falls back to written.
- **Options (`buildOptions`, [`lib/quiz-options.ts`](../lib/quiz-options.ts))** — the
  correct answer plus 3 distractors, shuffled. Ordinary cards draw distractors from other
  ordinary cards only. A **gap-fill** card always grades its `word`, whatever the
  direction, and draws from other cards' `word` in tiers: other gap-fill answers first,
  then plain words, and candidates sharing a logical-relation tag with the target
  ([`lib/relation-tags.ts`](../lib/relation-tags.ts)) last, since same-relation connectors
  are near-synonyms and would show two correct answers. Part-of-speech tags do not count
  as relations. A candidate sharing any accepted synonym with the answer
  (`getAcceptedAnswers`: « caractéristique, trait » accepts « trait ») is never offered
  either: it would be a second right option.
- **Authored options and restatement** — a card carrying at least three usable
  hand-written `distractors` (`authoredDistractors`: trimmed, distinct, never the answer,
  compared folded) has **authored options**: its choice question is `word` plus three of
  them, shuffled, with nothing drawn from other cards, so `supportsChoice` holds whatever
  the list size; it is always asked `translation` → `word`, like a gap-fill. A gap-fill
  card with authored options keeps its blank display. A **non-cloze** card with authored
  options is a **restatement** card (`isRestatementItem`): `translation` is the original
  sentence, `word` the one that keeps its meaning. It is **choice-only in every mode** —
  typing a sentence is not the exercise — including `written`, its retries and a resumed
  session. On resume, `hydrateQuestions` keeps saved options only if they contain the
  answer and, for a card with authored options, all come from its current `word` +
  authored distractors (`savedOptionsMatchCard`, so a distractor edited in the bundle
  does not linger); otherwise it rebuilds them, never degrading a restatement card to
  written. Its eyebrow is « Choisis la phrase de même sens » and its options are laid
  out one full-width sentence per row. The rule is the **card shape, not
  `list.section`**: one predicate drives the choice-only rule, the eyebrow and the
  flashcard faces, and it holds for lists without a section. Restatement answers are
  never distractors for other cards. `ListDetail` hides « Quiz écrit » and the direction
  toggle on a choice-only list, decided from the cards (every card restatement-shaped)
  with the same predicate as `QuizRunner`, never from `section`; every other mode stays
  available. `lib/builtin-vocabulary.test.ts` ties the two together for the bundle: a
  non-cloze card with distractors only in a `restatement` list, every card of a
  `restatement` list restatement-shaped, and every distractor usable by
  `authoredDistractors`.
- **Grading ([`lib/answer-matching.ts`](../lib/answer-matching.ts), pure) — strict
  spelling, per word.** Folding forgives only what is not spelling: case, diacritics and
  Hebrew niqqud, quotes (also mid-word, for Hebrew abbreviations), whitespace, edge
  punctuation (also at each word's edges) and Hebrew final letters (ך→כ, ם→מ, ן→נ, ף→פ,
  ץ→צ). Accepted variants (`getAcceptedAnswers`): synonyms split on `,` `;` `/`, optional
  parentheticals (« (se) rendre compte » accepts « rendre compte » and « se rendre
  compte »), and `altAnswers`. `checkAnswer` is `correct` only on an exact folded match
  with one of them — **no typo tolerance** since Dec 2026 (the former length-based
  allowance accepted « ce rendre compte » for « se rendre compte »). `matchedAnswer` is
  the closest single variant (by word distance, then letter distance), never the whole
  synonym list. Choice answers are exact string equality.
- **Word diff (`diffWords`)** — on a written miss, a Levenshtein alignment **over words**
  of the typed answer against `matchedAnswer`. Each word is `match`, `misspelled` (paired
  with a close word, letter distance ≤ max(1, ⌊len/3⌋); its letters go through
  `diffAnswer`), `wrong` (another word entirely), `missing` or `extra`. `QuizRunner`
  renders one chip per word (`.diff-word-*`: a misspelled chip shows the typed letters,
  then the right spelling) with an sr-only sentence spelling the same diff out.
  « J'avais raison » (practice modes, written questions) turns the miss into a correct
  answer, which also removes the diff.
- **« Je ne sais pas »** — a `type="button"` next to « Valider », in every mode
  (`test`, `exam` and `mock-exam` included), for written and choice questions alike. It
  records `{ userAnswer: "", isCorrect: false, dontKnow: true }` under the same
  deadline guard as « Valider », dropping whatever was typed or selected. The feedback
  is the answer plus « Pas de souci — ce mot repart de zéro. » (« … regarde bien la
  réponse. » on a retry or in the mock exam, which record nothing), with no diff and no
  « J'avais raison ». Finalized like any miss (retry in the practice modes, wrong in the
  score, where the answer reads « Je ne sais pas »), it resets the card in the SRS
  ([§7](#7-progress-and-mastery)). `dontKnow` is kept by all three attempt normalizers
  (stored lists, quiz sessions, bundle), so a reload between the button and « Suivant »
  keeps it.
- **In-session retry ([`lib/quiz-retry.ts`](../lib/quiz-retry.ts), pure)** — in the
  practice modes (`written`, `choice`, `mixed`, `full-review`), a missed card is asked
  again `RETRY_GAP` (3) questions later, or at the end when fewer remain, at most
  `MAX_RETRIES_PER_ITEM` (2) times per session. FSRS brings a miss back the next day at
  the earliest; the retry rehearses the correction while it is fresh. It is queued on
  « Suivant », not on « Valider », so « J'avais raison » can clear the miss first, and a
  miss on the last question turns « Terminer » into « Suivant ». A retry is **practice
  only**: it is not added to `attempts`, never reaches `onAttemptFinalized` (no SRS
  update, no activity), and is absent from the score and `testHistory` — a correct retry
  must not undo the miss it rehearses. It keeps the card's question type, with choice
  options drawn afresh, shows an « À revoir » badge, and is saved in the session as
  `QuizSessionQuestion.retry` so a reload resumes on it. `test`, `exam` and `mock-exam`
  never retry: they are graded like the real thing, and the exams have a fixed length and
  time budget.

Progress is recorded **per finalized attempt** (`onAttemptFinalized` →
`recordQuizProgress`), and an in-progress session is persisted via
[`lib/quiz-session-storage.ts`](../lib/quiz-session-storage.ts) so a quiz survives a
reload. On finish, `VocabularyApp` clears the saved session, calls `addTestHistory` (logs
the attempt), then shows [`ScoreScreen`](../components/ScoreScreen.tsx) — score ring,
a reward headline, "frequent errors / still learning / mastered now" insights,
correct/mistake lists, a full per-question review, and a words-to-review list.

**Exercise view.** While a quiz, flashcards or a score is on screen (`inExercise` in
`VocabularyApp`), the top bar and the library panel go away at every width: only
`header.exercise-topbar` with the logo (not clickable) and the exercise, centered in a
~720px column. Each study header leads with a ✕ « Quitter l'exercice » (`onBack`); the
list and mode titles stay in the DOM as `sr-only`. The score adds « Retour à la liste »
beside « Recommencer ».

**Rewards.** When a run ends, `ScoreScreen` (only with `celebrate`, never for a result
reopened from the history) fires `Confetti` — a dependency-free canvas portalled to
`<body>`, absent under `prefers-reduced-motion` — and shows a headline by score
(`.score-reward`) plus « +N mots acquis » for the cards this run moved to mastered.
**Below `LOW_SCORE_THRESHOLD` (50 %, [`lib/motivation.ts`](../lib/motivation.ts)) there
is no confetti and no headline**: `.score-encouragement` shows a phrase from
`encouragementFor(percent, random)` (pure, ten phrases in « tu ») and a concrete next
step (the words to review then « Recommencer », or « Je ne sais pas » when only the
clock cost points). The roll is drawn once in a `useState` initializer, so the phrase
never changes while the screen is up. The same rule covers the mock exam (percent
correct) and the flashcards summary (under half of the pass « Acquis »,
`.flashcard-summary-encouragement`). In
the practice modes, every tenth recorded attempt (« Je ne sais pas » included, retries
excluded, counted on « Suivant ») shows a passing `MotivationToast` with a phrase from
[`lib/motivation.ts`](../lib/motivation.ts) (`motivationFor`, pure, never the previous
phrase); the assessments (`test`, `exam`, `mock-exam`) are never interrupted.

### Chrono examen (`exam` mode)

Offered by `ListDetail` only when the list has an `exam`. The pace comes from
`examPaceFor(exam, section)` ([`lib/exams.ts`](../lib/exams.ts), pure): the official pace
of the list's section when it differs from the exam's (`SECTION_PACES`: an Amirnet
restatement section is 3 questions in 6 minutes, so a series of 3 at 120 s each), the exam
default in `EXAMS` otherwise (Amirnet 8 × 60 s — sentence completion is 4 questions in
4 minutes — and YAEL 22 × 55 s, every section alike since YAEL mixes its question types in
one timed series). The series is built by `getExamSeries`: `seriesLength` questions, the
SRS-ordered pool first and the rest of the list by priority after it, so a list with two
cards due still gets a full series. The time budget is the question count ×
`secondsPerQuestion`.

The countdown ([`lib/exam-timer.ts`](../lib/exam-timer.ts), pure) is driven by an
**absolute deadline** (epoch ms) saved in the quiz session (`QuizSessionState.deadline`).
Every tick derives the time left from `Date.now()`, so nothing drifts and a reload resumes
with exactly the time left; `resolveDeadline` keeps the saved deadline only when the saved
questions really resume, otherwise a fresh run gets the full budget. An answer submitted
after the deadline is refused even between two ticks. At time-up the run ends once:
**unanswered questions are not recorded to the SRS** (they have no attempt) **but count in
the score** (`total`, plus the optional `TestHistoryEntry.unanswered`, displayed by
`ScoreScreen`). As in `test`, the « J'avais raison » override is hidden. The countdown
turns urgent in the last minute; the polite live region announces only that and time-up.

**« Quitter l'examen ».** Both timed modes (`exam`, `mock-exam`) show an outline button
`.exam-quit` in the study header, next to the ✕ (which keeps its behaviour: `onBack`,
the Chrono examen session stays resumable). It opens a confirmation `Modal` « Quitter
l'examen ? » (« Continuer l'examen », Escape or « Fermer » keep going; « Quitter » is the
danger button). The clock keeps running behind it — an absolute deadline — and if it
runs out meanwhile, time-up ends the run as usual and the dialog unmounts with the quiz
view. Confirming calls `QuizRunner`'s `abandonRun`: a deadline already passed goes to
time-up instead; otherwise `finishedRef` is set (the clock can no longer finish the run),
`finalizePending` records an answer already checked but not « Suivant »-ed, and
`onAbandon` runs — never `onFinish`. For `exam`, `VocabularyApp` clears the persisted
quiz session (`clearQuizSession`) and returns to the list: no `testHistory` entry, the
next « Chrono examen » is a fresh series, finalized answers stay in the SRS. For
`mock-exam`, `onAbandon` is `leaveMockExam`, and there the ✕ also asks first (it would lose the whole run). Covered by
`e2e/exam-quit.spec.ts`.

### Examen de test (`mock-exam` mode)

A whole mock exam per exam, from the « Examen de test — AMIRNET / YAEL » entry at the top
of the library (both builds). [`lib/mock-exam.ts`](../lib/mock-exam.ts) is pure:
`MOCK_EXAM_BLUEPRINT` (AMIRNET 20 = completion 8, restatement 4, vocabulary 5,
connectors 3; YAEL 22 = 8 / 6 / 5 / 3), `buildMockExam(lists, exam, random)` (a uniform
draw per section from every bundled list of the exam, topped up from the other
sections when one runs short, no duplicate item, sections in blueprint order),
`mockExamDurationMs` (each question at its section's `examPaceFor` pace) and
`estimateMockScore(correct, total)` = 50 + round(100 × correct / total), clamped to
50–150 — an indicative straight line, **not** NITE's equated conversion, and labelled so.

`VocabularyApp` holds the run in component state only (`mockExam`: an in-memory synthetic
`WordList` of the drawn canonical cards, the exam's whole card pool for distractors, the
duration) and hands it to `QuizRunner` with `mode="mock-exam"`, `timeLimitMs` (deadline =
now + budget, never resumed) and `distractorPool`. **Nothing is saved**, by construction:
`persistSession={false}` (no `onSessionChange`, `initialSession` ignored),
`onAttemptFinalized` and `onSessionChange` are no-ops (no SRS), `onFinish` only sets the
in-memory score (no `addTestHistory`), `writeQuizSession` refuses a `mock-exam` session
as a backstop, and leaving (✕, « Quitter l'examen » or « Retour aux listes »,
`leaveMockExam`) does not write
`ajwords.v1.ui`. localStorage is byte-identical after a run, a leave or a reload
(asserted by `e2e/mock-exam.spec.ts`); the score — « Score estimé : X / 150 », the number
right, unanswered questions, « Cette note n'est pas enregistrée. » — is lost once left.

## 9. Flashcards

[`components/FlashcardMode.tsx`](../components/FlashcardMode.tsx) is a pointer-driven
swipe deck:

- **Swipe right → `mastered`, swipe left → `learning`** (threshold `SWIPE_THRESHOLD`),
  with the same outcomes available as buttons. Tapping (or clicking) the card flips it.
  The stage takes pointer capture only once a gesture has moved past 8 px: capturing on
  pointerdown retargeted the pointerup, so the click landed on the stage and the card
  button never flipped. A drag suppresses the click that follows its release.
- Each assessment calls back into `recordFlashcardProgress`.
- The **resume index** is persisted per list under `ajwords.v1.flashcards` and restored
  when the mode is entered, so a long deck can be studied across sessions.
- A **gap-fill** card is shown the other way round, like its quiz question: the sentence with its blank on the front, the word and its meaning (`note`) on the back.
- A **restatement** card turns the same way: the original sentence (`translation`) on the front, the restatement (`word`) and its `note` on the back. Its distractors are not shown.
- Sentence cards (gap-fill, restatement) grow with their text: with `.flashcard-sentences` both faces share the card's single grid cell instead of being absolutely positioned in a fixed 360px box.
- Honors `prefers-reduced-motion` (skips the exit animation delay).
- An exercise view like the quiz (✕ « Quitter l'exercice », no top bar or library). Every
  tenth card assessed in a pass (derived from the resume index, so « Annuler » cannot
  cheer twice) shows a `MotivationToast`; the summary has a reward line
  (`.flashcard-summary-reward`) and fires `Confetti` — unless under half of the pass was
  marked « Acquis »: then an encouragement (`.flashcard-summary-encouragement`, see
  **Rewards** in §8) and no confetti. No « Je ne sais pas » here: « À
  revoir » already says it.

## 10. Import and export (removed)

There is **no user-facing import, export or share-by-link** in either build. Removed:
the topbar « Exporter » / « Importer » and the hidden file input, share-by-link (the
`#share=` fragment, its confirm modal and `lib/share-link.ts`), the CLI
`scripts/import-phone-export.mjs` / `npm run import:phone`, the backup offer on « Réinitialiser
la progression », and the export button in the storage-full messages. The maintainer alone
manages the lists, and a legacy `#share=` link is inert. A single path feeds the bundle:
hand-editing the JSON (§5).

Still present, on purpose:

1. **Backup format** — `createExportPayload` / `parseExportPayload`
   ([`lib/export-format.ts`](../lib/export-format.ts)), tagged `app: "aj-words", version: 1`,
   is how the **rotating local backups** are written and restored (`loadListsFromBackup`).
2. **`store.importLists`** — used by cloud sync pulls only.
3. **Quizlet paste** — [`lib/vocabulary-import.ts`](../lib/vocabulary-import.ts) parses
   tab-separated `word⇥translation` lines in the authoring-mode list form.
4. **Diagnostic download** — the error page offers « Enregistrer un diagnostic » in both
   modes: a file to attach to a report, not something the app can restore.

## 11. PWA and service worker

- [`app/manifest.ts`](../app/manifest.ts) is a Next metadata route served at
  `/manifest.webmanifest` (name, icons, standalone display, theme colors).
- [`public/sw.js`](../public/sw.js) is the service worker (cache name `aj-words-v4`).
  Strategies by request:
  - **navigation** → network-first, falling back to the cached `/` shell when offline;
  - **`/icons/*` and `/apple-touch-icon.png`** → stale-while-revalidate;
  - **`/manifest.webmanifest`** → cache-first;
  - **`/_next/static/*`** → stale-while-revalidate;
  - other **`/_next/*`** requests → bypassed (let Next handle dynamic internals).

> **Dev gotcha — the service worker is deliberately disabled in development.** It
> registers **only in production over HTTPS or a LAN host**. In dev, *two* mechanisms
> actively unregister any service worker and delete `aj-words*` caches: an effect in
> [`VocabularyApp.tsx`](../components/VocabularyApp.tsx) and an inline reset script in
> [`app/layout.tsx`](../app/layout.tsx). This prevents a stale worker from breaking the
> dev preview. Consequences:
> - Verify any caching/offline change with `npm run build` + `npm run start`, **not**
>   `npm run dev`.
> - When you change cached assets or strategy, **bump `CACHE_NAME`** in `public/sw.js`.

## 12. Component map

| Component | Role |
| --- | --- |
| `VocabularyApp.tsx` | Top-level orchestrator: view state machine, list selection, SW registration, UI persistence. |
| `ListLibrary.tsx` | Sidebar of list cards with inline progress and edit/delete actions, sectioned by exam then « Listes personnalisées »; the « Examen de test » entry of the chosen exam above the sections. |
| `ListDetail.tsx` | Single-list view: words, progress summary, study launchers (« Chrono examen » on exam lists), test history. |
| `FlashcardMode.tsx` | Swipe flashcard deck ([§9](#9-flashcards)). |
| `QuizRunner.tsx` | Quiz engine UI and session logic ([§8](#8-quiz-engine)). |
| `ScoreScreen.tsx` | Post-quiz results, reward headline (or, below 50 %, an encouragement and no confetti), insights, and review; the estimated 50–150 score of a mock exam. |
| `Confetti.tsx` | One-shot canvas confetti, portalled to `<body>`; nothing under reduced motion. |
| `MotivationToast.tsx` | The every-ten-words toast (`useMotivationToast` + a permanent `role="status"` region). |
| `ListFormModal.tsx` / `WordFormModal.tsx` | Create/edit modals for lists and words. |
| `ProgressSummary.tsx` | Mastered/learning/new breakdown for a list. |
| `StatusBadge.tsx` | Small badge rendering a word's status. |
| `TestHistory.tsx` | Past test entries with a "review" action. |
| `BrandLogo.tsx` | The AJ Words mark. |
| `ui.tsx` | Design-system primitives: `Button`, `IconButton`, `Modal` (portaled to `document.body`), `TextField`, and the `cx` class-name helper. |
| `AJWordsScene.tsx` | Dependency-light CSS welcome visual (a floating card stack). Honors reduced-motion without WebGL. |

## 13. Configuration notes

- [`next.config.ts`](../next.config.ts) — `allowedDevOrigins` (private-network ranges so
  the dev server works when tested from a phone), security headers, and explicit
  no-cache headers for `/sw.js`.
- **`'unsafe-eval'` is in the CSP for development only.** React Refresh (the dev-time
  hot-reload runtime) evaluates code as a string, so a CSP without it breaks far more
  than hot reloading: the module throws an `EvalError` during bootstrap, React never
  hydrates, and `npm run dev` sits on the loading screen forever. `next.config.ts`
  therefore builds `script-src` conditionally on `NODE_ENV === "development"` — `next
  dev` sets it to `"development"`, `next build` to `"production"`, so a shipped build
  cannot pick it up. After touching that config, confirm the production header with:

  ```bash
  npm run build && npm run start
  curl -sI http://localhost:3000/ | grep -i content-security
  ```

### ADR: `ListDetail` renders every row, and that is fine

`ListDetail` renders all of a list's items at once. The obvious optimisations —
`content-visibility: auto` or row virtualisation — were **measured and rejected**.

Measured in a production build against a synthetic 2000-item list. (For scale: the
app shipped 19 builtin lists totalling 1080 items at the time, the largest being 159;
it now ships none.)

| Metric | Plain | With `content-visibility: auto` |
| --- | ---: | ---: |
| Median forced layout of the list | 12.2 ms | 49.6 ms |
| `list.scrollHeight` | 525 309 px | 611 988 px |

Full page load with those 2000 rows: `domInteractive` 69 ms, `domComplete` 118 ms.

So the budget is already met with an order of magnitude to spare, and
`content-visibility` made layout **four times slower** here while inflating
`scrollHeight` by 16% — `contain-intrinsic-size` is an estimate, and wrong estimates
show up as a jumping scrollbar. Virtualisation was rejected earlier still: it breaks
native find-in-page and complicates keyboard focus for a load this size.

Revisit only if a real list reaches several thousand items, and re-measure rather
than assuming — and if `content-visibility` is tried again, verify that off-screen
rows stay in the accessibility tree and reachable by browser find.
- [`package.json`](../package.json) — contains a PostCSS override so Next's pinned
  transitive PostCSS dependency resolves to a patched `8.5.x` version.
- [`eslint.config.mjs`](../eslint.config.mjs) — extends `next` core-web-vitals +
  typescript, and disables `react-hooks/set-state-in-effect` (the store's
  hydrate-in-effect pattern relies on setting state inside effects).
- [`tsconfig.json`](../tsconfig.json) — strict mode; `@/*` path alias → repo root.
- `package.json` `dev`/`dev:host` pin the **dev server** to Webpack via `next dev
  --webpack`. Next 16 defaults to Turbopack, and `next build` still uses it — only the dev
  server is switched to Webpack.

## 14. Testing

Two independent layers:

- **Unit tests** (`npm test`) — Node's built-in runner over `lib/*.test.ts`,
  covering the pure logic modules (SRS, answer matching, cloze, persistence,
  session storage, stats, …). No framework, no DOM.
- **End-to-end tests** (`npm run e2e`) — Playwright specs in
  [`e2e/`](../e2e), configured by
  [`playwright.config.ts`](../playwright.config.ts). The config's `webServer`
  runs `npm run build && npm run start` itself, because the offline smoke test
  exercises the real service worker and the SW **only registers in
  production** ([§11](#11-pwa-and-service-worker)). Two Chromium projects run
  every spec: `desktop` (1440x1000) and `mobile` (390x844 with touch/mobile
  emulation). Each test gets a fresh browser context, so it starts from a
  clean localStorage. Specs build their own fixtures (through « Nouvelle liste ») rather
  than relying on bundled content; the exception is `curated-library`, which runs
  against the curated build in a second pass (`E2E_CURATED=1`) and asserts the exam
  sections.

  Spec files: `creation` (list + word CRUD, reload persistence), `written-quiz`
  (strict verdicts, word diff, manual override, score), `strict-spelling` (a typo or a
  missing word is a miss with its `.diff-word-*` chip, accents/case/synonyms accepted,
  « J'avais raison »), `dont-know` (« Je ne sais pas » in written, choice and Chrono
  examen: feedback, no override, reload before « Suivant », box 0 in storage, retry,
  score), `exercise-view` (no top bar or library in quiz/flashcards/score, logo not a
  link, « Quitter l'exercice »), `rewards` (toast after the 10th word in a practice quiz,
  none in « Me tester », confetti on score and flashcards summary, none with
  `reducedMotion: "reduce"`; a 0 % quiz and a 1-of-4 flashcards pass get an
  encouragement and no confetti), `mock-exam` (AMIRNET 20 to « Score estimé : 50 / 150 »
  with an encouragement, YAEL 22, localStorage byte-identical after a run, a leave or a
  reload), `exam-quit` (« Quitter l'examen »: « Continuer l'examen » / Escape keep the
  same question, confirming drops the Chrono examen series — back on the list, session
  cleared, no history, a fresh 1 / N next time — time-up with the dialog open still
  scores, the mock exam leaves storage byte-identical), `choice` (option
  grid + highlighting, <4-word fallback), `direction-cloze` (reverse direction,
  cloze forcing typed input, gap-fill choice), `flashcards` (assess/undo/shuffle/
  progress), `exam-mode` (« Chrono examen » offered only on exam lists, four-option
  gap-fill, time-up records only answered questions, reload resumes with the time
  left, late answers refused, urgent countdown, gap-fill flashcard faces),
  `quiz-retry` (a missed card comes back in the same session, survives a reload, and
  is neither scored nor recorded twice; the override clears it; `test` never retries),
  `no-import-export` (no import/export/share path in the authoring build; a legacy
  `#share=` link is inert), `session-reload` (mid-quiz resume), `offline` (SW caches
  serve the shell with the network cut), `reset-progress`, `feedback`,
  `modal-a11y`, `exam-home` (welcome screen, exam choice, no sources footer), and
  `curated-library` (curated build only: exam sections, bundled lists, progress
  overlays, no editing paths, the mock exam saving nothing).

  To leave an exercise, specs use `getByRole("button", { name: "Quitter l'exercice",
  exact: true })`; a substring « Retour » would also match « Retourner » (flashcard flip)
  and « Retour à la liste ».

  Because quiz question order is intentionally randomized, specs derive each
  expected answer from the displayed prompt via lookup maps in
  [`e2e/helpers.ts`](../e2e/helpers.ts) rather than assuming order. The `e2e/`
  directory is excluded from `tsconfig.json` and eslint; Playwright compiles
  the specs itself.
