// Mock exams (« Examens blancs »): for each exam, three timed runs in the
// official format, plus one « Examen complet » with every card of the exam.
// Pure module: it composes a *virtual* WordList out of the exam's bundled
// lists, so QuizRunner runs it like any list in "exam" mode, and keeps a map
// from each card back to the list it came from, so every answer is written to
// that list's SRS progress.
//
// The three mocks are fixed (« Examen blanc 1 » is the same exam every time,
// like a numbered past paper) and share no question: within each part, the
// pool is dealt round-robin to the three mocks. The full exam is reshuffled
// on every fresh run.

import { EXAMS, examPaceFor, type ExamId } from "./exams.ts";
import { LIST_SECTIONS, type ListSection } from "./list-sections.ts";
import type { VocabularyItem, WordList } from "@/types/vocabulary";

export const MOCK_EXAM_COUNT = 3;

export const MOCK_EXAM_RUNS = ["blanc-1", "blanc-2", "blanc-3", "complet"] as const;

export type MockExamRun = (typeof MOCK_EXAM_RUNS)[number];

/** One part of a mock: how many questions, drawn from which sections. */
interface MockPart {
  sections: readonly ListSection[];
  count: number;
}

// The official question types of each exam, in the order the exam asks them,
// and how many of each one mock holds. Only official formats: sentence
// completion and restatement. Vocabulary and connector cards train for them
// but are not exam questions, so they appear only in « Examen complet ».
// Counts follow lib/exams.ts: AMIRNET is asked as two sentence-completion
// sections of 4 (one series of 8) and one restatement section of 3; YAEL as
// one mixed series of 22. Reading comprehension, the remaining part of both
// real exams, has no content in the library.
export const MOCK_FORMATS: Record<ExamId, readonly MockPart[]> = {
  amirnet: [
    { sections: ["completion"], count: EXAMS.amirnet.seriesLength },
    { sections: ["restatement"], count: 3 }
  ],
  yael: [{ sections: ["completion", "restatement"], count: EXAMS.yael.seriesLength }]
};

export interface MockExam {
  /** Also the virtual list's id, hence the quiz-session key. */
  id: string;
  exam: ExamId;
  run: MockExamRun;
  /** « Examen blanc 1 » … « Examen complet ». */
  title: string;
  /** The virtual list QuizRunner runs: the exam's cards, in question order. */
  list: WordList;
  /** Card id → id of the bundled list it belongs to. */
  sourceListIds: Map<string, string>;
  /** Whole time budget at the official pace of each question's section. */
  totalSeconds: number;
  /** Mocks keep their fixed order; the full exam is shuffled per run. */
  ordered: boolean;
}

const MOCK_PREFIX = "mock:";

export const mockExamId = (exam: ExamId, run: MockExamRun) =>
  `${MOCK_PREFIX}${exam}:${run}`;

export const isMockExamId = (id: string) => id.startsWith(MOCK_PREFIX);

export const mockExamTitle = (run: MockExamRun) =>
  run === "complet" ? "Examen complet" : `Examen blanc ${run.slice(-1)}`;

interface SourcedItem {
  item: VocabularyItem;
  list: WordList;
}

/** The exam's cards in library order: section order, then list order. */
const examPool = (
  exam: ExamId,
  lists: readonly WordList[],
  sections: readonly ListSection[]
): SourcedItem[] =>
  LIST_SECTIONS.filter((section) => sections.includes(section)).flatMap((section) =>
    lists
      .filter((list) => list.exam === exam && list.section === section)
      .flatMap((list) => list.items.map((item) => ({ item, list })))
  );

const runIndex = (run: MockExamRun) => Number(run.slice(-1)) - 1;

const chooseItems = (
  exam: ExamId,
  lists: readonly WordList[],
  run: MockExamRun
): SourcedItem[] => {
  if (run === "complet") {
    return examPool(exam, lists, LIST_SECTIONS);
  }

  const index = runIndex(run);
  return MOCK_FORMATS[exam].flatMap((part) =>
    examPool(exam, lists, part.sections)
      .filter((_, position) => position % MOCK_EXAM_COUNT === index)
      .slice(0, part.count)
  );
};

/**
 * The mock `run` of `exam`, built from `lists` (the bundled lists, with the
 * user's progress). Null when the exam has no card for it.
 */
export const buildMockExam = (
  exam: ExamId,
  lists: readonly WordList[],
  run: MockExamRun
): MockExam | null => {
  const chosen = chooseItems(exam, lists, run);
  if (!chosen.length) {
    return null;
  }

  const id = mockExamId(exam, run);
  const title = mockExamTitle(run);
  const totalSeconds = chosen.reduce(
    (sum, { list }) => sum + examPaceFor(exam, list.section).secondsPerQuestion,
    0
  );
  const now = chosen[0].list.updatedAt;

  return {
    id,
    exam,
    run,
    title,
    list: {
      id,
      // The exam's name: QuizRunner shows it above the mock's own title.
      title: EXAMS[exam].label,
      exam,
      items: chosen.map(({ item }) => item),
      testHistory: [],
      createdAt: now,
      updatedAt: now
    },
    sourceListIds: new Map(chosen.map(({ item, list }) => [item.id, list.id])),
    totalSeconds,
    ordered: run !== "complet"
  };
};

/** « 14 min », « 5 h 28 » — the budget shown before starting. */
export const formatExamDuration = (totalSeconds: number) => {
  const minutes = Math.ceil(totalSeconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
};
