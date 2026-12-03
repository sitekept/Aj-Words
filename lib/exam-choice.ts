// The exam the student is revising for (AMIRNET or YAEL), chosen on the
// welcome screen and remembered across visits. Stored apart from list data,
// like lib/quiz-preferences.ts, so clearing or syncing lists never loses it.
// Pure and framework-free: no "@/..." runtime imports (testable under
// `node --test`). Never throws — a storage failure only means the welcome
// screen asks again.

import { isExamId, type ExamId } from "./exams.ts";

export const EXAM_CHOICE_STORAGE_KEY = "ajwords.v1.exam";

/** The remembered exam, or `null` when none was chosen (or the value is bad). */
export const readExamChoice = (): ExamId | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(EXAM_CHOICE_STORAGE_KEY);
    return isExamId(raw) ? raw : null;
  } catch {
    return null;
  }
};

/**
 * Remembers `exam`. Only an explicit `null` forgets the choice (the welcome
 * screen then asks again); any other invalid value is ignored, keeping the
 * stored choice.
 */
export const writeExamChoice = (exam: ExamId | null): void => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (exam === null) {
      window.localStorage.removeItem(EXAM_CHOICE_STORAGE_KEY);
    } else if (isExamId(exam)) {
      window.localStorage.setItem(EXAM_CHOICE_STORAGE_KEY, exam);
    }
  } catch {
    // Non-critical: losing the choice only means being asked again.
  }
};
