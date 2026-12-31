// The exam plan: from a subject, a date and a number of minutes a day, how
// many new cards each day until the exam, from which lists, and when to sit a
// practice exam. Pure module; storage is injected.
//
// Nothing of the plan's progress is stored: it is worked out again every day
// from the real state of the cards, so a missed day spreads over the days left
// on its own, with no debt to show.
//
// A day is a local calendar day, "YYYY-MM-DD". Days are counted on the
// calendar (`dayNumber`), never by dividing milliseconds between two instants:
// a day of clock change lasts 23 or 25 hours.

import type { WordList } from "@/types/vocabulary";
import { findSubject, isSubjectId, mocksOf, subjectCards, type SubjectId } from "./study-subject.ts";

// ---------------------------------------------------------------- local days

export type LocalDay = string;

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (value: number, length = 2) => String(value).padStart(length, "0");

/** The day `now` falls on, on this device's clock and time zone. */
export const localDay = (now: Date | number): LocalDay => {
  const date = new Date(now);
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** A day's rank on the calendar (UTC has no clock change); NaN when invalid. */
const dayNumber = (day: LocalDay): number =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) / DAY_MS : NaN;

const dayFromNumber = (value: number): LocalDay =>
  new Date(value * DAY_MS).toISOString().slice(0, 10);

/** A real day: « 2027-02-30 » is not one. */
export const isLocalDay = (value: unknown): value is LocalDay => {
  if (typeof value !== "string") {
    return false;
  }
  const number = dayNumber(value);
  return Number.isFinite(number) && dayFromNumber(number) === value;
};

export const addDays = (day: LocalDay, count: number): LocalDay =>
  dayFromNumber(dayNumber(day) + count);

/** Days from `from` to `to`; negative when `to` is before. */
export const daysBetween = (from: LocalDay, to: LocalDay): number =>
  dayNumber(to) - dayNumber(from);

/** The instant `day` starts on this device, in epoch milliseconds. */
export const startOfDay = (day: LocalDay): number => {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).getTime();
};

// ------------------------------------------------------------------ settings

export const PLAN_MINUTES = [5, 10, 20] as const;
export type PlanMinutes = (typeof PLAN_MINUTES)[number];
export const DEFAULT_PLAN_MINUTES: PlanMinutes = 10;

export interface PlanSettings {
  subject: SubjectId;
  /** The day of the exam; null for « continuer sans date ». */
  date: LocalDay | null;
  minutes: PlanMinutes;
  /** Lists the student unticked. */
  excluded: string[];
  /**
   * The day this date was chosen. It fixes the length of the last days without
   * new cards (`reserveDays`): measured again each morning, a reserve of three
   * days would shrink to one as the exam comes near.
   */
  since?: LocalDay;
}

const isPlanMinutes = (value: unknown): value is PlanMinutes =>
  PLAN_MINUTES.some((minutes) => minutes === value);

// Together they keep the JSON under MAX_PLAN_LENGTH (lib/account/model.ts).
const MAX_EXCLUDED = 50;
const MAX_LIST_ID_LENGTH = 64;
/** Further than this, a date is a typing mistake. */
export const MAX_PLAN_DAYS = 366;

const cleanExcluded = (value: unknown): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (id): id is string =>
              typeof id === "string" && id.length > 0 && id.length <= MAX_LIST_ID_LENGTH
          )
        )
      ].slice(0, MAX_EXCLUDED)
    : [];

/** What is wrong with a filled form; the component picks the sentence. */
export type PlanError = "subject" | "date" | "date-past" | "date-far" | "minutes" | "lists";

export type PlanValidation =
  | { ok: true; settings: PlanSettings }
  | { ok: false; errors: PlanError[] };

