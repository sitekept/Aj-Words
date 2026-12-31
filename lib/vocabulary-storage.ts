import type {
  FlashcardAssessment,
  LearningStatus,
  ListProgress,
  QuizAttempt,
  QuizMode,
  TestHistoryEntry,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";
// Relative imports with `.ts`: `node --test` loads this module (the merge and
// save paths are unit-tested against a fixture catalogue).
import {
  builtinCatalogue,
  builtinLists,
  isBuiltinListId,
  isListVisibleIn
} from "./builtin-vocabulary.ts";
import type { BuiltinCatalogue } from "./builtin-catalogue.ts";
import { DEFAULT_LOCALE, type Locale } from "./locale.ts";
import { MESSAGES, messagesFor, type Messages } from "./i18n/index.ts";
import {
  DEMO_LIST_ID,
  DEMO_LIST_PAIRS
} from "./demo-list.ts";
import { EXPORT_APP_ID, EXPORT_VERSION } from "./export-format.ts";
import { normalizeContentFields } from "./item-content.ts";
import { canEditLibrary } from "./app-mode.ts";
import { isRetiredBuiltinList, RETIRED_BUILTIN_IDS } from "./retired-lists.ts";
import { isQuizMode } from "./quiz-modes.ts";
import { normalizeExamId } from "./exams.ts";
import { normalizeListSection } from "./list-sections.ts";
import { normalizeCourse } from "./courses.ts";
import {
  readLatestBackup,
  setItemMakingRoom,
  writeRotatingBackup
} from "./local-backup.ts";
import { createPersistedLists, createProgressCards } from "./vocabulary-persistence.ts";
import {
  createDeletionMark,
  HISTORY_LIMIT,
  isDeletionMark,
  latestDate,
  mergeStoredEntries,
  nextStamp,
  resetDateOf,
  resetField,
  type DeletionMark,
  type ListProgressCards,
  type StoredEntry
} from "./progress-merge.ts";
import {
  clampBox,
  deriveStatusFromBox,
  inferSrsFromLegacy,
  initialSrs,
  LEITNER_INTERVALS,
  scheduleOutcome,
  type ReviewOutcome
} from "./srs.ts";
import {
  initialState as fsrsInitialState,
  intervalDays,
  MAX_STABILITY,
  nextState as fsrsNextState,
  type FsrsGrade,
  type FsrsState
} from "./fsrs.ts";

export const LISTS_STORAGE_KEY = "worddeck.v1.lists";
/**
 * Whose progress this device holds (the uid of an account), absent when it is
 * nobody's. Written by the account code only (lib/account/); read here so that
 * one person's progress is never written over, or merged with, another's.
 */
export const ACCOUNT_OWNER_KEY = "mila.account.owner";
const DAY_MS = 24 * 60 * 60 * 1000;
// Re-exported so existing importers keep working; the values live in a module
// with no imports, which app/error.tsx can safely depend on.
export { EXPORT_APP_ID, EXPORT_VERSION };

// Import ceilings (backup restore, cloud pull). For scale: an export of everything AJ Words ships — 19
// lists, 1080 items, full progress — is about 0.7 MB. These bound the work
// done on a hostile file without getting in a real user's way.
export const MAX_IMPORT_LISTS = 500;
export const MAX_IMPORT_ITEMS_PER_LIST = 50000;

const now = () => new Date().toISOString();

export interface VocabularyExportFile {
  app: typeof EXPORT_APP_ID;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  lists: WordList[];
}

export interface ImportedListsResult {
  lists: WordList[];
}

export const createId = () => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

/** The bundled lists in French (see `builtinListsFor` for another language). */
export const initialLists: WordList[] = builtinLists;

const normalizeCount = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

// A date field is only kept if it actually parses. Accepting any non-empty
// string let an imported "banana" through as a dueAt/lastTestedAt, which then
// silently poisoned every date comparison downstream.
const normalizeDate = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  return Number.isFinite(new Date(value).getTime()) ? value : undefined;
};

const hasProgressStats = (item: Partial<VocabularyItem>) =>
  typeof item.attempts === "number" ||
  typeof item.correctCount === "number" ||
  typeof item.wrongCount === "number" ||
  typeof item.correctStreak === "number" ||
  typeof item.wrongStreak === "number" ||
  typeof item.lastTestedAt === "string" ||
  typeof item.lastWrongAt === "string";

const createInitialProgress = () => ({
  attempts: 0,
  correctCount: 0,
  wrongCount: 0,
  correctStreak: 0,
  wrongStreak: 0
});

// --- FSRS scheduling helpers --------------------------------------------
// FSRS (lib/fsrs.ts) decides WHEN a card is due (dueAt); the Leitner box stays
// the mastery scale that drives status (see the FSRS ADR in docs/ARCHITECTURE).

const elapsedDaysSince = (
  lastTestedAt: string | undefined,
  nowIso: string
): number => {
  if (!lastTestedAt) {
    return 0;
  }

  const prev = new Date(lastTestedAt).getTime();
  const current = new Date(nowIso).getTime();
  if (!Number.isFinite(prev) || !Number.isFinite(current)) {
    return 0;
  }

  return Math.max(0, (current - prev) / DAY_MS);
};

const readFsrsState = (
  item: Pick<VocabularyItem, "stability" | "difficulty">
): FsrsState | null =>
  typeof item.stability === "number" &&
  Number.isFinite(item.stability) &&
  item.stability > 0 &&
  typeof item.difficulty === "number" &&
  Number.isFinite(item.difficulty)
    ? { stability: item.stability, difficulty: item.difficulty }
    : null;

