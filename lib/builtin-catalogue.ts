// The bundled lists in two languages: how an entry of
// lib/builtin-vocabulary-data.json is read in French or in Hebrew, and the
// catalogue the rest of the app reads the bundled lists from.
//
// Pure and framework-free: relative imports with `.ts`, no JSON import, so
// `node --test` runs it on FIXTURE entries (the real bundle is wired in
// lib/builtin-vocabulary.ts). Everything here is a function of the raw entries
// and the language.
//
// THE SHAPE (phase 3 authors write to it)
//
//   {
//     "id": "perso-compta-bases",            // never localized
//     "title": "Compta — Bases",             // French
//     "language": "Hébreu / Français",
//     "course": "Comptabilité",
//     "exam": null, "section": "vocabulary",  // never localized
//     "he": { "title": "…", "course": "…", "language": "…" },   // optional
//     "terms": [
//       {
//         "word": "…", "translation": "…", "note": "…", "tags": ["nom"],
//         "he": { "translation": "…", "note": "" }                // optional
//       }
//     ]
//   }
//
// - A list is read in Hebrew as its French self with the fields of its `he`
//   block put over it (`title`, `course`, `language`); a term likewise
//   (`word`, `translation`, `note`, `example`, `altAnswers`, `distractors`).
// - A field set to "" (text) or [] (list) in a `he` block REMOVES that field
//   from the Hebrew version. A field absent from the block keeps the French
//   value. `tags` are never localized: the distractor logic keys on the French
//   tags (lib/relation-tags.ts). Anything else in a `he` block is ignored here
//   and refused by lib/builtin-vocabulary.test.ts.
// - Card ids, order and count never depend on the language: a term is the same
//   card (same id, same progress) in both.
// - The content rules a `he` block must meet are lib/bundle-language-rules.ts
//   (run on the real bundle by lib/builtin-vocabulary.test.ts). The ones that
//   shape how a block is written: a list block keeps a `title`, and a
//   `course` and a `language` whenever the French list has one (never "");
//   a card keeps its kind of question (`distractors` neither dropped nor
//   added, a gap-fill keeps its blank); on a COURSE list a Hebrew answer is
//   ONE answer — no « , » « ; » « / » lists, even where the French
//   translation lists synonyms: synonyms and spelling variants go to
//   `altAnswers`, one per entry, and enumerations are written with « · »;
//   on an EXAM list the gloss of a word lists its meanings as the French one
//   does (« "translation": "יכולת, כישרון" »), each short;
//   formulas, figures and T-accounts stay as written, except the French
//   words of a formula's `\text{…}`, which are translated; code keeps its
//   functions, references and punctuation, and its French argument names and
//   texts become Excel's own English ones (« =SUMIF(range, criteria) »);
//   every field has one type (a text, or a list of texts for `altAnswers`
//   and `distractors`); `course` and `language` are written in Hebrew
//   (« אנגלית / עברית »; a product name such as « Excel » may stay).
// - A list with no `he` block still exists in Hebrew, with its French content:
//   every language holds every bundled list, so progress is always attached to
//   something (lib/vocabulary-storage.ts keeps only the lists of the catalogue
//   when it merges, and rewrites the progress overlays from memory). Whether a
//   list is SHOWN in a language is a separate question: `hasVersion`.

