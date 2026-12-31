// The questions of a quiz: which cards are asked, in which order, typed or
// picked, with which options; and the same questions found again when a saved
// session resumes. Pure module, run by components/QuizRunner.tsx.
//
// A session made of several lists (the session of the day, lib/daily-session.ts)
// is a virtual list: its cards are asked in the order given, but what a card
// needs from its neighbours (wrong options, whether four can be found) and the
// direction it is asked in come from its OWN list, through `sourceOf`. Without
// `sourceOf`, a quiz is built from its one list; the random draws are then the
// same in number and order as ever, which the French reference captures rely on.

import type {
  QuizAttempt,
  QuizDirection,
  QuizMode,
  QuizQuestionType,
  QuizSessionQuestion,
  QuizSessionState,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";
import { getClozePrompt, isClozeText } from "./cloze.ts";
import { courseExamOptions } from "./course-exams.ts";
import type { ExamSection } from "./exam-sections.ts";
import { examPaceFor, type ExamPace } from "./exams.ts";
import {
  answerRequiresChoice,
  buildOptions,
  hasAuthoredOptions,
  isRestatementItem,
  savedOptionsMatchCard,
  shuffle,
  supportsChoice
} from "./quiz-options.ts";
import { hasRichMarkup } from "./rich-text.ts";
import { isDue, isToReview } from "./srs.ts";

/** What a mock exam says about the order and the options (`ExamPlan`). */
export interface QuestionPlan {
  sections: ExamSection[];
  ordered: boolean;
  course?: unknown;
}

/** Where a card comes from: its list, and the direction chosen for that list. */
export interface CardSource {
  list: WordList;
  direction: QuizDirection;
}

/** A card's own list, in a session made of several. Undefined: not found. */
export type SourceOf = (itemId: string) => CardSource | undefined;

export interface BuiltQuestion {
  item: VocabularyItem;
  type: QuizQuestionType;
  options?: string[];
  /** What the user is shown. */
  prompt: string;
  /** What their input is graded against. */
  answer: string;
  isCloze: boolean;
  /** The direction it is asked in: the run's, or its own list's (`SourceOf`). */
  direction: QuizDirection;
  /**
   * Restatement card (lib/quiz-options.ts `isRestatementItem`): a sentence to
   * restate, chosen among four authored sentences. Always multiple choice.
   */
  isRestatement: boolean;
  /**
   * A missed card asked again later in the session (lib/quiz-retry.ts).
   * Practice only: its answer reaches neither the SRS nor the score.
   */
  retry?: boolean;
}

/** The options of a choice question; a course's exam offers all of its own. */
const optionsFor = (
  item: VocabularyItem,
  list: WordList,
  direction: QuizDirection,
  plan?: QuestionPlan
): string[] =>
  plan?.course ? courseExamOptions(item) : buildOptions(item, list.items, direction);

// The full exam is reshuffled per run, but only within each part: the parts
// keep their order and their clocks.
const shuffleWithinSections = (items: VocabularyItem[], sections: ExamSection[]) => {
  let start = 0;
  const result: VocabularyItem[] = [];
  for (const section of sections) {
    result.push(...shuffle(items.slice(start, start + section.count)));
    start += section.count;
  }
  return [...result, ...items.slice(start)];
};

/**
 * The exam pacing a run uses, or null for every untimed mode: the official
 * pace of the list's section when it has its own (lib/exams.ts `examPaceFor`).
 */
export const examPaceForRun = (list: WordList, mode: QuizMode): ExamPace | null =>
  mode === "exam" && list.exam ? examPaceFor(list.exam, list.section) : null;

// Cloze items store a sentence with a blank in `translation` and the missing
// word in `word`; the quiz always shows the sentence and asks for the word,
// regardless of direction — typed, or picked among other cards' words when the
// question is multiple choice. A card with authored distractors is likewise
// always asked `translation` -> `word`: a restatement card shows its original
// sentence and offers four sentences. Everything else follows the requested
// direction.
const describePromptAnswer = (
  item: VocabularyItem,
  direction: QuizDirection
): Pick<BuiltQuestion, "prompt" | "answer" | "isCloze" | "isRestatement"> => {
  if (isClozeText(item.translation)) {
    return {
      prompt: getClozePrompt(item.translation),
      answer: item.word,
      isCloze: true,
      isRestatement: false
    };
  }

  if (isRestatementItem(item)) {
    return {
      prompt: item.translation,
      answer: item.word,
      isCloze: false,
      isRestatement: true
    };
  }

  return direction === "reverse"
    ? { prompt: item.translation, answer: item.word, isCloze: false, isRestatement: false }
    : { prompt: item.word, answer: item.translation, isCloze: false, isRestatement: false };
};

const getAdaptivePriority = (item: VocabularyItem) => {
  const parsedLastWrongTime = item.lastWrongAt
    ? new Date(item.lastWrongAt).getTime()
    : 0;
  const lastWrongTime = Number.isFinite(parsedLastWrongTime)
    ? parsedLastWrongTime
    : 0;
  const recentWrongBoost = lastWrongTime ? lastWrongTime / 100000000 : 0;

  if (item.wrongStreak > 0) {
    return 100000 + item.wrongStreak * 2000 + item.wrongCount * 100 + recentWrongBoost;
  }

  if (item.lastWrongAt && item.status !== "mastered") {
    return 90000 + item.wrongCount * 120 + recentWrongBoost;
  }

  if (item.status === "learning") {
    return 70000 + item.wrongCount * 150 - item.correctStreak * 50;
  }

  if (item.status === "new") {
    return 50000 - item.attempts * 100;
  }

  return 1000 + item.wrongCount * 50;
};

// An exam series always has the real exam's length when the list allows it:
// the SRS-ordered pool comes first, then the rest of the list by priority, so
// a list with only two cards due still gets a full series.
const getExamSeries = (
  items: VocabularyItem[],
  seriesLength: number,
  now: string
) => {
  const prioritized = getSessionItems(items, "test", now);
  const chosen = new Set(prioritized.map((item) => item.id));
  const rest = shuffle(items.filter((item) => !chosen.has(item.id))).sort(
    (first, second) => getAdaptivePriority(second) - getAdaptivePriority(first)
  );

  return [...prioritized, ...rest].slice(0, Math.max(0, seriesLength));
};

const getSessionItems = (
  items: VocabularyItem[],
  mode: QuizMode,
  now: string
): VocabularyItem[] => {
  if (mode === "full-review") {
    return shuffle(items);
  }

  // Prioritize cards that are due for spaced-repetition review (this re-includes
  // mastered-but-due cards). Fall back to any non-mastered card, then to all,
  // so a session is never empty.
  const dueItems = items.filter((item) => isDue(item, now));
  const activeItems = items.filter((item) => item.status !== "mastered");
  const pool = dueItems.length
    ? dueItems
    : activeItems.length
      ? activeItems
      : items;

  return mostOverdueFirst(pool);
};

/**
 * « Réviser (n) » (the `test` mode while something is to review): exactly the
 * n cards the button counts, those already studied and due. Never the cards
 * not seen yet, which every other mode brings in.
 */
const getReviewItems = (items: VocabularyItem[], now: string) =>
  mostOverdueFirst(items.filter((item) => isToReview(item, now)));

const mostOverdueFirst = (items: VocabularyItem[]) =>
  shuffle(items).sort((first, second) => {
    const firstDue = first.dueAt ? new Date(first.dueAt).getTime() : 0;
    const secondDue = second.dueAt ? new Date(second.dueAt).getTime() : 0;
    if (firstDue !== secondDue) {
      return firstDue - secondDue;
    }
    return getAdaptivePriority(second) - getAdaptivePriority(first);
  });

const getQuestionType = (
  mode: QuizMode,
  index: number,
  choiceAvailable: boolean,
  choiceOnly: boolean
): QuizQuestionType => {
  // Never typed, in any mode (lib/quiz-options.ts `answerRequiresChoice`): a
  // restatement card, where choosing the sentence is the exercise, and a card
  // whose graded answer is maths or code markup, which nobody can type. The
  // latter needs four distinct answers like any choice question; a list too
  // small for that (fewer than four distinct answers on the graded side)
  // falls through to the mode's usual type, so the formula is then typed as
  // before — rare, and better than an unanswerable question. Restatement
  // cards always have their own options, so for them this never happens.
  if (choiceOnly && choiceAvailable) {
    return "choice";
  }

  if (mode === "choice") {
    return choiceAvailable ? "choice" : "written";
  }

  if (mode === "written") {
    return "written";
  }

  // Like the real exam: multiple choice wherever the card allows it.
  if (mode === "exam") {
    return choiceAvailable ? "choice" : "written";
  }

  return index % 2 === 0 && choiceAvailable ? "choice" : "written";
};

/** The sources a run uses: an exam has its own order, options and direction. */
const sourcesFor = (mode: QuizMode, sourceOf?: SourceOf): SourceOf | undefined =>
  mode === "exam" ? undefined : sourceOf;

export const buildQuestions = ({
  list,
  mode,
  direction,
  plan,
  sourceOf
}: {
  list: WordList;
  mode: QuizMode;
  direction: QuizDirection;
  plan?: QuestionPlan;
  sourceOf?: SourceOf;
}): BuiltQuestion[] => {
  const sources = sourcesFor(mode, sourceOf);

  return itemsToAsk(list, mode, plan, sources !== undefined).map((item, index) => {
    const own = sources?.(item.id) ?? { list, direction };
    // Per card: distinct answers on the graded side, not card count (four
    // cards sharing three translations cannot fill four options), and cloze
    // cards draw on the list's words rather than the direction's side. Cards
    // with authored options always support choice; restatement ones and those
    // whose answer carries maths/code markup require it.
    const type = getQuestionType(
      mode,
      index,
      supportsChoice(item, own.list.items, own.direction),
      answerRequiresChoice(item, own.direction)
    );

    return {
      item,
      type,
      options: type === "choice" ? optionsFor(item, own.list, own.direction, plan) : undefined,
      direction: own.direction,
      ...describePromptAnswer(item, own.direction)
    };
  });
};

/** The cards of a new run, in the order they are asked. */
const itemsToAsk = (
  list: WordList,
  mode: QuizMode,
  plan: QuestionPlan | undefined,
  // A session drawn beforehand: every card of it, as arranged.
  asGiven: boolean
): VocabularyItem[] => {
  if (asGiven) {
    return list.items;
  }

  // A mock exam's list is already the exam, in official order
  // (lib/mock-exams.ts): asked as is, never reordered by the SRS.
  if (plan) {
    return plan.ordered ? list.items : shuffleWithinSections(list.items, plan.sections);
  }

  const now = new Date().toISOString();
  const examPace = examPaceForRun(list, mode);
  if (examPace) {
    return getExamSeries(list.items, examPace.seriesLength, now);
  }

  const reviewItems = mode === "test" ? getReviewItems(list.items, now) : [];
  return reviewItems.length ? reviewItems : getSessionItems(list.items, mode, now);
};

/**
 * The direction a saved question was shown in. A list's direction may have been
 * changed since the session was left, and a question must not turn round: its
 * answer, if it has one, or its options tell. One that was typed and is still
 * to answer has nothing to keep, and follows the list.
 */
const directionShown = (
  item: VocabularyItem,
  question: QuizSessionQuestion,
  answers: readonly QuizAttempt[],
  own: QuizDirection
): QuizDirection => {
  const answered = answers.find((attempt) => attempt.itemId === item.id);
  const shownIn = (direction: QuizDirection) => {
    const { prompt, answer } = describePromptAnswer(item, direction);
    return answered ? answered.prompt === prompt : Boolean(question.options?.includes(answer));
  };
  const other = own === "forward" ? "reverse" : "forward";
  return !shownIn(own) && shownIn(other) ? other : own;
};

/** The questions of a saved session, with the cards as they are now. */
export const hydrateQuestions = ({
  list,
  session,
  plan,
  sourceOf
}: {
  list: WordList;
  session: QuizSessionState | null;
  plan?: QuestionPlan;
  sourceOf?: SourceOf;
}): BuiltQuestion[] => {
  if (!session?.questions.length) {
    return [];
  }

  // The saved run's direction governs prompts/answers, not the current toggle.
  const sessionDirection: QuizDirection = session.direction ?? "forward";
  const sources = sourcesFor(session.mode, sourceOf);
  const answers = [...(session.feedback ? [session.feedback] : []), ...session.attempts];
  const itemsById = new Map(list.items.map((item) => [item.id, item]));

  return session.questions.flatMap((question) => {
    const item = itemsById.get(question.itemId);

    if (!item) {
      return [];
    }

    const source = sources?.(item.id);
    const ownList = source?.list ?? list;
    const direction = source
      ? directionShown(item, question, answers, source.direction)
      : sessionDirection;
    const promptAnswer = describePromptAnswer(item, direction);
    // Stored options stay authoritative for choice questions, as long as they
    // can still be answered: options that lack the expected answer (a cloze
    // question saved as choice before cloze existed, or an edited card)
    // degrade to typed input instead of an unwinnable question. Cloze
    // questions saved as written stay written. A card with authored options
    // must also show only its own current set (savedOptionsMatchCard): stale
    // ones are rebuilt from it, and a restatement card, which can never be
    // typed, gets fresh options whatever was saved. So does a card whose
    // answer carries maths/code markup (answerRequiresChoice), e.g. saved as
    // written before the rule existed — when its list can fill four options;
    // otherwise it stays as saved, like getQuestionType's fallback.
    const optionsUsable =
      question.type === "choice" &&
      Boolean(question.options?.includes(promptAnswer.answer)) &&
      savedOptionsMatchCard(item, question.options ?? []);
    const rebuildChoice =
      promptAnswer.isRestatement ||
      (question.type === "choice" && hasAuthoredOptions(item)) ||
      (hasRichMarkup(promptAnswer.answer) &&
        supportsChoice(item, ownList.items, direction));
    const options = optionsUsable
      ? question.options
      : rebuildChoice
        ? optionsFor(item, ownList, direction, plan)
        : undefined;

    return [{
      item,
      type: options ? ("choice" as const) : ("written" as const),
      options,
      direction,
      ...promptAnswer,
      ...(question.retry ? { retry: true } : {})
    }];
  });
};

/** What a session stores of its questions. */
export const serializeQuestions = (questions: readonly BuiltQuestion[]): QuizSessionQuestion[] =>
  questions.map((question) => ({
    itemId: question.item.id,
    type: question.type,
    options: question.options,
    ...(question.retry ? { retry: true } : {})
  }));

/**
 * The same card asked again later in the run: same direction, same question
 * type; choice options are drawn afresh so the answer is not simply where it
 * was last time.
 */
export const retryQuestion = (
  question: BuiltQuestion,
  list: WordList,
  sourceOf?: SourceOf
): BuiltQuestion => ({
  ...question,
  options:
    question.type === "choice"
      ? buildOptions(
          question.item,
          (sourceOf?.(question.item.id)?.list ?? list).items,
          question.direction
        )
      : undefined,
  retry: true
});
