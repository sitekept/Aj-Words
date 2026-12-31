// The subject a student revises (an exam or a course): what an exam plan
// (lib/exam-plan.ts) and the session of the day (lib/daily-session.ts) are
// about. Pure module, testable under `node --test`.
//
// A subject id is stored, so it never depends on the language: a course is
// named by its FRENCH name, folded, even when the lists are read in Hebrew.
//
// Every function takes the VISIBLE lists (`visibleLists` in VocabularyApp):
// `store.lists` also holds the lists the language or the build hides, and a
// plan must not count cards nobody can open.

import type { VocabularyItem, WordList } from "@/types/vocabulary";
import { builtinListsFor, getBuiltinList, isBuiltinListId } from "./builtin-vocabulary.ts";
import { courseExamPapers } from "./course-exam-papers.ts";
import { courseExamId } from "./course-exams.ts";
import { courseLocale, normalizeCourse } from "./courses.ts";
import { libraryChoiceOf, type LibraryChoice } from "./exam-choice.ts";
import { EXAM_IDS, examLabel, isExamId, type ExamId } from "./exams.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import { groupListsBySection } from "./list-sections.ts";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./locale.ts";
import { MOCK_EXAM_RUNS, buildMockExam } from "./mock-exams.ts";

/** `list:` is a list created in the app without a course: a subject of its own. */
export type SubjectId = ExamId | `course:${string}` | `list:${string}`;

const MAX_SUBJECT_LENGTH = 120;

export const isSubjectId = (value: unknown): value is SubjectId =>
  isExamId(value) ||
  (typeof value === "string" &&
    value.length <= MAX_SUBJECT_LENGTH &&
    /^(?:course|list):\S/.test(value));

/** Same folding as the course groups of the library (lib/courses.ts). */
const foldCourse = (course: string) =>
  course.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

let frenchKeys: Map<string, string> | null = null;

/** Every spelling of a bundled course, in any language → its French key. */
const frenchCourseKeys = (): Map<string, string> => {
  if (!frenchKeys) {
    frenchKeys = new Map();
    for (const locale of LOCALES) {
      for (const list of builtinListsFor(locale)) {
        const french = normalizeCourse(getBuiltinList(list.id)?.course);
        const course = normalizeCourse(list.course);
        if (french && course) {
          frenchKeys.set(foldCourse(course), foldCourse(french));
        }
      }
    }
  }
  return frenchKeys;
};

/**
 * The subject of a list. A list made in the app joins the bundled course it
 * names, whichever language the name was typed in; any other course is a
 * subject of its own.
 */
export const subjectOf = (list: Pick<WordList, "id" | "exam" | "course">): SubjectId => {
  if (isExamId(list.exam)) {
    return list.exam;
  }
  const course = normalizeCourse(list.course);
  if (!course) {
    return `list:${list.id}`;
  }
  const key = foldCourse(course);
  return `course:${frenchCourseKeys().get(key) ?? key}`;
};

export interface SubjectMock {
  /** The mock's id, as in `readMockResults()` and as VocabularyApp starts it. */
  id: string;
  minutes: number;
}

export interface StudySubject {
  id: SubjectId;
  /**
   * The course's name (or the list's title) as the student reads it; null for
   * an exam, whose name is in the dictionary. A component uses `subjectLabel`.
   */
  name: string | null;
  /** Its visible lists, in the order the library shows them. */
  lists: WordList[];
}

export const subjectLabel = (
  subject: Pick<StudySubject, "id" | "name">,
  messages: Messages = MESSAGES.fr
): string => (isExamId(subject.id) ? examLabel(subject.id, messages) : subject.name ?? "");

