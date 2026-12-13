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

import { EXAMS, examLabel, examPaceFor, type ExamId } from "./exams.ts";
import { LIST_SECTIONS, listSectionInfo, type ListSection } from "./list-sections.ts";
import { totalExamSeconds, type ExamSection } from "./exam-sections.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import type { VocabularyItem, WordList } from "@/types/vocabulary";

export const MOCK_EXAM_COUNT = 3;

export const MOCK_EXAM_RUNS = ["blanc-1", "blanc-2", "blanc-3", "complet"] as const;

export type MockExamRun = (typeof MOCK_EXAM_RUNS)[number];

/** One timed part of a mock: how many questions, drawn from which sections. */
interface MockPart {
  sections: readonly ListSection[];
  count: number;
  /**
   * What the part is called during the run (« Partie 1 sur 5 · … »): its
   * section's label, or the dictionary's `exams.mock.mixedPart` for a part
   * mixing sections (`mockPartLabel`).
   */
  labelKey: ListSection | "mixed";
  /** That label in French. */
  label: string;
}

/** The label of `part` in the language of `messages` (French by default). */
export const mockPartLabel = (
  part: Pick<MockPart, "labelKey">,
  messages: Messages = MESSAGES.fr
): string =>
  part.labelKey === "mixed"
    ? messages.exams.mock.mixedPart
    : listSectionInfo(part.labelKey, messages).label;

const mockPart = (part: Omit<MockPart, "label">): MockPart => ({
  ...part,
  label: mockPartLabel(part)
});

const completionPart = mockPart({
  sections: ["completion"],
  count: 4,
  labelKey: "completion"
});
const restatementPart = mockPart({
  sections: ["restatement"],
  count: 3,
  labelKey: "restatement"
});

// The official parts of each exam, in the order the exam asks them, each on
// its own clock (its time is the official pace of its cards, lib/exams.ts).
// Only official formats: sentence completion and restatement. Vocabulary and
// connector cards train for them but are not exam questions, so they appear
// only in « Examen complet ».
//
// AMIRNET (Dec 2026, NITE examinee guidelines as quoted by search results and
// the prep sites, which agree; nite.org.il itself could not be fetched): six
// scored parts — completion 4 q / 4 min, completion 4 / 4, reading
// comprehension 5 / 15, restatement 3 / 6, restatement 3 / 6, completion
// 4 / 4 — then one or two unscored pilot parts. Reading comprehension has no
// content in the library and the pilots are not scored, so a mock is the
// other five parts: 18 questions, 24 minutes.
// YAEL: one mixed series of 22 at 55 s a question (lib/exams.ts; not
// re-verified).
export const MOCK_FORMATS: Record<ExamId, readonly MockPart[]> = {
  amirnet: [completionPart, completionPart, restatementPart, restatementPart, completionPart],
  yael: [
    mockPart({
      sections: ["completion", "restatement"],
      count: EXAMS.yael.seriesLength,
      labelKey: "mixed"
    })
  ]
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
  /** The timed parts, in run order; their counts add up to the list's. */
  sections: ExamSection[];
  /** Sum of the parts' budgets. */
  totalSeconds: number;
  /** Mocks keep their fixed order; the full exam is shuffled per run, within each part. */
  ordered: boolean;
}

const MOCK_PREFIX = "mock:";

export const mockExamId = (exam: ExamId, run: MockExamRun) =>
  `${MOCK_PREFIX}${exam}:${run}`;

export const isMockExamId = (id: string) => id.startsWith(MOCK_PREFIX);

/** « Examen blanc 1 » … « Examen complet », in the language of `messages`. */
export const mockExamTitle = (run: MockExamRun, messages: Messages = MESSAGES.fr) =>
  run === "complet"
    ? messages.exams.mock.complete
    : messages.exams.mock.numbered(Number(run.slice(-1)));

interface SourcedItem {
  item: VocabularyItem;
  list: WordList;
}

