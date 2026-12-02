// Pure helpers for the timed "exam" quiz mode. The countdown is driven by an
// absolute deadline (epoch ms) stored in the quiz session: every tick derives
// the time left from Date.now(), so nothing accumulates drift and a reload
// resumes with exactly the time actually left. No imports: safe for node tests.

/** Below this, the countdown turns urgent and screen readers are warned once. */
export const URGENT_THRESHOLD_MS = 60_000;

/** Whole-series budget: every question gets the exam's per-question pace. */
export const examDurationMs = (
  questionCount: number,
  secondsPerQuestion: number
): number =>
  Math.max(0, Math.floor(questionCount)) * Math.max(0, secondsPerQuestion) * 1000;

/** Milliseconds left before `deadline`, never negative. */
export const remainingMs = (deadline: number, now: number): number =>
  Math.max(0, deadline - now);

export const isExpired = (deadline: number, now: number): boolean =>
  now >= deadline;

export const isUrgent = (remaining: number): boolean =>
  remaining <= URGENT_THRESHOLD_MS;

/**
 * mm:ss, rounded UP to the second: "00:01" stays on screen until the deadline
 * has really passed, so the display never reads 00:00 while answers are still
 * accepted.
 */
export const formatCountdown = (remaining: number): string => {
  const totalSeconds = Math.max(0, Math.ceil(remaining / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

/**
 * What the polite live region says. It changes only twice — on entering the
 * last minute and at time-up — so a screen reader is not read every second.
 */
export const timerAnnouncement = (remaining: number): string =>
  remaining <= 0
    ? "Temps écoulé."
    : isUrgent(remaining)
      ? "Il reste moins d’une minute."
      : "";
