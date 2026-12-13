// The exams the bundled library prepares for. A list may carry an optional
// `exam` id; the library groups lists by it. Pure module — same shape as
// lib/quiz-modes.ts. Adding an exam starts here (and its name in
// lib/i18n/<locale>/exams.ts), then ListLibrary.

import { MESSAGES, type Messages } from "./i18n/index.ts";
import type { ListSection } from "@/lib/list-sections";

export const EXAM_IDS = ["amirnet", "yael"] as const;

export type ExamId = (typeof EXAM_IDS)[number];

/** The pace of one timed "exam" run (« Chrono examen »). */
export interface ExamPace {
  /** Pace of the real exam, used by the timed "exam" quiz mode. */
  secondsPerQuestion: number;
  /** Questions in one real series, used by the timed "exam" quiz mode. */
  seriesLength: number;
}

export interface ExamInfo extends ExamPace {
  /**
   * Section heading in the library, in French (from the dictionary). In a
   * component, use `examLabel(id, messages)`: it follows the language.
   */
  label: string;
}

// Pacing source: NITE (Israel's National Institute for Testing and
// Evaluation). Amirnet sentence-completion sections are 4 questions in
// 4 minutes (60 s each); a YAEL series is 22 questions in 20 minutes
// (~55 s each). These are the exam defaults; a section with its own official
// pace overrides them in SECTION_PACES below.
export const EXAMS: Record<ExamId, ExamInfo> = {
  amirnet: {
    label: MESSAGES.fr.exams.names.amirnet,
    secondsPerQuestion: 60,
    seriesLength: 8
  },
  yael: {
    label: MESSAGES.fr.exams.names.yael,
    secondsPerQuestion: 55,
    seriesLength: 22
  }
};

/** The name of `exam` in the language of `messages` (French by default). */
export const examLabel = (exam: ExamId, messages: Messages = MESSAGES.fr): string =>
  messages.exams.names[exam];

// Sections whose official pace differs from their exam's default. Amirnet
// restatement is 3 questions in 6 minutes (120 s each) — one real section.
// Amirnet vocabulary, connectors and completion lists train for sentence
// completion and keep the default; YAEL mixes its question types in one
// timed series, so every YAEL section keeps the default too.
const SECTION_PACES: Partial<Record<ExamId, Partial<Record<ListSection, ExamPace>>>> = {
  amirnet: {
    restatement: { secondsPerQuestion: 120, seriesLength: 3 }
  }
};

/**
 * The official pace of a timed run on a list of `exam`, in `section`: the
 * section's own pace when it has one, the exam default otherwise (no section,
 * an unknown one, or a section paced like the rest of the exam).
 */
export const examPaceFor = (
  exam: ExamId,
  section?: ListSection | null
): ExamPace => {
  const override = section ? SECTION_PACES[exam]?.[section] : undefined;
  const { secondsPerQuestion, seriesLength } = override ?? EXAMS[exam];
  return { secondsPerQuestion, seriesLength };
};

const examIdSet = new Set<string>(EXAM_IDS);

export const isExamId = (value: unknown): value is ExamId =>
  typeof value === "string" && examIdSet.has(value);

export const normalizeExamId = (value: unknown): ExamId | undefined =>
  isExamId(value) ? value : undefined;

export interface ExamGroup<T> {
  /** `null` is the « Listes personnalisées » group: lists without an exam. */
  exam: ExamId | null;
  lists: T[];
}

/**
 * Splits lists into one group per exam, in `EXAM_IDS` order, then a trailing
 * `null` group for lists without a (valid) exam. Empty groups are omitted and
 * the relative order of lists inside a group is preserved.
 */
export const groupListsByExam = <T extends { exam?: unknown }>(
  lists: readonly T[]
): ExamGroup<T>[] => {
  const groups: ExamGroup<T>[] = [];

  for (const exam of EXAM_IDS) {
    const matching = lists.filter((list) => list.exam === exam);
    if (matching.length) {
      groups.push({ exam, lists: matching });
    }
  }

  const others = lists.filter((list) => !isExamId(list.exam));
  if (others.length) {
    groups.push({ exam: null, lists: others });
  }

  return groups;
};
