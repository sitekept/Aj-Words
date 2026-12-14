export const QUIZ_MODES = [
  "written",
  "choice",
  "mixed",
  "test",
  "full-review",
  // Timed series at the real exam's pace; offered only for lists with `exam`.
  // The mock exams (lib/mock-exams.ts) run in this mode too, with an exam plan.
  "exam"
] as const;

export type QuizMode = (typeof QUIZ_MODES)[number];

const quizModeSet = new Set<string>(QUIZ_MODES);

export const isQuizMode = (value: unknown): value is QuizMode =>
  typeof value === "string" && quizModeSet.has(value);

export const normalizeQuizMode = (
  value: unknown,
  fallback: QuizMode = "test"
): QuizMode => (isQuizMode(value) ? value : fallback);

/**
 * Whether a mode offers « J'avais raison » after a missed typed answer: the
 * learner's way out when the strict checker refuses an answer that was right
 * (a definition put in their own words). Every mode but the timed `exam`
 * does — « Réviser » / « Me tester » included, since that is what the list's
 * main button starts. The Chrono examen and the mock exams stay graded like
 * the real exam, which has no such button. The override itself only ever
 * applies to a typed question that was answered (never « Je ne sais pas »).
 */
export const allowsSelfCorrection = (mode: QuizMode): boolean => mode !== "exam";
