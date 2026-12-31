// One device's totals for one local day (DayDoc, lib/account/model.ts). Pure.
//
// ABSOLUTE totals: the document is rewritten as it is, so sending it twice
// never counts twice. The days live in one map per device, keyed by the local
// date at the moment of the event; midnight needs no timer, the next event
// simply opens another day.

import { emptyDay, MAX_MISSED_CARDS, MAX_SCORES, type DayDoc } from "./model.ts";

/** What firestore.rules accepts; keep both in step. */
export const MAX_DAY_COUNT = 20_000;
export const MAX_DAY_SECONDS = 86_400;
export const MAX_DAY_LISTS = 100;
/** Days kept on the device while they cannot be sent. */
export const MAX_KEPT_DAYS = 60;

/** The id every list created in the app is counted under: its own never leaves the device. */
export const LOCAL_LIST = "local";

export interface CountedAnswer {
  /** Null for a question that belongs to no list (the course exams). */
  listId: string | null;
  cardId: string | null;
  correct: boolean;
  /** Is the list a bundled one? Otherwise neither its id nor its cards are sent. */
  bundled: boolean;
}

export type DayEvent =
  | ({ type: "answer" } & CountedAnswer)
  /** Takes one such answer back (« Annuler » on a flashcard). */
  | ({ type: "undo" } & CountedAnswer)
  /** A finished exercise; `score` is its percent, null when it has none. */
  | { type: "session"; score: number | null }
  | { type: "time"; seconds: number }
  | { type: "coach" };

export interface StoredDay {
  doc: DayDoc;
  /** These totals are in the account. Any later event makes it false again. */
  sent: boolean;
}

export type StoredDays = Record<string, StoredDay>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD in the device's own time zone. */
export const localDay = (now: Date): string =>
  [
    String(now.getFullYear()).padStart(4, "0"),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");

const add = (value: number, by: number, max = MAX_DAY_COUNT) =>
  Math.min(max, Math.max(0, value + by));

/** `counts` with `key` moved by `by`; a key at zero disappears, a full map takes no new key. */
const bump = (
  counts: Record<string, number>,
  key: string,
  by: number,
  maxKeys: number
): Record<string, number> => {
  const known = counts[key] !== undefined;
  if (!known && (by < 0 || Object.keys(counts).length >= maxKeys)) {
    return counts;
  }
  const next = { ...counts };
  const value = add(known ? counts[key] : 0, by);
  if (value > 0) {
    next[key] = value;
  } else {
    delete next[key];
  }
  return next;
};

const listKey = (answer: CountedAnswer) =>
  answer.listId === null ? null : answer.bundled ? answer.listId : LOCAL_LIST;

const countAnswer = (day: DayDoc, answer: CountedAnswer, by: 1 | -1): DayDoc => {
  const list = listKey(answer);
  return {
    ...day,
    answers: add(day.answers, by),
    correct: answer.correct ? add(day.correct, by) : day.correct,
    wrong: answer.correct ? day.wrong : add(day.wrong, by),
    lists: list === null ? day.lists : bump(day.lists, list, by, MAX_DAY_LISTS),
    missed:
      answer.correct || !answer.bundled || answer.cardId === null
        ? day.missed
        : bump(day.missed, answer.cardId, by, MAX_MISSED_CARDS)
  };
};

/** Does `day` hold an answer like this one, that could be taken back? */
const holds = (day: DayDoc, answer: CountedAnswer): boolean => {
  const list = listKey(answer);
  return (
    (answer.correct ? day.correct : day.wrong) > 0 &&
    (list === null || (day.lists[list] ?? 0) > 0)
  );
};

const applyToDay = (day: DayDoc, event: DayEvent): DayDoc => {
  switch (event.type) {
    case "answer":
      return countAnswer(day, event, 1);
    case "undo":
      return countAnswer(day, event, -1);
    case "coach":
      return { ...day, coach: add(day.coach, 1) };
    case "time":
      return Number.isFinite(event.seconds) && event.seconds > 0
        ? { ...day, seconds: add(day.seconds, Math.round(event.seconds), MAX_DAY_SECONDS) }
        : day;
    case "session":
      return {
        ...day,
        sessions: add(day.sessions, 1),
        scores:
          event.score === null || !Number.isFinite(event.score)
            ? day.scores
            : [...day.scores, Math.min(100, Math.max(0, Math.round(event.score)))].slice(
                -MAX_SCORES
              )
      };
  }
};

/**
 * `days` after `event`, which happened at `now`. An undo is taken off the most
 * recent day that holds such an answer: the answer may be from before midnight.
 */
export const recordDayEvent = (
  days: StoredDays,
  event: DayEvent,
  now: Date
): StoredDays => {
  const today = localDay(now);
  let date: string | undefined = today;
  if (event.type === "undo") {
    date = Object.keys(days)
      .sort()
      .reverse()
      .find((candidate) => holds(days[candidate].doc, event));
  }
  if (!date) {
    return days;
  }
  const before = days[date]?.doc ?? emptyDay(date);
  const after = applyToDay(before, event);
  return after === before ? days : { ...days, [date]: { doc: after, sent: false } };
};

/** The days still to send, oldest first. */
export const unsentDays = (days: StoredDays): DayDoc[] =>
  Object.keys(days)
    .sort()
    .filter((date) => !days[date].sent)
    .map((date) => days[date].doc);

/**
 * `days` once `sent` has been confirmed. A day that moved on while it was
 * being sent stays to send; past days that are sent leave the device.
 */
export const confirmDay = (days: StoredDays, sent: DayDoc, now: Date): StoredDays => {
  const current = days[sent.date];
  if (!current || JSON.stringify(current.doc) !== JSON.stringify(sent)) {
    return days;
  }
  const next = { ...days, [sent.date]: { doc: current.doc, sent: true } };
  // Yesterday stays one more day, so that an undo just after midnight finds it.
  const yesterday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  for (const date of Object.keys(next)) {
    if (next[date].sent && date < yesterday) {
      delete next[date];
    }
  }
  return next;
};

const count = (value: unknown, max = MAX_DAY_COUNT): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(max, Math.floor(value))
    : 0;

const counts = (value: unknown, maxKeys: number): Record<string, number> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .map(([key, entry]) => [key, count(entry)] as const)
          .filter(([, entry]) => entry > 0)
          .slice(0, maxKeys)
      )
    : {};

