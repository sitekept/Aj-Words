# Architecture

A deep dive into how Mila (formerly AJ Words) is structured: the data model, where state lives, the
non-obvious flows (builtin lists, copy-on-write, progress merging), the two languages
(French and Hebrew: the bilingual catalogue, the dictionary, right to left), the quiz engine,
and the PWA layer. For a quick start and feature overview see the
[README](../README.md); for contributor/agent conventions see [CLAUDE.md](../CLAUDE.md).

## Contents

1. [Overview and principles](#1-overview-and-principles)
2. [Layered architecture](#2-layered-architecture)
3. [Data model](#3-data-model)
4. [State and persistence](#4-state-and-persistence)
5. [Builtin lists and copy-on-write](#5-builtin-lists-and-copy-on-write)
   - [5.1 Retired builtin lists](#51-retired-builtin-lists)
   - [5.2 Exams and the library sections](#52-exams-and-the-library-sections)
   - [5.3 The bundle in two languages](#53-the-bundle-in-two-languages)
6. [List load and progress merge](#6-list-load-and-progress-merge)
7. [Progress and mastery](#7-progress-and-mastery)
8. [Quiz engine](#8-quiz-engine)
9. [Flashcards](#9-flashcards)
10. [Import and export (removed)](#10-import-and-export-removed)
11. [PWA and service worker](#11-pwa-and-service-worker)
12. [Component map](#12-component-map)
13. [Configuration notes](#13-configuration-notes)
14. [Testing](#14-testing)
15. [Language and the dictionary](#15-language-and-the-dictionary)
16. [Right to left](#16-right-to-left)
17. [Anonymous usage events](#17-anonymous-usage-events)

---

## 1. Overview and principles

Mila is a **fully client-side** vocabulary-learning PWA built on Next.js 16 (App
Router), React 19, and TypeScript (strict). There are **no API routes and no server data
logic** — every byte of user data lives in the browser's `localStorage`. The only backends are
an **optional, opt-in** Supabase cloud-sync layer, dormant unless its env vars are set, and a
**write-only** table of anonymous usage events, production deployment only
([§17](#17-anonymous-usage-events)). It comes in
**two languages, French and Hebrew**, in the same app at the same address
([§15](#15-language-and-the-dictionary), [§16](#16-right-to-left)).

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
- **The French page never changes because of the Hebrew version.** Same texts to the byte,
  same DOM, same pixels, guarded by reference captures
  ([§14](#14-testing), [§15](#15-language-and-the-dictionary)). The language is a
  parameter of the content (the dictionary, the bundled lists), never a fork of the code.

## 2. Layered architecture

```mermaid
flowchart TD
  P["app/page.tsx"] --> VA["VocabularyApp.tsx"]
  VA --> Loc["locale.ts: which language"]
  VA --> Prov["MessagesProvider: i18n/ dictionary"]
  Prov --> Views["ListDetail / FlashcardMode / QuizRunner / ScoreScreen"]
  VA --> Hook["useVocabularyStore(locale)"]
  Hook --> Lib["vocabulary-storage.ts (pure logic)"]
  Lib --> LS[("localStorage")]
  Lib --> Builtin["builtin-vocabulary.ts → builtin-catalogue.ts + .json (fr + he)"]
```

- **UI layer** — `VocabularyApp` plus the view/modal components in `components/`.
- **Store layer** — `useVocabularyStore` holds the React state, hydrates on mount, and
  autosaves on change. It exposes intent-level mutators (`addWord`, `updateList`,
  `recordQuizProgress`, …) and never leaks `localStorage` details upward.
- **Storage layer** — `vocabulary-storage.ts` is pure functions over plain objects:
  load/save, normalization, progress math, export/import payloads.
- **Seed data** — `builtin-vocabulary.ts` wires the bundled
  `builtin-vocabulary-data.json` to `builtin-catalogue.ts`, which compiles it into typed
  `WordList`s **in a given language** ([§5.3](#53-the-bundle-in-two-languages)).
- **Language layer** — `locale.ts` decides the language (and sets `<html lang dir>` before
  the first paint); `lib/i18n/` holds every interface text, one file per screen and per
  language; components read them with `useMessages()` and pure modules take `messages` as
  their last parameter ([§15](#15-language-and-the-dictionary)).

## 3. Data model

All types are defined in [`types/vocabulary.ts`](../types/vocabulary.ts).

| Type | Key fields | Notes |
| --- | --- | --- |
| `WordList` | `id`, `title`, `language?`, `exam?`, `section?`, `course?`, `items[]`, `testHistory[]`, `createdAt`, `updatedAt` | Top-level container. `exam` is an `ExamId` from [`lib/exams.ts`](../lib/exams.ts) (`amirnet` \| `yael`); `section` a `ListSection` from [`lib/list-sections.ts`](../lib/list-sections.ts); `course` free text normalized by [`lib/courses.ts`](../lib/courses.ts), used only on lists without an exam. Each is omitted when absent, and a builtin takes them from the bundle. |
| `VocabularyItem` | `id`, `word`, `translation`, `note?`, `example?`, `altAnswers?`, `tags?`, `status`, `attempts`, `correctCount`, `wrongCount`, `correctStreak`, `wrongStreak`, `lastTestedAt?`, `lastWrongAt?`, `box`, `dueAt`, `stability?`, `difficulty?`, `createdAt`, `updatedAt` | `status` is `new \| learning \| mastered`, always derived from `box`. `box` is the Leitner mastery scale; `dueAt` is scheduled by **FSRS** from `stability`/`difficulty` (see [§7](#7-progress-and-mastery)). |
| `TestHistoryEntry` | `id`, `mode`, `attempts[]`, `correctCount`, `total`, `score`, `createdAt`, `unanswered?` | One completed quiz; `score` is a 0–100 percentage. `unanswered` (exam mode only) counts questions the clock cut off: they have no attempt but are part of `total`. |
| `QuizAttempt` | `itemId`, `questionType`, `prompt`, `correctAnswer`, `userAnswer`, `isCorrect`, `options?`, `dontKnow?` | `questionType` is `written \| choice`; `options` only for choice. `dontKnow: true` marks « Je ne sais pas » (always also `isCorrect: false`; omitted when false) — see [§7](#7-progress-and-mastery). |
| `ListProgress` | `total`, `mastered`, `learning`, `fresh` | **Derived** (via `getProgress`), never stored. |

A bundled list also exists as a raw **entry** of the data file (`BuiltinVocabularyEntry` in
[`lib/builtin-catalogue.ts`](../lib/builtin-catalogue.ts)): the French list, plus an optional
`he` block on the list (`title`, `course`, `language`) and on each term (`word`,
`translation`, `note`, `example`, `altAnswers`, `distractors`). It is the input of the
catalogue ([§5.3](#53-the-bundle-in-two-languages)); a `WordList` never carries a `he` block.

`QuizMode` is `written | choice | mixed | test | full-review | exam` (single source: [`lib/quiz-modes.ts`](../lib/quiz-modes.ts)). The mock exams are `exam` runs with an `examPlan`. A former `mock-exam` mode (« Examen de test », never stored) was removed in Dec 2026; `normalizeQuizMode` rejects it.

### LocalStorage keys

| Key | Shape | Written by |
| --- | --- | --- |
| `worddeck.v1.lists` | `WordList[]` — local lists in full, plus compact progress overlays for touched builtin lists | `saveLists` (via the store) |
| `ajwords.v1.ui` | `{ selectedListId }` — last opened list (also mirrored to the `?list=` URL param) | `VocabularyApp` |
| `ajwords.v1.flashcards` | `{ [listId]: { nextIndex, updatedAt } }` — per-list flashcard resume position | `VocabularyApp` |
| `ajwords.v1.quizSessions` | `{ [listId:mode]: QuizSessionState }` — in-progress quiz, resumed after reload; exam runs also store their absolute `deadline` | `lib/quiz-session-storage.ts` |
| `ajwords.v1.quizPrefs` | `{ [listId]: { direction } }` — per-list quiz direction | `lib/quiz-preferences.ts` |
| `ajwords.v1.niqqud` | `"off"` when the Hebrew vowels are hidden; absent ⇒ shown ([§5.4](#54-hebrew-vowels)) | `lib/niqqud.ts` |
| `ajwords.v1.locale` | `"fr"` \| `"he"` — the language; absent ⇒ inferred or asked ([§15](#15-language-and-the-dictionary)). Written only on an explicit choice or a `?lang=` link, never by inference | `lib/locale.ts` |
| `ajwords.v1.exam` | what the welcome screen chose: an `ExamId` or `"perso"` | `lib/exam-choice.ts` |
| `ajwords.v1.mockResults` | the last result of each mock exam | `lib/mock-exam-results.ts` |
| `ajwords.v1.theme` | `light` \| `dark`; absent ⇒ follows the system | `lib/theme.ts` |

## 4. State and persistence

[`useVocabularyStore`](../lib/useVocabularyStore.ts) is the single source of truth for
list data:

- **Hydrate once the language is known** — `useVocabularyStore(locale)` takes the app's
  language (null until [§15](#15-language-and-the-dictionary) has resolved it) and, as soon
  as it is not null, calls `loadLists(locale)` once and sets `hydrated`: the bundled lists'
  content depends on the language, so nothing loads before it.
- **Autosave on change** — a second effect calls `saveLists(lists, locale)` whenever the
  state changes (guarded by `hydrated` so the initial empty state doesn't clobber storage).
  The lists and the language they are read in live in **one** state object, so a save can
  never diff Hebrew lists against the French baseline.
  Public lists are compacted before persistence: untouched bundled lists are omitted,
  and touched bundled lists store only per-item progress overlays plus test history.
- **Intent-level mutators** — `addList`, `updateList`, `deleteList`, `addWord`,
  `updateWord`, `deleteWord`, `recordQuizProgress`, `recordFlashcardProgress`,
  `addTestHistory`, `importLists`. The mutators that can touch a builtin list return
  `{ copied: boolean, listId }` so the UI can react to a copy-on-write fork.

A later change of language re-reads the bundled lists in memory
(`resolveBuiltinContent`) during the render that sees the new language — progress and test
history kept, local lists untouched, no reload.

`VocabularyApp` keeps the remaining **UI** state (current view, selected list, modal
state, in-flight quiz attempts) and manages the two UI-only `localStorage` keys directly
through small helpers (`readPreferredListId`/`writePreferredListId`,
`readFlashcardPosition`/`writeFlashcardPosition`).

## 5. Builtin lists and copy-on-write

> **Current state:** the bundle ships **63 lists / 1750 cards** (108 more cards, three whole lists among them, are retired: kept in the file, never shown, [§5.3](#53-the-bundle-in-two-languages)): two exams plus forty-seven personal course lists (see
> [§5.2](#52-exams-and-the-library-sections)), so builtin lists are live; 37 of them also have a
> Hebrew version ([§5.3](#53-the-bundle-in-two-languages)). The old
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
typed `WordList`s by [`lib/builtin-catalogue.ts`](../lib/builtin-catalogue.ts) (reached
through [`lib/builtin-vocabulary.ts`](../lib/builtin-vocabulary.ts)), in the language of the
moment. Builtin lists are treated as **shared / read-only**:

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
`EXAMS`, giving each exam a French `label` (`examLabel(exam, messages)` is the label in the language in use), `secondsPerQuestion` and `seriesLength`
(pacing from NITE: Amirnet 60 s, series of 8; YAEL 55 s, series of 22). `normalizeExamId`
is applied by both parse paths (`compileEntry` in `builtin-catalogue.ts`, reached through `builtin-vocabulary.ts`, for the bundle; `normalizeList`
for stored lists), which omit the key when it is absent so a list without an exam
round-trips unchanged.

`groupListsByExam` splits lists into one group per exam (in `EXAM_IDS` order) followed by a
« Listes personnalisées » group (every list without an exam: bundled personal lists, which
carry `"exam": null` in the data file, and lists created in the app); `ListLibrary` renders
one section per group, and drops the headings when only « Listes personnalisées » exists and
no list in it has a course. That grouping is the fallback with nothing chosen: the welcome menu
(`components/ExamPicker.tsx`, `lib/exam-choice.ts`) offers AMIRNET, YAEL and « Listes
personnalisées » (a choice with no list to show gets no card: in Hebrew there is no YAEL, and the
personal lists are called « קורסים »), and the library shows only the chosen one's lists.
Inside « Listes personnalisées », lists are sub-grouped by their optional free-text `course`
(`lib/courses.ts` `groupListsByCourse`: alphabetical in the collation of the language in use,
case/accent-insensitive, then « Autres listes »), once at least one list has a course. The exam also gates the « Chrono examen » mode
([§8](#8-quiz-engine)).

**Bundle content.** AMIRNET: English → French with the Hebrew in `note` (six vocabulary
units, logical connectors, two gap-fill lists). YAEL: Hebrew → French (connectors,
verbs + prepositions, nouns/adjectives, gap-fill). Conventions: connectors carry a
relation tag ([`lib/relation-tags.ts`](../lib/relation-tags.ts)), other cards a
part-of-speech tag; a gap-fill card has `____` in `translation`, the answer in `word`
and its meaning in `note`. Since Dec 2026 the Psychometric test has no English section,
and AMIRNET is the English exam.

### 5.3 The bundle in two languages

[`lib/builtin-catalogue.ts`](../lib/builtin-catalogue.ts) is the pure module that reads an
entry of `builtin-vocabulary-data.json` in French or in Hebrew (it imports no JSON, so
`node --test` runs it on fixture entries; `builtin-vocabulary.ts` wires the real file). An
entry is the **French** list; a Hebrew version is an optional `he` block over it:

| Block | Fields it may override | Never |
| --- | --- | --- |
| list `he` | `title`, `course`, `language` | `id`, `exam`, `section` |
| term `he` | `word`, `translation`, `note`, `example`, `altAnswers`, `distractors` | `tags` (the distractor logic keys on the French relation tags) |

A field absent from a block keeps the French value; `""` or `[]` **removes** the field in
Hebrew. `resolveBuiltinEntry(entry, locale)` returns the entry as it reads in that language
(same shape, no `he` left, ids, order and count those of the French entry), and
`compileEntry` turns it into a `WordList` through `makeItems` — fresh cards with the
**positional ids** `<listId>-term-NNN`, which never depend on the language.

```mermaid
flowchart LR
  J["data file entry: French + optional he block"] --> R["resolveBuiltinEntry(entry, locale)"]
  R --> C["compileEntry: makeItems, ids listId-term-NNN"]
  C --> W["WordList in that language"]
  W --> CAT["createBuiltinCatalogue: compiled once per language, then cached"]
  CAT --> API["listsFor(locale) · get(id, locale) · has(id) · hasVersion(id, locale)"]
```

Two questions are kept apart, and mixing them is the bug to avoid:

- **Existence — `listsFor(locale)` always returns all 66 entries, retired ones included.** A list with no `he` block
  comes with its French content. `mergeStoredLists` keeps only the lists of the catalogue
  and `saveLists` rewrites the progress overlays from memory, so a list absent from the
  Hebrew catalogue would lose its stored progress at the first save. `has(id)` /
  `isPublicListId` / `isBuiltinListId` never depend on the language.
- **Visibility — `hasVersion(id, locale)` / `isListVisibleIn(list, locale)`.** French shows
  everything; Hebrew shows a bundled list only if it has a `he` block, and always shows a
  list created in the app. `VocabularyApp`'s `isListShown` combines it with the curated-build
  rule and is the single predicate for every place a list can surface (library, welcome
  counts, the open list, the remembered list and `?list=` links, the mock-exam pool).

Today 37 of the 63 lists shown have a Hebrew version (835 cards): the nine AMIRNET lists
(English → Hebrew) and 28 course lists (Hebrew term → Hebrew definition). The seven YAEL lists,
`yael-mots-ilan-berenstein` and the `perso-oulpan-*` lists teach Hebrew to those who do not speak it: no `he` block, hidden
in Hebrew, their progress kept like any other list's.

**Retired cards and lists (`"retired": true`).** A shipped list is append-only, so a card that
should no longer be asked stays in the file with the flag: its position keeps the ids of the
cards after it. The catalogue still compiles it (`VocabularyItem.retired`), the store keeps it
in `state.lists` — which is what is saved, backed up and re-read in the other language — and
`useVocabularyStore` hands the app `withoutRetiredItems(list)`, so no screen, count or quiz sees
it. On a list entry the flag makes `hasVersion` false in both languages. Progress therefore
survives, and comes back if the flag is removed (`lib/retired-cards.test.ts`). This is not
`RETIRED_BUILTIN_IDS` ([§5.1](#51-retired-builtin-lists)), which discards the stored overlay.

**Progress re-attaches by card id, in both languages.** `mergeBuiltinListWithLocalState(stored,
locale)` rebuilds a bundled list from the catalogue **in that language**, then overlays the
stored per-item counters by item id and keeps the stored test history; the write side
(`createPersistedLists`) diffs against the reference list in the current language, so an
untouched list is still dropped from storage and no list looks modified just because its
title is Hebrew. Because a card is the same card in both languages, switching language
loses nothing (`lib/vocabulary-storage-locale.test.ts`; fr → he → fr, the rotating backups
included).

**The content rules** live in [`lib/bundle-language-rules.ts`](../lib/bundle-language-rules.ts), pure
checkers returning violations, run on the real bundle by `lib/builtin-vocabulary.test.ts` (and
proved on fixtures by `lib/bundle-language-rules.test.ts`):

| Rule | What it requires |
| --- | --- |
| shape | only localizable fields, as strings or string lists; a list with a Hebrew version localizes its title (in Hebrew) and its course and language whenever the French list has them; a term block only in a list that has one; `terms` shape only, no progress |
| content | every check the French bundle test applies (distractors, duplicates, blanks, enough distinct answers for choice, dollars, KaTeX, speech languages) also passes on the lists **as resolved in Hebrew**; the kind of question is the same in both (`distractors` neither dropped nor added, a gap-fill keeps its blank). A bundle test without a Hebrew mirror (`HEBREW_MIRRORS`) fails |
| french | no French in a Hebrew version: accented letters, elisions, French function words — outside `$…$`, code and `[[…]]`; not « Latin letters » (AMIRNET's English and Excel's code are Latin); on a course list every note and prose answer holds Hebrew letters |
| markup | `$…$`, `[[fig:…]]`, `[[T:…]]` identical in both versions, field by field, as a multiset (order may follow the Hebrew sentence); only a French `\text{…}` inside a formula is translated; code keeps its functions and references, its argument names become Excel's English ones |
| synonyms | on a course list a Hebrew prose answer is **one** answer: it must not split into accepted « synonyms » (`synonymSegments` cuts on `, ; /` between short pieces, and Hebrew is shorter than French); enumerations use « · », variants go to `altAnswers`. An exam word's gloss may list its meanings |
| exam | an exam exists in a language only if **all** its lists do: a Hebrew AMIRNET mock exam with one French list would ask French questions, and filtering the draw instead would break the round-robin deal that makes the three mocks share no question (`lib/mock-exams.ts`) |

A card appended to a list that has a Hebrew version needs its `he` fields in the same change.
How a Hebrew card is written: `docs/hebrew-version/content-guide.md`.

### 5.4 Hebrew vowels

The bundle holds no niqqud. `lib/niqqud-data.json` holds it apart — `words` (the usual pointing of a
word) and `texts` (exceptions by exact card text and word rank) — and `lib/builtin-niqqud.ts` applies
it to the texts of the **French** catalogue only. `components/RichText.tsx` is the single place that
shows the pointed text, through `lib/niqqud-context.ts` (off in Hebrew, on by default in French,
switched by `components/NiqqudToggle.tsx`). Nothing pointed is ever stored, graded, searched or read
aloud; a list made in the app is shown as typed (`hasBuiltinCards`, by card id). `lib/builtin-niqqud.test.ts` checks that every
Hebrew word has an entry, that the letters are unchanged and that no entry is stale.

Alternatives set aside: vowels inside the cards (they would reach the checker, search and saved
sessions) and pointing on the fly (too many errors for a learning tool).

## 6. List load and progress merge

Word **content** for builtin lists always comes from the bundled JSON — in the language
of the moment — but a user's **progress** on those words must survive reloads (and a change
of language). `loadLists(locale)` reconciles the two:

```mermaid
flowchart TD
  S[("localStorage: worddeck.v1.lists")] --> PA["parse + normalize"]
  LC["language known (lib/locale.ts)"] --> B
  B["builtin lists in that language: catalogue.listsFor(locale), all 66"] --> MAP{"for each builtin id"}
  PA --> MAP
  MAP -- "stored exists" --> MG["mergeBuiltinListWithLocalState: JSON words + stored progress"]
  MAP -- "no stored" --> KEEP["use builtin as-is"]
  PA --> LOC["local-only lists pass through"]
  MG --> OUT["combined lists"]
  KEEP --> OUT
  LOC --> OUT
```

- `mergeBuiltinListWithLocalState` rebuilds each builtin list from its canonical JSON
  items **as they read in `locale`**, then overlays the stored per-item counters/status/timestamps where the item id
  matches. Words added or removed in the JSON therefore win; the user's stats follow
  along by id — in French or in Hebrew, since ids do not depend on the language.
- Hidden lists (no Hebrew version) are loaded and saved too, so their progress is kept.
- Local (non-public) lists are returned verbatim.
- The result is `[...publicLists, ...localLists]`.
- When the language changes later, `resolveBuiltinContent(lists, locale)` runs the same merge
  from memory instead of storage.

> **Maintenance note:** the runtime path (`vocabulary-storage.ts` `normalize*`) and the
> build-time path (`compileEntry` in [`builtin-catalogue.ts`](../lib/builtin-catalogue.ts),
> reached through [`builtin-vocabulary.ts`](../lib/builtin-vocabulary.ts))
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

### « À revoir » counts studied cards only

A new card is *due* (`isDue`: available to study), but it is not *to review*. Every number the
learner reads — the list and course badges, the greeting, « Réviser (n) », the forecast in the
history — uses `isToReview` / `countToReview` (`lib/srs.ts`): at least one attempt **and** a due
date that has passed. A list nobody started shows no number, however long it is. « Réviser (n) »
asks exactly those *n* cards; with none, the same button reads « Me tester » and the session is
drawn as before. Progress is local to each browser, so the count is always the learner's own.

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
`compileEntry` in `builtin-catalogue.ts` (reached through `builtin-vocabulary.ts`) does not require them.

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
  multiple-choice when possible; `mixed`/`test` alternate by index; `exam` is
  choice wherever the card allows it. Multiple choice requires at least 4 distinct answers in the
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
- **Formulas and code** — card fields may hold inline markup (`lib/rich-text.ts`):
  `$…$` LaTeX rendered by KaTeX, `` `…` `` code, `[[fig:<name>]]` a built-in SVG
  drawing from the `lib/figures.ts` registry (distribution shapes, with Mo / Md / X̄
  placed on the sampled density, and economics plots with labelled axes and curves),
  `[[T:compte|débits|crédits|solde]]` an accounting T-account drawn as an SVG, `\$` a literal dollar. Every card text
  on screen goes through `components/RichText.tsx` (`katex.render` into a ref, no
  `dangerouslySetInnerHTML`). A question whose **expected answer** has markup is
  **choice-only** in every mode, its retries and a resumed session — the written
  checker splits on `, ; /` and drops parentheses, which would grade a typed formula
  as nonsense — and its distractors come from other marked-up answers first. The
  reverse direction (formula → notion) stays writable. `__` inside markup is never a
  gap-fill blank.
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
  Hebrew niqqud, quotes and guillemets (also mid-word, for Hebrew abbreviations),
  whitespace, edge punctuation (also at each word's edges, `·` and `•` included), the
  ligatures (œ → oe, æ → ae), the degree sign, invisible format characters (Unicode Cf:
  bidi marks, zero-width characters, soft hyphen) and Hebrew final letters (ך→כ, ם→מ,
  ן→נ, ף→פ, ץ→צ). Accepted variants (`getAcceptedAnswers`): synonyms split on `,` `;` `/`, optional
  parentheticals (« (se) rendre compte » accepts « rendre compte » and « se rendre
  compte »), and `altAnswers`. `checkAnswer` is `correct` only on an exact folded match
  with one of them — **no typo tolerance** since Dec 2026 (the former length-based
  allowance accepted « ce rendre compte » for « se rendre compte »). `matchedAnswer` is
  the closest single variant (by word distance, then letter distance), never the whole
  synonym list. Choice answers are exact string equality.
- **What is accepted beyond one variant — never a spelling allowance.** An audit of the
  2 542 typed questions of the bundle (Dec 2026, both languages, both directions) found
  three kinds of right answers refused, and `checkAnswer` now accepts them:
  1. **Several accepted answers at once.** The typed answer may be a list of the card's
     accepted variants and nothing else: pieces split on a top-level `,` `;` `/`, or
     variants in a row with at most one connector (`ou`, `or`, `או`, `et`, `and`)
     *between* two of them, in any order. « capacité, aptitude » accepts « aptitude,
     capacité », « capacité / aptitude », « capacité ou aptitude »; « capacité,
     compétence », « ou capacité » and « capacité ou » stay misses. A definition is one
     answer (`synonymSegments` does not split it), so none of its fragments counts.
     466 questions had refused such an answer.
  2. **A typed space for the card's hyphen.** The word tokenizer shared by `checkAnswer`
     and `diffWords` splits on dashes (hyphen, maqaf, en and em dashes; a standalone dash
     is not a word; a dash before a digit with no word before it is a minus sign), so
     « c'est à dire » matches « c'est-à-dire » and « משולש ישר זווית » matches « משולש
     ישר-זווית ». **One way only**: a hyphen typed where the card has a space
     (« rendre-compte ») and the glued form (« sousentendre », « אסימטרית » for
     « א-סימטרית ») stay misses — they are spellings the card does not have.
     `foldAnswer`, which also keys the choice options, still keeps dashes.
  3. **One leading word the card's tags allow.** `checkAnswer(typed, target, extra,
     { tags })`: on a card tagged « nom », one article may open the typed answer (`le la
     les un une des`, the elided `l'`, `the a an`); on a « verbe », `to`. Typed side
     only, only before another word, at most one, and at the start of each answer of a
     list. `QuizRunner` passes the card's tags (`checkOptionsFor`) except on a gap-fill,
     where the answer fills a blank inside a sentence. Without tags nothing changes, and
     that gate is the point: « un peu » must not pass for « peu », nor « a few » for
     « few ». The lead words are compared with their accents, so « à », « dès » and
     « où » are never taken for « a », « des » and « ou ».

  What the audit found and the checker **cannot** fix: a long definition (some 250
  forward questions need six words or more, on the course lists) typed in the learner's
  own words. A paraphrase is right and shares few words with the card; accepting on
  shared keywords would take MAX's definition for MIN's. That case is what « J'avais
  raison » is for.
- **Word diff (`diffTypedAnswer`, `diffWords`)** — on a written miss `QuizRunner` shows
  `diffTypedAnswer(typed, target, altAnswers, { tags })`, called with the same
  alternatives and tags as the verdict so the two never disagree (all `match` exactly
  when `checkAnswer` says correct). It reads the typed answer as one answer, or as a list
  cut on the top-level `,` `;` `/`, then also at a connector, then once at a separator, a
  connector or a space, and keeps the reading with the fewest errors; at equal count the
  one that pins the mistake as a misspelling rather than an extra, wrong or missing word
  (« aptitude, capacitée » is a right synonym and a misspelled one, not a right word and
  an extra one), and on a full tie the single answer, so a definition typed with commas
  is not cut up. One rule comes before that comparison: the single-answer reading is out
  when it shows as an error a word of a piece the best list reading found right — it
  would call a right synonym an extra word (« déjouer, faire face à, affronter » for
  « déjouer, faire échouer » shows « déjouer » right and the four other words extra, not
  « déjouer » extra and « affronter » wrong for « échouer »). Past 30 typed words (`MAX_LIST_READING_WORDS`) the answer is read as
  one: a list of synonyms is short, and the readings of a long text would cost time at
  every render. A list reading is a candidate only when the card has **several accepted
  answers** and **at least one typed piece is right**: on a one-answer card the result is
  exactly `diffWords(typed, matchedAnswer)`, so « middlx et encore » for « middle » still
  reads « et » and « encore » as extra words — cutting at « et » had turned it into a
  right word and a wrong one, which the French reference captures caught. In a list each piece is compared with **its own** closest variant and is one of four
  things: right; a misspelling of an answer (only `match` and `misspelled` words); a
  right answer typed with other words before or after it (« de même que, également »
  for « de même, également »: « de même » and « également » right, « que » extra); or
  not an answer — then its words are `extra`, never `wrong` or `missing`, so nothing is
  explained against an answer the learner did not try. The cut at every `,` `;` `/` is
  the anchor: an accepted answer typed between two separators is shown right in every
  case, and a reading that would show one of its words as an error is discarded. The diff
  stays a diff of **words**, not of meaning: a short answer standing first or last in a
  phrase that means something else (« sans précédent » on a card that accepts « sans »)
  is shown as a right word and an extra one — the verdict is a miss either way:
  « question, problème, enjex » for « question, problème, enjeu » shows two right
  synonyms and one misspelling — not one match and two « extra » words — and a synonym
  the learner left out is never « missing ». A leading word the card's tags allow
  (« la », « to », the elided « l' ») is a match, never an error. Each piece goes through
  `diffWords`: a Levenshtein alignment **over words** of the typed piece against one
  variant (`matchedAnswer` for a single answer). Each word is `match`, `misspelled` (paired
  with a close word, letter distance ≤ max(1, ⌊len/3⌋); its letters go through
  `diffAnswer`), `wrong` (another word entirely), `missing` or `extra`. `QuizRunner`
  renders one chip per word (`.diff-word-*`: a misspelled chip shows the typed letters,
  then the right spelling) with an sr-only sentence spelling the same diff out.
  « J'avais raison » (written questions, **every mode but `exam`** —
  `allowsSelfCorrection` in [`lib/quiz-modes.ts`](../lib/quiz-modes.ts)) turns the miss
  into a correct answer, which also removes the diff. Until Dec 2026 it was hidden in
  `test` as well, the mode behind the list's main button (« Réviser » / « Me tester »):
  a right answer the checker refused could not be corrected there, and it lowered the
  score and the card's box. The override is recorded exactly as an answer typed right
  (attempt, score, `testHistory`, SRS).
- **« Je ne sais pas »** — a `type="button"` next to « Valider », in every mode
  (`test` and `exam` included) except the mock exams (`examPlan`: answered blind), for written and choice questions alike. It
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
  `QuizSessionQuestion.retry` so a reload resumes on it. `test` and `exam` (mock exams included)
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
phrase); the assessments (`test`, `exam`, mock exams included) are never interrupted.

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
`ScoreScreen`). It is the one mode where the « J'avais raison » override is hidden. The countdown
turns urgent in the last minute; the polite live region announces only that and time-up.

**« Quitter l'examen ».** A per-list Chrono examen (`exam` without an `examPlan`) shows an outline button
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
next « Chrono examen » is a fresh series, finalized answers stay in the SRS. The mock
exams have « Arrêter l’examen » instead (scored, see the CLAUDE.md « Mock exams » notes). Covered by
`e2e/exam-quit.spec.ts`.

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
- **Every** card with a `note` or an `example` shows them on the back, under the answer (`backNotes`), and then grows with its text (`.flashcard-sentences`). The quiz shows the same two after a question is answered (`.answer-explanation`), except in `exam` mode, where the clock would pay for the reading.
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
- [`public/sw.js`](../public/sw.js) is the service worker (cache name `aj-words-v*`, currently `aj-words-v6`).
  Strategies by request:
  - **navigation** → network-first; the kept `/` shell opens instead when the network
    fails, the server answers 403, 429 or 5xx, or nothing comes within 4 s. A 404 is
    shown as it is;
  - **`/icons/*` and `/apple-touch-icon.png`** → stale-while-revalidate;
  - **`/manifest.webmanifest`** → cache-first;
  - **`/_next/static/*`** → stale-while-revalidate;
  - other **`/_next/*`** requests → bypassed (let Next handle dynamic internals).

  **The shell is only kept together with every `/_next/static/` file its HTML names**
  (`keepShell`, at install and after each successful visit to `/`; if one file does not
  come, the previous shell stays). Kept alone, it opened on a dropped connection without
  its code and stayed on the loading screen; WebKit then remembers the failed script and
  does not ask for it again, so the app stayed stuck once the network was back.
  Covered by `lib/service-worker.test.ts` and `e2e/offline.spec.ts`.

  The Hebrew font (Rubik, `@fontsource-variable/rubik`) is a `/_next/static/*` asset like any
  other: offline it is available only once it has been requested, and until then the phone's
  own Hebrew font shows. The service worker itself knows nothing of the language.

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
| `VocabularyApp.tsx` | Top-level orchestrator: view state machine, list selection, SW registration, UI persistence, and the language (resolves it, provides the dictionary, applies a change). |
| `LanguagePicker.tsx` | The language screen (« Choisis ta langue · בחרו שפה »): replaces everything until a language is known, and again from the « Langue » control. Bilingual by nature: each card is written in its own language. |
| `LanguageButton.tsx` | The labelled « Langue » button of the two home screens (top of the exam welcome screen; beside « Changer d'examen » in the library): reopens the language screen. The topbar has its icon-only twin. |
| `LoadingScreen.tsx` | The loading screen, which is also the server render: its text is in the markup in every language, CSS shows the one of `<html lang>`. |
| `TaggedText.tsx` | Renders a dictionary sentence holding numbered tags (`<1>…</1>`, `<2/>`) without a wrapper element. |
| `Isolate.tsx` | Keeps one card text whole inside a line that joins several, as a bidi isolate in Hebrew; renders its children bare in French. |
| `ListLibrary.tsx` | Sidebar of list cards with inline progress and edit/delete actions, showing only what the welcome menu chose: an exam's lists by section, with its « Examens blancs » above them, or « Listes personnalisées » grouped by course (one block per course, closed until opened). |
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
| `BrandLogo.tsx` | The Mila mark: the speech-bubble character, reduced to a logo. |
| `ListLibrary.tsx` mock cards | « Examens blancs » section, fed by `lib/mock-exams.ts` (virtual lists run by `QuizRunner` with an `examPlan`, answered blind, one clock per part from `lib/exam-sections.ts`, pausable via `QuizSessionState.pausedRemaining`, stoppable). |
| `Mascot.tsx` | Mila the mascot (`neutral` / `happy` / `oops`), decorative (`aria-hidden`), shown only at key moments: library greeting, the « Réviser » button, the welcome visual, a quiz verdict. |
| `ui.tsx` | Design-system primitives: `Button`, `IconButton`, `Modal` (portaled to `document.body`), `TextField`, and the `cx` class-name helper. |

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

Three independent layers:

- **Unit tests** (`npm test`) — Node's built-in runner over `lib/*.test.ts`,
  covering the pure logic modules (SRS, answer matching, cloze, persistence,
  session storage, stats, …). No framework, no DOM. The two languages have their
  own: `locale` (resolution order, the inline script run against the same cases),
  `builtin-catalogue` (a `he` block, visibility, ids), `bundle-language-rules` and
  `builtin-vocabulary` (the content rules of [§5.3](#53-the-bundle-in-two-languages) on the
  real bundle), `vocabulary-storage-locale` (progress across fr → he → fr),
  `i18n-parity` (same keys and arities in both dictionaries, Hebrew letters in every
  Hebrew text but three), `i18n-escapes`, `i18n-tags`, `i18n-accessors`,
  `i18n-locale-helpers`, `tag-labels`, `text-direction`, and `tutoiement`, which also
  scans the French dictionary.
- **End-to-end tests** (`npm run e2e`) — Playwright specs in
  [`e2e/`](../e2e), configured by
  [`playwright.config.ts`](../playwright.config.ts). The config's `webServer`
  runs `npm run build && npm run start` itself, because the offline smoke test
  exercises the real service worker and the SW **only registers in
  production** ([§11](#11-pwa-and-service-worker)). Two Chromium projects run
  every spec of the default pass: `desktop` (1440x1000) and `mobile` (390x844 with
  touch/mobile emulation); the second pass (`E2E_CURATED=1`) runs the two
  `curated-*` specs as `curated` and `curated-mobile`. Each test gets a fresh
  browser context, so it starts from a clean localStorage — except that the config
  gives every test a `storageState` holding `ajwords.v1.locale = fr`, so the whole
  suite runs on the French page and never meets the language screen
  (`language.spec.ts` opts out and starts empty). Specs build their own fixtures (through « Nouvelle liste ») rather
  than relying on bundled content; the exception is `curated-library`, which runs
  against the curated build in a second pass (`E2E_CURATED=1`) and asserts the exam
  sections.

  Spec files: `creation` (list + word CRUD, reload persistence), `written-quiz`
  (strict verdicts, word diff, manual override — in « Réviser » / « Me tester » too, where
  it counts as an answer typed right in the score and in storage, and never on a typed
  miss of the Chrono examen —, score), `strict-spelling` (a typo or a
  missing word is a miss with its `.diff-word-*` chip, accents/case/synonyms accepted,
  « J'avais raison »), `dont-know` (« Je ne sais pas » in written, choice and Chrono
  examen: feedback, no override, reload before « Suivant », box 0 in storage, retry,
  score), `exercise-view` (no top bar or library in quiz/flashcards/score, logo not a
  link, « Quitter l'exercice »), `rewards` (toast after the 10th word in a practice quiz,
  none in « Me tester », confetti on score and flashcards summary, none with
  `reducedMotion: "reduce"`; a 0 % quiz and a 1-of-4 flashcards pass get an
  encouragement and no confetti), `mock-exams` (three mocks per exam plus the full exam,
  blind answering, per-part clocks, pause, stop, reload resume), `exam-quit` (« Quitter l'examen »: « Continuer l'examen » / Escape keep the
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
  `modal-a11y`, `exam-home` (welcome screen, exam choice, no sources footer), `language`
  (the language screen on a first visit, an existing tester inferred French, the
  `?lang=he` link and the URL it leaves, `<html lang dir>`, the « Langue » control and
  the confirmation under an exercise in progress or a paused mock exam),
  `language-lists` (progress across fr → he → fr, YAEL hidden in Hebrew even through a
  `?list=` link, a stored `yael` choice, a list made in the app), `hebrew-flows`
  (the Hebrew version run: multiple-choice and written quizzes, « Je ne sais pas », flashcards,
  questions with hand-written options, formula answers, a mock exam, the Chrono examen, and
  progress shared with French — selecting by structure and bundle content only),
  and the two curated-build specs, `curated-library` (exam sections, bundled lists,
  progress overlays, no editing paths, the mock exam saving nothing) and
  `curated-language` (the same locked build in Hebrew: AMIRNET and the courses, never
  YAEL, no creation path).

  **A Hebrew-mode spec never selects by a wording.** The Hebrew texts are still open to
  correction, so a spec waits for the **content** (card words, and the list titles read from
  the bundle by `hebrewBundleTitles()` in `e2e/helpers.ts`), the **structure** (ids, classes,
  roles, `lang` / `dir`) or **storage**; the French specs keep selecting by the French text.

  To leave an exercise, specs use `getByRole("button", { name: "Quitter l'exercice",
  exact: true })`; a substring « Retour » would also match « Retourner » (flashcard flip)
  and « Retour à la liste ».

  Because quiz question order is intentionally randomized, specs derive each
  expected answer from the displayed prompt via lookup maps in
  [`e2e/helpers.ts`](../e2e/helpers.ts) rather than assuming order. The `e2e/`
  directory is excluded from `tsconfig.json` and eslint; Playwright compiles
  the specs itself.
- **French reference captures** — [`docs/hebrew-version/baseline/`](hebrew-version/baseline):
  `npx playwright test --config docs/hebrew-version/baseline/playwright.visual.config.mjs`.
  82 checks of the **French** page: 60 exact-text captures (`text-fr.spec.mjs`: all
  displayed and hidden text and every `aria-label` / `title` / `placeholder`, character
  for character — Playwright's text matching normalizes whitespace, so only this sees a
  no-break space turned into a plain one) and 22 screenshots to the pixel
  (`visual-fr.spec.mjs`, `maxDiffPixels: 0`, desktop and mobile). Random parts are pinned (seeded
  `Math.random`, frozen clock). It builds and serves production itself on port 3000 and
  never reuses a server, like the e2e suite, and is not part of `npm run e2e`. It guards the
  rule that the Hebrew version must not change the French page: **a reference is never updated
  to make a change pass** (no `--update-snapshots`; a re-recording is a deliberate correction of
  a French text, as when 768affb restored two spaces the JSX had dropped).

## 15. Language and the dictionary

The app has two languages, `fr` and `he` (`LOCALES` in [`lib/locale.ts`](../lib/locale.ts)). The
language is chosen once, remembered, and from then on is a parameter of everything the learner
reads: the interface texts (the dictionary), the content of the bundled lists
([§5.3](#53-the-bundle-in-two-languages)), dates and sorting, the writing direction
([§16](#16-right-to-left)). The working notes behind this section, in French:
`docs/hebrew-version/PLAN.md` (§3.1, §3.2), `i18n-api.md`, `glossary.md`.

### 15.1 From the stored choice to the first paint and the provider

```mermaid
flowchart TD
  SRV["server HTML: lang=fr dir=ltr; loading and 404 texts in every language"] --> SCR["LOCALE_INIT_SCRIPT, inline, before first paint: stored, then ?lang=, then inferred"]
  SCR -- "a language found" --> ATTR["html lang and dir set: Hebrew never flashes left to right"]
  SCR -- "none" --> KEEP["document stays fr / ltr"]
  ATTR --> EFF["hydration: VocabularyApp effect, readLocaleResolution()"]
  KEEP --> EFF
  EFF --> Q{"locale?"}
  Q -- "none" --> LP["LanguagePicker: asks"]
  Q -- "fr or he" --> PRV["MessagesProvider(locale, messagesFor(locale))"]
  LP -- "choose" --> COMMIT["commitLocale"]
  COMMIT --> PRV
  PRV --> STORE["useVocabularyStore(locale): loadLists(locale)"]
  PRV --> CMP["components: useMessages() / useLocale()"]
```

**Resolution order** (`resolveLocale`, a pure function of its inputs, never throws):

| # | Source | Rule |
| --- | --- | --- |
| 1 | stored `ajwords.v1.locale` | wins over everything |
| 2 | `?lang=fr\|he` | beats an *inferred* language, never a *chosen* one. Held back (`deferredLink`, with the inferred language kept before and after hydration) when it would change the language under an exercise in progress in `ajwords.v1.quizSessions`: the confirmation is asked first |
| 3 | inference | any other `ajwords.v1.*` / `worddeck.v1.*` key ⇒ an existing tester ⇒ `fr`. **Nothing is written** |
| 4 | none | the language screen asks |

The key is written only on an explicit choice or when a link decided, never by inference.
`?lang=` is removed from the address bar once read (`history.replaceState(null, …)`, so Next's
router does not restore it), every other parameter and the hash kept.

**The inline script cannot import `resolveLocale`** — it runs before any bundle — so
`LOCALE_INIT_SCRIPT` re-states it in a string built from the same constants, and
`lib/locale.test.ts` runs it against the same cases as the function. `app/global-error.tsx`
carries its own copy of the script (a separate document). With no language the script leaves
the document as rendered, `lang="fr" dir="ltr"`.

**Nothing translated is rendered before the language is known.** The server render is the
loading screen, and `LoadingScreen` and the prerendered `app/not-found.tsx` hold their texts in
every language, shown by `.locale-only-fr` / `.locale-only-he` according to `<html lang>`.
`VocabularyApp` resolves in an effect after mount (`localeReady`) and the store loads nothing
until the language is known, so the lists are never in the wrong language for one frame.

### 15.2 The dictionary

```
lib/i18n/index.ts       MESSAGES = { fr, he }, Messages, Screen, messagesFor(locale), pendingScreens()
lib/i18n/context.ts     useMessages(), useLocale(), MessagesProvider
lib/i18n/tags.ts        parseTaggedText(), stripTags()      (numbered inline tags)
lib/i18n/fr/<screen>.ts the French texts of one screen      (28 screens)
lib/i18n/he/<screen>.ts the same keys, in Hebrew
components/TaggedText.tsx, components/Isolate.tsx
```

- **French is the reference.** `Messages` is derived from the French objects, and each Hebrew
  file is `satisfies Messages`: a missing or extra Hebrew key is a compile error.
  `lib/i18n-parity.test.ts` also checks, at run time, the same keys and the same function
  **arities** (a plural that forgot its count), no empty text, no array, and a Hebrew letter in
  every Hebrew text except three (`shell.brand`, `welcome.brand`, `shell.sceneBubbles.a`,
  listed in the test, which also refuses an entry that became Hebrew or vanished).
  `pendingScreens` once listed the screens still showing French; it is empty now and a test
  asserts it.
- **Shape of a text.** A string, or a **function** of its values for a variable or a plural
  (`listCount: (n) => …`); French plural is `n <= 1` (zero singular), Hebrew chooses its forms in
  its own function. **One entry per whole sentence** — never fragments glued in a component —
  because Hebrew orders its words differently. A sentence with an inline element is one entry
  with **numbered tags**: `"Touche <1>Partager</1> puis <2/> …"`, drawn by `TaggedText`.
  Invisible characters are written as escapes (` `), never pasted (`lib/i18n-escapes.test.ts`).
  Motivation toasts are strings with a `{n}` placeholder, so `motivationFor` can tell a phrase
  already shown from its template.
- **Reading.** Components: `useMessages()` / `useLocale()` (French defaults without a provider).
  Pure modules in `lib/`: the whole `Messages` as the **last, optional** parameter, French by
  default, so existing callers and tests keep their meaning (`examLabel`, `listSectionInfo`,
  `buildMockExam`, `formatExamDuration`, `timerAnnouncement`, `authoredChoiceEyebrow` /
  `authoredChoiceFaces`, `motivationFor`, `encouragementFor`, `dueByDay`, `plainText`,
  `buildFeedbackUrl`, `normalizeList`, `createLocalCopy`, …); what needs `Intl` or collation takes a
  `Locale` (`uiLocale`, `courseLocale`, `groupListsByCourse`, `listCourses`, `resolveCourse`;
  `INTL_LOCALES = { fr: "fr-FR", he: "he-IL" }`). The French tables (`EXAMS` labels,
  `LIST_SECTION_INFO`, `MOTIVATION_PHRASES`, `UI_LOCALE`…) remain as the French set; code that
  displays text uses the localized accessor.
- **Stored values are not translated.** Label tables are keyed by persisted data (`status`,
  `QuizMode`, `ListSection`, `ExamId`, theme, sync state): only their values live in the
  dictionary. **Card tags stay French in the data** (distractor selection compares them,
  `lib/relation-tags.ts`) and are shown through `tagLabel(tag, messages)` (`lib/tag-labels.ts`),
  falling back to the tag as typed.
- **Texts written into storage** (the « copie locale » suffix, « Liste sans titre », the demo list)
  are written in the language of the moment and never rewritten.
- **Left French on purpose**: what is fixed at build time — the page title and description, the
  share card, the manifest — and the course notation inside drawings (`D`, `S`, `MR`, `Md`, `X̄`).
- **Voice.** French: « tu ». Hebrew: the plural, gender-neutral address, with one Hebrew
  word per term as fixed by `docs/hebrew-version/glossary.md`. No test enforces the Hebrew
  voice; the glossary does.

### 15.3 Changing the language

```mermaid
sequenceDiagram
  actor L as Learner
  participant A as VocabularyApp
  participant S as localStorage
  participant H as useVocabularyStore
  L->>A: picks a language (picker, « Langue », or a ?lang= link held back)
  A->>S: hasQuizSessionInProgress()? (a paused mock exam counts)
  opt an exercise is in progress
    A->>L: confirmation dialog, in the language in use (the one being chosen, on a first choice)
    L->>A: confirms (cancel changes nothing)
  end
  A->>S: readPendingAttempts(): the answer each session had checked, not yet « Suivant »-ed
  A->>H: recordQuizProgress(list, [attempt]) for each (a mock's card goes to its own list)
  A->>S: clearAllQuizSessions()
  A->>S: writeLocale(next) (a refusal only keeps it in memory)
  A->>A: applyDocumentLocale(next): html lang and dir
  A->>H: locale = next
  H->>H: resolveBuiltinContent(lists, next), same render, no reload
  H->>S: saveLists(lists, next): overlays diffed against the new language
```

Exercises in progress are dropped because their questions and options are in the old language;
**progress is never dropped** — an answer already checked reaches its card first (« Suivant » is
what normally records it), and card ids do not depend on the language, so the overlay
re-attaches to the other language's card ([§5.3](#53-the-bundle-in-two-languages)). The test
history keeps the answers as they were given; its labels follow the current language. The lists and
the language they are read in live in one state, so no render and no save sees them in
different languages. A stored welcome choice that the new language hides (`yael` in Hebrew) is
not rewritten: Hebrew shows the welcome screen, and French finds YAEL again; likewise a list open
or remembered that Hebrew hides stays remembered for French.

## 16. Right to left

`<html dir="rtl">` is set with the language ([§15.1](#151-from-the-stored-choice-to-the-first-paint-and-the-provider)).
The rule that governs the stylesheet is the same as for the texts: **the French page must not
move.**

- **Logical properties.** The base stylesheet (`app/globals.css`) uses `margin-inline-*`,
  `padding-inline-*`, `border-inline-*`, `inset-inline-*`, `text-align: start`…, which render
  identically in French and turn on their own in Hebrew. Safe-area insets
  (`env(safe-area-inset-*)`) stay physical.
- **One scoped block**, « Right to left (Hebrew …) », at the end of the file, holds everything
  that needs more — every selector under `html[dir="rtl"]` or `html[lang="he"]`. To add a rule for
  Hebrew: add it there, scoped; never edit a base rule to serve Hebrew (its physical value is what the
  French page shows); `:where(html[lang="he"])` loosens a rule without raising its specificity.
  An element that is, or holds, `dir="auto"` keeps its **physical** base rule (`.choice-option`,
  `.list-card-main`) and is turned in the block: a logical keyword
  would follow the element's own text, and a Hebrew option on the French page would jump to the
  right. Hebrew typography is there too: Rubik first, no `text-transform`, letter-spacing or
  simulated italics, looser line heights on card faces.

| Turns with the page | Stays physical, on purpose |
| --- | --- |
| layout, indents, accent bars, margins (logical properties) | **flashcards**: the swipe gesture, its rail and action row, the decision badges, the exit transforms — right is « בשליטה », left « לחזרה », in both languages (the summary screen's own buttons do turn) |
| pointing icons (`.icon-mirror`: back, undo, quit; never a symmetric icon) | **drawings and plots** (`.rich-figure { direction: ltr }`): axis labels anchored at a text's start or end would land on the curves |
| the arrow keys of the multiple-choice grid (`arrowKeyStep`) | the **T-account**: « חובה » on the right, « זכות » on the left, at fixed coordinates — never flipped |
| a typed arrow between two terms, written « ← » in a Hebrew string | **time axes**: the history and due-date bars read oldest left, newest right, in both languages |
| `.exam-choice-arrow` | the **score ring** and number pairs (« 85 % », « 1 / 50 »): left to right, as isolates |

**Direction of card text.** `dir="auto"` follows the first *strong* character, which is wrong in
Hebrew for a note that opens with a quoted English word or a formula. `cardDir(text, locale)`
([`lib/text-direction.ts`](../lib/text-direction.ts), reached by `useCardDir()`) returns `"rtl"`
for any text holding a Hebrew letter in the Hebrew version and `"auto"` everywhere else — in
French always `"auto"`, so the French DOM is what it always was. `fieldDir` starts an empty text
field `rtl` in Hebrew so its placeholder and caret sit on the right. `<Isolate>` wraps each part
of a line that joins several card texts in a bidi isolate (Hebrew only; bare in French), so an
English word or a formula cannot reorder with its neighbour or drag the separator across.

A change here is checked in Hebrew on desktop and mobile in a real browser, and with the
French reference captures ([§14](#14-testing)): a stray rule shows up as a pixel difference on the
French page.

## 17. Anonymous usage events

How often Mila is opened and which exercise is started and ended — not who, not how well. The
design is `docs/superpowers/specs/2026-12-14-usage-events-design.md`; the maintainer's setup is
in the README (« Usage statistics »). The change is invisible: no text, element or style, so the
French page and its reference captures do not move.

```mermaid
flowchart LR
  A["VocabularyApp<br/>start / end points"] --> B["useUsageTracking<br/>run tracker + queue"]
  B -->|"mila.usage.queue, 200 events max"| C[("localStorage")]
  B -->|"POST batch, anon key, insert only"| D[("usage_events")]
  E["npm run usage<br/>service-role key"] -->|"read, last 60 days"| D
```

**Event model** (`lib/usage-events.ts`, pure, no `@/` imports, unit-tested). One row per event:
`device` (random UUID, `mila.usage.device`), `kind` (`open` | `exercise_start` | `exercise_end`),
`format` (a `QuizMode`, `flashcards` or `mock`), `locale`, `family` (`amirnet` | `yael` | `perso`),
`list_id`, `ended` (`finished` | `left`), `build` (`lib/app-version.ts`) and `at` (the device's
clock, since an event can be sent later). `list_id` is the id of a bundled list,
`mock:<exam>:<run>` for a mock exam, and the literal `local` for a list created in the app
(`usageListId`). No score, answer or card content ever leaves the device.

**Runs** (`createRunTracker`). One run at a time. `start(exercise, resumed)` emits an
`exercise_start` unless the session was resumed, and closes a run still open as `left`;
`end(ended)` emits nothing when no run is open, so a run never ends without being open. A
resumed sitting emits no start, for a quiz and a mock exam (a saved session) as for a flashcards
deck (reopened at a saved card, position > 0; a finished deck saves its position back to 0, so
reopening it is a new run). Each sitting ends once, so leaving with ✕ then resuming gives **one**
start and **two** ends for that run. Closing the tab in the middle of an exercise emits no
`exercise_end` (accepted: it only lowers the finished share). The call
sites are `startQuiz`, `startMock` and `startFlashcards` in `VocabularyApp` (plus the restart
paths of the score and summary screens) and its finish handlers: `finished` at the score or the
flashcards summary, `left` on ✕, « Quitter l'examen » and « Arrêter l'examen » (a stopped mock
exam is `left`). `open` is sent once when the app is ready with a language, and again when the
page becomes visible after at least 30 minutes hidden (`shouldReopen`).

**When it is on** (`lib/usage-config.ts`): `NEXT_PUBLIC_ANALYTICS === "1"` (the Vercel
production deployment, set in `next.config.ts`) **and** `NEXT_PUBLIC_USAGE_URL` (https) **and**
`NEXT_PUBLIC_USAGE_KEY`; otherwise `USAGE_ENDPOINT` is null and the hook is inert (no listener,
no storage read or write). It does not depend on `canEditLibrary` or `isCloudEnabled()`. The vars
are dedicated: `NEXT_PUBLIC_SUPABASE_*` would switch cloud sync on. Trying the real path locally
needs `VERCEL_ENV=production` at build time besides the two vars. `next.config.ts` adds the
origin of `NEXT_PUBLIC_USAGE_URL` to `connect-src`.

**Queue and flush** (`lib/useUsageTracking.ts`). An event is appended to `mila.usage.queue`
(capped at 200, oldest dropped first; a corrupted value reads as empty). With no storage, or
from the first time the stored queue cannot be rewritten (`writeQueue` returns false: full,
blocked), the queue lives in memory for the rest of the visit and the stale stored copy is no
longer read, so sent events are never posted again. Each POST carries the oldest 100 events at
most (`takeBatch`, each reduced to the nine columns by `toRow`): plain `fetch`, `keepalive`,
`Prefer: return=minimal`, no supabase-js and no auth call, so no Supabase user is created; one
flush in flight at a time. Flush triggers: a new event, `online`, `pagehide`, the page becoming
visible. On success, or on a 4xx other than 408/429 (never accepted: dropping it keeps one bad row
from blocking the queue), exactly the sent events leave the queue (`flushResult`, `withoutSent`),
and the rest is flushed right away — only if the queue really got shorter and is not empty
(`shouldFlushAgain`); any other failure leaves it intact. Everything is swallowed — nothing
is logged or shown. The storage keys are outside the `ajwords.v1.` / `worddeck.v1.` prefixes, or
`lib/locale.ts` would take a new visitor for a French tester and skip the language screen.

**Table** (`supabase/usage-events.sql`, idempotent). Check constraints on every column; RLS on
with a single `insert` policy for `anon`; every privilege is revoked from `anon` and
`authenticated`, then `anon` gets back a **column-level** insert on the nine event columns (`id`
and `received_at` are server-owned), so the public key can only add rows. Indexes on `(at)` and `(device, at)`.

**Reading** (`scripts/usage.mjs` → `lib/usage-report.ts`, `summarizeUsage`). With
`USAGE_SERVICE_KEY` (service role, `.env.local`), it pages through the last 60 days and prints
the 7- and 30-day blocks (UTC days, French output): active devices, new vs returning, return after
1 / 7 / 30 days, active days per device per week, exercises by format / language / family / list,
share finished (at most 100 %). Identical rows (same device, kind, `at`, format, list and end)
are counted once, in case a batch reached the table twice. The return shares are computed over everything fetched, so they are the same in
both blocks, and a device older than 60 days looks first seen 60 days ago. A device is a browser
profile, not a person: a phone and a computer count twice, cleared data makes a new device. No
notice is shown in the app (maintainer's decision, 2026-12-14).
