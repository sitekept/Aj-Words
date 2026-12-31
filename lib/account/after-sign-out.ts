// What was done on a phone since its owner signed out. The progress stays
// visible after a sign-out, so the next answers may be hers or anybody's: they
// are compared with the copy made at the sign-out, and can be told apart from
// what she had. Pure: it works on the raw texts of the storage.

import {
  isDeletionMark,
  mergeStoredEntries,
  type StoredEntry
} from "../progress-merge.ts";
import { clampBox, LEITNER_INTERVALS } from "../srs.ts";

export const LISTS_KEY = "worddeck.v1.lists";
export const MOCK_RESULTS_KEY = "ajwords.v1.mockResults";
export const SESSIONS_KEY = "ajwords.v1.quizSessions";
export const DIRTY_KEY = "mila.account.dirty";
/** PLAN_STORAGE_KEY of lib/exam-plan.ts, which would bring every list along. */
export const PLAN_KEY = "mila.plan";
const EXAM_KEY = "ajwords.v1.exam";

/** Personal keys and their texts. */
export type Snapshot = Record<string, string>;

type Raw = Record<string, unknown>;

export const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Null when absent, undefined when unreadable. */
export const parse = (raw: string | null | undefined): unknown => {
  try {
    return raw === null || raw === undefined ? null : JSON.parse(raw);
  } catch {
    return undefined;
  }
};

const recordOf = (raw: string | undefined): Raw => {
  const value = parse(raw);
  return isRecord(value) ? value : {};
};

const entriesOf = (value: unknown): StoredEntry[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is StoredEntry => isRecord(entry) && typeof entry.id === "string")
    : [];

const listsOf = (snapshot: Snapshot) => entriesOf(parse(snapshot[LISTS_KEY]));
const byId = (entries: StoredEntry[]) => new Map(entries.map((entry) => [entry.id, entry]));
const count = (value: unknown) => (typeof value === "number" && value > 0 ? value : 0);
const time = (value: unknown) => {
  const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : 0;
};
/** Only a list made in the app stores its words. */
export const hasOwnWords = (entry: Raw) =>
  entriesOf(entry.items).some((item) => Boolean(item.word));

const sameEntries = (a: Raw, b: Raw) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Has anything been studied, planned or reset since `base`? Not a comparison of
 * texts: the app also rewrites a list to change its title or its language.
 */
export const isChanged = (base: Snapshot, live: Snapshot): boolean => {
  if ((base[PLAN_KEY] ?? "") !== (live[PLAN_KEY] ?? "")) {
    return true;
  }
  if (!sameEntries(recordOf(base[MOCK_RESULTS_KEY]), recordOf(live[MOCK_RESULTS_KEY]))) {
    return true;
  }
  if (parse(live[LISTS_KEY]) === undefined) {
    return live[LISTS_KEY] !== base[LISTS_KEY];
  }
  const known = byId(listsOf(base));
  return listsOf(live).some((entry) => {
    const before = known.get(entry.id);
    const cards = byId(entriesOf(before?.items));
    const history = byId(entriesOf(before?.testHistory));
    return (
      (!before && hasOwnWords(entry)) ||
      entriesOf(entry.testHistory).some(({ id }) => !history.has(id)) ||
      entriesOf(entry.items).some((item) => {
        const card = cards.get(item.id);
        return card
          ? card.updatedAt !== item.updatedAt || count(card.attempts) !== count(item.attempts)
          : count(item.attempts) > 0;
      })
    );
  });
};

/** The same question when the copy could not be made: by the dates only. */
export const hasLaterDates = (live: Snapshot, after: number): boolean => {
  if (parse(live[LISTS_KEY]) === undefined) {
    return true;
  }
  return (
    listsOf(live).some(
      (entry) =>
        entriesOf(entry.testHistory).some(({ createdAt }) => time(createdAt) > after) ||
        entriesOf(entry.items).some(({ updatedAt }) => time(updatedAt) > after)
    ) ||
    Object.values(recordOf(live[MOCK_RESULTS_KEY])).some(
      (result) => isRecord(result) && time(result.finishedAt) > after
    )
  );
};

/**
 * One card as it would be for someone who only gave the later answers. The
 * counters say how many there were; their order is not kept, so the level is
 * that of the last right answers in a row, which is never too generous. The
 * FSRS state is left out: the app infers it from the box.
 */
