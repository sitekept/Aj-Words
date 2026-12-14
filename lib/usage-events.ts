// Anonymous usage events: when Mila is opened, which exercise (format,
// language, family, list) is started and ended. Pure and framework-free, like
// lib/exam-choice.ts: no "@/..." runtime imports (testable under `node --test`).
// Never throws — a storage failure only means events live in memory or are lost.
//
// The storage keys deliberately do NOT start with `ajwords.v1.` or
// `worddeck.v1.`: lib/locale.ts would take a brand-new visitor for a French
// tester and skip the language screen.

import { isLibraryChoice, type LibraryChoice } from "./exam-choice.ts";
import { isLocale, type Locale } from "./locale.ts";
import { isQuizMode, type QuizMode } from "./quiz-modes.ts";

export const USAGE_DEVICE_KEY = "mila.usage.device";
export const USAGE_QUEUE_KEY = "mila.usage.queue";
export const USAGE_QUEUE_CAP = 200;
export const USAGE_REOPEN_MS = 30 * 60 * 1000;
/** The most events one POST carries; the next flush drains the rest. */
export const USAGE_BATCH_SIZE = 100;

// The table's own check (supabase/usage-events.sql): 8 to 64 characters.
const MIN_DEVICE_LENGTH = 8;
const MAX_DEVICE_LENGTH = 64;
const MAX_LIST_ID_LENGTH = 80;

export type UsageFormat = QuizMode | "flashcards" | "mock";
export type UsageEnded = "finished" | "left";

export interface UsageExercise {
  format: UsageFormat;
  family: LibraryChoice;
  /** Already reduced by `usageListId`. */
  listId: string;
}

/** The row, snake_case as the table. */
export interface UsageEvent {
  device: string;
  kind: "open" | "exercise_start" | "exercise_end";
  format: UsageFormat | null;
  locale: Locale;
  family: LibraryChoice | null;
  list_id: string | null;
  ended: UsageEnded | null;
  build: string;
  at: string;
}

export type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

const KINDS = ["open", "exercise_start", "exercise_end"];

const isUsageFormat = (value: unknown): value is UsageFormat =>
  value === "flashcards" || value === "mock" || isQuizMode(value);

/**
 * A bundled list keeps its id, anything else is "local". A mock exam never
 * comes through here: its caller passes its own `mock:<exam>:<run>`.
 */
export const usageListId = (listId: string, isBundled: boolean): string =>
  isBundled ? listId : "local";

const isDeviceId = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length >= MIN_DEVICE_LENGTH &&
  value.length <= MAX_DEVICE_LENGTH;

/** Stored id, else a fresh one written back; storage failure ⇒ the fresh one, unsaved. */
export const readDeviceId = (
  store: KeyValueStore | null,
  newId: () => string,
): string => {
  try {
    const stored = store?.getItem(USAGE_DEVICE_KEY);
    if (isDeviceId(stored)) {
      return stored;
    }
  } catch {
    // Fall through to a fresh id.
  }

  const fresh = newId();
  try {
    store?.setItem(USAGE_DEVICE_KEY, fresh);
  } catch {
    // Non-critical: the id then lives for this visit only.
  }
  return fresh;
};

export const isUsageEvent = (value: unknown): value is UsageEvent => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;

  return (
    isDeviceId(v.device) &&
    typeof v.kind === "string" &&
    KINDS.includes(v.kind) &&
    (v.format === null || isUsageFormat(v.format)) &&
    isLocale(v.locale) &&
    (v.family === null || isLibraryChoice(v.family)) &&
    (v.list_id === null ||
      (typeof v.list_id === "string" && v.list_id.length <= MAX_LIST_ID_LENGTH)) &&
    (v.ended === null || v.ended === "finished" || v.ended === "left") &&
    typeof v.build === "string" &&
    typeof v.at === "string" &&
    !Number.isNaN(Date.parse(v.at))
  );
};

/** A new object holding exactly the table's nine columns, any other key dropped. */
export const toRow = (event: UsageEvent): UsageEvent => ({
  device: event.device,
  kind: event.kind,
  format: event.format,
  locale: event.locale,
  family: event.family,
  list_id: event.list_id,
  ended: event.ended,
  build: event.build,
  at: event.at,
});