// One review outcome → the next box (Leitner, unchanged), dueAt (FSRS) and the
// FSRS card state. A correct answer maps to Good, a miss to Again; the finer
// Hard/Easy grades are reserved (they aren't derivable from a boolean attempt).
// "unknown" (« Je ne sais pas ») is harsher than a miss: box 0 and a fresh FSRS
// state, as if the card had never been seen (history is forgotten).
const advanceSchedule = (
  item: VocabularyItem,
  outcome: ReviewOutcome,
  timestamp: string
): Pick<VocabularyItem, "box" | "dueAt" | "stability" | "difficulty"> => {
  const box = scheduleOutcome(item.box, outcome, timestamp).box;
  const grade: FsrsGrade = outcome === "correct" ? 3 : 1;
  const state =
    outcome === "unknown"
      ? fsrsInitialState(1)
      : fsrsNextState(
          readFsrsState(item),
          grade,
          elapsedDaysSince(item.lastTestedAt, timestamp)
        );
  // Belt and braces: fsrs clamps stability, but this date is the one place a
  // bad number would surface as a thrown RangeError rather than a wrong value.
  const dueMs =
    new Date(timestamp).getTime() + intervalDays(state.stability) * DAY_MS;
  const dueAt = Number.isFinite(dueMs)
    ? new Date(dueMs).toISOString()
    : timestamp;

  return {
    box,
    dueAt,
    stability: state.stability,
    difficulty: state.difficulty
  };
};

// Lazy migration of pre-FSRS cards. A card with an explicit finite state keeps
// it; a brand-new (untouched) card gets none (first review initializes it); a
// legacy card with counters gets a state inferred from its Leitner box and
// miss count — WITHOUT ever moving its existing dueAt.
const normalizeFsrsFields = (
  item: Partial<VocabularyItem>,
  box: number,
  wrongCount: number,
  hasProgress: boolean
): { stability?: number; difficulty?: number } => {
  if (
    typeof item.stability === "number" &&
    Number.isFinite(item.stability) &&
    item.stability > 0 &&
    typeof item.difficulty === "number" &&
    Number.isFinite(item.difficulty)
  ) {
    return {
      // Bound on the way in as well as on the way out: this value is persisted,
      // so an imported card would otherwise carry an absurd stability forever.
      stability: Math.min(MAX_STABILITY, item.stability),
      difficulty: Math.min(10, Math.max(1, item.difficulty))
    };
  }

  if (!hasProgress) {
    return {};
  }

  const interval = LEITNER_INTERVALS[clampBox(box)] ?? 0;
  const stability = interval > 0 ? interval : 1;
  const difficulty = Math.min(10, Math.max(1, 5 + Math.min(10, wrongCount) * 0.5));
  return { stability, difficulty };
};

const normalizeItem = (item: Partial<VocabularyItem>): VocabularyItem => {
  const hasStats = hasProgressStats(item);
  const timestamp = now();
  const normalized = {
    id: typeof item.id === "string" ? item.id : createId(),
    word: typeof item.word === "string" ? item.word : "",
    translation: typeof item.translation === "string" ? item.translation : "",
    status: "new" as LearningStatus,
    attempts: hasStats ? normalizeCount(item.attempts) : 0,
    correctCount: hasStats ? normalizeCount(item.correctCount) : 0,
    wrongCount: hasStats ? normalizeCount(item.wrongCount) : 0,
    correctStreak: hasStats ? normalizeCount(item.correctStreak) : 0,
    wrongStreak: hasStats ? normalizeCount(item.wrongStreak) : 0,
    lastTestedAt: hasStats ? normalizeDate(item.lastTestedAt) : undefined,
    lastWrongAt: hasStats ? normalizeDate(item.lastWrongAt) : undefined,
    createdAt: typeof item.createdAt === "string" ? item.createdAt : timestamp,
    updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : timestamp
  };

  const hasSrs = typeof item.box === "number" || typeof item.dueAt === "string";
  const srs = hasSrs
    ? {
        box: clampBox(typeof item.box === "number" ? item.box : 0),
        dueAt: normalizeDate(item.dueAt) ?? timestamp
      }
    : hasStats
      ? inferSrsFromLegacy(normalized, timestamp)
      : initialSrs(timestamp);

  return {
    ...normalized,
    // Optional content fields survive only when present and non-empty; the
    // conditional spread keeps absent fields absent.
    ...normalizeContentFields(item),
    box: srs.box,
    dueAt: srs.dueAt,
    // FSRS state: kept if present, inferred for legacy cards, absent for new
    // ones — never disturbing the dueAt computed above.
    // Counters all at zero are no legacy progress: that is a card reset, or
    // whose first answer was undone, and it must stay as new as it was.
    ...normalizeFsrsFields(
      item,
      srs.box,
      normalized.wrongCount,
      normalized.attempts > 0 ||
        normalized.correctCount > 0 ||
        normalized.wrongCount > 0 ||
        srs.box > 0
    ),
    status: deriveStatusFromBox({ box: srs.box, attempts: normalized.attempts })
  };
};

