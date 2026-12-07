"use client";

import {
  FormEvent,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from "react";
import {
  CheckCircle2,
  Circle,
  CircleHelp,
  Clock,
  LogOut,
  RotateCcw,
  Volume2,
  X,
  XCircle
} from "lucide-react";
import { Button, IconButton, Modal, cx } from "@/components/ui";
import { MotivationToast, useMotivationToast } from "@/components/MotivationToast";
import { checkAnswer, diffWords, type WordDiff } from "@/lib/answer-matching";
import {
  buildOptions,
  hasAuthoredOptions,
  isRestatementItem,
  savedOptionsMatchCard,
  shuffle,
  supportsChoice
} from "@/lib/quiz-options";
import { getClozePrompt, isClozeText } from "@/lib/cloze";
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
import { insertRetry, shouldQueueRetry } from "@/lib/quiz-retry";
import { canSpeak, resolveSpeechLangs, speak } from "@/lib/speech";
import { useSpeechVoices } from "@/lib/useSpeechVoices";
import { isDue } from "@/lib/srs";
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
   * False for « Examen de test »: the run is never handed to
   * `onSessionChange` (no resumable session anywhere; a reload loses it), and
   * `initialSession` is ignored. Defaults to true.
   */
  persistSession?: boolean;
  /**
   * « Examen de test » only: the whole exam's time budget, in ms
   * (lib/mock-exam.ts `mockExamDurationMs`). The deadline is now + this.
   */
  timeLimitMs?: number;
  /**
   * Cards choice options may be drawn from, instead of the run's own list. The
   * mock exam passes every card of its exam: twenty drawn cards alone would
   * give thin, repetitive distractors.
   */
  distractorPool?: VocabularyItem[];
}

// Labels only — the keys are persisted (testHistory[].mode, and the
// "<listId>:<mode>" quiz-session storage keys).
const modeTitles: Record<QuizMode, string> = {
  written: "Quiz écrit",
  choice: "Choix multiple",
  mixed: "Test mixte",
  test: "Me tester",
  "full-review": "Révision complète",
  exam: "Chrono examen",
  "mock-exam": "Examen de test"
};

/**
 * Graded like the real thing: « Me tester », « Chrono examen » and « Examen
 * de test » offer no « J'avais raison » (and no retry, lib/quiz-retry.ts).
 */
const isAssessment = (mode: QuizMode): boolean =>
  mode === "test" || mode === "exam" || mode === "mock-exam";

/** The two timed modes, asked as multiple choice wherever a card allows it. */
const isTimedExam = (mode: QuizMode): boolean =>
  mode === "exam" || mode === "mock-exam";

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

  return shuffle(pool).sort((first, second) => {
    const firstDue = first.dueAt ? new Date(first.dueAt).getTime() : 0;
    const secondDue = second.dueAt ? new Date(second.dueAt).getTime() : 0;
    if (firstDue !== secondDue) {
      return firstDue - secondDue;
    }
    return getAdaptivePriority(second) - getAdaptivePriority(first);
  });
};

