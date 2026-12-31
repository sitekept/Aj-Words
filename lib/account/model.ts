// The shapes stored in Firestore, shared by the sync (lib/account/), the
// private dashboard (app/tableau/) and the rules' tests. Types and path
// helpers only: no Firebase import, no "@/..." runtime import.
// The rules that guard them are in firestore.rules: change both together.

/** users/{uid} — no photo and no e-mail, on purpose. */
export interface ProfileDoc {
  firstName: string;
  locale: "fr" | "he";
  /** ISO dates, set by the device. */
  createdAt: string;
  lastSeenAt: string;
  /** Cards whose last answer was right / wrong, over every list. */
  known: number;
  missed: number;
  /** JSON of the exam plan's settings (lib/exam-plan.ts), or "" without one. */
  plan: string;
}

/** users/{uid}/progress/{listId} — `cards` is `encodeCards(...)`, one string. */
export interface ProgressDoc {
  cards: string;
  /** Server time (a Firestore Timestamp once read). */
  updatedAt: unknown;
}

/**
 * users/{uid}/days/{YYYY-MM-DD_device} — ABSOLUTE totals of one device for one
 * local day, rewritten as they are: sending twice never counts twice. Readers
 * add the devices up.
 */
export interface DayDoc {
  /** Local day, YYYY-MM-DD; also what the dashboard queries on. */
  date: string;
  answers: number;
  correct: number;
  wrong: number;
  /** Approximate time spent in exercises. */
  seconds: number;
  /** Exercises finished. */
  sessions: number;
  /** Live explanations asked to the coach. */
  coach: number;
  /** Answers per list id. A list created in the app counts as "local". */
  lists: Record<string, number>;
  /** Wrong answers per card id, bundled cards only, at most MAX_MISSED_CARDS. */
  missed: Record<string, number>;
  /** Percent of each finished scored exercise, at most MAX_SCORES. */
  scores: number[];
}

/** users/{uid}/devices/{deviceId} */
export interface DeviceDoc {
  token: string;
  /** IANA time zone. */
  tz: string;
  /** Local hour of the reminder, 9 to 21. */
  hour: number;
  locale: "fr" | "he";
  updatedAt: string;
}

/** users/{uid}/reports/{id} — an explanation the student flagged. */
export interface ReportDoc {
  listId: string;
  cardId: string;
  answer: string;
  why: string;
  updatedAt: string;
}

export const MAX_CARDS_LENGTH = 60_000;
export const MAX_MISSED_CARDS = 60;
export const MAX_SCORES = 40;
export const MAX_FIRST_NAME = 40;
export const MAX_PLAN_LENGTH = 4_000;

export const emptyDay = (date: string): DayDoc => ({
  date,
  answers: 0,
  correct: 0,
  wrong: 0,
  seconds: 0,
  sessions: 0,
  coach: 0,
  lists: {},
  missed: {},
  scores: []
});