/** The subjects of the visible lists: exams, then courses A-Z, then lone lists. */
export const subjectsOf = (
  visibleLists: readonly WordList[],
  locale: Locale = DEFAULT_LOCALE
): StudySubject[] => {
  const groups = new Map<SubjectId, WordList[]>();
  for (const list of visibleLists) {
    const id = subjectOf(list);
    const lists = groups.get(id);
    if (lists) {
      lists.push(list);
    } else {
      groups.set(id, [list]);
    }
  }

  const exams = EXAM_IDS.flatMap((id): StudySubject[] => {
    const lists = groups.get(id);
    return lists
      ? [{ id, name: null, lists: groupListsBySection(lists).flatMap((group) => group.lists) }]
      : [];
  });
  const others = [...groups]
    .filter(([id]) => !isExamId(id))
    .map(([id, lists]): StudySubject => {
      // The bundled spelling first: a list made in the app may differ in case.
      const named = lists.find((list) => isBuiltinListId(list.id)) ?? lists[0];
      return { id, name: normalizeCourse(named.course) ?? named.title, lists };
    });
  const rank = ({ id }: StudySubject) => (id.startsWith("course:") ? 0 : 1);
  others.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.name ?? "").localeCompare(b.name ?? "", courseLocale(locale), { numeric: true })
  );
  return [...exams, ...others];
};

/** The subject `id`, or null when none of its lists is visible. */
export const findSubject = (
  visibleLists: readonly WordList[],
  id: SubjectId
): StudySubject | null =>
  subjectsOf(visibleLists.filter((list) => subjectOf(list) === id))[0] ?? null;

/**
 * The practice exams of a subject, most useful first; empty when it has none.
 * « Examen complet » is left out: every card of the exam in one run (about six
 * hours for AMIRNET) is no use a few days before the date.
 */
export const mocksOf = (subject: Pick<StudySubject, "id" | "lists">): SubjectMock[] => {
  // As in VocabularyApp, mocks are cut from the bundled lists only.
  const bundled = subject.lists.filter((list) => isBuiltinListId(list.id));
  const { id } = subject;
  if (isExamId(id)) {
    return MOCK_EXAM_RUNS.filter((run) => run !== "complet").flatMap((run) => {
      const mock = buildMockExam(id, bundled, run);
      return mock ? [{ id: mock.id, minutes: Math.ceil(mock.totalSeconds / 60) }] : [];
    });
  }
  return courseExamPapers
    .filter((paper) => bundled.some((list) => list.id.startsWith(paper.listPrefix)))
    .map((paper) => ({ id: courseExamId(paper.id), minutes: paper.minutes }));
};

export interface SubjectCard {
  list: WordList;
  item: VocabularyItem;
}

/**
 * The cards of `lists`, in order, each id once: a local copy of a bundled list
 * keeps its card ids (lib/mock-exams.ts has the same rule).
 */
export const subjectCards = (
  lists: readonly WordList[],
  excluded: readonly string[] = []
): SubjectCard[] => {
  const seen = new Set<string>();
  const cards: SubjectCard[] = [];
  for (const list of lists) {
    if (excluded.includes(list.id)) {
      continue;
    }
    for (const item of list.items) {
      if (!item.retired && !seen.has(item.id)) {
        seen.add(item.id);
        cards.push({ list, item });
      }
    }
  }
  return cards;
};

const lastStudied = (list: WordList) =>
  list.items.reduce(
    (latest, item) =>
      item.attempts > 0 && (item.lastTestedAt ?? "") > latest ? item.lastTestedAt ?? "" : latest,
    ""
  );

/**
 * The subject of the session of the day, or null when only the student can
 * tell: the app must then ASK. Never a guess: a micro-economics student with no
 * history once got « Mots ilan Berenstein » because it is the first personal
 * list. In order: the plan's subject; the exam chosen on the welcome screen;
 * among the personal lists, the last one studied, the last one opened, or the
 * only one there is.
 */
export const chooseSubject = (input: {
  visibleLists: readonly WordList[];
  planSubject?: SubjectId | null;
  choice?: LibraryChoice | null;
  lastListId?: string | null;
}): SubjectId | null => {
  const { visibleLists, planSubject, choice, lastListId } = input;
  if (planSubject && visibleLists.some((list) => subjectOf(list) === planSubject)) {
    return planSubject;
  }

  const lists = choice
    ? visibleLists.filter((list) => libraryChoiceOf(list) === choice)
    : visibleLists;
  const subjects = new Set(lists.map(subjectOf));
  if (subjects.size === 1) {
    return [...subjects][0];
  }

  let recent: { at: string; list: WordList } | null = null;
  for (const list of lists) {
    const at = lastStudied(list);
    if (at && (!recent || at > recent.at)) {
      recent = { at, list };
    }
  }
  const list = recent?.list ?? lists.find((entry) => entry.id === lastListId);
  return list ? subjectOf(list) : null;
};
