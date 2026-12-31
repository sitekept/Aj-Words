// Merging two states of the learner's lists, card by card. Pure: no storage,
// no React, no "@/..." runtime import.
//
// Two tabs, or two devices, each hold a full copy of the progress. Rewriting
// one over the other loses whatever the other had learnt since. Here both are
// joined instead, and the join is built so that nobody can fight over it:
//
//   - merge(a, b) and merge(b, a) give the same data;
//   - merging again, in any order, changes nothing.
//
// Every tie is therefore settled by the CONTENT, never by « mine wins »: two
// tabs that preferred their own version would rewrite each other for ever.
//
// The rules (docs/superpowers/specs/2026-12-31-mila-ia-design.md, §3):
//   - bundled list: each card is one state, the most recent `updatedAt` wins
//     whole; the test history is the union by entry id, without what precedes
//     the last reset, HISTORY_LIMIT entries at most;
//   - list created in the app: the most recently changed one wins whole, and a
//     deleted one leaves a mark, so that the other side cannot bring it back.
//
// It works on what `worddeck.v1.lists` holds — raw JSON, possibly written by an
// older build — so nothing is assumed about a field before it is read.

import type { VocabularyItem, WordList } from "@/types/vocabulary";

/** Test history entries kept per list. */
export const HISTORY_LIMIT = 30;

/** The largest instant a Date can hold. */
const MAX_TIME = 8.64e15;

type Raw = Record<string, unknown>;

/** The progress of one card, without its text. */
export type ProgressCard = Pick<
  VocabularyItem,
  | "id"
  | "attempts"
  | "correctCount"
  | "wrongCount"
  | "correctStreak"
  | "wrongStreak"
  | "box"
  | "updatedAt"
  | "dueAt"
  | "lastTestedAt"
  | "lastWrongAt"
  | "stability"
  | "difficulty"
>;

/** The progress of one bundled list: only its cards that have some. */
export interface ListProgressCards {
  listId: string;
  cards: ProgressCard[];
}

/** One entry of the stored array: a list, an overlay, or a deletion mark. */
export type StoredEntry = Raw & { id: string };

/**
 * What a deleted list leaves behind. Its single blank card is what makes a
 * build from before the marks drop it on load (`isRetiredBuiltinList`: a list
 * with no text at all) instead of showing an empty, untitled list.
 */
export type DeletionMark = {
  id: string;
  deletedAt: string;
  items: [{ id: "deleted" }];
};

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A date as a number; whatever is not a date is older than every date. */
const timeOf = (value: unknown): number => {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
};

/**
 * The date of a change made at `at` to something last changed at `previous`:
 * always strictly later than `previous`, so that a clock set back can never
 * make the older version look like the newer one.
 */
export const nextStamp = (
  previous: string | undefined,
  at: string = new Date().toISOString()
): string => {
  const before = timeOf(previous);
  return before === Number.NEGATIVE_INFINITY || before < timeOf(at) || before >= MAX_TIME
    ? at
    : new Date(before + 1).toISOString();
};

/** The later of dates that may be missing; undefined when none is a date. */
export const latestDate = (...dates: unknown[]): string | undefined =>
  dates.reduce<string | undefined>((latest, date) => {
    const difference = timeOf(date) - timeOf(latest);
    if (difference > 0) {
      return date as string;
    }
    // The same instant written two ways: any fixed choice will do.
    return difference === 0 && (date as string) > (latest as string)
      ? (date as string)
      : latest;
  }, undefined);

export const createDeletionMark = (id: string, deletedAt: string): DeletionMark => ({
  id,
  deletedAt,
  items: [{ id: "deleted" }]
});

export const isDeletionMark = (entry: unknown): entry is DeletionMark =>
  isRecord(entry) && typeof entry.id === "string" && typeof entry.deletedAt === "string";

// --- Comparing contents ---------------------------------------------------

/** Same JSON content? A key set to undefined is an absent key, as in JSON. */
const sameContent = (a: unknown, b: unknown): boolean => {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => sameContent(value, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) {
    return false;
  }
  return (
    Object.keys(a).every((key) => sameContent(a[key], b[key])) &&
    Object.keys(b).every((key) => b[key] === undefined || a[key] !== undefined)
  );
};

/** JSON with sorted keys: one text per content, whatever built the object. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    isRecord(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner
  ) ?? "";

/** Settles a tie by content alone; 0 only when the contents are the same. */
const compareContent = (a: unknown, b: unknown): number => {
  if (sameContent(a, b)) {
    return 0;
  }
  const [left, right] = [canonical(a), canonical(b)];
  return left === right ? 0 : left > right ? 1 : -1;
};