const laterCard = (before: Raw | undefined, card: StoredEntry, reset: boolean): StoredEntry | null => {
  const attempts = count(card.attempts);
  if (!before || reset || attempts < count(before.attempts)) {
    return attempts > 0 ? card : null;
  }
  const added = attempts - count(before.attempts);
  if (added === 0) {
    return null;
  }
  const correct = Math.min(added, Math.max(0, count(card.correctCount) - count(before.correctCount)));
  const wrong = added - correct;
  const correctStreak = Math.min(correct, count(card.correctStreak));
  const box = clampBox(correctStreak);
  const at = time(card.lastTestedAt) || time(card.updatedAt);
  return {
    id: card.id,
    attempts: added,
    correctCount: correct,
    wrongCount: wrong,
    correctStreak,
    wrongStreak: Math.min(wrong, count(card.wrongStreak)),
    box,
    dueAt: new Date(at + LEITNER_INTERVALS[box] * 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: card.updatedAt,
    ...(card.lastTestedAt ? { lastTestedAt: card.lastTestedAt } : {}),
    ...(wrong > 0 && card.lastWrongAt ? { lastWrongAt: card.lastWrongAt } : {})
  };
};

/**
 * What was done since `base`, without anything of what was there before:
 * answers, finished series, mock exams, a new list, a new plan, the exercises
 * begun since. A list the owner had made stays hers, answers included.
 */
export const changesBetween = (base: Snapshot, live: Snapshot): Snapshot => {
  const known = byId(listsOf(base));
  const dirty: Record<string, number> = {};
  const lists = listsOf(live).flatMap((entry) => {
    const before = known.get(entry.id);
    if (isDeletionMark(entry) || (before && hasOwnWords(entry))) {
      return [];
    }
    if (hasOwnWords(entry)) {
      return [entry];
    }
    const cards = byId(entriesOf(before?.items));
    const history = byId(entriesOf(before?.testHistory));
    const reset = time(entry.resetAt) > time(before?.resetAt);
    const items = entriesOf(entry.items).flatMap(
      (item) => laterCard(cards.get(item.id), item, reset) ?? []
    );
    const testHistory = entriesOf(entry.testHistory).filter(({ id }) => !history.has(id));
    if (!items.length && !testHistory.length) {
      return [];
    }
    if (items.length) {
      dirty[entry.id] = Math.max(...items.map(({ updatedAt }) => time(updatedAt)));
    }
    const rest = { ...entry };
    delete rest.resetAt;
    return [{ ...rest, items, testHistory }];
  });

  const added = (key: string, keep: (name: string, value: unknown, before: Raw) => boolean) => {
    const before = recordOf(base[key]);
    return Object.fromEntries(
      Object.entries(recordOf(live[key])).filter(([name, value]) => keep(name, value, before))
    );
  };
  const results = added(
    MOCK_RESULTS_KEY,
    (name, value, before) => JSON.stringify(value) !== JSON.stringify(before[name])
  );
  // One begun before and carried on holds the owner's answers: left out.
  const sessions = added(SESSIONS_KEY, (name, _value, before) => before[name] === undefined);

  const changes: Snapshot = {};
  const put = (key: string, value: object) => {
    if (Object.keys(value).length) {
      changes[key] = JSON.stringify(value);
    }
  };
  put(LISTS_KEY, lists);
  put(DIRTY_KEY, dirty);
  put(MOCK_RESULTS_KEY, results);
  put(SESSIONS_KEY, sessions);
  for (const key of [PLAN_KEY, EXAM_KEY]) {
    if (live[key] && live[key] !== base[key]) {
      changes[key] = live[key];
    }
  }
  return changes;
};

/** Both joined; where only one can stay, `newer`'s. */
export const mergeSnapshots = (older: Snapshot, newer: Snapshot): Snapshot => {
  const merged: Snapshot = { ...older, ...newer };
  const both = (key: string) =>
    older[key] !== undefined && newer[key] !== undefined && older[key] !== newer[key];

  if (both(LISTS_KEY)) {
    const [a, b] = [listsOf(older), listsOf(newer)];
    const own = new Set([...a, ...b].filter((entry) => hasOwnWords(entry) || isDeletionMark(entry)).map(({ id }) => id));
    merged[LISTS_KEY] = JSON.stringify(mergeStoredEntries(a, b, (id) => !own.has(id)).entries);
  }
  for (const key of [MOCK_RESULTS_KEY, SESSIONS_KEY, DIRTY_KEY]) {
    if (both(key)) {
      merged[key] = JSON.stringify({ ...recordOf(older[key]), ...recordOf(newer[key]) });
    }
  }
  return merged;
};
