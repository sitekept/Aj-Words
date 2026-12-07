export const QUIZ_MODES = [
  "written",
  "choice",
  "mixed",
  "test",
  "full-review",
  // Timed series at the real exam's pace; offered only for lists with `exam`.
  "exam",
  // « Examen de test »: a timed mock exam drawn from every bundled list of one
  // exam (lib/mock-exam.ts), launched from the library, never from a list. It
  // saves nothing — no SRS progress, no test history, no quiz session — so it
  // never appears in stored data; it is a mode only so QuizRunner and
  // ScoreScreen can run and label it.
  "mock-exam"
] as const;

export type QuizMode = (typeof QUIZ_MODES)[number];

const quizModeSet = new Set<string>(QUIZ_MODES);

export const isQuizMode = (value: unknown): value is QuizMode =>
  typeof value === "string" && quizModeSet.has(value);

export const normalizeQuizMode = (
  value: unknown,
  fallback: QuizMode = "test"
): QuizMode => (isQuizMode(value) ? value : fallback);