const compareNumbers = (a: number, b: number): number => (a === b ? 0 : a > b ? 1 : -1);

const numberOf = (value: unknown): number =>
  typeof value === "number" && !Number.isNaN(value) ? value : 0;

const CARD_NUMBERS = [
  // The number of answers first: at the same date, the state that saw more.
  "attempts",
  "correctCount",
  "wrongCount",
  "correctStreak",
  "wrongStreak",
  "box",
  "stability",
  "difficulty"
] as const;
const CARD_DATES = ["dueAt", "lastTestedAt", "lastWrongAt"] as const;

/**
 * Which state of one card is the more recent (positive: `a`). `status` is not
 * looked at: it is derived from the box, and the sync does not carry it.
 */
const compareCards = (a: Raw, b: Raw): number => {
  let order = compareNumbers(timeOf(a.updatedAt), timeOf(b.updatedAt));
  for (const field of CARD_NUMBERS) {
    order ||= compareNumbers(numberOf(a[field]), numberOf(b[field]));
  }
  for (const field of CARD_DATES) {
    order ||= compareNumbers(timeOf(a[field]), timeOf(b[field]));
  }
  return order;
};

// --- Joining --------------------------------------------------------------

/** The result of joining `b` into `a`, and whether `b` brought anything. */
interface Joined<T> {
  value: T;
  changed: boolean;
}

const pickCard = <T extends object>(a: T, b: T): Joined<T> => {
  const order = compareCards(a as Raw, b as Raw);
  // Same progress, written differently (a missing `status`, a date in another
  // notation): still one fixed choice for both sides, but nothing new.
  return order
    ? { value: order > 0 ? a : b, changed: order < 0 }
    : { value: compareContent(a, b) >= 0 ? a : b, changed: false };
};

const withId = (value: unknown): StoredEntry[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is StoredEntry => isRecord(entry) && typeof entry.id === "string")
    : [];

const byText = (a: string, b: string): number => (a === b ? 0 : a < b ? -1 : 1);

const joinById = <T extends { id: string }>(
  a: readonly T[],
  b: readonly T[],
  pick: (a: T, b: T) => Joined<T>
): Joined<T[]> => {
  const joined = new Map<string, T>();
  for (const entry of a) {
    const known = joined.get(entry.id);
    joined.set(entry.id, known ? pick(known, entry).value : entry);
  }
  let changed = false;
  for (const entry of b) {
    const known = joined.get(entry.id);
    const next = known ? pick(known, entry) : { value: entry, changed: true };
    joined.set(entry.id, next.value);
    changed ||= next.changed;
  }
  return {
    value: [...joined.values()].sort((left, right) => byText(left.id, right.id)),
    changed
  };
};

/** The cards of one list known to two sides, each in its most recent state. */
export const mergeCards = <T extends ProgressCard>(a: readonly T[], b: readonly T[]): T[] =>
  joinById(a, b, pickCard).value;

const pickHistoryEntry = (a: StoredEntry, b: StoredEntry): Joined<StoredEntry> => {
  const order =
    compareNumbers(timeOf(a.createdAt), timeOf(b.createdAt)) || compareContent(a, b);
  // The very same entry: keep `b`, usually the one in memory, so that the next
  // comparison is a comparison of references.
  return { value: order > 0 ? a : b, changed: order < 0 };
};

const joinHistory = (a: Raw, b: Raw, resetAt: string | undefined): Joined<StoredEntry[]> => {
  const keep = (entries: StoredEntry[]) =>
    entries
      .filter((entry) => timeOf(entry.createdAt) >= timeOf(resetAt))
      .sort(
        (left, right) =>
          compareNumbers(timeOf(right.createdAt), timeOf(left.createdAt)) ||
          byText(left.id, right.id)
      )
      .slice(0, HISTORY_LIMIT);

  const before = keep(joinById(withId(a.testHistory), [], pickHistoryEntry).value);
  const value = keep(joinById(before, withId(b.testHistory), pickHistoryEntry).value);
  return {
    value,
    changed:
      value.length !== before.length ||
      value.some((entry, index) => pickHistoryEntry(before[index], entry).changed ||
        entry.id !== before[index].id)
  };
};

const descriptionOf = ({ title, language, createdAt }: Raw) => ({ title, language, createdAt });