import type {
  QuizQuestionType,
  TestHistoryEntry,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";
import { DEFAULT_LOCALE, type Locale } from "./locale.ts";
import { clampBox, deriveStatusFromBox, inferSrsFromLegacy } from "./srs.ts";
import { normalizeExamId } from "./exams.ts";
import { normalizeListSection } from "./list-sections.ts";
import { normalizeCourse } from "./courses.ts";
import { normalizeQuizMode } from "./quiz-modes.ts";
import { normalizeContentFields } from "./item-content.ts";

export const BUILTIN_CREATED_AT = "2026-04-30T00:00:00.000Z";

/** The languages a bundled entry can carry a block for (French is the entry). */
export type TranslatedLocale = Exclude<Locale, "fr">;

/** List fields a `he` block may override. Everything else is never localized. */
export const LOCALIZED_LIST_FIELDS = ["title", "course", "language"] as const;

/** Term fields a `he` block may override. `tags` is deliberately absent. */
export const LOCALIZED_TERM_FIELDS = [
  "word",
  "translation",
  "note",
  "example",
  "altAnswers",
  "distractors"
] as const;

export type LocalizedListField = (typeof LOCALIZED_LIST_FIELDS)[number];
export type LocalizedTermField = (typeof LOCALIZED_TERM_FIELDS)[number];

export interface BuiltinTermTranslation {
  word?: string;
  translation?: string;
  note?: string;
  example?: string;
  altAnswers?: string[];
  distractors?: string[];
}

export interface BuiltinListTranslation {
  title?: string;
  course?: string;
  language?: string;
}

export interface BuiltinTerm {
  word: string;
  translation: string;
  note?: string;
  example?: string;
  altAnswers?: string[];
  tags?: string[];
  distractors?: string[];
  /**
   * No longer shown, asked or counted, in any language. The card stays in the
   * file, in its place: ids are positional, and the progress a learner has on
   * it stays stored under its id (removing the flag brings both back).
   */
  retired?: boolean;
  he?: BuiltinTermTranslation;
}

export interface BuiltinVocabularyEntry {
  id: string;
  title: string;
  language?: string;
  /**
   * Validated with `normalizeExamId`; an unknown value is dropped, like the
   * file's other lenient fields. `null` is a personal list (« Listes
   * personnalisées »): no exam, shown whatever exam the student chose.
   */
  exam?: string | null;
  /** Validated with `normalizeListSection`, like `exam`. */
  section?: string;
  /** Course of a personal list, normalized with `normalizeCourse`. */
  course?: string;
  /**
   * The whole list is no longer shown, in any language. Not a tombstone
   * (lib/retired-lists.ts), which would delete the stored progress: the list
   * stays in the catalogue, like one hidden in Hebrew.
   */
  retired?: boolean;
  /**
   * A course list whose cards are all questions (`translation`) with their
   * answer (`word`): the list of its cards shows the question first.
   */
  termFirst?: boolean;
  source?: string;
  he?: BuiltinListTranslation;
  terms?: BuiltinTerm[];
  items?: Array<Partial<VocabularyItem>>;
  testHistory?: Array<Partial<TestHistoryEntry>>;
  createdAt?: string;
  updatedAt?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The entry's block for `locale`, or null (French has none: it is the entry). */
const translationBlock = (
  value: { he?: unknown },
  locale: Locale
): Record<string, unknown> | null =>
  locale === "he" && isRecord(value.he) ? value.he : null;

/**
 * Does the entry have a version in `locale`? French always (it is the entry);
 * Hebrew when the list carries a `he` block. Visibility, not existence: the
 * catalogue holds every list in every language.
 */
export const hasLocaleVersion = (
  entry: { he?: unknown },
  locale: Locale
): boolean => locale === DEFAULT_LOCALE || translationBlock(entry, locale) !== null;

/**
 * `target` with the overrides of `block` for `fields` applied: a string or
 * array replaces the value, "" or [] removes it, anything else (absent, a
 * number…) leaves the French value.
 */
const applyOverrides = <T extends Record<string, unknown>>(
  target: T,
  block: Record<string, unknown> | null,
  fields: readonly string[]
): T => {
  const next: Record<string, unknown> = { ...target };
  delete next.he;
  if (!block) {
    return next as T;
  }
  for (const field of fields) {
    if (!(field in block)) {
      continue;
    }
    const value = block[field];
    if (typeof value === "string") {
      if (value === "") {
        delete next[field];
      } else {
        next[field] = value;
      }
    } else if (Array.isArray(value)) {
      if (value.length === 0) {
        delete next[field];
      } else {
        next[field] = value;
      }
    }
  }
  return next as T;
};

/**
 * The raw entry as it reads in `locale`: same shape, no `he` blocks left, so
 * every check written for the French entries runs unchanged on the result.
 * Ids, order and count of the terms are those of the French entry.
 */
export const resolveBuiltinEntry = (
  entry: BuiltinVocabularyEntry,
  locale: Locale
): BuiltinVocabularyEntry => {
  const resolved = applyOverrides(
    entry as unknown as Record<string, unknown>,
    translationBlock(entry, locale),
    LOCALIZED_LIST_FIELDS
  ) as unknown as BuiltinVocabularyEntry;

  if (Array.isArray(entry.terms)) {
    resolved.terms = entry.terms.map((term) =>
      isRecord(term)
        ? (applyOverrides(
            term as unknown as Record<string, unknown>,
            translationBlock(term, locale),
            LOCALIZED_TERM_FIELDS
          ) as unknown as BuiltinTerm)
        : term
    );
  }

  return resolved;
};

const normalizeCount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

const normalizeDate = (value: unknown, fallback?: string) =>
  typeof value === "string" && value.trim() ? value : fallback;

const makeItems = (
  listId: string,
  items: NonNullable<BuiltinVocabularyEntry["terms"]>
): WordList["items"] =>
  items.map((item, index) => ({
    // Positional on purpose, and therefore APPEND-ONLY: stored progress is
    // re-attached by this id, so inserting, reordering or deleting a card in a
    // list that has shipped moves every later card's progress onto another
    // word. To restructure a list, ship it under a new id and tombstone the old
    // one (lib/retired-lists.ts). The id never depends on the language.
    id: `${listId}-term-${String(index + 1).padStart(3, "0")}`,
    // A Hebrew block cannot remove these two (lib/builtin-vocabulary.test.ts
    // refuses it); the fallback only keeps a malformed entry from crashing.
    word: typeof item.word === "string" ? item.word : "",
    translation: typeof item.translation === "string" ? item.translation : "",
    // Notes, examples and tags (relation / part-of-speech) ship in the bundle.
    ...normalizeContentFields(item),
    ...(item.retired === true ? { retired: true as const } : {}),
    status: "new",
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    correctStreak: 0,
    wrongStreak: 0,
    box: 0,
    dueAt: BUILTIN_CREATED_AT,
    createdAt: BUILTIN_CREATED_AT,
    updatedAt: BUILTIN_CREATED_AT
  }));

const makeSnapshotItems = (
  listId: string,
  items: NonNullable<BuiltinVocabularyEntry["items"]>
): WordList["items"] =>
  items.map((item, index) => {
    const attempts = normalizeCount(item.attempts);
    const correctStreak = normalizeCount(item.correctStreak);
    const wrongStreak = normalizeCount(item.wrongStreak);
    const dueAt =
      normalizeDate(item.dueAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT;
    const box =
      typeof item.box === "number"
        ? clampBox(item.box)
        : inferSrsFromLegacy({ attempts, correctStreak, wrongStreak }, dueAt).box;

    return {
      id:
        typeof item.id === "string" && item.id.trim()
          ? item.id
          : `${listId}-term-${String(index + 1).padStart(3, "0")}`,
      word: typeof item.word === "string" ? item.word : "",
      translation: typeof item.translation === "string" ? item.translation : "",
      ...normalizeContentFields(item),
      status: deriveStatusFromBox({ box, attempts }),
      attempts,
      correctCount: normalizeCount(item.correctCount),
      wrongCount: normalizeCount(item.wrongCount),
      correctStreak,
      wrongStreak,
      lastTestedAt: normalizeDate(item.lastTestedAt),
      lastWrongAt: normalizeDate(item.lastWrongAt),
      box,
      dueAt,
      createdAt: normalizeDate(item.createdAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT,
      updatedAt: normalizeDate(item.updatedAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT
    };
  });

const makeSnapshotTestHistory = (
  entries: NonNullable<BuiltinVocabularyEntry["testHistory"]>
): WordList["testHistory"] =>
  entries.map((entry) => {
    const attempts = Array.isArray(entry.attempts)
      ? entry.attempts.map((attempt) => ({
          itemId: typeof attempt.itemId === "string" ? attempt.itemId : "",
          questionType:
            attempt.questionType === "choice"
              ? ("choice" as QuizQuestionType)
              : ("written" as QuizQuestionType),
          prompt: typeof attempt.prompt === "string" ? attempt.prompt : "",
          correctAnswer:
            typeof attempt.correctAnswer === "string" ? attempt.correctAnswer : "",
          userAnswer: typeof attempt.userAnswer === "string" ? attempt.userAnswer : "",
          isCorrect: Boolean(attempt.isCorrect),
          options: Array.isArray(attempt.options)
            ? attempt.options.filter(
                (option): option is string => typeof option === "string"
              )
            : undefined,
          ...(attempt.dontKnow === true ? { dontKnow: true as const } : {})
        }))
      : [];
    const correctCount = attempts.filter((attempt) => attempt.isCorrect).length;
    const total = attempts.length;

    return {
      id: typeof entry.id === "string" && entry.id.trim() ? entry.id : "",
      mode: normalizeQuizMode(entry.mode),
      attempts,
      correctCount,
      total,
      score: total ? Math.round((correctCount / total) * 100) : 0,
      createdAt: normalizeDate(entry.createdAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT
    };
  });

const compileEntry = (list: BuiltinVocabularyEntry): WordList => {
  const course = normalizeCourse(list.course);
  return {
    id: list.id,
    title: list.title,
    language: list.language,
    exam: normalizeExamId(list.exam),
    section: normalizeListSection(list.section),
    ...(course ? { course } : {}),
    ...(list.termFirst === true ? { termFirst: true as const } : {}),
    testHistory: list.testHistory ? makeSnapshotTestHistory(list.testHistory) : [],
    createdAt: normalizeDate(list.createdAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT,
    updatedAt: normalizeDate(list.updatedAt, BUILTIN_CREATED_AT) ?? BUILTIN_CREATED_AT,
    items: list.items
      ? makeSnapshotItems(list.id, list.items)
      : makeItems(list.id, list.terms ?? [])
  };
};

/**
 * The entries that can be compiled at all: objects with a string id. The
 * guard is not pedantry: the real bundle is compiled at import time by the
 * only page, so a malformed data file used to crash the build and hydration
 * with no error boundary to catch it. Degrading to "no builtin lists" is
 * always recoverable; crashing the module is not.
 */
export const validBuiltinEntries = (data: unknown): BuiltinVocabularyEntry[] =>
  Array.isArray(data)
    ? (data as unknown[]).filter(
        (entry): entry is BuiltinVocabularyEntry =>
          isRecord(entry) && typeof entry.id === "string"
      )
    : [];

/**
 * What a learner can see of `entries`: no retired list, no retired card. For
 * the content checks and the counts; the app compiles the whole entries, so
 * that ids and stored progress stay attached.
 */
export const shownBuiltinEntries = (
  entries: readonly BuiltinVocabularyEntry[]
): BuiltinVocabularyEntry[] =>
  entries
    .filter((entry) => entry.retired !== true)
    .map((entry) =>
      Array.isArray(entry.terms) && entry.terms.some((term) => term?.retired === true)
        ? { ...entry, terms: entry.terms.filter((term) => term?.retired !== true) }
        : entry
    );

/**
 * `list` without its retired cards — what every screen, count and exercise
 * reads. The same object when it has none.
 */
export const withoutRetiredItems = (list: WordList): WordList =>
  list.items.some((item) => item.retired)
    ? { ...list, items: list.items.filter((item) => !item.retired) }
    : list;

/**
 * Every entry compiled as a WordList in `locale` — EVERY entry, with or
 * without a version in that language (French content for those without).
 */
export const compileBuiltinLists = (
  entries: readonly BuiltinVocabularyEntry[],
  locale: Locale = DEFAULT_LOCALE
): WordList[] => entries.map((entry) => compileEntry(resolveBuiltinEntry(entry, locale)));

/** The bundled lists, read in each language. */
export interface BuiltinCatalogue {
  /** Every bundled list, in `locale` (always all of them, see the header). */
  listsFor(locale?: Locale): WordList[];
  /** One bundled list in `locale`, or undefined when `id` is not bundled. */
  get(id: string, locale?: Locale): WordList | undefined;
  /** Is `id` a bundled list? Never depends on the language. */
  has(id: string): boolean;
  /**
   * Is the bundled list `id` written in `locale` (shown there)? Never when it
   * is retired.
   */
  hasVersion(id: string, locale: Locale): boolean;
}

/**
 * A catalogue over `entries`. Each language is compiled once, on first use,
 * and then always returns the same objects.
 */
export const createBuiltinCatalogue = (
  entries: readonly BuiltinVocabularyEntry[]
): BuiltinCatalogue => {
  const compiled = new Map<Locale, { lists: WordList[]; byId: Map<string, WordList> }>();
  const ids = new Set(entries.map((entry) => entry.id));
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));

  const compiledFor = (locale: Locale) => {
    let found = compiled.get(locale);
    if (!found) {
      const lists = compileBuiltinLists(entries, locale);
      found = { lists, byId: new Map(lists.map((list) => [list.id, list])) };
      compiled.set(locale, found);
    }
    return found;
  };

  return {
    listsFor: (locale = DEFAULT_LOCALE) => compiledFor(locale).lists,
    get: (id, locale = DEFAULT_LOCALE) => compiledFor(locale).byId.get(id),
    has: (id) => ids.has(id),
    hasVersion: (id, locale) => {
      const entry = entriesById.get(id);
      return entry ? entry.retired !== true && hasLocaleVersion(entry, locale) : false;
    }
  };
};

/**
 * Is `list` shown in `locale`? A list created in the app (not in the
 * catalogue) always is, whatever it is written in; a bundled list only in a
 * language it has a version in — every one in French, except a retired list,
 * shown nowhere.
 */
export const isListVisibleWith = (
  catalogue: Pick<BuiltinCatalogue, "has" | "hasVersion">,
  list: { id: string },
  locale: Locale
): boolean => !catalogue.has(list.id) || catalogue.hasVersion(list.id, locale);
