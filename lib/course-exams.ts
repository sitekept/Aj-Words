// The exams of a course (« Micro-économie »), shown inside its block in the
// library: whole practice papers, written after the course's past papers —
// same parts, same themes, same difficulty, the app's own wording and numbers
// (never the papers' own text). Pure module: the real papers are wired by
// lib/course-exam-papers.ts, one JSON file each in lib/course-exams/.
//
// Not lists: a question here leans on data shared with its neighbours (« les 4
// questions suivantes »), so it makes no sense as a lone card. They are
// therefore outside the bundled lists, have no spaced repetition, and record
// nothing but the last score. A paper is run by QuizRunner like a mock exam
// (lib/mock-exams.ts), as a virtual list with one timed part.
//
// THE SHAPE of a paper
//
//   {
//     "id": "micro-2026-a",                      // never reused
//     "listPrefix": "perso-micro-",              // the course block it sits in
//     "minutes": 150,
//     "title": { "fr": "…", "he": "…" },
//     "groups": [{ "id": "a", "fr": [blocks], "he": [blocks] }],
//     "questions": [{
//       "group": "a",                            // optional: shared data
//       "fr": { "prompt": "…", "answer": "…", "traps": ["…" x4], "note": "…" },
//       "he": { "prompt": "…", "note": "…" }     // answer / traps: when they
//     }]                                         // are words, not numbers
//   }
//
// A block is a paragraph (string, inline markup of lib/rich-text.ts allowed)
// or a table `{ "head": ["…"], "rows": [["…"]] }`, one row per line of data so
// that it fits a phone. A question has as many options as in its model: five in
// micro-economics, three to six in statistics, where « true / false / cannot be
// known » (VERDICT_OPTIONS) counts three. The fixed wordings come last, always
// in the same order (FIXED_OPTIONS).

import type { VocabularyItem, WordList } from "@/types/vocabulary";
import type { ExamSection } from "./exam-sections.ts";
import type { Locale } from "./locale.ts";
import { shuffle, VERDICT_OPTIONS } from "./quiz-options.ts";

/** « Cannot be computed », shown after the free options like on paper. */
export const CANNOT_COMPUTE_OPTION: Record<Locale, string> = {
  fr: "Impossible à calculer avec ces données",
  he: "לא ניתן לחשב בנתונים הקיימים"
};

/** « None of the above », pinned to the last place like on paper. */
export const NONE_OPTION: Record<Locale, string> = {
  fr: "Aucune autre réponse n'est juste",
  he: "אף תשובה אחרת אינה נכונה"
};

export type ExamTable = { head: string[]; rows: string[][] };
export type ExamBlock = string | ExamTable;

export interface ExamQuestionText {
  prompt: string;
  answer: string;
  traps: string[];
  /** How the answer is found, shown in the correction. */
  note: string;
}

export interface CourseExamPaper {
  id: string;
  listPrefix: string;
  minutes: number;
  title: Record<Locale, string>;
  groups: Array<{ id: string } & Record<Locale, ExamBlock[]>>;
  questions: Array<{
    group?: string;
    fr: ExamQuestionText;
    he: Pick<ExamQuestionText, "prompt" | "note"> &
      Partial<Pick<ExamQuestionText, "answer" | "traps">>;
  }>;
}

export interface CourseExam {
  /** Also the virtual list's id, hence the quiz-session key. */
  id: string;
  listPrefix: string;
  title: string;
  /** The virtual list QuizRunner runs: `word` the answer, `translation` the question. */
  list: WordList;
  /** One timed part: the whole paper. */
  sections: ExamSection[];
  totalSeconds: number;
  /** Card id → the data its question shares with its neighbours. */
  contexts: Map<string, ExamBlock[]>;
}

const COURSE_EXAM_PREFIX = "mock:course:";
const AUTHORED_AT = "2026-12-28T00:00:00.000Z";

export const courseExamId = (paperId: string) => `${COURSE_EXAM_PREFIX}${paperId}`;

/** A question as it reads in `locale` (Hebrew falls back to the French numbers). */
export const questionText = (
  question: CourseExamPaper["questions"][number],
  locale: Locale
): ExamQuestionText => ({ ...question.fr, ...(locale === "he" ? question.he : {}) });

