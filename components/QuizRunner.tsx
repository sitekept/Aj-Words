"use client";

import {
  FormEvent,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from "react";
import {
  Circle,
  Clock,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X
} from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { Isolate } from "@/components/Isolate";
import { RichText } from "@/components/RichText";
import { TaggedText } from "@/components/TaggedText";
import { Button, IconButton, Modal, cx } from "@/components/ui";
import { MotivationToast, useMotivationToast } from "@/components/MotivationToast";
import { NiqqudToggle } from "@/components/NiqqudToggle";
import { checkAnswer, diffTypedAnswer, type WordDiff } from "@/lib/answer-matching";
import {
  answerRequiresChoice,
  buildOptions,
  hasAuthoredOptions,
  isRestatementItem,
  authoredChoiceEyebrow,
  authoredChoiceKind,
  savedOptionsMatchCard,
  shuffle,
  supportsChoice
} from "@/lib/quiz-options";
import { getClozePrompt, isClozeText } from "@/lib/cloze";
import { hasFigure, hasRichMarkup, parseRichText, plainText } from "@/lib/rich-text";

/** The answer holds a formula (`$…$`), so « traduction » would be the wrong word. */
const isFormulaText = (text: string): boolean =>
  parseRichText(text).some((segment) => segment.kind === "math");
import { examPaceFor, type ExamPace } from "@/lib/exams";
import {
  formatCountdown,
  isExpired,
  isUrgent,
  msUntilNextSecond,
  remainingMs,
  resolveDeadline,
  timerAnnouncement
} from "@/lib/exam-timer";
import {
  nextSectionStart,
  sectionIndexOf,
  sectionStart,
  type ExamSection
} from "@/lib/exam-sections";
import { formatExamDuration } from "@/lib/mock-exams";
import { courseExamOptions, type ExamBlock, earlierPrompts } from "@/lib/course-exams";
import { ExamContext } from "@/components/ExamContext";
import { useLocale, useMessages } from "@/lib/i18n/context";
import { arrowKeyStep } from "@/lib/text-direction";
import { useCardDir, useExplanationDir, useFieldDir } from "@/lib/useCardDir";
import type { Messages } from "@/lib/i18n";
import { allowsSelfCorrection } from "@/lib/quiz-modes";
import { insertRetry, shouldQueueRetry } from "@/lib/quiz-retry";
import { canSpeak, resolveSpeechLangs, speak, speechLangOf } from "@/lib/speech";
import { useSpeechVoices } from "@/lib/useSpeechVoices";
import { isDue, isToReview } from "@/lib/srs";
import type {
  QuizAttempt,
  QuizDirection,
  QuizMode,
  QuizQuestionType,
  QuizSessionState,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";

interface BuiltQuestion {
  item: VocabularyItem;
  type: QuizQuestionType;
  options?: string[];
  /** What the user is shown. */
  prompt: string;
  /** What their input is graded against. */
  answer: string;
  isCloze: boolean;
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

export interface QuizOutcome {
  unanswered: number;
  timedOut: boolean;
  /** A mock exam the student stopped with « Arrêter l’examen ». */
  stopped?: boolean;
}

interface QuizRunnerProps {
  direction: QuizDirection;
  initialSession: QuizSessionState | null;
  list: WordList;
  mode: QuizMode;
  onBack: () => void;
  /**
   * The timed modes' « Quitter l'examen », once confirmed: the run is
   * abandoned for good (the ✕ `onBack` merely steps out of it). Any answer
   * already checked is finalized first, as « Suivant » would have; nothing
   * else is recorded and `onFinish` is never called. Without it, the button
   * is not offered.
   */
  onAbandon?: () => void;
  onAttemptFinalized: (attempt: QuizAttempt) => void;
  /**
   * `unanswered` is non-zero only when the exam clock ran out: those questions
   * have no attempt and must not be recorded anywhere.
   */
  onFinish: (attempts: QuizAttempt[], outcome: QuizOutcome) => void;
  onSessionChange: (session: QuizSessionState) => void;
  /**
   * A mock exam (lib/mock-exams.ts): `list` is then a virtual list already in
   * question order, split into parts that each have their own clock, rather
   * than one pace per question. It is answered blind, can be paused and
   * stopped (with a score), and has no « Je ne sais pas ». Only with mode
   * "exam".
   */
  examPlan?: ExamPlan;
}

export interface ExamPlan {
  /** « Examen blanc 1 »…, shown as the run's heading. */
  title: string;
  /** The timed parts, in order; their counts add up to the list's length. */
  sections: ExamSection[];
  /** Keep the list's order (a numbered mock) or shuffle it within each part (the full exam). */
  ordered: boolean;
  /**
   * A course's exam (lib/course-exams.ts): questions leaning on shared data,
   * shown above them, every authored option offered, and « Passer » to leave a
   * question for the end, as one does on paper.
   */
  course?: { contexts: ReadonlyMap<string, ExamBlock[]> };
}

/** The options of a choice question; a course's exam offers all of its own. */
const optionsFor = (
  item: VocabularyItem,
  list: WordList,
  direction: QuizDirection,
  examPlan?: ExamPlan
): string[] =>
  examPlan?.course ? courseExamOptions(item) : buildOptions(item, list.items, direction);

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
 * Graded without interruption: « Me tester » and « Chrono examen » (mock exams
 * included) get no in-session retry (lib/quiz-retry.ts) and no every-ten-words
 * toast. Whether « J'avais raison » is offered is a separate question
 * (`allowsSelfCorrection`, lib/quiz-modes.ts): only the exam modes lack it.
 */
const isAssessment = (mode: QuizMode): boolean => mode === "test" || mode === "exam";

/** The timed mode, asked as multiple choice wherever a card allows it. */
const isTimedExam = (mode: QuizMode): boolean => mode === "exam";

/**
 * Whether a run gets a word of encouragement every ten words. Practice modes
 * only: the assessments are kept as close to the real exam as possible — no
 * interruption, however friendly.
 */
const encouragesEveryTenWords = (mode: QuizMode): boolean => !isAssessment(mode);

/**
 * The exam pacing a run uses, or null for every untimed mode: the official
 * pace of the list's section when it has its own (lib/exams.ts `examPaceFor`).
 */
const examPaceForRun = (list: WordList, mode: QuizMode): ExamPace | null =>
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
  if (isTimedExam(mode)) {
    return choiceAvailable ? "choice" : "written";
  }

  return index % 2 === 0 && choiceAvailable ? "choice" : "written";
};

const buildQuestions = (
  list: WordList,
  mode: QuizMode,
  direction: QuizDirection,
  examPlan?: ExamPlan
): BuiltQuestion[] => {
  const now = new Date().toISOString();
  const examPace = examPaceForRun(list, mode);
  const reviewItems = mode === "test" ? getReviewItems(list.items, now) : [];
  // A mock exam's list is already the exam, in official order
  // (lib/mock-exams.ts): asked as is, never reordered by the SRS.
  const items = examPlan
    ? examPlan.ordered
      ? list.items
      : shuffleWithinSections(list.items, examPlan.sections)
    : examPace
      ? getExamSeries(list.items, examPace.seriesLength, now)
      : reviewItems.length
        ? reviewItems
        : getSessionItems(list.items, mode, now);

  return items.map((item, index) => {
    const promptAnswer = describePromptAnswer(item, direction);
    // Per card: distinct answers on the graded side, not card count (four
    // cards sharing three translations cannot fill four options), and cloze
    // cards draw on the list's words rather than the direction's side. Cards
    // with authored options always support choice; restatement ones and those
    // whose answer carries maths/code markup require it.
    const type = getQuestionType(
      mode,
      index,
      supportsChoice(item, list.items, direction),
      answerRequiresChoice(item, direction)
    );

    return {
      item,
      type,
      options:
        type === "choice" ? optionsFor(item, list, direction, examPlan) : undefined,
      ...promptAnswer
    };
  });
};

const hydrateQuestions = (
  list: WordList,
  session: QuizSessionState | null,
  examPlan?: ExamPlan
): BuiltQuestion[] => {
  if (!session?.questions.length) {
    return [];
  }

  // The saved run's direction governs prompts/answers, not the current toggle.
  const direction: QuizDirection = session.direction ?? "forward";
  const itemsById = new Map(list.items.map((item) => [item.id, item]));

  return session.questions.flatMap((question) => {
    const item = itemsById.get(question.itemId);

    if (!item) {
      return [];
    }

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
        supportsChoice(item, list.items, direction));
    const options = optionsUsable
      ? question.options
      : rebuildChoice
        ? optionsFor(item, list, direction, examPlan)
        : undefined;

    return [{
      item,
      type: options ? ("choice" as const) : ("written" as const),
      options,
      ...promptAnswer,
      ...(question.retry ? { retry: true } : {})
    }];
  });
};

const createInitialState = (
  list: WordList,
  mode: QuizMode,
  session: QuizSessionState | null,
  direction: QuizDirection,
  examPlan?: ExamPlan
) => {
  // A resumed run keeps the direction it was started with; the toggle only
  // affects fresh runs. Sessions without the field predate directions.
  const effectiveDirection = session ? session.direction ?? "forward" : direction;
  const savedQuestions = hydrateQuestions(list, session, examPlan);
  const questions = savedQuestions.length
    ? savedQuestions
    : buildQuestions(list, mode, effectiveDirection, examPlan);
  const validQuestionIds = new Set(questions.map((question) => question.item.id));
  const attempts =
    session?.attempts.filter((attempt) => validQuestionIds.has(attempt.itemId)) ?? [];
  const feedback =
    session?.feedback && validQuestionIds.has(session.feedback.itemId)
      ? session.feedback
      : null;
  // Questions whose card left the list since (deleted, or retired from the
  // bundle) are gone from `questions`: the place in the run moves up with them.
  const listIds = new Set(list.items.map((item) => item.id));
  const goneBefore = savedQuestions.length
    ? (session?.questions ?? [])
        .slice(0, session?.index ?? 0)
        .filter((question) => !listIds.has(question.itemId)).length
    : 0;
  const safeIndex =
    session && questions.length
      ? Math.min(Math.max(0, session.index - goneBefore), questions.length - 1)
      : 0;
  // Exam mode: a run resuming its saved questions keeps its absolute deadline
  // (the clock kept running while away); a fresh or rebuilt series gets the
  // whole budget from now. A mock exam is timed per part: the budget is the
  // current part's.
  const examPace = examPaceForRun(list, mode);
  const deadline =
    examPlan && mode === "exam"
      ? resolveDeadline({
          savedDeadline: session?.deadline,
          resumesSavedQuestions: savedQuestions.length > 0,
          questionCount: 1,
          secondsPerQuestion:
            examPlan.sections[sectionIndexOf(examPlan.sections, safeIndex)]?.seconds ?? 0,
          now: Date.now()
        })
      : examPace
        ? resolveDeadline({
            savedDeadline: session?.deadline,
            resumesSavedQuestions: savedQuestions.length > 0,
            questionCount: questions.length,
            secondsPerQuestion: examPace.secondsPerQuestion,
            now: Date.now()
          })
        : undefined;

  // A paused mock stays paused across a reload (or a ✕).
  const pausedRemaining =
    examPlan && savedQuestions.length > 0 ? session?.pausedRemaining : undefined;

  return {
    attempts,
    deadline,
    pausedRemaining,
    direction: effectiveDirection,
    feedback,
    index: safeIndex,
    questions,
    selectedAnswer: session?.selectedAnswer ?? "",
    typedAnswer: session?.typedAnswer ?? ""
  };
};

const serializeQuestions = (questions: BuiltQuestion[]) =>
  questions.map((question) => ({
    itemId: question.item.id,
    type: question.type,
    options: question.options,
    ...(question.retry ? { retry: true } : {})
  }));

const retryKeys = (questions: BuiltQuestion[]) =>
  questions.map((question) => ({
    itemId: question.item.id,
    retry: question.retry
  }));

export function QuizRunner({
  direction,
  initialSession,
  list,
  mode,
  onBack,
  onAbandon,
  onAttemptFinalized,
  onFinish,
  onSessionChange,
  examPlan
}: QuizRunnerProps) {
  const messages = useMessages();
  const dirOf = useCardDir();
  const explanationDirOf = useExplanationDir();
  const fieldDirOf = useFieldDir();
  const [sessionState, setSessionState] = useState(() =>
    createInitialState(list, mode, initialSession, direction, examPlan)
  );
  const {
    attempts,
    deadline,
    pausedRemaining,
    direction: sessionDirection,
    feedback,
    index,
    questions,
    selectedAnswer,
    typedAnswer
  } = sessionState;
  const current = questions[index];

  // 0 until mounted on a speech-capable browser; bumps once voices load.
  const speechVersion = useSpeechVoices();
  const speechLangs = resolveSpeechLangs(list.language);
  const motivation = useMotivationToast();
  // Direction-aware prompt language: forward prompts are words, reverse
  // prompts are translations. Cloze prompts are sentences that the item's
  // word completes, so they share the word side's language (the bundled
  // cloze sentences are English in the "English / Hebrew" lists). So do
  // restatement prompts: the sentence and its restatements are one language.
  const promptLang = current
    ? speechLangOf(
        list,
        current.prompt,
        current.isCloze || current.isRestatement || sessionDirection !== "reverse"
          ? speechLangs.word
          : speechLangs.translation
      )
    : undefined;

  // altAnswers are alternatives for the translation side, so they apply only
  // when the graded answer IS the translation: forward, non-cloze questions.
  // Reverse, cloze and restatement questions grade against item.word, where
  // translation alternatives must not count.
  const altAnswersFor = (question: BuiltQuestion) =>
    sessionDirection === "forward" && !question.isCloze && !question.isRestatement
      ? question.item.altAnswers
      : undefined;

  // The card's tags tell the checker which leading word a typed answer may
  // carry (« la capacité » on a « nom », « to achieve » on a « verbe »). Never
  // on a gap-fill: there the answer fills a blank inside a sentence, where an
  // added article would be a different sentence.
  const checkOptionsFor = (question: BuiltQuestion) =>
    question.isCloze ? undefined : { tags: question.item.tags };

  // The run these props describe. The useState initializer already built it,
  // so the effect below rebuilds only when one of them really changes — not
  // on mount, and not on React's development-mode effect replay either, which
  // would otherwise reshuffle the questions and re-arm `finishedRef` after an
  // expired exam already finished (two history entries, a pending answer
  // recorded twice).
  const runKeyRef = useRef({ direction, initialSession, listId: list.id, mode });
  // A run ends only once: the exam clock can fire after a "Terminer" that
  // already left. Re-armed only when the run itself is rebuilt.
  const finishedRef = useRef(false);

  useEffect(() => {
    const previous = runKeyRef.current;
    if (
      previous.direction === direction &&
      previous.initialSession === initialSession &&
      previous.listId === list.id &&
      previous.mode === mode
    ) {
      return;
    }

    runKeyRef.current = { direction, initialSession, listId: list.id, mode };
    finishedRef.current = false;
    setSessionState(createInitialState(list, mode, initialSession, direction, examPlan));
    // Progress updates replace the list object; resetting here would restart the quiz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, initialSession, list.id, mode]);

  const toSession = (state: typeof sessionState): QuizSessionState => ({
    attempts: state.attempts,
    ...(state.deadline ? { deadline: state.deadline } : {}),
    ...(state.pausedRemaining !== undefined
      ? { pausedRemaining: state.pausedRemaining }
      : {}),
    direction: state.direction,
    feedback: state.feedback,
    index: state.index,
    listId: list.id,
    mode,
    questions: serializeQuestions(state.questions),
    selectedAnswer: state.selectedAnswer,
    typedAnswer: state.typedAnswer,
    updatedAt: new Date().toISOString()
  });

  useEffect(() => {
    if (!questions.length) {
      return;
    }

    onSessionChange(toSession(sessionState));
    // sessionState is the source; its fields are listed so the effect runs
    // exactly when one of them changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    attempts,
    deadline,
    pausedRemaining,
    feedback,
    index,
    list.id,
    mode,
    onSessionChange,
    questions,
    selectedAnswer,
    sessionDirection,
    typedAnswer
  ]);

  // Arrow keys move within the radiogroup and select as they go, which is the
  // expected behaviour for radios and keeps aria-checked in step with focus.
  const moveChoiceFocus = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    optionIndex: number
  ) => {
    const options = current?.options;
    if (!options?.length) {
      return;
    }

    // The grid reads in the page's direction: in Hebrew its two columns are
    // mirrored, so left and right swap (up and down never do). The group's
    // direction, not the button's: an option is dir="auto" and may be Latin.
    const group = event.currentTarget.parentElement;
    const rtl = group ? getComputedStyle(group).direction === "rtl" : false;
    const step = arrowKeyStep(event.key, rtl);
    if (!step) {
      return;
    }

    event.preventDefault();
    const nextIndex = (optionIndex + step + options.length) % options.length;
    setSessionState((value) => ({
      ...value,
      selectedAnswer: options[nextIndex]
    }));

    const buttons = group?.querySelectorAll<HTMLButtonElement>("[role='radio']");
    buttons?.[nextIndex]?.focus();
  };

  // The clock ticks once a second at most, so between the deadline and the
  // next tick an answer could still slip in: check the deadline itself.
  const paused = pausedRemaining !== undefined;
  const deadlinePassed = () =>
    Boolean(!paused && deadline && isExpired(deadline, Date.now()));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }

    if (!current || feedback || paused) {
      return;
    }

    const userAnswer = current.type === "choice" ? selectedAnswer : typedAnswer;
    if (!userAnswer.trim()) {
      return;
    }

    const attempt: QuizAttempt = {
      itemId: current.item.id,
      questionType: current.type,
      prompt: current.prompt,
      correctAnswer: current.answer,
      userAnswer,
      // Choice options are verbatim strings; written answers get tolerant matching.
      isCorrect:
        current.type === "choice"
          ? userAnswer === current.answer
          : checkAnswer(
              userAnswer,
              current.answer,
              altAnswersFor(current),
              checkOptionsFor(current)
            ).verdict === "correct",
      options: current.options
    };

    // A retry's answer is shown but never recorded: the first answer to this
    // card already went to the SRS and the score.
    setSessionState((value) => ({
      ...value,
      attempts: current.retry ? value.attempts : [...value.attempts, attempt],
      feedback: attempt
    }));
  };

  // « Je ne sais pas »: an honest miss, recorded like any other wrong answer
  // (same guards, same state update) plus `dontKnow`, which sends the card
  // back to the start of its schedule. Whatever was typed or selected is
  // dropped, so the feedback shows only the right answer.
  const handleDontKnow = () => {
    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }

    if (!current || feedback || paused) {
      return;
    }

    const attempt: QuizAttempt = {
      itemId: current.item.id,
      questionType: current.type,
      prompt: current.prompt,
      correctAnswer: current.answer,
      userAnswer: "",
      isCorrect: false,
      dontKnow: true,
      options: current.options
    };

    setSessionState((value) => ({
      ...value,
      attempts: current.retry ? value.attempts : [...value.attempts, attempt],
      feedback: attempt,
      selectedAnswer: "",
      typedAnswer: ""
    }));
  };

  // Both ways a run ends (the last "Next", or the exam clock) go through here.
  const finalizePending = () => {
    if (current?.retry) {
      return attempts;
    }

    const latestAttempts =
      feedback && !attempts.some((attempt) => attempt.itemId === feedback.itemId)
        ? [...attempts, feedback]
        : attempts;

    if (feedback) {
      onAttemptFinalized(feedback);
    }

    return latestAttempts;
  };

  const finish = (latestAttempts: QuizAttempt[], timedOut: boolean, stopped = false) => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;

    const answeredIds = new Set(latestAttempts.map((attempt) => attempt.itemId));
    onFinish(latestAttempts, {
      // Only the clock (and, in a mock, a part running out or « Arrêter »)
      // leaves questions behind; they get no attempt, so no SRS update and no
      // testHistory attempt.
      unanswered:
        timedOut || stopped || examPlan
          ? questions.filter((question) => !answeredIds.has(question.item.id)).length
          : 0,
      timedOut,
      ...(stopped ? { stopped } : {})
    });
  };

  // A part of a mock starts paused on its full budget: the student starts its
  // clock (« Commencer la partie »), as between the parts of the real exam.
  const startOfPart = (partIndex: number) =>
    examPlan ? examPlan.sections[partIndex].seconds * 1000 : 0;

  // The tick and the visibility handler can both report the same expiry
  // before a re-render: handle each deadline once.
  const handledDeadlineRef = useRef<number | undefined>(undefined);

  // Time-up. An answer already checked but not yet "Next"-ed counts as
  // answered, so it is finalized exactly as "Next" would have done. In a mock,
  // only the part is over: its unanswered questions are lost, and the next
  // part waits for the student.
  const handleTimeUp = () => {
    if (finishedRef.current || handledDeadlineRef.current === deadline) {
      return;
    }
    handledDeadlineRef.current = deadline;
    const latestAttempts = finalizePending();
    const nextStart = examPlan ? nextSectionStart(examPlan.sections, index) : null;

    if (examPlan && nextStart !== null && nextStart < questions.length) {
      setSessionState((value) => ({
        ...value,
        attempts: latestAttempts,
        feedback: null,
        index: nextStart,
        pausedRemaining: startOfPart(sectionIndexOf(examPlan.sections, nextStart)),
        selectedAnswer: "",
        typedAnswer: ""
      }));
      return;
    }

    finish(latestAttempts, true);
  };

  // The interval below outlives renders; it always calls the latest handler.
  const timeUpRef = useRef(handleTimeUp);
  useEffect(() => {
    timeUpRef.current = handleTimeUp;
  });

  const [clockNow, setClockNow] = useState(() => Date.now());

  // « Quitter l'examen » asks first. The clock keeps running behind the
  // dialog (it is an absolute deadline): if it runs out meanwhile, time-up
  // ends the run as usual and the dialog goes with the quiz view.
  const [confirmingQuit, setConfirmingQuit] = useState(false);
  // A mock exam has its own way out with a score (« Arrêter l’examen »).
  const canAbandon = isTimedExam(mode) && !examPlan && Boolean(onAbandon);

  const abandonRun = () => {
    setConfirmingQuit(false);
    if (finishedRef.current) {
      return;
    }
    // Time ran out between two ticks: the run already ended, so it ends as
    // time-up does rather than vanishing.
    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }
    // Never finished afterwards by the clock either.
    finishedRef.current = true;
    // An answer already checked counts, as on « Suivant » (« Les réponses
    // déjà validées restent comptées »); a mock exam's hook records nothing.
    finalizePending();
    onAbandon?.();
  };

  // A single pending timeout at a time, cleared on unmount. Each tick re-reads
  // Date.now() against the absolute deadline (no drift accumulates) and
  // schedules the next one for when the displayed second changes. A tab coming
  // back to the foreground ticks at once, since background timers are
  // throttled.
  useEffect(() => {
    if (!deadline || paused) {
      return;
    }

    let timeoutId: number | undefined;

    const tick = () => {
      window.clearTimeout(timeoutId);
      const now = Date.now();
      setClockNow(now);
      if (isExpired(deadline, now)) {
        timeUpRef.current();
        return;
      }
      timeoutId = window.setTimeout(
        tick,
        msUntilNextSecond(remainingMs(deadline, now))
      );
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tick();
      }
    };

    // Immediately too: a series whose deadline passed while away (reload,
    // "Retour") goes straight to the score.
    tick();
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [deadline, paused]);

  // The polite live region speaks twice at most (last minute, time-up). Its
  // text is set a moment after it changes rather than in the same commit, so
  // that resuming a run with under a minute left — region and text appearing
  // together — is still announced.
  const timerMessage =
    deadline && !paused ? timerAnnouncement(remainingMs(deadline, clockNow), messages) : "";
  const [timerLiveText, setTimerLiveText] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(() => setTimerLiveText(timerMessage), 150);
    return () => window.clearTimeout(timeout);
  }, [timerMessage]);

  const handleNext = () => {
    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }

    const latestAttempts = finalizePending();
    // Queued on "Next" rather than on "Valider", so that « J'avais raison »
    // can still clear the miss first.
    const nextQuestions = queuesRetry ? insertRetry(questions, index, buildRetry()) : questions;

    if (index === nextQuestions.length - 1) {
      finish(latestAttempts, false);
      return;
    }

    // Words done in this run = its recorded attempts: one per card answered,
    // « Je ne sais pas » included, retries never (they are not recorded). The
    // attempts are saved with the session, so the count survives a reload.
    // A retry adds nothing, so it cannot fire the same milestone twice. The
    // last question goes to the score screen instead, which has its own reward.
    if (encouragesEveryTenWords(mode) && !current?.retry) {
      motivation.celebrate(latestAttempts.length);
    }

    // A mock moving on to its next part: the time left on this one is not
    // carried over, and the next one waits for « Commencer la partie ».
    const entersPart =
      examPlan &&
      sectionIndexOf(examPlan.sections, index + 1) !==
        sectionIndexOf(examPlan.sections, index)
        ? sectionIndexOf(examPlan.sections, index + 1)
        : null;

    setSessionState((value) => ({
      ...value,
      feedback: null,
      // Same render snapshot as nextQuestions, which was built from it.
      index: index + 1,
      questions: nextQuestions,
      selectedAnswer: "",
      typedAnswer: "",
      ...(entersPart !== null ? { pausedRemaining: startOfPart(entersPart) } : {})
    }));
  };

  // « Passer » (a course's exam): the question goes to the end of the paper,
  // options and all, and the next one comes. Nothing is recorded.
  const canSkip = Boolean(examPlan?.course) && index < questions.length - 1;
  const skipQuestion = () => {
    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }
    setSessionState((value) => ({
      ...value,
      questions: [
        ...value.questions.slice(0, value.index),
        ...value.questions.slice(value.index + 1),
        value.questions[value.index]
      ],
      selectedAnswer: "",
      typedAnswer: ""
    }));
  };

  // Pause: the clock stops on what is left, and the question is hidden.
  const pauseExam = () => {
    if (!examPlan || paused || !deadline) {
      return null;
    }
    if (deadlinePassed()) {
      timeUpRef.current();
      return null;
    }
    const next = { ...sessionState, pausedRemaining: remainingMs(deadline, Date.now()) };
    setSessionState(next);
    return next;
  };

  const resumeExam = () => {
    if (pausedRemaining === undefined) {
      return;
    }
    setClockNow(Date.now());
    setSessionState((value) => ({
      ...value,
      deadline: Date.now() + (value.pausedRemaining ?? 0),
      pausedRemaining: undefined
    }));
  };

  // The ✕ in a mock pauses it: stepping out is not meant to cost exam time.
  // The paused session is saved now, since this view unmounts before its
  // effects could save it.
  const handleBack = () => {
    if (examPlan && !finishedRef.current) {
      const pausedState = pauseExam();
      if (pausedState) {
        onSessionChange(toSession(pausedState));
      }
    }
    onBack();
  };

  const [confirmingStop, setConfirmingStop] = useState(false);
  const stopExam = () => {
    setConfirmingStop(false);
    if (finishedRef.current) {
      return;
    }
    finish(finalizePending(), false, true);
  };

  const markCurrentAnswerCorrect = () => {
    if (
      !feedback ||
      feedback.isCorrect ||
      // Nothing was answered, so there is nothing to have been right about.
      feedback.dontKnow ||
      feedback.questionType !== "written" ||
      !allowsSelfCorrection(mode)
    ) {
      return;
    }

    const correctedAttempt: QuizAttempt = {
      ...feedback,
      isCorrect: true
    };
    // Defensive: a corrected answer is never also an admitted « je ne sais
    // pas » (the guard above already keeps those out).
    delete correctedAttempt.dontKnow;

    // A retry is not in `attempts`, and matching it by prompt and answer could
    // rewrite the card's first, recorded attempt.
    if (current?.retry) {
      setSessionState((value) => ({ ...value, feedback: correctedAttempt }));
      return;
    }

    setSessionState((value) => ({
      ...value,
      attempts: value.attempts.map((attempt) =>
        attempt === feedback ||
        (attempt.itemId === feedback.itemId &&
          attempt.prompt === feedback.prompt &&
          attempt.userAnswer === feedback.userAnswer)
          ? correctedAttempt
          : attempt
      ),
      feedback: correctedAttempt
    }));
  };

  // The card comes back later in this session when this answer is a miss.
  const queuesRetry = Boolean(
    current &&
      feedback &&
      shouldQueueRetry(retryKeys(questions), current.item.id, feedback.isCorrect, mode)
  );

  // Same card, same question type; choice options are drawn afresh so the
  // answer is not simply where it was last time.
  const buildRetry = (): BuiltQuestion => ({
    ...current,
    options:
      current.type === "choice"
        ? buildOptions(current.item, list.items, sessionDirection)
        : undefined,
    retry: true
  });

  // A mock exam is answered blind, like the real one: no verdict after each
  // question — the answer is recorded and the next question comes at once.
  // Everything is corrected on the score screen.
  const blind = Boolean(examPlan);
  const handleNextRef = useRef(handleNext);
  useEffect(() => {
    handleNextRef.current = handleNext;
  });
  useEffect(() => {
    if (blind && feedback) {
      handleNextRef.current();
    }
  }, [blind, feedback]);

  if (!current) {
    return (
      <section className="study-view">
        <header className="study-header">
          <IconButton className="study-exit" label={messages.quiz.exit} onClick={onBack}>
            <X size={20} aria-hidden="true" />
          </IconButton>
        </header>
        <div className="empty-state">
          <h2>{messages.quiz.empty.title}</h2>
          <p className="muted">{messages.quiz.empty.hint}</p>
        </div>
      </section>
    );
  }

  const timeLeft = paused
    ? pausedRemaining
    : deadline
      ? remainingMs(deadline, clockNow)
      : null;
  const partIndex = examPlan ? sectionIndexOf(examPlan.sections, index) : 0;
  const part = examPlan?.sections[partIndex];
  const showsParts = Boolean(examPlan && examPlan.sections.length > 1);
  // Paused on a part's first question with its whole budget: the part has not
  // started yet (it waits for « Commencer la partie »).
  const betweenParts = Boolean(
    examPlan &&
      part &&
      paused &&
      partIndex > 0 &&
      index === sectionStart(examPlan.sections, partIndex) &&
      (pausedRemaining ?? 0) >= part.seconds * 1000
  );
  const unansweredCount =
    questions.length -
    new Set([...attempts, ...(feedback ? [feedback] : [])].map((a) => a.itemId)).size;

  // Time is up: the score view is on its way (see the interval above); never
  // show, even for a frame, a question that can no longer be answered.
  if (timeLeft === 0) {
    return null;
  }

  const answered = Boolean(feedback);
  const canMarkRight =
    Boolean(feedback) &&
    !feedback?.isCorrect &&
    !feedback?.dontKnow &&
    feedback?.questionType === "written" &&
    // Not in the exam modes (graded like the real exam); « Me tester » has it.
    allowsSelfCorrection(mode);
  const canSubmit =
    current.type === "choice" ? Boolean(selectedAnswer) : Boolean(typedAnswer.trim());

  // Recomputed at render (pure and deterministic), so the QuizAttempt schema
  // and saved sessions stay unchanged. A « je ne sais pas » has nothing to
  // compare, so it gets no diff. Same alternatives and options as the
  // verdict, so the two never disagree: a leading word the checker allows is
  // not shown as a mistake, and each piece of a typed list is compared with
  // its own synonym.
  const wordDiff =
    feedback && !feedback.isCorrect && feedback.questionType === "written" && !feedback.dontKnow
      ? diffTypedAnswer(
          feedback.userAnswer,
          feedback.correctAnswer,
          altAnswersFor(current),
          checkOptionsFor(current)
        )
      : null;
  // What the card says beyond its answer, once the question is answered. Not in
  // a timed run (mock exams included): the clock would pay for the reading.
  const explanation =
    feedback && !isTimedExam(mode)
      ? [current.item.note, current.item.example].filter((text): text is string =>
          Boolean(text?.trim())
        )
      : [];
  const dontKnowNote = feedback?.dontKnow
    ? // A retry is never recorded, so it does not reset anything; nor is
      // anything of a mock exam.
      current.retry
      ? messages.quiz.verdict.dontKnowRetry
      : messages.quiz.verdict.dontKnow
    : null;

  // What a screen reader hears after each check: the verdict, the expected
  // answer when it was missed, and where we are in the deck. Empty between
  // questions so the next verdict always registers as a change.
  // A blind mock never says whether an answer was right, not even here.
  const liveAnnouncement = blind
    ? ""
    : feedback
    ? [
        feedback.isCorrect
          ? messages.quiz.announce.correct
          : feedback.dontKnow
            ? messages.quiz.announce.dontKnow(
                plainText(feedback.correctAnswer, messages),
                dontKnowNote ?? ""
              )
            : messages.quiz.announce.incorrect(plainText(feedback.correctAnswer, messages)),
        messages.quiz.announce.position(index + 1, questions.length, Boolean(current.retry))
      ].join(" ")
    : "";

  return (
    <section className="study-view quiz-view" aria-labelledby="quiz-title">
      <header className="study-header">
        {/* The ✕ steps out: « Chrono examen » resumes later where it was, and
            a mock exam is paused first (handleBack). */}
        <IconButton className="study-exit" label={messages.quiz.exit} onClick={handleBack}>
          <X size={20} aria-hidden="true" />
        </IconButton>
        {canAbandon ? (
          // In the header, away from the answers: a stray tap while answering
          // cannot reach it, and it asks before anything happens anyway.
          <Button
            className="exam-quit"
            variant="outline"
            size="sm"
            icon={<LogOut size={16} aria-hidden="true" className="icon-mirror" />}
            onClick={() => setConfirmingQuit(true)}
          >
            {messages.quiz.header.quitExam}
          </Button>
        ) : null}
        {/* A mock exam shows which one it is and which part; otherwise the
            names are kept for assistive technology (the h1 names the view) and
            the exercise speaks for itself on screen. */}
        <div className={examPlan ? "exam-heading" : "sr-only"}>
          <p className={examPlan ? "eyebrow" : undefined} dir={dirOf(list.title)}>
            {list.title}
          </p>
          <h1 id="quiz-title">{examPlan?.title ?? messages.quiz.modeTitles[mode]}</h1>
          {showsParts && part ? (
            <p className="exam-part">
              {messages.quiz.header.part(
                partIndex + 1,
                examPlan?.sections.length ?? 0,
                part.label
              )}
            </p>
          ) : null}
        </div>
        <div className="study-meta">
          <NiqqudToggle items={list.items} compact />
          {timeLeft !== null ? (
            // role="timer" is implicitly aria-live="off": the per-second text
            // is not read out. The polite region below speaks twice instead.
            <span
              className={cx(
                "exam-timer",
                !paused && isUrgent(timeLeft) && "exam-timer-urgent",
                paused && "exam-timer-paused"
              )}
              role="timer"
              aria-label={messages.quiz.header.timerLabel(formatCountdown(timeLeft))}
            >
              <Clock size={16} aria-hidden="true" />
              {formatCountdown(timeLeft)}
            </span>
          ) : null}
          <span className="study-count">
            {index + 1} / {questions.length}
          </span>
          {examPlan && !paused ? (
            <Button
              variant="secondary"
              size="sm"
              icon={<Pause size={16} />}
              onClick={pauseExam}
              className="exam-pause-button"
            >
              <span className="exam-pause-label">{messages.quiz.header.pause}</span>
            </Button>
          ) : null}
        </div>
      </header>

      {timeLeft !== null ? (
        // Mounted with the timer, empty until the last minute: its text then
        // changes once, so it is announced once.
        <p className="sr-only" aria-live="polite">
          {timerLiveText}
        </p>
      ) : null}

      <MotivationToast message={motivation.message} onDismiss={motivation.dismiss} />

      {/* Mounted for the whole quiz, empty until there is something to say.
          A live region created in the same commit as its content is not
          reliably announced — the region has to already exist for the
          insertion to register as a change. */}
      <p className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </p>

      {examPlan && paused ? (
        <div className="question-card exam-paused">
          <Mascot size={64} mood={betweenParts ? "happy" : "neutral"} />
          {betweenParts && part ? (
            <>
              <p className="eyebrow">
                {messages.quiz.paused.partIntro(partIndex + 1, examPlan.sections.length)}
              </p>
              <h2>{part.label}</h2>
              <p className="muted">
                {messages.quiz.paused.partRules(
                  part.count,
                  formatExamDuration(part.seconds, messages)
                )}
              </p>
            </>
          ) : (
            <>
              <h2>{messages.quiz.paused.title}</h2>
              <p className="muted">
                {showsParts
                  ? messages.quiz.paused.clockStoppedPart(formatCountdown(pausedRemaining ?? 0))
                  : messages.quiz.paused.clockStopped(formatCountdown(pausedRemaining ?? 0))}
              </p>
            </>
          )}
          <div className="quiz-actions">
            <Button
              type="button"
              variant="ghost"
              icon={<Square size={15} />}
              onClick={() => setConfirmingStop(true)}
            >
              {messages.quiz.stopExam.action}
            </Button>
            <Button type="button" icon={<Play size={16} />} onClick={resumeExam}>
              {betweenParts ? messages.quiz.paused.startPart : messages.quiz.paused.resume}
            </Button>
          </div>
        </div>
      ) : (
        <form className="question-card" onSubmit={handleSubmit}>
          {current.retry ? (
            <p className="quiz-retry-badge">
              <RotateCcw size={14} aria-hidden="true" />
              {messages.quiz.retryBadge}
            </p>
          ) : null}
          {examPlan?.course?.contexts.has(current.item.id) ? (
            <ExamContext
              blocks={examPlan.course.contexts.get(current.item.id) ?? []}
              earlier={earlierPrompts(
                list.items,
                examPlan.course.contexts,
                questions.slice(0, index).map((question) => question.item.id),
                current.item.id
              )}
            />
          ) : null}
          <p className="eyebrow">
            {current.isCloze
              ? messages.quiz.eyebrow.cloze
              : current.isRestatement
                ? authoredChoiceEyebrow(authoredChoiceKind(current.answer, list), messages)
                : current.type === "choice"
                  ? sessionDirection === "reverse"
                    ? messages.quiz.eyebrow.chooseWord
                    : hasFigure(current.answer)
                      ? messages.quiz.eyebrow.chooseCurve
                      : isFormulaText(current.answer)
                        ? messages.quiz.eyebrow.chooseFormula
                        : messages.quiz.eyebrow.chooseTranslation
                  : sessionDirection === "reverse"
                    ? messages.quiz.eyebrow.typeWord
                    : messages.quiz.eyebrow.typeTranslation}
          </p>
          <div className="quiz-prompt">
            <h2
              className={cx(
                current.isCloze && "cloze-prompt",
                current.isRestatement && "restatement-prompt"
              )}
              dir={dirOf(current.prompt)}
            >
              <RichText text={current.prompt} />
            </h2>
            {/* Maths and code are never read aloud: TeX source is no speech. */}
            {speechVersion > 0 &&
            promptLang &&
            canSpeak(promptLang) &&
            !hasRichMarkup(current.prompt) ? (
              <IconButton
                label={messages.quiz.listen(current.prompt)}
                onClick={() => speak(current.prompt, promptLang)}
              >
                <Volume2 size={17} />
              </IconButton>
            ) : null}
          </div>

          {current.type === "choice" ? (
            // A radiogroup, not a group of toggles: exactly one answer can be
            // chosen. That also makes the whole set one Tab stop, with arrow
            // keys moving between options, instead of four separate stops.
            <div
              className={cx(
                "choice-grid",
                current.isRestatement && "choice-grid-sentences",
                examPlan?.course && "choice-grid-exam"
              )}
              role="radiogroup"
              aria-label={messages.quiz.optionsLabel}
            >
              {current.options?.map((option, optionIndex) => {
                const selected = selectedAnswer === option;
                // Roving tabindex: the selected option is the group's entry
                // point, falling back to the first when nothing is chosen yet.
                const isTabStop = selectedAnswer ? selected : optionIndex === 0;

                return (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    dir={dirOf(option)}
                    tabIndex={isTabStop ? 0 : -1}
                    className={cx(
                      "choice-option",
                      selected && "choice-option-selected",
                      !blind && answered && option === current.answer && "choice-option-correct",
                      !blind &&
                        answered &&
                        selected &&
                        option !== current.answer &&
                        "choice-option-wrong"
                    )}
                    disabled={answered}
                    onKeyDown={(event) => moveChoiceFocus(event, optionIndex)}
                    onClick={() =>
                      setSessionState((value) => ({
                        ...value,
                        selectedAnswer: option
                      }))
                    }
                  >
                    <Circle size={15} aria-hidden="true" />
                    <span className="choice-option-label">
                      <RichText text={option} />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <label className="field quiz-answer" htmlFor="written-answer">
              <span>{messages.quiz.answerField}</span>
              <input
                id="written-answer"
                dir={fieldDirOf(typedAnswer)}
                value={typedAnswer}
                disabled={answered}
                autoComplete="off"
                onChange={(event) =>
                  setSessionState((value) => ({
                    ...value,
                    typedAnswer: event.target.value
                  }))
                }
              />
            </label>
          )}

          {feedback && !blind ? (
            <div
              className={cx(
                "answer-feedback",
                feedback.isCorrect ? "correct" : "wrong",
                feedback.dontKnow && "dont-know"
              )}
            >
              <Mascot
                size={40}
                mood={feedback.isCorrect ? "happy" : feedback.dontKnow ? "neutral" : "oops"}
              />
              <span className="answer-feedback-text">
                <span>
                  {feedback.isCorrect ? (
                    messages.quiz.verdict.correct
                  ) : (
                    <TaggedText
                      text={messages.quiz.verdict.answerIs}
                      tags={{
                        1: () => (
                          <Isolate text={feedback.correctAnswer}>
                            <RichText text={feedback.correctAnswer} />
                          </Isolate>
                        )
                      }}
                    />
                  )}
                </span>
                {dontKnowNote ? (
                  <span className="answer-feedback-note">{dontKnowNote}</span>
                ) : null}
              </span>
            </div>
          ) : null}

          {wordDiff && !blind ? <AnswerWordDiff entries={wordDiff} /> : null}

          {explanation.length ? (
            <div className="answer-explanation">
              {explanation.map((text, position) => (
                <p key={position} dir={explanationDirOf(text)}>
                  <RichText text={text} />
                </p>
              ))}
            </div>
          ) : null}

          <div className="quiz-actions">
            {!answered ? (
              <>
                {/* Before « Valider » in the DOM so it is not the button Enter
                    lands on; type="button" keeps Enter in the field submitting.
                    Not in a mock exam: the real one has no such button. */}
                {examPlan ? null : (
                  <Button type="button" variant="outline" onClick={handleDontKnow}>
                    {messages.quiz.actions.dontKnow}
                  </Button>
                )}
                {canSkip ? (
                  <Button type="button" variant="outline" onClick={skipQuestion}>
                    {messages.quiz.actions.skip}
                  </Button>
                ) : null}
                <Button type="submit" disabled={!canSubmit}>
                  {messages.quiz.actions.validate}
                </Button>
              </>
            ) : (
              <>
                {canMarkRight ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={markCurrentAnswerCorrect}
                  >
                    {messages.quiz.actions.iWasRight}
                  </Button>
                ) : null}
                <Button type="button" onClick={handleNext}>
                  {index === questions.length - 1 && !queuesRetry
                    ? messages.quiz.actions.finish
                    : messages.quiz.actions.next}
                </Button>
              </>
            )}
          </div>
          {examPlan ? (
            <button
              type="button"
              className="exam-stop-link"
              onClick={() => setConfirmingStop(true)}
            >
              {messages.quiz.stopExam.action}
            </button>
          ) : null}
        </form>
      )}

      {examPlan ? (
        <Modal
          open={confirmingStop}
          title={messages.quiz.stopExam.title}
          onClose={() => setConfirmingStop(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmingStop(false)}>
                {messages.quiz.stopExam.keepGoing}
              </Button>
              <Button variant="danger" onClick={stopExam}>
                {messages.quiz.stopExam.confirm}
              </Button>
            </>
          }
        >
          <p>
            {messages.quiz.stopExam.lead}{" "}
            {unansweredCount > 0 ? messages.quiz.stopExam.unanswered(unansweredCount) : ""}
          </p>
        </Modal>
      ) : null}

      {canAbandon ? (
        <Modal
          open={confirmingQuit}
          title={messages.quiz.quitExam.title}
          onClose={() => setConfirmingQuit(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmingQuit(false)}>
                {messages.quiz.quitExam.keepGoing}
              </Button>
              <Button variant="danger" onClick={abandonRun}>
                {messages.quiz.quitExam.confirm}
              </Button>
            </>
          }
        >
          <p className="exam-quit-lead">{messages.quiz.quitExam.lead}</p>
          <p className="exam-quit-hint">{messages.quiz.quitExam.hint}</p>
        </Modal>
      ) : null}
    </section>
  );
}

// What each chip of the word diff means, in words: its tooltip, and the
// sentence a screen reader gets instead of the chips themselves.
const wordDiffLabel = (entry: WordDiff, messages: Messages): string => {
  switch (entry.kind) {
    case "match":
      return messages.quiz.diff.match(entry.expected);
    case "misspelled":
      return messages.quiz.diff.misspelled(entry.user, entry.expected);
    case "wrong":
      return messages.quiz.diff.wrong(entry.user, entry.expected);
    case "missing":
      return messages.quiz.diff.missing(entry.expected);
    case "extra":
      return messages.quiz.diff.extra(entry.user);
  }
};

// Word-by-word correction of a written miss, one chip per word, in reading
// order. The chips are visual only (aria-hidden): read aloud they would be a
// jumble of words, so a screen reader gets the same diff spelled out. The
// sentence carries its own dir, which keeps it out of the paragraph's
// dir="auto" resolution: the direction comes from the words themselves, so a
// Hebrew answer reads right to left.
function AnswerWordDiff({ entries }: { entries: WordDiff[] }) {
  const messages = useMessages();
  const locale = useLocale();

  return (
    <p className="answer-diff" dir="auto">
      <span className="answer-diff-words" aria-hidden="true">
        {entries.map((entry, entryIndex) => {
          const label = wordDiffLabel(entry, messages);

          switch (entry.kind) {
            case "match":
              return (
                <span key={entryIndex} className="diff-word diff-word-match" title={label}>
                  {entry.user}
                </span>
              );
            case "misspelled":
              return (
                <span
                  key={entryIndex}
                  className="diff-word diff-word-misspelled"
                  title={label}
                >
                  {/* What was typed, letter by letter: wrong letters in red,
                      extra ones struck, missing ones slotted in and
                      underlined. Then the word as it should be written. */}
                  <span className="diff-typed">
                    {entry.chars.map((segment, segmentIndex) => (
                      <span key={segmentIndex} className={`diff-${segment.kind}`}>
                        {segment.char}
                      </span>
                    ))}
                  </span>
                  <span className="diff-arrow" />
                  <span className="diff-word-expected">{entry.expected}</span>
                </span>
              );
            case "wrong":
              return (
                <span key={entryIndex} className="diff-word diff-word-wrong" title={label}>
                  <s>{entry.user}</s>
                  <span className="diff-word-expected">{entry.expected}</span>
                </span>
              );
            case "missing":
              return (
                <span key={entryIndex} className="diff-word diff-word-missing" title={label}>
                  {entry.expected}
                </span>
              );
            case "extra":
              return (
                <span key={entryIndex} className="diff-word diff-word-extra" title={label}>
                  {entry.user}
                </span>
              );
          }
        })}
      </span>
      {/* The sentence is in the interface's language: Hebrew reads right to
          left. */}
      <span className="sr-only" dir={locale === "he" ? "rtl" : "ltr"}>
        {messages.quiz.diff.spoken(entries.map((entry) => wordDiffLabel(entry, messages)))}
      </span>
    </p>
  );
}