/** The exam's cards in library order: section order, then list order. */
const examPool = (
  exam: ExamId,
  lists: readonly WordList[],
  sections: readonly ListSection[]
): SourcedItem[] => {
  // A card id is asked once: a list copied from another keeps its card ids,
  // and counting both would repeat a question across mocks and skew the
  // clock. The first list holding the id wins.
  const seen = new Set<string>();
  return LIST_SECTIONS.filter((section) => sections.includes(section)).flatMap((section) =>
    lists
      .filter((list) => list.exam === exam && list.section === section)
      .flatMap((list) =>
        list.items.flatMap((item) => {
          if (seen.has(item.id)) {
            return [];
          }
          seen.add(item.id);
          return [{ item, list }];
        })
      )
  );
};

const runIndex = (run: MockExamRun) => Number(run.slice(-1)) - 1;

const secondsFor = (exam: ExamId, chosen: readonly SourcedItem[]) =>
  chosen.reduce(
    (sum, { list }) => sum + examPaceFor(exam, list.section).secondsPerQuestion,
    0
  );

interface Composition {
  chosen: SourcedItem[];
  sections: ExamSection[];
}

const compose = (
  exam: ExamId,
  lists: readonly WordList[],
  run: MockExamRun,
  messages: Messages
): Composition => {
  // The full exam: every card, one timed part per kind of list, each at its
  // official pace.
  if (run === "complet") {
    const parts = LIST_SECTIONS.map((section) => ({
      section,
      chosen: examPool(exam, lists, [section])
    })).filter((part) => part.chosen.length);
    return {
      chosen: parts.flatMap((part) => part.chosen),
      sections: parts.map((part) => ({
        label: listSectionInfo(part.section, messages).label,
        count: part.chosen.length,
        seconds: secondsFor(exam, part.chosen)
      }))
    };
  }

  // Each kind of question is dealt round-robin to the three mocks once; the
  // parts asking that kind then take this mock's share in turn, so two parts
  // never repeat a card.
  const index = runIndex(run);
  const dealt = new Map<string, { items: SourcedItem[]; next: number }>();
  const chosen: SourcedItem[] = [];
  const sections: ExamSection[] = [];
  for (const part of MOCK_FORMATS[exam]) {
    const key = part.sections.join("+");
    let share = dealt.get(key);
    if (!share) {
      share = {
        items: examPool(exam, lists, part.sections).filter(
          (_, position) => position % MOCK_EXAM_COUNT === index
        ),
        next: 0
      };
      dealt.set(key, share);
    }
    const partItems = share.items.slice(share.next, share.next + part.count);
    share.next += partItems.length;
    if (!partItems.length) {
      continue;
    }
    sections.push({
      label: mockPartLabel(part, messages),
      count: partItems.length,
      seconds: secondsFor(exam, partItems)
    });
    chosen.push(...partItems);
  }
  return { chosen, sections };
};

/**
 * The mock `run` of `exam`, built from `lists` (the bundled lists, with the
 * user's progress). Null when the exam has no card for it. Its title, its
 * list's title and its parts' labels are in the language of `messages`
 * (French by default).
 */
export const buildMockExam = (
  exam: ExamId,
  lists: readonly WordList[],
  run: MockExamRun,
  messages: Messages = MESSAGES.fr
): MockExam | null => {
  const { chosen, sections } = compose(exam, lists, run, messages);
  if (!chosen.length) {
    return null;
  }

  const id = mockExamId(exam, run);
  const title = mockExamTitle(run, messages);
  const now = chosen[0].list.updatedAt;

  return {
    id,
    exam,
    run,
    title,
    list: {
      id,
      // The exam's name: QuizRunner shows it above the mock's own title.
      title: examLabel(exam, messages),
      exam,
      items: chosen.map(({ item }) => item),
      testHistory: [],
      createdAt: now,
      updatedAt: now
    },
    sourceListIds: new Map(chosen.map(({ item, list }) => [item.id, list.id])),
    sections,
    totalSeconds: totalExamSeconds(sections),
    ordered: run !== "complet"
  };
};

/**
 * « 24 min », « 5 h 28 » — the budget shown before starting, in the language
 * of `messages` (French by default).
 */
export const formatExamDuration = (totalSeconds: number, messages: Messages = MESSAGES.fr) => {
  const minutes = Math.ceil(totalSeconds / 60);
  if (minutes < 60) {
    return messages.exams.mock.minutes(minutes);
  }
  return messages.exams.mock.hours(Math.floor(minutes / 60), minutes % 60);
};
