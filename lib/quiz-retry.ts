// In-session relearning: a card missed during a practice quiz is asked again a
// few questions later, so the correction is rehearsed while it is fresh
// instead of only the next day (FSRS schedules a miss for tomorrow at the
// earliest).
//
// A retry is practice, never a grade. It writes nothing to the SRS (the first
// answer already did), adds no activity, and is not part of the score or the
// test history — a correct retry must not undo the miss it rehearses.
//
// Pure and framework-free, like the rest of lib/: QuizRunner owns the state.

import type { QuizMode } from "@/types/vocabulary";

/** Questions shown in between before a missed card comes back. */
export const RETRY_GAP = 3;

/** How many times one card can come back in a single session. */
export const MAX_RETRIES_PER_ITEM = 2;

/**
 * Practice modes retry missed cards. « Me tester » and « Chrono examen » (the
 * mock exams included) are graded like the real thing and never send a card
 * back (« Me tester » does offer « J'avais raison », see `allowsSelfCorrection`
 * in lib/quiz-modes.ts), and the exams have a fixed length and time budget.
 */
export const retriesMissedCards = (mode: QuizMode): boolean =>
  mode !== "test" && mode !== "exam";

export interface RetryableQuestion {
  itemId: string;
  retry?: boolean;
}

/** Whether a just-checked answer should send its card back into the queue. */
export const shouldQueueRetry = (
  questions: readonly RetryableQuestion[],
  itemId: string,
  isCorrect: boolean,
  mode: QuizMode
): boolean =>
  !isCorrect &&
  retriesMissedCards(mode) &&
  questions.filter((question) => question.retry && question.itemId === itemId)
    .length < MAX_RETRIES_PER_ITEM;

/**
 * Where the retry of the question at `currentIndex` goes: `gap` questions
 * later, or at the end when fewer remain.
 */
export const retryInsertIndex = (
  currentIndex: number,
  length: number,
  gap: number = RETRY_GAP
): number => Math.min(Math.max(0, currentIndex) + 1 + Math.max(0, gap), length);

/** A copy of `questions` with `retry` inserted after `currentIndex`. */
export const insertRetry = <T>(
  questions: readonly T[],
  currentIndex: number,
  retry: T,
  gap: number = RETRY_GAP
): T[] => {
  const at = retryInsertIndex(currentIndex, questions.length, gap);
  return [...questions.slice(0, at), retry, ...questions.slice(at)];
};