/** Two overlays of the same bundled list. */
const joinOverlays = (a: StoredEntry, b: StoredEntry): Joined<StoredEntry> => {
  const items = joinById(withId(a.items), withId(b.items), pickCard);
  const resetAt = latestDate(a.resetAt, b.resetAt);
  const testHistory = joinHistory(a, b, resetAt);
  const updatedAt = latestDate(a.updatedAt, b.updatedAt);
  // Title and language are those of the language the overlay was saved in, and
  // are read again from the bundle on load: one is kept, and a difference in
  // them is not a change, or a French and a Hebrew tab would take turns.
  const description =
    (compareNumbers(timeOf(a.updatedAt), timeOf(b.updatedAt)) ||
      compareContent(descriptionOf(a), descriptionOf(b))) >= 0
      ? descriptionOf(a)
      : descriptionOf(b);

  return {
    value: {
      id: a.id,
      ...description,
      items: items.value,
      testHistory: testHistory.value,
      updatedAt,
      ...(resetAt ? { resetAt } : {})
    },
    changed:
      items.changed ||
      testHistory.changed ||
      timeOf(b.updatedAt) > timeOf(a.updatedAt) ||
      timeOf(b.resetAt) > timeOf(a.resetAt)
  };
};

const changeTime = (entry: StoredEntry): number =>
  timeOf(isDeletionMark(entry) ? entry.deletedAt : entry.updatedAt);

/** Two states of a list created in the app; either may be its deletion. */
const pickLocalEntry = (a: StoredEntry, b: StoredEntry): Joined<StoredEntry> => {
  const order =
    compareNumbers(changeTime(a), changeTime(b)) ||
    compareNumbers(Number(isDeletionMark(a)), Number(isDeletionMark(b))) ||
    compareContent(a, b);
  return { value: order >= 0 ? a : b, changed: order < 0 };
};

export interface MergeResult {
  /**
   * Bundled lists by id, then local lists, newest first, then deletion marks:
   * an order that depends on the content only.
   */
  entries: StoredEntry[];
  /** The ids `b` brought something to. Empty: `a` already held it all. */
  changedIds: Set<string>;
}

/**
 * Joins two contents of `worddeck.v1.lists` (anything unreadable is skipped).
 * `isBundled`: is this the id of a list that ships with the app?
 */
export const mergeStoredEntries = (
  a: unknown,
  b: unknown,
  isBundled: (listId: string) => boolean
): MergeResult => {
  const changedIds = new Set<string>();
  // A bundled list cannot be deleted, so a mark on one means nothing.
  const read = (value: unknown) =>
    withId(value).filter((entry) => !(isBundled(entry.id) && isDeletionMark(entry)));
  const pick = (left: StoredEntry, right: StoredEntry): Joined<StoredEntry> => {
    const joined = isBundled(left.id) ? joinOverlays(left, right) : pickLocalEntry(left, right);
    if (joined.changed) {
      changedIds.add(left.id);
    }
    return joined;
  };
  // Joined with itself, an overlay comes out in its final form (history
  // sorted, limited, without what a reset erased), even when the other side
  // does not know the list.
  const settle = (entries: StoredEntry[]) =>
    joinById(entries, [], pick).value.map((entry) =>
      isBundled(entry.id) ? joinOverlays(entry, entry).value : entry
    );

  const left = settle(read(a));
  const right = settle(read(b));
  changedIds.clear();
  const known = new Set(left.map((entry) => entry.id));
  const { value } = joinById(left, right, pick);
  for (const entry of right) {
    if (!known.has(entry.id)) {
      changedIds.add(entry.id);
    }
  }

  const rank = (entry: StoredEntry) =>
    isBundled(entry.id) ? 0 : isDeletionMark(entry) ? 2 : 1;
  return {
    entries: value.sort(
      (one, other) =>
        rank(one) - rank(other) ||
        (rank(one) === 1
          ? compareNumbers(timeOf(other.createdAt), timeOf(one.createdAt))
          : 0) ||
        byText(one.id, other.id)
    ),
    changedIds
  };
};

// --- The last reset of a list ---------------------------------------------

// Kept beside the list's own fields and not in types/vocabulary.ts: only the
// merge reads it, to know which test history a reset erased.
type WithReset = { resetAt?: string };

/** When the list's progress was last wiped, if ever. */
export const resetDateOf = (list: Partial<WordList>): string | undefined => {
  const { resetAt } = list as WithReset;
  return timeOf(resetAt) === Number.NEGATIVE_INFINITY ? undefined : resetAt;
};

/** `{ resetAt }`, or nothing: a list never reset keeps the shape it had. */
export const resetField = (resetAt: string | undefined): WithReset =>
  resetAt ? { resetAt } : {};