const normalizeAttempt = (attempt: Partial<QuizAttempt>): QuizAttempt => ({
  itemId: typeof attempt.itemId === "string" ? attempt.itemId : createId(),
  questionType: attempt.questionType === "choice" ? "choice" : "written",
  prompt: typeof attempt.prompt === "string" ? attempt.prompt : "",
  correctAnswer:
    typeof attempt.correctAnswer === "string" ? attempt.correctAnswer : "",
  userAnswer: typeof attempt.userAnswer === "string" ? attempt.userAnswer : "",
  isCorrect: Boolean(attempt.isCorrect),
  options: Array.isArray(attempt.options)
    ? attempt.options.filter((option): option is string => typeof option === "string")
    : undefined,
  // Omitted unless exactly true, so ordinary attempts keep their exact shape.
  ...(attempt.dontKnow === true ? { dontKnow: true as const } : {})
});

// Timed exam series only: questions the clock cut off. They have no attempt,
// so they count in `total` (and lower `score`) without touching any card.
const normalizeUnanswered = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;

const normalizeTestHistoryEntry = (
  entry: Partial<TestHistoryEntry>
): TestHistoryEntry => {
  const attempts = Array.isArray(entry.attempts)
    ? entry.attempts.map(normalizeAttempt)
    : [];
  const correctCount = attempts.filter((attempt) => attempt.isCorrect).length;
  const unanswered = normalizeUnanswered(entry.unanswered);
  const total = attempts.length + unanswered;

  return {
    id: typeof entry.id === "string" ? entry.id : createId(),
    mode: isQuizMode(entry.mode) ? entry.mode : "test",
    attempts,
    correctCount,
    total,
    score: total ? Math.round((correctCount / total) * 100) : 0,
    createdAt: typeof entry.createdAt === "string" ? entry.createdAt : now(),
    ...(unanswered ? { unanswered } : {})
  };
};

/**
 * `messages`: the language a missing title is written in (« Liste sans
 * titre »), French by default. Written into storage, never rewritten.
 */