const itemOf = (paper: CourseExamPaper, index: number, locale: Locale): VocabularyItem => {
  const { prompt, answer, traps, note } = questionText(paper.questions[index], locale);
  return {
    id: `${paper.id}-q${String(index + 1).padStart(2, "0")}`,
    word: answer,
    translation: prompt,
    note,
    distractors: traps,
    status: "new",
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    correctStreak: 0,
    wrongStreak: 0,
    box: 0,
    dueAt: AUTHORED_AT,
    createdAt: AUTHORED_AT,
    updatedAt: AUTHORED_AT
  };
};

/** The paper as it is run in `locale`; `courseTitle` is shown above its title. */
export const buildCourseExam = (
  paper: CourseExamPaper,
  locale: Locale,
  courseTitle: string
): CourseExam => {
  const id = courseExamId(paper.id);
  const items = paper.questions.map((_, index) => itemOf(paper, index, locale));
  const groups = new Map(paper.groups.map((group) => [group.id, group[locale]]));
  const totalSeconds = paper.minutes * 60;
  return {
    id,
    listPrefix: paper.listPrefix,
    title: paper.title[locale],
    list: {
      id,
      title: courseTitle,
      items,
      testHistory: [],
      createdAt: AUTHORED_AT,
      updatedAt: AUTHORED_AT
    },
    sections: [{ label: paper.title[locale], count: items.length, seconds: totalSeconds }],
    totalSeconds,
    contexts: new Map(
      paper.questions.flatMap(({ group }, index) => {
        const blocks = group ? groups.get(group) : undefined;
        return blocks ? [[items[index].id, blocks] as const] : [];
      })
    )
  };
};

const blockTexts = (blocks: ExamBlock[]): string[] =>
  blocks.flatMap((block) =>
    typeof block === "string" ? [block] : [...block.head, ...block.rows.flat()]
  );

/** Every text of a paper shown through components/RichText.tsx, and its title. */
export const courseExamTexts = (paper: CourseExamPaper, locale: Locale): string[] => [
  paper.title[locale],
  ...paper.groups.flatMap((group) => blockTexts(group[locale])),
  ...paper.questions.flatMap((question) => {
    const { prompt, answer, traps, note } = questionText(question, locale);
    return [prompt, answer, ...traps, note];
  })
];

/** The options that keep their place, in the order they are shown. */
export const FIXED_OPTIONS: Record<Locale, readonly string[]> = {
  fr: [...VERDICT_OPTIONS.fr, CANNOT_COMPUTE_OPTION.fr, NONE_OPTION.fr],
  he: [...VERDICT_OPTIONS.he, CANNOT_COMPUTE_OPTION.he, NONE_OPTION.he]
};

/** All the question's options: the free ones shuffled, then the fixed ones. */
export const courseExamOptions = (
  item: Pick<VocabularyItem, "word" | "distractors">,
  shuffleFn: <T>(values: T[]) => T[] = shuffle
): string[] => {
  const options = shuffleFn([item.word, ...(item.distractors ?? [])]);
  const fixed = Object.values(FIXED_OPTIONS).flat();
  return [
    ...options.filter((option) => !fixed.includes(option)),
    ...fixed.filter((option) => options.includes(option))
  ];
};

/**
 * What a question may rely on once « Passer » has moved it: the questions that
 * come before it in the paper and share its data. Empty while the run follows
 * the paper's order, where they have just been read. `asked`: the ids already
 * asked in this run.
 */
export const earlierPrompts = (
  items: readonly VocabularyItem[],
  contexts: ReadonlyMap<string, ExamBlock[]>,
  asked: readonly string[],
  itemId: string
): string[] => {
  const position = items.findIndex((item) => item.id === itemId);
  const later = new Set(items.slice(position + 1).map((item) => item.id));
  const context = contexts.get(itemId);
  return context && asked.some((id) => later.has(id))
    ? items
        .slice(0, position)
        .filter((item) => contexts.get(item.id) === context)
        .map((item) => item.translation)
    : [];
};
