import type { LearningStatus, VocabularyItem } from "@/types/vocabulary";

// Leitner spaced-repetition engine (pure, framework-free).
//
// Each item lives in a "box". Box 0 holds brand-new and just-missed cards
// (review the same day); higher boxes are reviewed less and less often. A
// correct answer promotes a card one box (longer interval); a wrong answer
// demotes it one box (a gentle penalty). Status is always derived from the
// box — never trusted from stored input.

// Interval, in DAYS, until a card is due again once it REACHES each box.
// Boxes above MASTERED_BOX don't change status — they only keep stretching the
// interval for mature cards so a long-mastered word isn't resurfaced forever.
export const LEITNER_INTERVALS = [0, 1, 3, 7, 16, 35, 75, 150] as const;
export const MAX_BOX = LEITNER_INTERVALS.length - 1;
// Box at/after which a card counts as "mastered" (5 correct answers in a row).
export const MASTERED_BOX = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SrsSchedule {
  box: number;
  dueAt: string;
}

export const clampBox = (box: number) =>
  Number.isFinite(box) ? Math.min(Math.max(0, Math.floor(box)), MAX_BOX) : 0;

const addDays = (iso: string, days: number) =>
  new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();

// Pure scheduler: from the current box + outcome, return the next box + due date.
export const scheduleNext = (
  currentBox: number,
  correct: boolean,
  now: string
): SrsSchedule => {
  if (correct) {
    const box = clampBox(currentBox + 1);
    return { box, dueAt: addDays(now, LEITNER_INTERVALS[box]) };
  }

  // Missed → demote one box (gentle penalty). The dueAt here is Leitner's;
  // the app's real due date comes from FSRS (advanceSchedule in
  // vocabulary-storage.ts), which brings a miss back the next day at the
  // earliest. Within a session, lib/quiz-retry.ts asks it again sooner.
  return { box: clampBox(currentBox - 1), dueAt: now };
};

// What one review means for the schedule. "unknown" is « Je ne sais pas »: the
// word is not known at all, so unlike "wrong" (one box down) it resets the card
// to box 0.
export type ReviewOutcome = "correct" | "wrong" | "unknown";

export const scheduleOutcome = (
  currentBox: number,
  outcome: ReviewOutcome,
  now: string
): SrsSchedule =>
  outcome === "unknown"
    ? { box: 0, dueAt: now }
    : scheduleNext(currentBox, outcome === "correct", now);

export const isDue = (item: Pick<VocabularyItem, "dueAt">, now: string) => {
  if (!item.dueAt) {
    return true;
  }

  const due = new Date(item.dueAt).getTime();
  return !Number.isFinite(due) || due <= new Date(now).getTime();
};

export const getDueItems = (items: VocabularyItem[], now: string) =>
  items.filter((item) => isDue(item, now));

export const countDue = (items: VocabularyItem[], now: string) =>
  getDueItems(items, now).length;

/**
 * « À revoir »: a card already studied whose review date has come. A card
 * never seen is not a review — it is simply new — so a list nobody has started
 * has nothing to review, whatever its size. This is what the counts and badges
 * show, and what « Réviser (n) » asks; `isDue` stays the scheduler's own
 * question, for which a new card is available right away.
 */
export const isToReview = (
  item: Pick<VocabularyItem, "attempts" | "dueAt">,
  now: string
) => item.attempts > 0 && isDue(item, now);

export const countToReview = (items: VocabularyItem[], now: string) =>
  items.filter((item) => isToReview(item, now)).length;

export const deriveStatusFromBox = (
  item: Pick<VocabularyItem, "box" | "attempts">
): LearningStatus => {
  if (item.attempts <= 0) {
    return "new";
  }

  return clampBox(item.box) >= MASTERED_BOX ? "mastered" : "learning";
};

// Default SRS fields for a brand-new card (immediately available to study).
export const initialSrs = (now: string): SrsSchedule => ({ box: 0, dueAt: now });

// Map a pre-SRS card (counters only) onto a Leitner box. Surface everything
// immediately on first migration so nothing stays hidden.
export const inferSrsFromLegacy = (
  item: Pick<VocabularyItem, "attempts" | "correctStreak" | "wrongStreak">,
  now: string
): SrsSchedule => {
  if (item.attempts <= 0 || item.wrongStreak > 0) {
    return { box: 0, dueAt: now };
  }

  return { box: clampBox(item.correctStreak), dueAt: now };
};
