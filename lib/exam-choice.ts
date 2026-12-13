// What the student is revising — an exam (AMIRNET or YAEL) or their
// « Listes personnalisées » (course lists, lists made in the app) — chosen on
// the welcome screen and remembered across visits. Stored apart from list data,
// like lib/quiz-preferences.ts, so clearing or syncing lists never loses it.
// Pure and framework-free: no "@/..." runtime imports (testable under
// `node --test`). Never throws — a storage failure only means the welcome
// screen asks again.

import { isExamId, type ExamId } from "./exams.ts";

export const EXAM_CHOICE_STORAGE_KEY = "ajwords.v1.exam";

/** The welcome screen's third choice: the lists that belong to no exam. */
export const PERSONAL_LIBRARY = "perso";

export type LibraryChoice = ExamId | typeof PERSONAL_LIBRARY;

export const isLibraryChoice = (value: unknown): value is LibraryChoice =>
  value === PERSONAL_LIBRARY || isExamId(value);

/** Where a list is shown: its exam, or « Listes personnalisées ». */
export const libraryChoiceOf = (list: { exam?: unknown }): LibraryChoice =>
  isExamId(list.exam) ? list.exam : PERSONAL_LIBRARY;

/** The remembered choice, or `null` when none was made (or the value is bad). */
export const readExamChoice = (): LibraryChoice | null => {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(EXAM_CHOICE_STORAGE_KEY);
    return isLibraryChoice(raw) ? raw : null;
  } catch {
    return null;
  }
};

/**
 * Remembers `exam`. Only an explicit `null` forgets the choice (the welcome
 * screen then asks again); any other invalid value is ignored, keeping the
 * stored choice.
 */
export const writeExamChoice = (exam: LibraryChoice | null): void => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    if (exam === null) {
      window.localStorage.removeItem(EXAM_CHOICE_STORAGE_KEY);
    } else if (isLibraryChoice(exam)) {
      window.localStorage.setItem(EXAM_CHOICE_STORAGE_KEY, exam);
    }
  } catch {
    // Non-critical: losing the choice only means being asked again.
  }
};