export const normalizeList = (
  list: Partial<WordList>,
  messages: Messages = MESSAGES.fr
): WordList => {
  const exam = normalizeExamId(list.exam);
  const section = normalizeListSection(list.section);
  const course = normalizeCourse(list.course);

  return {
    id: typeof list.id === "string" ? list.id : createId(),
    title: typeof list.title === "string" ? list.title : messages.storage.untitledList,
    language: typeof list.language === "string" ? list.language : "",
    // Omitted rather than `exam: undefined`, so a list without an exam keeps
    // exactly the shape it had before the field existed.
    ...(exam ? { exam } : {}),
    ...(section ? { section } : {}),
    ...(course ? { course } : {}),
    ...(list.termFirst === true ? { termFirst: true as const } : {}),
    items: Array.isArray(list.items) ? list.items.map(normalizeItem) : [],
    testHistory: Array.isArray(list.testHistory)
      ? list.testHistory.map(normalizeTestHistoryEntry)
      : [],
    createdAt: typeof list.createdAt === "string" ? list.createdAt : now(),
    updatedAt: typeof list.updatedAt === "string" ? list.updatedAt : now(),
    ...resetField(resetDateOf(list))
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Is `listId` a bundled list? Never depends on the language. */
export const isPublicListId = isBuiltinListId;

/**
 * Is `list` shown in `locale`? Every list in French; in Hebrew a bundled list
 * only when it has a Hebrew version. A list created in the app always is.
 * Visibility only: a hidden bundled list stays loaded, merged and saved.
 */
export { isListVisibleIn };

/**
 * A bundled list as it reads in `locale` — content (texts, title, course,
 * language) from the catalogue — carrying `storedList`'s progress, test
 * history and update date. Content always comes from the catalogue, progress
 * always from the stored (or in-memory) list, matched by card id: card ids
 * never depend on the language, so nothing is lost in either direction.
 * Not a bundled list: returned as is.
 */
const mergeBuiltinListWithLocalState = (
  storedList: WordList,
  locale: Locale = DEFAULT_LOCALE,
  catalogue: BuiltinCatalogue = builtinCatalogue
): WordList => {
  const builtinList = catalogue.get(storedList.id, locale);
  if (!builtinList) {
    return storedList;
  }

  const storedItems = new Map(storedList.items.map((item) => [item.id, item]));

  return {
    ...builtinList,
    items: builtinList.items.map((item) => {
      const storedItem = storedItems.get(item.id);

      if (!storedItem) {
        return item;
      }

      return {
        ...item,
        status: storedItem.status,
        attempts: storedItem.attempts,
        correctCount: storedItem.correctCount,
        wrongCount: storedItem.wrongCount,
        correctStreak: storedItem.correctStreak,
        wrongStreak: storedItem.wrongStreak,
        lastTestedAt: storedItem.lastTestedAt,
        lastWrongAt: storedItem.lastWrongAt,
        box: storedItem.box,
        dueAt: storedItem.dueAt,
        stability: storedItem.stability,
        difficulty: storedItem.difficulty,
        updatedAt: storedItem.updatedAt
      };
    }),
    testHistory: storedList.testHistory,
    updatedAt:
      new Date(storedList.updatedAt).getTime() > new Date(builtinList.updatedAt).getTime()
        ? storedList.updatedAt
        : builtinList.updatedAt,
    ...resetField(resetDateOf(storedList))
  };
};

/**
 * A local, editable copy of `list` (a bundled list the learner edits). Its
 * title is suffixed in the language of `messages` (French by default), and
 * stays so: it is stored data.
 */
export const createLocalCopy = (list: WordList, messages: Messages = MESSAGES.fr): WordList => {
  const timestamp = now();

  return {
    ...list,
    id: createId(),
    title: messages.storage.localCopy(list.title),
    createdAt: timestamp,
    updatedAt: timestamp,
    items: list.items.map((item) => ({
      ...item,
      updatedAt: timestamp
    }))
  };
};

export const createExportPayload = (lists: WordList[]): VocabularyExportFile => ({
  app: EXPORT_APP_ID,
  version: EXPORT_VERSION,
  exportedAt: now(),
  lists: lists.map((list) => normalizeList(list))
});

// The errors below are internal (only caught by loadListsFromBackup, never
// shown), so they stay here, in French. `messages` only names a list stored
// without a title.
export const parseExportPayload = (
  payload: unknown,
  messages: Messages = MESSAGES.fr
): ImportedListsResult => {
  if (!isRecord(payload)) {
    throw new Error("Ce fichier n'est pas un export Mila valide.");
  }

  if (payload.app !== EXPORT_APP_ID || payload.version !== EXPORT_VERSION) {
    throw new Error("Ce fichier n'a pas été créé par cette version de Mila.");
  }

  if (!Array.isArray(payload.lists)) {
    throw new Error("Cet export ne contient aucune liste de mots.");
  }

  if (!payload.lists.length) {
    // Rejected here rather than at each call site, so every caller gets the guard.
    throw new Error("Cet export ne contient aucune liste.");
  }

  if (payload.lists.length > MAX_IMPORT_LISTS) {
    throw new Error(
      `Cet export contient plus de ${MAX_IMPORT_LISTS} listes, ce qui dépasse ce que Mila peut importer en une fois.`
    );
  }

  const oversized = payload.lists.find(
    (list) => isRecord(list) && Array.isArray(list.items) && list.items.length > MAX_IMPORT_ITEMS_PER_LIST
  );
  if (oversized) {
    throw new Error(
      `Une de ces listes contient plus de ${MAX_IMPORT_ITEMS_PER_LIST} mots, ce qui dépasse ce que Mila peut importer.`
    );
  }

  const lists = payload.lists.map((list) =>
    normalizeList(isRecord(list) ? (list as Partial<WordList>) : {}, messages)
  );

  // A single file carrying the same list id twice used to let the later copy
  // silently win. Keep the first and re-id the rest, so nothing is lost.
  const seenIds = new Set<string>();
  return {
    lists: lists.map((list) => {
      if (!seenIds.has(list.id)) {
        seenIds.add(list.id);
        return list;
      }

      const deduped = { ...list, id: createId() };
      seenIds.add(deduped.id);
      return deduped;
    })
  };
};

/**
 * The stored lists (normalized) merged onto the catalogue in `locale`: EVERY
 * bundled list, in the catalogue's order, with its stored progress re-attached
 * — hidden ones included (a list missing here would lose its progress on the
 * next save, which rewrites the overlays from memory) — then the local lists
 * verbatim. Retired builtins are dropped (lib/retired-lists.ts).
 */
export const mergeStoredLists = (
  storedLists: WordList[],
  locale: Locale = DEFAULT_LOCALE,
  catalogue: BuiltinCatalogue = builtinCatalogue
): WordList[] => {
  // `catalogue.has` is passed so the shape-based backstop skips builtins that
  // still ship: their stored progress overlay is textless by design, which is
  // the very shape the backstop hunts for.
  const liveLists = storedLists.filter(
    (list) => !isRetiredBuiltinList(list, catalogue.has)
  );
  const storedById = new Map(liveLists.map((list) => [list.id, list]));
  const publicLists = catalogue.listsFor(locale).map((list) => {
    const storedList = storedById.get(list.id);
    return storedList
      ? mergeBuiltinListWithLocalState(storedList, locale, catalogue)
      : list;
  });
  const localLists = liveLists.filter((list) => !catalogue.has(list.id));

  return [...publicLists, ...localLists];
};

/**
 * The lists in memory, their bundled lists re-read in `locale` (the language
 * changed): the same merge as on load, from memory instead of storage. Every
 * bit of progress and test history is kept; local lists are untouched (same
 * objects, same order).
 */
export const resolveBuiltinContent = (
  lists: WordList[],
  locale: Locale,
  catalogue: BuiltinCatalogue = builtinCatalogue
): WordList[] =>
  lists.map((list) =>
    catalogue.has(list.id)
      ? mergeBuiltinListWithLocalState(list, locale, catalogue)
      : list
  );

const loadListsFromBackup = (
  locale: Locale,
  catalogue: BuiltinCatalogue
): WordList[] | null => {
  try {
    const backup = readLatestBackup(window.localStorage);
    if (!backup) {
      return null;
    }

    const { lists } = parseExportPayload(JSON.parse(backup), messagesFor(locale));
    return lists.length ? mergeStoredLists(lists, locale, catalogue) : null;
  } catch {
    return null;
  }
};

/**
 * The deletable starter list for a fresh install. Built with `createList` — the
 * same helper the app uses for a user-created list — so the cards come out as
 * genuinely new (`status: "new"`, `box: 0`) and the data model stays in one
 * place. Only the id is overridden, to keep it stable across reloads. Its title
 * and language are written in `locale` (its cards are content, not interface).
 */
const createDemoList = (locale: Locale): WordList => ({
  ...createList({
    title: messagesFor(locale).storage.demo.title,
    language: messagesFor(locale).storage.demo.language,
    items: DEMO_LIST_PAIRS
  }),
  id: DEMO_LIST_ID
});

/**
 * What a fresh install starts with.
 *
 * The demo exists only to stop a brand-new install from being an empty screen,
 * so a non-empty bundle makes it redundant — and worse than redundant in the
 * curated-library build, where "Supprimer" is hidden and the tester could not
 * get rid of it. A bundled list needs no seeding: the catalogue is already in
 * every merge.
 */
const seedLists = (bundled: WordList[], locale: Locale): WordList[] =>
  bundled.length ? bundled : [...bundled, createDemoList(locale)];

/**
 * Reading localStorage can THROW, not just return null: Safari with site data
 * blocked, Lockdown Mode, and some embedded webviews raise a SecurityError on
 * property access. Unguarded, it took the whole app down — and with no error
 * boundary that meant a blank page. Such a browser gets a working,
 * in-memory-only session instead: undefined.
 */
const readKey = (key: string): string | null | undefined => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return undefined;
  }
};