/**
 * Never throws; anything that is not an array of valid events reads as empty.
 * Each event comes back as a row (`toRow`).
 */
export const readQueue = (store: KeyValueStore | null): UsageEvent[] => {
  try {
    const raw = store?.getItem(USAGE_QUEUE_KEY);
    if (typeof raw !== "string") {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isUsageEvent).map(toRow) : [];
  } catch {
    return [];
  }
};

/** A new array of at most `USAGE_QUEUE_CAP` events, the oldest dropped first. */
export const appendToQueue = (
  queue: UsageEvent[],
  event: UsageEvent,
): UsageEvent[] => [...queue, event].slice(-USAGE_QUEUE_CAP);

/** True once stored; false with no store or when `setItem` threw. */
export const writeQueue = (
  store: KeyValueStore | null,
  queue: UsageEvent[],
): boolean => {
  if (!store) {
    return false;
  }
  try {
    store.setItem(USAGE_QUEUE_KEY, JSON.stringify(queue));
    return true;
  } catch {
    // The caller then keeps the queue in memory for the rest of the visit.
    return false;
  }
};

/** The next POST: the oldest `USAGE_BATCH_SIZE` events, as rows. */
export const takeBatch = (queue: UsageEvent[]): UsageEvent[] =>
  queue.slice(0, USAGE_BATCH_SIZE).map(toRow);

/** `queue` without the events of `sent`, each removed once, compared as rows. */
export const withoutSent = (
  queue: UsageEvent[],
  sent: UsageEvent[],
): UsageEvent[] => {
  const key = (event: UsageEvent) => JSON.stringify(toRow(event));
  const pending = new Map<string, number>();
  for (const event of sent) {
    pending.set(key(event), (pending.get(key(event)) ?? 0) + 1);
  }
  return queue.filter((event) => {
    const count = pending.get(key(event)) ?? 0;
    if (count > 0) {
      pending.set(key(event), count - 1);
      return false;
    }
    return true;
  });
};

/**
 * What a POST's answer means for its batch: `sent` (2xx), `dropped` (a 4xx
 * other than 408 timeout and 429 rate limit will never be accepted — one bad
 * row must not block the queue forever), else `kept` for a later flush.
 */
export const flushResult = (status: number): "sent" | "dropped" | "kept" => {
  if (status >= 200 && status < 300) {
    return "sent";
  }
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return "dropped";
  }
  return "kept";
};

/** Flush again right away only when the batch really left the queue and more waits. */
export const shouldFlushAgain = (before: number, after: number): boolean =>
  after > 0 && after < before;

/** True when the page was hidden for at least `USAGE_REOPEN_MS`. */
export const shouldReopen = (hiddenAt: number | null, now: number): boolean =>
  hiddenAt !== null && now - hiddenAt >= USAGE_REOPEN_MS;

type RunEvent = Pick<
  UsageEvent,
  "kind" | "format" | "family" | "list_id" | "ended"
>;

/**
 * One run at a time: `start()` returns the events to emit, `end()` returns []
 * when no run is open, so a run never ends twice nor ends without being open.
 */
export const createRunTracker = () => {
  let open: UsageExercise | null = null;

  const endEvent = (exercise: UsageExercise, ended: UsageEnded): RunEvent => ({
    kind: "exercise_end",
    format: exercise.format,
    family: exercise.family,
    list_id: exercise.listId,
    ended,
  });

  return {
    start(exercise: UsageExercise, resumed: boolean): RunEvent[] {
      const events: RunEvent[] = open ? [endEvent(open, "left")] : [];
      open = exercise;
      if (!resumed) {
        events.push({
          kind: "exercise_start",
          format: exercise.format,
          family: exercise.family,
          list_id: exercise.listId,
          ended: null,
        });
      }
      return events;
    },
    end(ended: UsageEnded): RunEvent[] {
      if (!open) {
        return [];
      }
      const events = [endEvent(open, ended)];
      open = null;
      return events;
    },
  };
};
