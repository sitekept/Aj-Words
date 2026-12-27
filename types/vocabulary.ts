import type { ExamId } from "@/lib/exams";
import type { ListSection } from "@/lib/list-sections";
import type { QuizMode } from "@/lib/quiz-modes";

export type LearningStatus = "new" | "learning" | "mastered";

export type FlashcardAssessment = "learning" | "mastered";

export type { QuizMode };

export type QuizQuestionType = "written" | "choice";

/**
 * Which side of a card is shown as the prompt: "forward" asks word -> translation
 * (the historical behavior), "reverse" asks translation -> word.
 */
export type QuizDirection = "forward" | "reverse";

export interface VocabularyItem {
  id: string;
  word: string;
  translation: string;
  /** Optional free-form note shown under the word pair. */
  note?: string;
  /** Optional example sentence. */
  example?: string;
  /** Extra accepted answers for the translation side (forward written quizzes). */
  altAnswers?: string[];
  /** Free-form organizational tags. */
  tags?: string[];
  /**
   * Hand-written wrong options, like the real exam's. When present (three or
   * more), a multiple-choice question offers `word` plus these instead of
   * drawing distractors from other cards, and the card is always asked
   * `translation` -> `word`, like a gap-fill. Bundle-authored only: the word
   * form does not edit them and `updateWord` keeps them as they are.
   */
  distractors?: string[];
  /**
   * A bundled card no longer shown (lib/builtin-catalogue.ts): kept in memory
   * only so that its stored progress survives a save. Never reaches a screen
   * (`withoutRetiredItems`).
   */
  retired?: true;
  status: LearningStatus;
  attempts: number;
  correctCount: number;
  wrongCount: number;
  correctStreak: number;
  wrongStreak: number;
  lastTestedAt?: string;
  lastWrongAt?: string;
  // Spaced-repetition scheduling. `box` is the Leitner mastery scale (lib/srs.ts)
  // that drives status; `dueAt` is scheduled by FSRS (lib/fsrs.ts). `stability`
  // and `difficulty` are the FSRS card state — optional: absent on brand-new
  // cards, inferred lazily on load for pre-FSRS data.
  box: number;
  dueAt: string;
  stability?: number;
  difficulty?: number;
  createdAt: string;
  updatedAt: string;
}

export interface WordList {
  id: string;
  title: string;
  language?: string;
  /** Exam this list prepares for; the library groups lists by it. */
  exam?: ExamId;
  /** Kind of exercise inside its exam (lib/list-sections.ts). */
  section?: ListSection;
  /**
   * Course of a personal list (« Maths », « Physique »…), free text
   * normalized by lib/courses.ts: « Listes personnalisées » shows one
   * sub-group per course. Omitted when absent.
   */
  course?: string;
  /** Every card is a question and its answer: show the question first. */
  termFirst?: true;
  items: VocabularyItem[];
  testHistory: TestHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface ListProgress {
  total: number;
  mastered: number;
  learning: number;
  fresh: number;
}

export interface QuizAttempt {
  itemId: string;
  questionType: QuizQuestionType;
  prompt: string;
  correctAnswer: string;
  userAnswer: string;
  isCorrect: boolean;
  options?: string[];
  /**
   * The learner pressed « Je ne sais pas »: the word is not known at all.
   * Always also a miss (`isCorrect` false); it resets the card to Leitner box 0
   * and a fresh FSRS state. Omitted when false.
   */
  dontKnow?: true;
}

export interface QuizSessionQuestion {
  itemId: string;
  type: QuizQuestionType;
  options?: string[];
  /**
   * A missed card asked again later in the same session (lib/quiz-retry.ts).
   * Practice only: its answer is never recorded. Omitted when false.
   */
  retry?: boolean;
}

export interface QuizSessionState {
  attempts: QuizAttempt[];
  /** Missing on sessions saved before directions existed; treated as "forward". */
  direction?: QuizDirection;
  feedback: QuizAttempt | null;
  index: number;
  listId: string;
  mode: QuizMode;
  questions: QuizSessionQuestion[];
  selectedAnswer: string;
  typedAnswer: string;
  updatedAt: string;
  /**
   * Timed "exam" mode only: the absolute deadline, in epoch milliseconds. Kept
   * absolute so a reload resumes with the time actually left. Absent on every
   * other mode and on sessions saved before the mode existed.
   */
  deadline?: number;
  /**
   * A paused mock exam (lib/mock-exams.ts): the milliseconds left on the
   * current part when it was paused. While set, the clock is stopped and
   * `deadline` is stale; resuming sets a fresh deadline from it.
   */
  pausedRemaining?: number;
}

export interface TestHistoryEntry {
  id: string;
  mode: QuizMode;
  attempts: QuizAttempt[];
  correctCount: number;
  total: number;
  score: number;
  createdAt: string;
  /**
   * Timed "exam" mode only: questions left unanswered when time ran out. They
   * have no attempt (nothing was recorded for them) but count in `total`.
   */
  unanswered?: number;
}