/** The settings to store for a filled form, or everything to correct in it. */
export const validatePlan = (
  input: { subject: unknown; date: unknown; minutes: unknown; excluded?: unknown },
  context: {
    today: LocalDay;
    visibleLists: readonly WordList[];
    /** The plan being edited: the same date keeps its `since`. */
    previous?: PlanSettings | null;
  }
): PlanValidation => {
  const { today, visibleLists, previous } = context;
  const { subject, date, minutes } = input;
  const excluded = cleanExcluded(input.excluded);
  const errors: PlanError[] = [];

  const found = isSubjectId(subject) ? findSubject(visibleLists, subject) : null;
  if (!found) {
    errors.push("subject");
  } else if (!subjectCards(found.lists, excluded).length) {
    errors.push("lists");
  }
  if (date !== null) {
    if (!isLocalDay(date)) {
      errors.push("date");
    } else if (daysBetween(today, date) < 0) {
      errors.push("date-past");
    } else if (daysBetween(today, date) > MAX_PLAN_DAYS) {
      errors.push("date-far");
    }
  }
  if (!isPlanMinutes(minutes)) {
    errors.push("minutes");
  }

  if (errors.length || !found || !isPlanMinutes(minutes)) {
    return { ok: false, errors };
  }
  const day = isLocalDay(date) ? date : null;
  const sameExam = previous?.subject === found.id && previous.date === day;
  return {
    ok: true,
    settings: {
      subject: found.id,
      date: day,
      minutes,
      excluded,
      ...(day ? { since: (sameExam && previous?.since) || today } : {})
    }
  };
};

// ------------------------------------------------------------------- storage

/** Outside the `ajwords.v1.` prefix, which lib/locale.ts reads as « French ». */
export const PLAN_STORAGE_KEY = "mila.plan";

export type PlanStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const serializePlan = (settings: PlanSettings): string => JSON.stringify(settings);

/**
 * Reads stored settings, whatever they hold. Without a subject there is no
 * plan; any other bad field falls back (no date, 10 minutes, every list).
 */
export const parsePlan = (raw: string | null | undefined): PlanSettings | null => {
  try {
    const value: unknown = JSON.parse(raw || "null");
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const { subject, date, minutes, excluded, since } = value as Record<string, unknown>;
    if (!isSubjectId(subject)) {
      return null;
    }
    const day = isLocalDay(date) ? date : null;
    return {
      subject,
      date: day,
      minutes: isPlanMinutes(minutes) ? minutes : DEFAULT_PLAN_MINUTES,
      excluded: cleanExcluded(excluded),
      ...(day && isLocalDay(since) && since <= day ? { since } : {})
    };
  } catch {
    return null;
  }
};

export const readPlan = (storage: PlanStorage): PlanSettings | null => {
  try {
    return parsePlan(storage.getItem(PLAN_STORAGE_KEY));
  } catch {
    return null;
  }
};