/** The stored text of the lists as lists; see `loadLists`. */
const listsFromText = (
  raw: string | null | undefined,
  locale: Locale,
  catalogue: BuiltinCatalogue
): WordList[] => {
  const bundled = catalogue.listsFor(locale);

  if (!raw) {
    // Nothing stored at all: a genuinely fresh install. Seed the deletable demo
    // list so the study modes can be tried before any word is typed in. Note
    // this is the ONLY branch that seeds — once anything is persisted (even an
    // empty `[]` after the tester deletes the demo) `raw` is truthy and we
    // never seed again.
    return seedLists(bundled, locale);
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return loadListsFromBackup(locale, catalogue) ?? bundled;
    }

    return mergeStoredLists(
      parsed
        .filter((entry) => !isDeletionMark(entry))
        .map((list) => normalizeList(list, messagesFor(locale))),
      locale,
      catalogue
    );
  } catch {
    return loadListsFromBackup(locale, catalogue) ?? bundled;
  }
};

/**
 * The lists, from storage, in `locale`: every bundled list read in that
 * language (hidden ones included, see `mergeStoredLists`) with its stored
 * progress, then the local lists. French by default; `catalogue` is the real
 * bundle unless a test injects one.
 */
export const loadLists = (
  locale: Locale = DEFAULT_LOCALE,
  catalogue: BuiltinCatalogue = builtinCatalogue
): WordList[] =>
  typeof window === "undefined"
    ? catalogue.listsFor(locale)
    : listsFromText(readKey(LISTS_STORAGE_KEY), locale, catalogue);

export type SaveResult = { ok: true } | { ok: false; message: string };

const looksLikeQuotaError = (error: unknown) =>
  isRecord(error) &&
  (error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 ||
    error.code === 1014);

/**
 * `lists` as they are stored: the bundled ones, read in `locale`, as progress
 * overlays diffed against the catalogue IN THAT LANGUAGE (against the other
 * one, every title would differ and every list would look modified). The
 * overlay's shape does not depend on the language, and it never carries a
 * `he` block.
 */
const toStoredLists = (
  lists: WordList[],
  locale: Locale,
  catalogue: BuiltinCatalogue
) =>
  createPersistedLists(lists, catalogue.has, (listId) => catalogue.get(listId, locale));

/**
 * Writes `entries`, the stored form of `lists` (and of whatever else storage
 * holds), then the rotating backup of `lists`.
 */
const writeEntries = (
  entries: readonly { id: string }[],
  text: string,
  lists: WordList[],
  locale: Locale
): SaveResult => {
  try {
    setItemMakingRoom(window.localStorage, LISTS_STORAGE_KEY, text);
  } catch (error) {
    const saveFailed = messagesFor(locale).storage.saveFailed;
    return {
      ok: false,
      // No message may point at an export button: the app has no user export.
      message: looksLikeQuotaError(error)
        ? canEditLibrary
          ? saveFailed.full
          : saveFailed.fullCurated
        : canEditLibrary
          ? saveFailed.other
          : saveFailed.otherCurated
    };
  }

  // Best-effort rotating backup, only after the main write landed and only
  // when there is user data worth keeping (untouched builtins persist empty).
  // Backing up only the persisted lists keeps untouched builtin content —
  // already compiled into the app bundle — out of the localStorage quota.
  const persistedIds = new Set(entries.map((entry) => entry.id));
  const persistedLists = lists.filter((list) => persistedIds.has(list.id));
  if (persistedLists.length) {
    try {
      writeRotatingBackup(
        window.localStorage,
        JSON.stringify(createExportPayload(persistedLists)),
        now()
      );
    } catch {
      // Backups must never affect the save result.
    }
  }

  return { ok: true };
};

/**
 * Saves `lists`, whose bundled lists are read in `locale`, over whatever is
 * stored. The app saves through `createListsTab`, which merges with it first.
 * French by default; a failure's message is in `locale` too.
 */
export const saveLists = (
  lists: WordList[],
  locale: Locale = DEFAULT_LOCALE,
  catalogue: BuiltinCatalogue = builtinCatalogue
): SaveResult => {
  if (typeof window === "undefined") {
    return { ok: true };
  }

  const entries = toStoredLists(lists, locale, catalogue);
  return writeEntries(entries, JSON.stringify(entries), lists, locale);
};

/** The lists in memory, and what the deleted ones left behind. */
export interface ListsSnapshot {
  lists: WordList[];
  deleted: DeletionMark[];
}

/**
 * `snapshot` with everything `incoming` (a content of `worddeck.v1.lists`)
 * knows and it does not. Lists that gain nothing stay the same objects, and a
 * snapshot that gains nothing is returned as is.
 */
