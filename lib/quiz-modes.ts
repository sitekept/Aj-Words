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