const getQuestionType = (
  mode: QuizMode,
  index: number,
  choiceAvailable: boolean,
  choiceOnly: boolean
): QuizQuestionType => {
  // A restatement card is never typed: choosing the sentence is the exercise.
  if (choiceOnly) {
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
  distractorPool: VocabularyItem[]
): BuiltQuestion[] => {
  const now = new Date().toISOString();
  const examPace = examPaceForRun(list, mode);
  // The mock exam's list is already the exam, drawn in blueprint order
  // (lib/mock-exam.ts): asked as is, never reordered by the SRS.
  const items =
    mode === "mock-exam"
      ? list.items
      : examPace
        ? getExamSeries(list.items, examPace.seriesLength, now)
        : getSessionItems(list.items, mode, now);

  return items.map((item, index) => {
    const promptAnswer = describePromptAnswer(item, direction);
    // Per card: distinct answers on the graded side, not card count (four
    // cards sharing three translations cannot fill four options), and cloze
    // cards draw on the list's words rather than the direction's side. Cards
    // with authored options always support choice; restatement ones require it.
    const type = getQuestionType(
      mode,
      index,
      supportsChoice(item, distractorPool, direction),
      promptAnswer.isRestatement
    );

    return {
      item,
      type,
      options:
        type === "choice" ? buildOptions(item, distractorPool, direction) : undefined,
      ...promptAnswer
    };
  });
};

const hydrateQuestions = (
  list: WordList,
  session: QuizSessionState | null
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
    // typed, gets fresh options whatever was saved.
    const optionsUsable =
      question.type === "choice" &&
      Boolean(question.options?.includes(promptAnswer.answer)) &&
      savedOptionsMatchCard(item, question.options ?? []);
    const rebuildChoice =
      promptAnswer.isRestatement ||
      (question.type === "choice" && hasAuthoredOptions(item));
    const options = optionsUsable
      ? question.options
      : rebuildChoice
        ? buildOptions(item, list.items, direction)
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
  options: { distractorPool: VocabularyItem[]; timeLimitMs?: number }
) => {
  // A resumed run keeps the direction it was started with; the toggle only
  // affects fresh runs. Sessions without the field predate directions.
  const effectiveDirection = session ? session.direction ?? "forward" : direction;
  const savedQuestions = hydrateQuestions(list, session);
  const questions = savedQuestions.length
    ? savedQuestions
    : buildQuestions(list, mode, effectiveDirection, options.distractorPool);
  const validQuestionIds = new Set(questions.map((question) => question.item.id));
  const attempts =
    session?.attempts.filter((attempt) => validQuestionIds.has(attempt.itemId)) ?? [];
  const feedback =
    session?.feedback && validQuestionIds.has(session.feedback.itemId)
      ? session.feedback
      : null;
  const safeIndex =
    session && questions.length
      ? Math.min(Math.max(0, session.index), questions.length - 1)
      : 0;
  // Exam mode: a run resuming its saved questions keeps its absolute deadline
  // (the clock kept running while away); a fresh or rebuilt series gets the
  // whole budget from now. The mock exam is never resumed: its clock always
  // starts now, with the whole exam's budget.
  const examPace = examPaceForRun(list, mode);
  const mockExamLimit =
    mode === "mock-exam" && options.timeLimitMs && options.timeLimitMs > 0
      ? options.timeLimitMs
      : null;
  const deadline = mockExamLimit
    ? Date.now() + mockExamLimit
    : examPace
      ? resolveDeadline({
          savedDeadline: session?.deadline,
          resumesSavedQuestions: savedQuestions.length > 0,
          questionCount: questions.length,
          secondsPerQuestion: examPace.secondsPerQuestion,
          now: Date.now()
        })
      : undefined;

  return {
    attempts,
    deadline,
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
  initialSession: initialSessionProp,
  list,
  mode,
  onBack,
  onAbandon,
  onAttemptFinalized,
  onFinish,
  onSessionChange,
  persistSession = true,
  timeLimitMs,
  distractorPool
}: QuizRunnerProps) {
  // Without persistence there is nothing to resume from.
  const initialSession = persistSession ? initialSessionProp : null;
  const choicePool = distractorPool ?? list.items;
  const [sessionState, setSessionState] = useState(() =>
    createInitialState(list, mode, initialSession, direction, {
      distractorPool: choicePool,
      timeLimitMs
    })
  );
  const {
    attempts,
    deadline,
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
    ? current.isCloze || current.isRestatement || sessionDirection !== "reverse"
      ? speechLangs.word
      : speechLangs.translation
    : undefined;

  // altAnswers are alternatives for the translation side, so they apply only
  // when the graded answer IS the translation: forward, non-cloze questions.
  // Reverse, cloze and restatement questions grade against item.word, where
  // translation alternatives must not count.
  const altAnswersFor = (question: BuiltQuestion) =>
    sessionDirection === "forward" && !question.isCloze && !question.isRestatement
      ? question.item.altAnswers
      : undefined;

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
    setSessionState(
      createInitialState(list, mode, initialSession, direction, {
        distractorPool: choicePool,
        timeLimitMs
      })
    );
    // Progress updates replace the list object; resetting here would restart the quiz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direction, initialSession, list.id, mode]);

  useEffect(() => {
    if (!persistSession || !questions.length) {
      return;
    }

    onSessionChange({
      attempts,
      ...(deadline ? { deadline } : {}),
      direction: sessionDirection,
      feedback,
      index,
      listId: list.id,
      mode,
      questions: serializeQuestions(questions),
      selectedAnswer,
      typedAnswer,
      updatedAt: new Date().toISOString()
    });
  }, [
    attempts,
    deadline,
    feedback,
    index,
    list.id,
    mode,
    onSessionChange,
    persistSession,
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

    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) {
      return;
    }

    event.preventDefault();
    const nextIndex = (optionIndex + step + options.length) % options.length;
    setSessionState((value) => ({
      ...value,
      selectedAnswer: options[nextIndex]
    }));

    const group = event.currentTarget.parentElement;
    const buttons = group?.querySelectorAll<HTMLButtonElement>("[role='radio']");
    buttons?.[nextIndex]?.focus();
  };

  // The clock ticks once a second at most, so between the deadline and the
  // next tick an answer could still slip in: check the deadline itself.
  const deadlinePassed = () => Boolean(deadline && isExpired(deadline, Date.now()));

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();

    if (deadlinePassed()) {
      timeUpRef.current();
      return;
    }

    if (!current || feedback) {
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
          : checkAnswer(userAnswer, current.answer, altAnswersFor(current)).verdict ===
            "correct",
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

    if (!current || feedback) {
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

  const finish = (latestAttempts: QuizAttempt[], timedOut: boolean) => {
    if (finishedRef.current) {
      return;
    }
    finishedRef.current = true;

    const answeredIds = new Set(latestAttempts.map((attempt) => attempt.itemId));
    onFinish(latestAttempts, {
      // Only the clock leaves questions behind; they get no attempt, so no
      // SRS update, no activity entry and no testHistory attempt.
      unanswered: timedOut
        ? questions.filter((question) => !answeredIds.has(question.item.id)).length
        : 0,
      timedOut
    });
  };

  // Time-up. An answer already checked but not yet "Next"-ed counts as
  // answered, so it is finalized exactly as "Next" would have done.
  const handleTimeUp = () => {
    if (finishedRef.current) {
      return;
    }
    finish(finalizePending(), true);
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
  const canAbandon = isTimedExam(mode) && Boolean(onAbandon);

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
    if (!deadline) {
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
  }, [deadline]);

  // The polite live region speaks twice at most (last minute, time-up). Its
  // text is set a moment after it changes rather than in the same commit, so
  // that resuming a run with under a minute left — region and text appearing
  // together — is still announced.
  const timerMessage = deadline ? timerAnnouncement(remainingMs(deadline, clockNow)) : "";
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

    setSessionState((value) => ({
      ...value,
      feedback: null,
      // Same render snapshot as nextQuestions, which was built from it.
      index: index + 1,
      questions: nextQuestions,
      selectedAnswer: "",
      typedAnswer: ""
    }));
  };

  const markCurrentAnswerCorrect = () => {
    if (
      !feedback ||
      feedback.isCorrect ||
      // Nothing was answered, so there is nothing to have been right about.
      feedback.dontKnow ||
      feedback.questionType !== "written" ||
      isAssessment(mode)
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
        ? buildOptions(current.item, choicePool, sessionDirection)
        : undefined,
    retry: true
  });

  if (!current) {
    return (
      <section className="study-view">
        <header className="study-header">
          <IconButton className="study-exit" label="Quitter l'exercice" onClick={onBack}>
            <X size={20} aria-hidden="true" />
          </IconButton>
        </header>
        <div className="empty-state">
          <h2>Aucune question</h2>
          <p className="muted">
            Ajoute des mots à cette liste pour pouvoir te tester dessus.
          </p>
        </div>
      </section>
    );
  }

  const timeLeft = deadline ? remainingMs(deadline, clockNow) : null;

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
    // Graded like the real thing: no self-correction in the assessments.
    !isAssessment(mode);
  const canSubmit =
    current.type === "choice" ? Boolean(selectedAnswer) : Boolean(typedAnswer.trim());

  // Recomputed at render (pure and deterministic), so the QuizAttempt schema
  // and saved sessions stay unchanged. A « je ne sais pas » has nothing to
  // compare, so it gets no diff.
  const feedbackCheck =
    feedback && feedback.questionType === "written" && !feedback.dontKnow
      ? checkAnswer(feedback.userAnswer, feedback.correctAnswer, altAnswersFor(current))
      : null;
  const wordDiff =
    feedback && !feedback.isCorrect && feedbackCheck
      ? diffWords(feedback.userAnswer, feedbackCheck.matchedAnswer)
      : null;
  const dontKnowNote = feedback?.dontKnow
    ? // A retry is never recorded, so it does not reset anything; nor is
      // anything of a mock exam.
      current.retry || mode === "mock-exam"
      ? "Pas de souci — regarde bien la réponse."
      : "Pas de souci — ce mot repart de zéro."
    : null;

  // What a screen reader hears after each check: the verdict, the expected
  // answer when it was missed, and where we are in the deck. Empty between
  // questions so the next verdict always registers as a change.
  const liveAnnouncement = feedback
    ? [
        feedback.isCorrect
          ? "Correct."
          : feedback.dontKnow
            ? `La réponse est ${feedback.correctAnswer}. ${dontKnowNote}`
            : `Incorrect. La réponse est ${feedback.correctAnswer}.`,
        `Question ${index + 1} sur ${questions.length}${current.retry ? ", à revoir" : ""}.`
      ].join(" ")
    : "";

  return (
    <section className="study-view quiz-view" aria-labelledby="quiz-title">
      <header className="study-header">
        {/* In « Chrono examen » the ✕ pauses (the series resumes later), but a
            mock exam is never saved: leaving it loses the whole run, so the ✕
            asks first, like « Quitter l'examen ». */}
        <IconButton
          className="study-exit"
          label="Quitter l'exercice"
          onClick={mode === "mock-exam" && canAbandon ? () => setConfirmingQuit(true) : onBack}
        >
          <X size={20} aria-hidden="true" />
        </IconButton>
        {canAbandon ? (
          // In the header, away from the answers: a stray tap while answering
          // cannot reach it, and it asks before anything happens anyway.
          <Button
            className="exam-quit"
            variant="outline"
            size="sm"
            icon={<LogOut size={16} aria-hidden="true" />}
            onClick={() => setConfirmingQuit(true)}
          >
            Quitter l&apos;examen
          </Button>
        ) : null}
        {/* Kept for assistive technology (the h1 names the view); on screen the
            exercise speaks for itself. */}
        <div className="sr-only">
          <p dir="auto">{list.title}</p>
          <h1 id="quiz-title">{modeTitles[mode]}</h1>
        </div>
        <div className="study-meta">
          {timeLeft !== null ? (
            // role="timer" is implicitly aria-live="off": the per-second text
            // is not read out. The polite region below speaks twice instead.
            <span
              className={cx("exam-timer", isUrgent(timeLeft) && "exam-timer-urgent")}
              role="timer"
              aria-label={`Temps restant : ${formatCountdown(timeLeft)}`}
            >
              <Clock size={16} aria-hidden="true" />
              {formatCountdown(timeLeft)}
            </span>
          ) : null}
          <span className="study-count">
            {index + 1} / {questions.length}
          </span>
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

      <form className="question-card" onSubmit={handleSubmit}>
        {current.retry ? (
          <p className="quiz-retry-badge">
            <RotateCcw size={14} aria-hidden="true" />
            À revoir — nouvel essai
          </p>
        ) : null}
        <p className="eyebrow">
          {current.isCloze
            ? "Complète la phrase"
            : current.isRestatement
              ? "Choisis la phrase de même sens"
              : current.type === "choice"
                ? sessionDirection === "reverse"
                  ? "Choisis le mot"
                  : "Choisis la traduction"
                : sessionDirection === "reverse"
                  ? "Tape le mot"
                  : "Tape la traduction"}
        </p>
        <div className="quiz-prompt">
          <h2
            className={cx(
              current.isCloze && "cloze-prompt",
              current.isRestatement && "restatement-prompt"
            )}
            dir="auto"
          >
            {current.prompt}
          </h2>
          {speechVersion > 0 && promptLang && canSpeak(promptLang) ? (
            <IconButton
              label={`Écouter « ${current.prompt} »`}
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
              current.isRestatement && "choice-grid-sentences"
            )}
            role="radiogroup"
            aria-label="Réponses proposées"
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
                  dir="auto"
                  tabIndex={isTabStop ? 0 : -1}
                  className={cx(
                    "choice-option",
                    selected && "choice-option-selected",
                    answered && option === current.answer && "choice-option-correct",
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
                  {option}
                </button>
              );
            })}
          </div>
        ) : (
          <label className="field quiz-answer" htmlFor="written-answer">
            <span>Réponse</span>
            <input
              id="written-answer"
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

        {feedback ? (
          <div
            className={cx(
              "answer-feedback",
              feedback.isCorrect ? "correct" : "wrong",
              feedback.dontKnow && "dont-know"
            )}
          >
            {feedback.isCorrect ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : feedback.dontKnow ? (
              <CircleHelp size={18} aria-hidden="true" />
            ) : (
              <XCircle size={18} aria-hidden="true" />
            )}
            <span className="answer-feedback-text">
              <span>
                {feedback.isCorrect ? "Correct" : `Réponse : ${feedback.correctAnswer}`}
              </span>
              {dontKnowNote ? (
                <span className="answer-feedback-note">{dontKnowNote}</span>
              ) : null}
            </span>
          </div>
        ) : null}

        {wordDiff ? <AnswerWordDiff entries={wordDiff} /> : null}

        <div className="quiz-actions">
          {!answered ? (
            <>
              {/* Before « Valider » in the DOM so it is not the button Enter
                  lands on; type="button" keeps Enter in the field submitting. */}
              <Button type="button" variant="outline" onClick={handleDontKnow}>
                Je ne sais pas
              </Button>
              <Button type="submit" disabled={!canSubmit}>
                Valider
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
                  J&apos;avais raison
                </Button>
              ) : null}
              <Button type="button" onClick={handleNext}>
                {index === questions.length - 1 && !queuesRetry ? "Terminer" : "Suivant"}
              </Button>
            </>
          )}
        </div>
      </form>

      {canAbandon ? (
        <Modal
          open={confirmingQuit}
          title="Quitter l'examen ?"
          onClose={() => setConfirmingQuit(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirmingQuit(false)}>
                Continuer l&apos;examen
              </Button>
              <Button variant="danger" onClick={abandonRun}>
                Quitter
              </Button>
            </>
          }
        >
          <p className="exam-quit-lead">
            {mode === "mock-exam"
              ? "Ta progression dans cet examen sera perdue et aucune note ne sera calculée."
              : "La série s’arrête ici et ne sera pas notée. Les réponses déjà validées restent comptées dans tes révisions."}
          </p>
          <p className="exam-quit-hint">Le chrono continue de tourner pendant ce temps.</p>
        </Modal>
      ) : null}
    </section>
  );
}