export const absorbEntries = (
  snapshot: ListsSnapshot,
  incoming: unknown,
  locale: Locale,
  catalogue: BuiltinCatalogue = builtinCatalogue
): ListsSnapshot => {
  const { entries, changedIds } = mergeStoredEntries(
    [...toStoredLists(snapshot.lists, locale, catalogue), ...snapshot.deleted],
    incoming,
    catalogue.has
  );

  const updated = new Map<string, WordList>();
  const removed = new Set<string>();
  for (const entry of entries) {
    if (!changedIds.has(entry.id)) {
      continue;
    }
    if (isDeletionMark(entry)) {
      removed.add(entry.id);
      continue;
    }
    const list = normalizeList(entry as Partial<WordList>, messagesFor(locale));
    // Same filter as on load: a retired list, or the overlay of a bundled list
    // this build does not know, never becomes a list of blank cards.
    if (!isRetiredBuiltinList(list, catalogue.has)) {
      updated.set(entry.id, mergeBuiltinListWithLocalState(list, locale, catalogue));
    }
  }
  if (!updated.size && !removed.size) {
    return snapshot;
  }

  const known = new Set(snapshot.lists.map((list) => list.id));
  return {
    lists: [
      ...[...updated.values()].filter((list) => !known.has(list.id)),
      ...snapshot.lists
        .filter((list) => !removed.has(list.id))
        .map((list) => updated.get(list.id) ?? list)
    ],
    deleted: entries.filter(isDeletionMark)
  };
};

/**
 * `snapshot` with the progress of another device merged in, card by card. Only
 * bundled lists and cards this build knows are looked at: nothing is ever
 * created, neither a list nor a copy of one.
 */
export const absorbProgress = (
  snapshot: ListsSnapshot,
  progress: readonly ListProgressCards[],
  locale: Locale,
  catalogue: BuiltinCatalogue = builtinCatalogue
): ListsSnapshot => {
  const overlays = progress.flatMap(({ listId, cards }) => {
    const known = new Set(catalogue.get(listId, locale)?.items.map((item) => item.id));
    const items = cards.filter((card) => known.has(card.id) && normalizeDate(card.updatedAt));
    return items.length
      ? [{ id: listId, items, updatedAt: latestDate(...items.map((card) => card.updatedAt)) }]
      : [];
  });

  return overlays.length ? absorbEntries(snapshot, overlays, locale, catalogue) : snapshot;
};

// One entry per list object: a list that did not change keeps the same one, so
// the sync can tell by reference which lists have something new to send.
const progressCache = new WeakMap<WordList, ListProgressCards>();

/**
 * The whole progress on the bundled lists, retired cards and lists hidden in
 * this language included. Pass the store's own lists, never the ones a screen
 * shows (`withoutRetiredItems`).
 */
export const collectProgress = (
  lists: readonly WordList[],
  locale: Locale = DEFAULT_LOCALE,
  catalogue: BuiltinCatalogue = builtinCatalogue
): ListProgressCards[] =>
  lists
    .filter((list) => catalogue.has(list.id))
    .map((list) => {
      const progress = progressCache.get(list) ?? {
        listId: list.id,
        cards: createProgressCards(list, catalogue.get(list.id, locale))
      };
      progressCache.set(list, progress);
      return progress;
    })
    .filter((progress) => progress.cards.length > 0);

/** `snapshot` without the local list `listId`, which leaves its mark. */
export const removeList = (snapshot: ListsSnapshot, listId: string): ListsSnapshot => {
  const list = snapshot.lists.find((candidate) => candidate.id === listId);
  return list
    ? {
        lists: snapshot.lists.filter((candidate) => candidate !== list),
        deleted: [
          ...snapshot.deleted.filter((mark) => mark.id !== listId),
          createDeletionMark(listId, nextStamp(list.updatedAt))
        ]
      }
    : snapshot;
};

export type TabSaveResult =
  /** `incoming`: what another tab had stored meanwhile, for `absorbEntries`. */
  | { status: "saved"; written: boolean; incoming: unknown[] | null }
  | { status: "failed"; message: string }
  /** The device changed hands: write nothing more, reload. */
  | { status: "owner-changed" };

export interface ListsTab {
  load(locale: Locale): ListsSnapshot;
  save(snapshot: ListsSnapshot, locale: Locale): TabSaveResult;
  /** What another tab stored since this one last looked; null when nothing. */
  readIncoming(): { status: "owner-changed" } | { status: "read"; entries: unknown[] | null };
  /** This tab's account code changed the owner itself, and kept these lists. */
  acceptOwner(): void;
}