/**
 * A DayDoc from anything (this device's storage, or Firestore: the rules
 * cannot check what a map or a list holds, so a reader must). Null without a
 * valid date.
 */
export const parseDay = (value: unknown): DayDoc | null => {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const raw = value as Partial<Record<keyof DayDoc, unknown>>;
  if (typeof raw.date !== "string" || !DATE.test(raw.date)) {
    return null;
  }
  return {
    date: raw.date,
    answers: count(raw.answers),
    correct: count(raw.correct),
    wrong: count(raw.wrong),
    seconds: count(raw.seconds, MAX_DAY_SECONDS),
    sessions: count(raw.sessions),
    coach: count(raw.coach),
    lists: counts(raw.lists, MAX_DAY_LISTS),
    missed: counts(raw.missed, MAX_MISSED_CARDS),
    scores: Array.isArray(raw.scores)
      ? raw.scores
          .filter((score) => typeof score === "number" && score >= 0 && score <= 100)
          .map(Math.round)
          .slice(-MAX_SCORES)
      : []
  };
};

/** The stored days, from the device's storage; anything unreadable is dropped. */
export const parseDays = (raw: string | null): StoredDays => {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return {};
    }
    const days: StoredDays = {};
    for (const [date, entry] of Object.entries(value)) {
      const doc = parseDay((entry as StoredDay | null)?.doc);
      if (doc && doc.date === date) {
        days[date] = { doc, sent: (entry as StoredDay).sent === true };
      }
    }
    return days;
  } catch {
    return {};
  }
};

/** At most MAX_KEPT_DAYS days, the most recent ones. */
export const trimDays = (days: StoredDays): StoredDays => {
  const dates = Object.keys(days).sort();
  return dates.length <= MAX_KEPT_DAYS
    ? days
    : Object.fromEntries(dates.slice(-MAX_KEPT_DAYS).map((date) => [date, days[date]]));
};
