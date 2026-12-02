// The exams the bundled library prepares for. A list may carry an optional
// `exam` id; the library groups lists by it. Pure module, no imports — same
// shape as lib/quiz-modes.ts. Adding an exam starts here, then ListLibrary.

export const EXAM_IDS = ["amirnet", "yael"] as const;

export type ExamId = (typeof EXAM_IDS)[number];

export interface ExamInfo {
  /** Section heading in the library (UI language: French). */
  label: string;
  /** Pace of the real exam, used by the timed "exam" quiz mode. */
  secondsPerQuestion: number;
  /** Questions in one real series, used by the timed "exam" quiz mode. */
  seriesLength: number;
}

// Pacing source: NITE (Israel's National Institute for Testing and
// Evaluation). Amirnet sentence-completion sections are 4 questions in
// 4 minutes (60 s each); a YAEL series is 22 questions in 20 minutes
// (~55 s each).
export const EXAMS: Record<ExamId, ExamInfo> = {
  amirnet: {
    label: "Amirnet — anglais",
    secondsPerQuestion: 60,
    seriesLength: 8
  },
  yael: {
    label: "YAEL — hébreu",
    secondsPerQuestion: 55,
    seriesLength: 22
  }
};

const examIdSet = new Set<string>(EXAM_IDS);

export const isExamId = (value: unknown): value is ExamId =>
  typeof value === "string" && examIdSet.has(value);

export const normalizeExamId = (value: unknown): ExamId | undefined =>
  isExamId(value) ? value : undefined;

export interface ExamGroup<T> {
  /** `null` is the « Mes listes » group: lists without an exam. */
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