// What each chip of the word diff means, in words: its tooltip, and the
// sentence a screen reader gets instead of the chips themselves.
const wordDiffLabel = (entry: WordDiff): string => {
  switch (entry.kind) {
    case "match":
      return `mot juste : ${entry.expected}`;
    case "misspelled":
      return `faute d'orthographe : ${entry.user} au lieu de ${entry.expected}`;
    case "wrong":
      return `mauvais mot : ${entry.user} au lieu de ${entry.expected}`;
    case "missing":
      return `mot manquant : ${entry.expected}`;
    case "extra":
      return `mot en trop : ${entry.user}`;
  }
};

// Word-by-word correction of a written miss, one chip per word, in reading
// order. The chips are visual only (aria-hidden): read aloud they would be a
// jumble of words, so a screen reader gets the same diff spelled out. The
// sentence carries its own dir, which keeps it out of the paragraph's
// dir="auto" resolution: the direction comes from the words themselves, so a
// Hebrew answer reads right to left.
function AnswerWordDiff({ entries }: { entries: WordDiff[] }) {
  return (
    <p className="answer-diff" dir="auto">
      <span className="answer-diff-words" aria-hidden="true">
        {entries.map((entry, entryIndex) => {
          const label = wordDiffLabel(entry);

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
      <span className="sr-only" dir="ltr">
        {`Correction mot à mot : ${entries.map(wordDiffLabel).join(", ")}.`}
      </span>
    </p>
  );
}