const parseEntries = (raw: string | null | undefined): unknown[] | null => {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/**
 * One tab's hold on the stored lists. It remembers the text it last read or
 * wrote, so that a save can tell that another tab wrote in between, and then
 * merges with it instead of erasing it.
 *
 * No loop is possible between two tabs: a save writes only when this tab knows
 * something storage does not, the result then holds both, and the merge never
 * depends on who does it (lib/progress-merge.ts). That holds between two
 * languages, and between two versions of the app: what this build does not
 * know in storage is kept there, not removed.
 */
export const createListsTab = (
  catalogue: BuiltinCatalogue = builtinCatalogue
): ListsTab => {
  let owner: string | null | undefined;
  let ownerChanged = false;
  let knownText: string | null | undefined;
  let knownEntries: unknown[] | null = null;

  const checkOwner = () => {
    const current = readKey(ACCOUNT_OWNER_KEY);
    // Unreadable is not « changed »: nothing can be written then either.
    ownerChanged ||= current !== undefined && owner !== undefined && current !== owner;
    return ownerChanged;
  };

  return {
    load(locale) {
      if (typeof window === "undefined") {
        return { lists: catalogue.listsFor(locale), deleted: [] };
      }
      // The owner first: if it changes while the lists are read, the next save
      // sees it. The other way round, it would take them for the new owner's.
      owner = readKey(ACCOUNT_OWNER_KEY);
      knownText = readKey(LISTS_STORAGE_KEY);
      knownEntries = parseEntries(knownText);
      return {
        lists: listsFromText(knownText, locale, catalogue),
        deleted: (knownEntries ?? []).filter(isDeletionMark)
      };
    },

    save(snapshot, locale) {
      if (typeof window === "undefined") {
        return { status: "saved", written: false, incoming: null };
      }
      if (checkOwner()) {
        return { status: "owner-changed" };
      }

      const text = readKey(LISTS_STORAGE_KEY);
      const foreign = text !== knownText;
      const stored = foreign ? parseEntries(text) : knownEntries;
      const incoming = foreign && stored?.length ? stored : null;

      const mine = [...toStoredLists(snapshot.lists, locale, catalogue), ...snapshot.deleted];
      const { entries, changedIds } = mergeStoredEntries(stored, mine, catalogue.has);
      if (stored && !changedIds.size) {
        knownText = text;
        knownEntries = stored;
        return { status: "saved", written: false, incoming };
      }

      // In the order the learner sees, which a reload must give back; a list
      // added by the other tab goes first, like any new list.
      const order = new Map(mine.map((entry, index) => [entry.id, index]));
      const position = (entry: StoredEntry) => order.get(entry.id) ?? -1;
      const next = entries
        .filter((entry) => !RETIRED_BUILTIN_IDS.has(entry.id))
        .sort((a, b) => position(a) - position(b));
      const nextText = JSON.stringify(next);
      const lists = incoming
        ? absorbEntries(snapshot, incoming, locale, catalogue).lists
        : snapshot.lists;
      const result = writeEntries(next, nextText, lists, locale);
      if (!result.ok) {
        return { status: "failed", message: result.message };
      }
      knownText = nextText;
      knownEntries = next;
      return { status: "saved", written: true, incoming };
    },

    readIncoming() {
      if (checkOwner()) {
        return { status: "owner-changed" };
      }
      const text = readKey(LISTS_STORAGE_KEY);
      return { status: "read", entries: text === knownText ? null : parseEntries(text) };
    },

    acceptOwner() {
      if (!ownerChanged) {
        owner = readKey(ACCOUNT_OWNER_KEY);
      }
    }
  };
};

export const getProgress = (items: VocabularyItem[]): ListProgress => ({
  total: items.length,
  mastered: items.filter((item) => item.status === "mastered").length,
  learning: items.filter((item) => item.status === "learning").length,
  fresh: items.filter((item) => item.status === "new").length
});

export interface CreateItemInput {
  word: string;
  translation: string;
  note?: string;
  example?: string;
  altAnswers?: string[];
  tags?: string[];
}

export const createList = (input: {
  title: string;
  language?: string;
  course?: string;
  items?: CreateItemInput[];
}): WordList => {
  const timestamp = now();
  const course = normalizeCourse(input.course);

  return {
    id: createId(),
    title: input.title.trim(),
    language: input.language?.trim(),
    ...(course ? { course } : {}),
    testHistory: [],
    items: (input.items ?? []).map((item) => ({
      id: createId(),
      word: item.word.trim(),
      translation: item.translation.trim(),
      ...normalizeContentFields(item),
      status: "new" as const,
      ...createInitialProgress(),
      box: 0,
      dueAt: timestamp,
      createdAt: timestamp,
      updatedAt: timestamp
    })),
    createdAt: timestamp,
    updatedAt: timestamp
  };
};

export const createTestHistoryEntry = (input: {
  attempts: QuizAttempt[];
  mode: QuizMode;
  unanswered?: number;
}): TestHistoryEntry => {
  const attempts = input.attempts.map(normalizeAttempt);
  const correctCount = attempts.filter((attempt) => attempt.isCorrect).length;
  const unanswered = normalizeUnanswered(input.unanswered);
  const total = attempts.length + unanswered;

  return {
    id: createId(),
    mode: input.mode,
    attempts,
    correctCount,
    total,
    score: total ? Math.round((correctCount / total) * 100) : 0,
    createdAt: now(),
    ...(unanswered ? { unanswered } : {})
  };
};

export const createItem = (input: CreateItemInput): VocabularyItem => {
  const timestamp = now();

  return {
    id: createId(),
    word: input.word.trim(),
    translation: input.translation.trim(),
    ...normalizeContentFields(input),
    status: "new",
    ...createInitialProgress(),
    box: 0,
    dueAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp
  };
};

export const applyAttemptsToItems = (
  items: VocabularyItem[],
  attempts: QuizAttempt[],
  timestamp = now()
): VocabularyItem[] => {
  if (!attempts.length) {
    return items;
  }

  const attemptsByItem = new Map<string, QuizAttempt[]>();
  attempts.forEach((attempt) => {
    attemptsByItem.set(attempt.itemId, [
      ...(attemptsByItem.get(attempt.itemId) ?? []),
      attempt
    ]);
  });

  return items.map((item) => {
    const itemAttempts = attemptsByItem.get(item.id);

    if (!itemAttempts?.length) {
      return item;
    }

    // The date of the change (what a merge compares), not of the review: the
    // two differ only when the clock was set back.
    const updatedAt = nextStamp(item.updatedAt, timestamp);

    return itemAttempts.reduce<VocabularyItem>((nextItem, attempt) => {
      const nextAttempts = nextItem.attempts + 1;
      const counters = attempt.isCorrect
        ? {
            attempts: nextAttempts,
            correctCount: nextItem.correctCount + 1,
            wrongCount: nextItem.wrongCount,
            correctStreak: nextItem.correctStreak + 1,
            wrongStreak: 0,
            lastTestedAt: timestamp,
            lastWrongAt: nextItem.lastWrongAt
          }
        : {
            attempts: nextAttempts,
            correctCount: nextItem.correctCount,
            wrongCount: nextItem.wrongCount + 1,
            correctStreak: 0,
            wrongStreak: nextItem.wrongStreak + 1,
            lastTestedAt: timestamp,
            lastWrongAt: timestamp
          };
      const schedule = advanceSchedule(
        nextItem,
        attempt.dontKnow ? "unknown" : attempt.isCorrect ? "correct" : "wrong",
        timestamp
      );
      const merged = {
        ...nextItem,
        ...counters,
        box: schedule.box,
        dueAt: schedule.dueAt,
        stability: schedule.stability,
        difficulty: schedule.difficulty,
        updatedAt
      };

      return {
        ...merged,
        status: deriveStatusFromBox(merged)
      };
    }, item);
  });
};

export const applyFlashcardAssessmentToItems = (
  items: VocabularyItem[],
  itemId: string,
  outcome: FlashcardAssessment,
  timestamp = now()
): VocabularyItem[] =>
  items.map((item) => {
    if (item.id !== itemId) {
      return item;
    }

    const correct = outcome === "mastered";
    const counters = correct
      ? {
          attempts: item.attempts + 1,
          correctCount: item.correctCount + 1,
          wrongCount: item.wrongCount,
          correctStreak: item.correctStreak + 1,
          wrongStreak: 0,
          lastTestedAt: timestamp,
          lastWrongAt: item.lastWrongAt
        }
      : {
          attempts: item.attempts + 1,
          correctCount: item.correctCount,
          wrongCount: item.wrongCount + 1,
          correctStreak: 0,
          wrongStreak: item.wrongStreak + 1,
          lastTestedAt: timestamp,
          lastWrongAt: timestamp
        };
    const schedule = advanceSchedule(
      item,
      correct ? "correct" : "wrong",
      timestamp
    );
    const merged = {
      ...item,
      ...counters,
      box: schedule.box,
      dueAt: schedule.dueAt,
      stability: schedule.stability,
      difficulty: schedule.difficulty,
      updatedAt: nextStamp(item.updatedAt, timestamp)
    };

    return {
      ...merged,
      status: deriveStatusFromBox(merged)
    };
  });

/**
 * Clears all learning state from a list's items, returning every card to the
 * state a freshly created one has: no counters, box 0, due now, no FSRS state,
 * status "new". Card *content* (word, translation, note, example, tags) is
 * untouched.
 *
 * Note the deletes: `stability`/`difficulty`/`lastTestedAt`/`lastWrongAt` are
 * optional fields, and leaving them at 0/undefined-but-present would make
 * normalizeItem treat the card as legacy-with-progress on the next load and
 * infer a box back onto it.
 */
export const resetItemsProgress = (
  items: VocabularyItem[]
): VocabularyItem[] => {
  const timestamp = now();

  return items.map((item) => {
    const reset = {
      ...item,
      ...createInitialProgress(),
      box: 0,
      // Back to the card's own creation instant, the way createItem leaves a
      // fresh card. A past dueAt reads as due immediately, which is what a
      // reset card should be, and it keeps builtin cards closer to their
      // baseline than a fresh `now` would.
      dueAt: item.createdAt,
      status: "new" as LearningStatus,
      updatedAt: nextStamp(item.updatedAt, timestamp)
    };

    delete reset.lastTestedAt;
    delete reset.lastWrongAt;
    delete reset.stability;
    delete reset.difficulty;

    return reset;
  });
};

/**
 * A list with its learning state wiped, test history included. `resetAt` tells
 * a merge which history the reset erased; the cards carry their own dates.
 */
export const resetListProgress = (list: WordList): WordList => ({
  ...touchList(list),
  items: resetItemsProgress(list.items),
  testHistory: [],
  ...resetField(
    nextStamp(latestDate(resetDateOf(list), ...list.testHistory.map((entry) => entry.createdAt)))
  )
});

/**
 * `list` with one more finished run. Dated after the runs already there and
 * after the last reset, or a clock set back would have the merge drop it.
 */
export const addHistoryEntry = (list: WordList, entry: TestHistoryEntry): WordList => ({
  ...touchList(list),
  testHistory: [
    {
      ...entry,
      createdAt: nextStamp(
        latestDate(resetDateOf(list), ...list.testHistory.map((known) => known.createdAt)),
        entry.createdAt
      )
    },
    ...list.testHistory
  ].slice(0, HISTORY_LIMIT)
});

/**
 * Puts a card back to a previously captured snapshot (flashcard undo): the old
 * state under a NEW date. With its old date, the undone answer would be the
 * more recent of the two, and any merge would bring it back.
 */
export const replaceItemInList = (
  items: VocabularyItem[],
  snapshot: VocabularyItem
): VocabularyItem[] =>
  items.map((item) =>
    item.id === snapshot.id
      ? { ...snapshot, updatedAt: nextStamp(latestDate(item.updatedAt, snapshot.updatedAt)) }
      : item
  );

/** Every change to a list goes through here: its date only ever moves on. */
export const touchList = (list: WordList): WordList => ({
  ...list,
  updatedAt: nextStamp(list.updatedAt)
});