/** Stores the plan (null removes it). False when the storage refused. */
export const writePlan = (storage: PlanStorage, settings: PlanSettings | null): boolean => {
  try {
    if (settings) {
      storage.setItem(PLAN_STORAGE_KEY, serializePlan(settings));
    } else {
      storage.removeItem(PLAN_STORAGE_KEY);
    }
    return true;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------- plan

export const MIN_NEW_PER_DAY = 3;
/** Cards of the session the day before the exam. */
export const EVE_CARDS = 20;
/** The countdown is shown under this many days. */
export const COUNTDOWN_DAYS = 30;
/** Days before the exam with a practice exam. */
export const MOCK_DAYS: readonly number[] = [10, 3];

/** The last days, without new cards, for an exam `horizon` days away. */
export const reserveDays = (horizon: number): number =>
  horizon <= 6 ? 1 : horizon <= 20 ? 2 : 3;

export interface PlanDay {
  date: LocalDay;
  daysLeft: number;
  /** New cards to see that day; for today, those still to see. */
  newCards: number;
  /** The lists they come from, in the order of the app. */
  listIds: string[];
  /** The practice exam to sit that day. `done`: one was finished today. */
  mock: { id: string; done: boolean } | null;
}

/**
 * - `undated`: no exam date, the student just goes on.
 * - `running`: the exam is in two days or more. `eve`: tomorrow. `today`.
 * - `past`: the date is over; ask for another exam or go on without a date.
 */
export type PlanPhase = "undated" | "running" | "eve" | "today" | "past";

export interface StudyPlan {
  phase: PlanPhase;
  daysLeft: number | null;
  /** Days left when they are worth showing (under COUNTDOWN_DAYS), else null. */
  countdown: number | null;
  /** The ticked cards, and those never seen. */
  total: number;
  unseen: number;
  /** How many of the unseen ones the days left can hold. */
  planned: number;
  /** They cannot hold them all: « On se concentre sur l'essentiel ». */
  reduced: boolean;
  /** New cards a day; 0 in the last days. */
  perDay: number;
  /** From today to the eve of the exam. Empty without a date, or on the day. */
  days: PlanDay[];
}

/**
 * The plan as it stands `today`. Null when there is nothing to plan: the
 * subject has no visible list (YAEL in Hebrew) or every list is unticked.
 */
export const buildPlan = (input: {
  settings: PlanSettings;
  visibleLists: readonly WordList[];
  today: LocalDay;
  /**
   * New cards already met today: they count in today's share, so that it does
   * not start again after each series.
   */
  newToday?: number;
  /** `readMockResults()`. */
  mockResults?: Readonly<Record<string, { finishedAt: string }>>;
}): StudyPlan | null => {
  const { settings, visibleLists, today, newToday = 0, mockResults = {} } = input;
  const subject = findSubject(visibleLists, settings.subject);
  const cards = subject ? subjectCards(subject.lists, settings.excluded) : [];
  if (!subject || !cards.length) {
    return null;
  }

  const unseenCards = cards.filter(({ item }) => item.attempts === 0);
  const unseen = unseenCards.length;
  const nothingSeen = unseen === cards.length;
  const daysLeft = settings.date === null ? null : daysBetween(today, settings.date);
  const plan: StudyPlan = {
    phase: "undated",
    daysLeft,
    countdown: daysLeft !== null && daysLeft >= 0 && daysLeft < COUNTDOWN_DAYS ? daysLeft : null,
    total: cards.length,
    unseen,
    planned: 0,
    reduced: false,
    perDay: 0,
    days: []
  };
  if (daysLeft === null) {
    return plan;
  }
  if (daysLeft <= 0) {
    return { ...plan, phase: daysLeft ? "past" : "today" };
  }

  // The unseen cards are met in the order of the app, day after day.
  let next = 0;
  const take = (count: number) => {
    const chosen = unseenCards.slice(next, next + Math.max(0, count));
    next += chosen.length;
    return {
      newCards: chosen.length,
      listIds: [...new Set(chosen.map(({ list }) => list.id))]
    };
  };

  if (daysLeft === 1) {
    // No new card the day before, unless there is nothing else to work on.
    const share = take(nothingSeen ? EVE_CARDS : 0);
    return {
      ...plan,
      phase: "eve",
      planned: next,
      reduced: next < unseen,
      perDay: share.newCards,
      days: [{ date: today, daysLeft, ...share, mock: null }]
    };
  }

  const horizon = Math.max(
    daysLeft,
    settings.since && settings.date ? daysBetween(settings.since, settings.date) : 0
  );
  let newDays = Math.max(0, daysLeft - reserveDays(horizon));
  if (!newDays && nothingSeen) {
    // The plan was made and never followed: seeing something beats a reserve
    // with nothing in it to revise.
    newDays = daysLeft - 1;
  }
  const perDay = newDays
    ? Math.min(
        settings.minutes,
        Math.max(MIN_NEW_PER_DAY, Math.ceil((unseen + newToday) / newDays))
      )
    : 0;

  // Practice exams: those never sat first, then the one sat longest ago.
  const mocks = mocksOf(subject).map(({ id }) => ({ id, at: mockResults[id]?.finishedAt ?? "" }));
  const doneToday = mocks.find(({ at }) => at && localDay(Date.parse(at)) === today);
  const queue = mocks
    .filter((mock) => mock !== doneToday)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  const days: PlanDay[] = [];
  for (let offset = 0; offset < Math.min(daysLeft, MAX_PLAN_DAYS); offset += 1) {
    const left = daysLeft - offset;
    const share = take(offset < newDays ? perDay - (offset ? 0 : newToday) : 0);
    let mock: PlanDay["mock"] = null;
    if (MOCK_DAYS.includes(left)) {
      if (!offset && doneToday) {
        mock = { id: doneToday.id, done: true };
      } else {
        const chosen = queue.shift() ?? doneToday;
        mock = chosen ? { id: chosen.id, done: false } : null;
      }
    }
    days.push({ date: addDays(today, offset), daysLeft: left, ...share, mock });
  }
  return { ...plan, phase: "running", planned: next, reduced: next < unseen, perDay, days };
};
