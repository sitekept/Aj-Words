import type {
  QuizAttempt,
  QuizDirection,
  QuizMode,
  QuizQuestionType,
  QuizSessionQuestion,
  QuizSessionState
} from "@/types/vocabulary";

const QUIZ_SESSION_STORAGE_KEY = "ajwords.v1.quizSessions";

type StoredQuizSessionMap = Record<string, QuizSessionState>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const storageKeyFor = (listId: string, mode: QuizMode) => `${listId}:${mode}`;

const isQuestionType = (value: unknown): value is QuizQuestionType =>
  value === "written" || value === "choice";

// Sessions saved before directions existed have no `direction`; they were all
// word -> translation, so anything but an explicit "reverse" means "forward".
const normalizeDirection = (value: unknown): QuizDirection =>
  value === "reverse" ? "reverse" : "forward";

const normalizeOptions = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((option): option is string => typeof option === "string")
    : undefined;

const normalizeAttempt = (value: unknown): QuizAttempt | null => {
  if (!isRecord(value)) {
    return null;
  }

  return {
    itemId: typeof value.itemId === "string" ? value.itemId : "",
    questionType: value.questionType === "choice" ? "choice" : "written",
    prompt: typeof value.prompt === "string" ? value.prompt : "",
    correctAnswer:
      typeof value.correctAnswer === "string" ? value.correctAnswer : "",
    userAnswer: typeof value.userAnswer === "string" ? value.userAnswer : "",
    isCorrect: Boolean(value.isCorrect),
    options: normalizeOptions(value.options),
    // Omitted unless exactly true, so ordinary attempts keep their exact shape.
    ...(value.dontKnow === true ? { dontKnow: true as const } : {})
  };
};

const normalizeQuestion = (value: unknown): QuizSessionQuestion | null => {
  if (!isRecord(value) || typeof value.itemId !== "string") {
    return null;
  }

  return {
    itemId: value.itemId,
    type: isQuestionType(value.type) ? value.type : "written",
    options: normalizeOptions(value.options),
    // Omitted when false, so sessions without retries keep their exact shape.
    ...(value.retry === true ? { retry: true } : {})
  };
};

// A deadline is an epoch-ms timestamp; anything else is dropped. The resumed
// exam run then gets a fresh full budget (lib/exam-timer.ts resolveDeadline)
// rather than expiring instantly on a corrupt value.
const normalizeDeadline = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;

const normalizeSession = (
  value: unknown,
  listId: string,
  mode: QuizMode
): QuizSessionState | null => {
  // `mode` is a validated QuizMode already, so matching it also validates
  // `value.mode` — no runtime import from quiz-modes needed.
  if (!isRecord(value) || value.listId !== listId || value.mode !== mode) {
    return null;
  }

  const questions = Array.isArray(value.questions)
    ? value.questions
        .map(normalizeQuestion)
        .filter((question): question is QuizSessionQuestion => Boolean(question))
    : [];

  if (!questions.length) {
    return null;
  }

  const attempts = Array.isArray(value.attempts)
    ? value.attempts
        .map(normalizeAttempt)
        .filter((attempt): attempt is QuizAttempt => Boolean(attempt))
    : [];
  const feedback = normalizeAttempt(value.feedback);
  const rawIndex = typeof value.index === "number" ? value.index : 0;
  const deadline = normalizeDeadline(value.deadline);
  const pausedRemaining =
    typeof value.pausedRemaining === "number" &&
    Number.isFinite(value.pausedRemaining) &&
    value.pausedRemaining >= 0
      ? Math.floor(value.pausedRemaining)
      : undefined;

  return {
    attempts,
    direction: normalizeDirection(value.direction),
    feedback,
    index:
      Number.isFinite(rawIndex) && rawIndex >= 0
        ? Math.min(Math.floor(rawIndex), questions.length - 1)
        : 0,
    listId,
    mode,
    questions,
    selectedAnswer:
      typeof value.selectedAnswer === "string" ? value.selectedAnswer : "",
    typedAnswer: typeof value.typedAnswer === "string" ? value.typedAnswer : "",
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : "",
    // Omitted when absent, so untimed sessions keep their exact shape.
    ...(deadline ? { deadline } : {}),
    ...(pausedRemaining !== undefined ? { pausedRemaining } : {})
  };
};

const readSessionMap = (): StoredQuizSessionMap => {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(QUIZ_SESSION_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return isRecord(parsed) ? (parsed as StoredQuizSessionMap) : {};
  } catch {
    return {};
  }
};

const writeSessionMap = (sessions: StoredQuizSessionMap) => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(QUIZ_SESSION_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Resume data is non-critical; losing it beats surfacing a storage error.
  }
};

export const readQuizSession = (listId: string, mode: QuizMode) => {
  const sessions = readSessionMap();
  return normalizeSession(sessions[storageKeyFor(listId, mode)], listId, mode);
};

export const writeQuizSession = (session: QuizSessionState) => {
  const sessions = readSessionMap();
  sessions[storageKeyFor(session.listId, session.mode)] = {
    ...session,
    updatedAt: new Date().toISOString()
  };
  writeSessionMap(sessions);
};

export const clearQuizSession = (listId: string, mode: QuizMode) => {
  const sessions = readSessionMap();
  delete sessions[storageKeyFor(listId, mode)];
  writeSessionMap(sessions);
};

/**
 * Whether any exercise is in progress — a quiz, a Chrono examen, a mock exam
 * (paused or not) — read from storage, the only place that knows about every
 * list at once. Only sessions that would really resume count.
 */
export const hasQuizSessionInProgress = () => {
  const sessions = readSessionMap();
  return Object.entries(sessions).some(([key, value]) => {
    if (!isRecord(value) || typeof value.listId !== "string") {
      return false;
    }
    const mode = value.mode as QuizMode;
    return (
      typeof mode === "string" &&
      key === storageKeyFor(value.listId, mode) &&
      normalizeSession(value, value.listId, mode) !== null
    );
  });
};

/**
 * The answers already checked but not yet recorded on their list, one at most
 * per exercise in progress: the feedback of the question on screen, which
 * « Suivant » would have sent to the card's schedule. Whoever drops the
 * sessions without running them (a change of language) records these first,
 * or a checked answer is lost while the app says progress is kept. A retry's
 * answer is practice only and never recorded, so it is left out. `listId` is
 * the session's own: a real list, or a mock exam's virtual one (`mock:…`),
 * which the caller maps to the card's list.
 */
export const readPendingAttempts = (): { listId: string; attempt: QuizAttempt }[] => {
  const sessions = readSessionMap();
  return Object.entries(sessions).flatMap(([key, value]) => {
    if (!isRecord(value) || typeof value.listId !== "string") {
      return [];
    }
    const mode = value.mode as QuizMode;
    if (typeof mode !== "string" || key !== storageKeyFor(value.listId, mode)) {
      return [];
    }
    const session = normalizeSession(value, value.listId, mode);
    const question = session?.questions[session.index];
    if (
      !session?.feedback ||
      !question ||
      question.retry ||
      question.itemId !== session.feedback.itemId
    ) {
      return [];
    }
    return [{ listId: session.listId, attempt: session.feedback }];
  });
};

/**
 * Drops every exercise in progress. A change of language does this: a series
 * started in one language holds its questions and options in that language.
 * Progress already recorded on the lists is untouched.
 */
export const clearAllQuizSessions = () => {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.removeItem(QUIZ_SESSION_STORAGE_KEY);
  } catch {
    // Nothing better to do: the sessions stay resumable.
  }
};
