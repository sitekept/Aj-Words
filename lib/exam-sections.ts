// Timed parts of a mock exam. Like the real AMIRNET, each part has its own
// clock: time left on a part is not carried over, and a part whose time runs
// out is over — its unanswered questions are lost. Pure module.

export interface ExamSection {
  /** « Phrases à compléter », « Reformulation »… shown during the run. */
  label: string;
  /** Questions in this part, in run order. */
  count: number;
  /** The part's own time budget. */
  seconds: number;
}

/** Index of the part holding question `questionIndex` (the last part past the end). */
export const sectionIndexOf = (
  sections: readonly ExamSection[],
  questionIndex: number
): number => {
  let end = 0;
  for (let index = 0; index < sections.length; index += 1) {
    end += sections[index].count;
    if (questionIndex < end) {
      return index;
    }
  }
  return Math.max(0, sections.length - 1);
};

/** Index of the first question of part `sectionIndex`. */
export const sectionStart = (
  sections: readonly ExamSection[],
  sectionIndex: number
): number =>
  sections.slice(0, sectionIndex).reduce((sum, section) => sum + section.count, 0);

/**
 * First question of the part after the one holding `questionIndex`, or null
 * when that part is the last.
 */
export const nextSectionStart = (
  sections: readonly ExamSection[],
  questionIndex: number
): number | null => {
  const current = sectionIndexOf(sections, questionIndex);
  return current + 1 < sections.length ? sectionStart(sections, current + 1) : null;
};

export const totalExamSeconds = (sections: readonly ExamSection[]) =>
  sections.reduce((sum, section) => sum + section.seconds, 0);
