"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Home,
  Languages,
  MessageSquare,
  Moon,
  Plus,
  Smartphone,
  Sun,
  SunMoon
} from "lucide-react";
import { AccountBanner } from "@/components/account/AccountBanner";
import { AccountInvite } from "@/components/account/AccountInvite";
import { AccountButton } from "@/components/account/AccountButton";
import { AccountPanel } from "@/components/account/AccountPanel";
import { AgreementDialog } from "@/components/AgreementDialog";
import { BrandLogo } from "@/components/BrandLogo";
import type { CoachHooks } from "@/components/coach/CoachHelp";
import { DailyEnd } from "@/components/daily/DailyEnd";
import { DailyHome } from "@/components/daily/DailyHome";
import { Mascot } from "@/components/Mascot";
import { EXAM_PICKER_HEADING_ID, ExamPicker } from "@/components/ExamPicker";
import { FlashcardMode } from "@/components/FlashcardMode";
import { InstallAppGuide } from "@/components/InstallAppGuide";
import { LanguagePicker } from "@/components/LanguagePicker";
import { LoadingScreen } from "@/components/LoadingScreen";
import { LegalLink } from "@/components/LegalLink";
import { ListDetail } from "@/components/ListDetail";
import { ListFormModal } from "@/components/ListFormModal";
import { ExamCorrection } from "@/components/ExamCorrection";
import { LIBRARY_HEADING_ID, ListLibrary, type MockExamCard } from "@/components/ListLibrary";
import { QuizRunner, type QuizOutcome } from "@/components/QuizRunner";
import { ReminderKeeper } from "@/components/reminders/ReminderKeeper";
import { ReminderOffer } from "@/components/reminders/ReminderOffer";
import { ScoreScreen } from "@/components/ScoreScreen";
import { SyncDeviceModal } from "@/components/SyncDeviceModal";
import { TaggedText } from "@/components/TaggedText";
import { cardDir } from "@/lib/text-direction";
import { WordFormModal } from "@/components/WordFormModal";
import { Button, IconButton, Modal, cx } from "@/components/ui";
import { useAccount } from "@/lib/account/useAccount";
import type { TripExercise } from "@/lib/account/sign-in-trip";
import { useSignInTrip } from "@/lib/account/useSignInTrip";
import { EXAM_IDLE_MS, IDLE_MS, useStudyTime } from "@/lib/account/useStudyTime";
import { canEditLibrary } from "@/lib/app-mode";
import { isDailyId, type DailySession } from "@/lib/daily-session";
import { daysBetween, type PlanSettings } from "@/lib/exam-plan";
import { NEXT_ENABLED } from "@/lib/features";
import type { SubjectId } from "@/lib/study-subject";
import { startTracking, toTrackedList, track } from "@/lib/track";
import { useAgreement } from "@/lib/useAgreement";
import { useCloudSync } from "@/lib/useCloudSync";
import { DAILY_MODE, useDaily } from "@/lib/useDaily";
import { useUsageTracking } from "@/lib/useUsageTracking";
import { usageListId, type UsageExercise, type UsageFormat } from "@/lib/usage-events";
import { APP_BUILD_LABEL, buildFeedbackUrl } from "@/lib/app-version";
import {
  PERSONAL_LIBRARY,
  libraryChoiceOf,
  readExamChoice,
  writeExamChoice,
  type LibraryChoice
} from "@/lib/exam-choice";
import { listCourses, resolveCourse } from "@/lib/courses";
import { messagesFor } from "@/lib/i18n";
import { MessagesProvider } from "@/lib/i18n/context";
import { hasBuiltinCards } from "@/lib/builtin-niqqud";
import { NiqqudProvider } from "@/lib/niqqud-context";
import {
  DEFAULT_LOCALE,
  applyDocumentLocale,
  readLocaleResolution,
  removeLocaleParamFromUrl,
  writeLocale,
  type Locale
} from "@/lib/locale";
import { EXAM_IDS, isExamId, type ExamId } from "@/lib/exams";
import { buildCourseExam, type CourseExam } from "@/lib/course-exams";
import { courseExamPapers } from "@/lib/course-exam-papers";
import {
  MOCK_EXAM_RUNS,
  buildMockExam,
  formatExamDuration,
  mockExamId,
  type MockExam,
  type MockExamRun
} from "@/lib/mock-exams";
import {
  readMockResults,
  writeMockResult,
  type MockExamResult
} from "@/lib/mock-exam-results";
import { readQuizDirection, writeQuizDirection } from "@/lib/quiz-preferences";
import {
  clearAllQuizSessions,
  clearQuizSession,
  hasQuizSessionInProgress,
  readPendingAttempts,
  readQuizSession,
  writeQuizSession
} from "@/lib/quiz-session-storage";
import { useVocabularyStore, type WordInput } from "@/lib/useVocabularyStore";
import { isListVisibleIn, isPublicListId } from "@/lib/vocabulary-storage";
import {
  applyTheme,
  nextThemePreference,
  readThemePreference,
  watchSystemTheme,
  writeThemePreference,
  type ThemePreference
} from "@/lib/theme";
import type {
  QuizAttempt,
  QuizDirection,
  QuizMode,
  QuizSessionState,
  TestHistoryEntry,
  VocabularyItem,
  WordList
} from "@/types/vocabulary";

type AppView =
  | "home"
  | "list"
  | "flashcards"
  | "quiz"
  | "score";

type ListFormState =
  | { mode: "create" }
  | { mode: "edit"; list: WordList }
  | null;

type TransferNotice = {
  tone: "success" | "error";
  message: string;
} | null;

const UI_STATE_KEY = "ajwords.v1.ui";
const FLASHCARD_STATE_KEY = "ajwords.v1.flashcards";

type FlashcardPositionStore = Record<
  string,
  {
    nextIndex: number;
    updatedAt: string;
  }
>;

const readFlashcardPositions = (): FlashcardPositionStore => {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(FLASHCARD_STATE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};

    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as FlashcardPositionStore)
      : {};
  } catch {
    return {};
  }
};

const normalizeFlashcardIndex = (value: unknown, total: number) => {
  if (!total || typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }

  const nextIndex = Math.floor(value);
  return nextIndex >= 0 && nextIndex < total ? nextIndex : 0;
};

const readFlashcardPosition = (listId: string, total: number) => {
  const positions = readFlashcardPositions();
  return normalizeFlashcardIndex(positions[listId]?.nextIndex, total);
};

const writeFlashcardPosition = (listId: string, nextIndex: number) => {
  if (typeof window === "undefined") {
    return;
  }

  const positions = readFlashcardPositions();
  const safeNextIndex = Number.isFinite(nextIndex)
    ? Math.max(0, Math.floor(nextIndex))
    : 0;

  positions[listId] = {
    nextIndex: safeNextIndex,
    updatedAt: new Date().toISOString()
  };

  try {
    window.localStorage.setItem(FLASHCARD_STATE_KEY, JSON.stringify(positions));
  } catch {
    // Resume position is non-critical; skip it when storage is unavailable.
  }
};


/**
 * Is `list` shown here? A curated build shows the bundled library only: local
 * lists left in storage by an earlier build (the old demo list, a list made
 * before the library was locked) stay stored but out of sight, since a tester
 * could neither edit nor delete them. And a language shows only the lists
 * written in it (lib/builtin-catalogue.ts): in Hebrew, a bundled list without
 * a Hebrew version stays loaded — its progress kept and saved — but hidden.
 * One rule for every place a list can surface: the library, the welcome
 * screen, the open list, a remembered list or a `?list=` link, the mock exams.
 */
const isListShown = (list: { id: string }, locale: Locale | null) =>
  (canEditLibrary || isPublicListId(list.id)) &&
  isListVisibleIn(list, locale ?? DEFAULT_LOCALE);

// The cards already « acquis », to tell afterwards which ones a run mastered.
const masteredIds = (list: WordList): ReadonlySet<string> =>
  new Set(list.items.filter((item) => item.status === "mastered").map((item) => item.id));

const readPreferredListId = () => {
  if (typeof window === "undefined") {
    return null;
  }

  const url = new URL(window.location.href);
  const urlListId = url.searchParams.get("list");

  if (urlListId) {
    return urlListId;
  }

  try {
    const raw = window.localStorage.getItem(UI_STATE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return typeof parsed?.selectedListId === "string" ? parsed.selectedListId : null;
  } catch {
    return null;
  }
};

const writePreferredListId = (listId: string | null) => {
  if (typeof window === "undefined") {
    return;
  }

  const url = new URL(window.location.href);

  if (listId) {
    try {
      window.localStorage.setItem(UI_STATE_KEY, JSON.stringify({ selectedListId: listId }));
    } catch {
      // Selection memory is non-critical; the URL param still carries it.
    }
    url.searchParams.set("list", listId);
  } else {
    window.localStorage.removeItem(UI_STATE_KEY);
    url.searchParams.delete("list");
  }

  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
};

/**
 * Drops a `?list=` link from the URL and leaves the remembered list alone:
 * for a list that exists but this language hides. Forgetting it would wipe
 * another, visible remembered list (a link to a YAEL list in Hebrew), or the
 * list to come back to in French.
 */
const removeListParamFromUrl = () => {
  if (typeof window === "undefined") {
    return;
  }

  const url = new URL(window.location.href);
  if (!url.searchParams.has("list")) {
    return;
  }
  url.searchParams.delete("list");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
};

// What the anonymous usage events say about an exercise on a list: never its
// title, and a list created in the app is only « local » (lib/usage-events.ts).
const exerciseOf = (list: WordList, format: UsageFormat): UsageExercise => ({
  format,
  family: libraryChoiceOf(list),
  listId: usageListId(list.id, isPublicListId(list.id))
});

/** The mock exam being taken: an exam's (lib/mock-exams.ts) or a course's. */
type MockRun = { exam: ExamId; run: MockExamRun } | { courseExam: string };
type RunnableMock = MockExam | CourseExam;

const mockFamily = (mock: RunnableMock): LibraryChoice =>
  "run" in mock ? mock.exam : PERSONAL_LIBRARY;

const mockExerciseOf = (mock: RunnableMock): UsageExercise => ({
  format: "mock",
  family: mockFamily(mock),
  listId: mock.id
});

/** The exam a subject is, or « perso » for a course. */
const familyOf = (subject: SubjectId): LibraryChoice =>
  isExamId(subject) ? subject : PERSONAL_LIBRARY;

// Its cards come from several lists, and its own id holds the date.
const dailyExerciseOf = (session: DailySession): UsageExercise => ({
  format: DAILY_MODE,
  family: familyOf(session.subject),
  listId: "daily"
});

/** The percent of a finished series, as the score screen shows it. */
const percentOf = (attempts: QuizAttempt[], unanswered: number) =>
  (attempts.filter((attempt) => attempt.isCorrect).length /
    Math.max(1, attempts.length + unanswered)) *
  100;

export function VocabularyApp() {
  // The app's language (lib/locale.ts): resolved after mount, null while the
  // language screen must ask. `localeReady` tells « not read yet » (the
  // loading screen, which is also the server render) from « nothing to read »
  // (the language screen). The store loads nothing before a language is known.
  const [locale, setLocale] = useState<Locale | null>(null);
  const [localeReady, setLocaleReady] = useState(false);
  // The language screen reopened from the « Langue » control.
  const [pickingLocale, setPickingLocale] = useState(false);
  // A change of language waiting for confirmation: an exercise is in progress.
  const [localeToConfirm, setLocaleToConfirm] = useState<Locale | null>(null);
  // VocabularyApp provides the texts, so it reads them itself rather than
  // through useMessages(); the components below read them from the provider.
  const messages = messagesFor(locale);
  // The language for what the dictionary does not carry (sorting, Intl).
  const textLocale = locale ?? DEFAULT_LOCALE;
  const store = useVocabularyStore(locale);
  const cloudSync = useCloudSync(store);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [accountPanelOpen, setAccountPanelOpen] = useState(false);
  /** Pressed on the language screen, before the account exists (no language yet). */
  const [signInWaiting, setSignInWaiting] = useState(false);
  /** The panel came with a press on « Se connecter »: it leaves with the success. */
  const panelLeaves = useRef(false);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  // What was chosen on the welcome screen — an exam, or « Listes
  // personnalisées » (null until chosen) — and whether the student is on the
  // picker to change it. Read with the UI state, after mount. What the app
  // uses is `exam` below: this choice, while the language shows any of it.
  const [chosenExam, setExam] = useState<LibraryChoice | null>(null);
  const [pickingExam, setPickingExam] = useState(false);
  // Choosing, changing or cancelling the exam unmounts the focused button, so
  // focus is handed to the heading of what replaces it once it has rendered.
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  // Resolved after mount: buildFeedbackUrl reads navigator.userAgent, so each
  // report arrives already labelled with the build and the browser.
  const [feedbackUrl, setFeedbackUrl] = useState<string | null>(null);
  const [view, setView] = useState<AppView>("home");
  const [uiHydrated, setUiHydrated] = useState(false);
  const [transferNotice, setTransferNotice] = useState<TransferNotice>(null);
  const [listFormState, setListFormState] = useState<ListFormState>(null);
  const [wordFormOpen, setWordFormOpen] = useState(false);
  const [wordFormListId, setWordFormListId] = useState<string | null>(null);
  const [editingWord, setEditingWord] = useState<VocabularyItem | null>(null);
  const [wordFormSession, setWordFormSession] = useState(0);
  const [quizMode, setQuizMode] = useState<QuizMode>("written");
  const [quizDirection, setQuizDirection] = useState<QuizDirection>("forward");
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  // Timed exam mode: what the clock cut off, shown on the score view.
  const [quizOutcome, setQuizOutcome] = useState<QuizOutcome>({
    unanswered: 0,
    timedOut: false
  });
  const [quizInitialSession, setQuizInitialSession] =
    useState<QuizSessionState | null>(null);
  // The score celebrates a run that just ended, not a result reopened from the
  // history. `masteredAtStart` is what was already « acquis » when a fresh run
  // began, so the score can tell which words this run moved to mastered; it is
  // null for a resumed run (what it mastered before the reload is unknown, and
  // an undercount would be wrong) and for a history review.
  const [scoreCelebration, setScoreCelebration] = useState<{
    celebrate: boolean;
    masteredAtStart: ReadonlySet<string> | null;
  }>({ celebrate: false, masteredAtStart: null });
  const [flashcardInitialIndex, setFlashcardInitialIndex] = useState(0);
  // The list whose progress is about to be wiped, held until confirmed.
  const [resetProgressList, setResetProgressList] = useState<WordList | null>(
    null
  );
  // A mock exam (« Examen blanc », « Examen complet ») being taken, and the one
  // whose rules are shown before it starts.
  const [mockRun, setMockRun] = useState<MockRun | null>(null);
  /** The id of the mock exam, or of the course's exam, about to start. */
  const [mockToConfirm, setMockToConfirm] = useState<string | null>(null);
  const [mockResults, setMockResults] = useState<Record<string, MockExamResult>>({});
  // « Système » until the student forces light or dark (topbar button).
  const [themePreference, setThemePreference] = useState<ThemePreference>("system");

  // The lists shown here: see `isListShown` (curated build, language).
  const visibleLists = useMemo(
    () => store.lists.filter((list) => isListShown(list, locale)),
    [store.lists, locale]
  );
  // A choice the language shows nothing of (YAEL in Hebrew) is no choice: the
  // welcome screen asks again. The stored choice is kept, so switching back
  // to French returns to it.
  const exam =
    chosenExam && visibleLists.some((list) => libraryChoiceOf(list) === chosenExam)
      ? chosenExam
      : null;
  const appReady = store.hydrated && uiHydrated;
  // The session of the day and the exam plan (lib/useDaily.ts): inert unless
  // the new features are switched on, like the account after it, which carries
  // the plan from one device to another.
  const [lastListId, setLastListId] = useState<string | null>(null);
  // `recordAttempt` needs the account, which needs the plan: reached by a ref.
  const latestRecordAttempt = useRef<(listId: string, attempt: QuizAttempt) => void>(
    () => undefined
  );
  const recordDailyAttempt = useCallback(
    (listId: string, attempt: QuizAttempt) => latestRecordAttempt.current(listId, attempt),
    []
  );
  const daily = useDaily({
    ready: appReady,
    visibleLists,
    choice: exam,
    lastListId,
    mockResults,
    locale: textLocale,
    messages,
    recordAttempt: recordDailyAttempt
  });
  const account = useAccount({
    store,
    locale,
    plan: daily.planText,
    onPlan: daily.adoptPlan
  });
  // « Accepter » or « Refuser », once, on the first visit (lib/agreement.ts).
  const agreement = useAgreement(account.state.uid);
  /** Asked again by a press that needs it; `then` follows « Accepter ». */
  const [agreementAsked, setAgreementAsked] = useState<{ then: () => void } | null>(null);
  /** Closed without an answer: asked again on the next visit. */
  const [agreementLater, setAgreementLater] = useState(false);
  // The chosen exam itself, for the mock exams; null for the personal lists.
  const examId: ExamId | null = isExamId(exam) ? exam : null;
  // The « Cours » field of the list form offers the courses already in use,
  // so one course is not split by a typo. Only lists without an exam: a
  // course on an exam list is never shown, so it must not be offered either.
  const personalLists = useMemo(
    () => visibleLists.filter((list) => !isExamId(list.exam)),
    [visibleLists]
  );
  const courseSuggestions = useMemo(
    () => listCourses(personalLists, textLocale),
    [personalLists, textLocale]
  );
  const storedSelectedList = selectedListId
    ? store.listMap.get(selectedListId) ?? null
    : null;
  const selectedList =
    storedSelectedList && isListShown(storedSelectedList, locale)
      ? storedSelectedList
      : null;
  // A list that exists but is not shown here (hidden by the language) is not
  // « loading »: the selection is dropped (effect below) instead of leaving
  // the panel on « Chargement de la liste ».
  const selectionHidden = Boolean(storedSelectedList) && !selectedList;
  // …hidden by the language only (a bundled list with no version in it): it
  // stays the remembered list, to come back to in French.
  const selectionHiddenByLanguage =
    selectionHidden &&
    Boolean(storedSelectedList && isListShown(storedSelectedList, DEFAULT_LOCALE));
  const hasSelectedList = Boolean(selectedListId) && !selectionHidden;
  // An open list (a `?list=` link too) or a mock exam wins over the session.
  const dailyRun = hasSelectedList || mockRun ? null : daily.run;
  const hasWorkspaceSelection = hasSelectedList || Boolean(mockRun) || Boolean(dailyRun);
  // The welcome screen replaces both panels until an exam is chosen, and again
  // while changing it. An open list wins: `?list=` must land on the list.
  const showExamPicker = !hasWorkspaceSelection && (!exam || pickingExam);
  // An exercise (quiz, flashcards, the score that ends a quiz) gets the screen
  // to itself: no topbar actions, no library, no footer — only the logo and the
  // exercise, left through its own ✕ (« Quitter l'exercice »). The logo is not
  // a button there, so a stray tap cannot abandon a session.
  const inExercise =
    Boolean(dailyRun) ||
    ((Boolean(selectedList) || Boolean(mockRun)) &&
      (view === "quiz" || view === "flashcards" || view === "score"));
  // What the library shows for the choice: the chosen exam's lists, or the
  // lists that belong to no exam (« Listes personnalisées »).
  const libraryLists = exam
    ? visibleLists.filter((list) => libraryChoiceOf(list) === exam)
    : visibleLists;
  // The mock exams are cut from the bundled lists only, in both builds: they
  // are the same exams for everyone, and a local copy of a bundled list keeps
  // its card ids (it would otherwise ask its cards twice). Only those shown
  // in the language: an exam exists in a language only when ALL its lists do
  // (lib/builtin-vocabulary.test.ts), so this keeps a whole exam or none, and
  // the round-robin deal of lib/mock-exams.ts is never cut into.
  const bundledLists = useMemo(
    () =>
      store.lists.filter(
        (list) => isPublicListId(list.id) && isListShown(list, locale)
      ),
    [store.lists, locale]
  );
  // A mock exam of an exam the language does not show is dropped (effect
  // below), like a hidden list.
  const mockHidden =
    mockRun !== null &&
    "exam" in mockRun &&
    !bundledLists.some((list) => list.exam === mockRun.exam);
  // Built from the lists as they are now, so a run always sees the latest
  // progress; each answer is written back to the card's own list.
  // A course's exams (lib/course-exams.ts) sit in the block of its lists, so
  // they exist where one of these lists is shown.
  const courseExams = useMemo(
    () =>
      courseExamPapers.flatMap((paper) => {
        const list = bundledLists.find((entry) => entry.id.startsWith(paper.listPrefix));
        return list
          ? [buildCourseExam(paper, textLocale, list.course ?? paper.title[textLocale])]
          : [];
      }),
    [bundledLists, textLocale]
  );
  const activeMock = useMemo<RunnableMock | null>(
    () =>
      !mockRun
        ? null
        : "exam" in mockRun
          ? buildMockExam(mockRun.exam, bundledLists, mockRun.run, messages)
          : courseExams.find((exam) => exam.id === mockRun.courseExam) ?? null,
    [mockRun, bundledLists, courseExams, messages]
  );
  const examMocks = useMemo(
    () =>
      examId
        ? MOCK_EXAM_RUNS.flatMap((run) => {
            const mock = buildMockExam(examId, bundledLists, run, messages);
            return mock ? [mock] : [];
          })
        : [],
    [examId, bundledLists, messages]
  );
  const toMockCard = (mock: RunnableMock): MockExamCard => {
    const session = readQuizSession(mock.id, "exam");
    return {
      id: mock.id,
      full: "run" in mock && mock.run === "complet",
      title: mock.title,
      questionCount: mock.list.items.length,
      duration: formatExamDuration(mock.totalSeconds, messages),
      // Started and not finished. A run whose clock ran out while away still
      // reads « En cours » until opened, which shows its score at once.
      inProgress: Boolean(session?.deadline),
      paused: session?.pausedRemaining !== undefined,
      lastResult: mockResults[mock.id] ?? null
    };
  };
  const mockCards = examMocks.map(toMockCard);
  const courseExamCards = courseExams.map((exam) => ({
    ...toMockCard(exam),
    listPrefix: exam.listPrefix
  }));
  // The exam plan may ask for a mock of an exam that is not the one chosen
  // here: it is not among the library's, so it is built on demand.
  const findMock = (id: string | null): RunnableMock | undefined => {
    const shown = [...examMocks, ...courseExams].find((mock) => mock.id === id);
    if (shown || !id) {
      return shown;
    }
    for (const other of EXAM_IDS) {
      const run = MOCK_EXAM_RUNS.find((entry) => mockExamId(other, entry) === id);
      if (run) {
        return buildMockExam(other, bundledLists, run, messages) ?? undefined;
      }
    }
    return undefined;
  };
  const confirmingMock = findMock(mockToConfirm);
  const confirmingCard = confirmingMock && toMockCard(confirmingMock);

  useEffect(() => {
    if (!store.hydrated || uiHydrated) {
      return;
    }

    const preferredListId = readPreferredListId();
    let storedExam = readExamChoice();
    // Same visibility rule as `selectedList`: restoring a list this build or
    // this language hides would leave the panel stuck on its loading state —
    // and a `?list=` link to a hidden list (YAEL in Hebrew) would rewrite the
    // stored choice below to an exam the language does not show.
    const storedPreferredList = preferredListId
      ? store.listMap.get(preferredListId)
      : undefined;
    const preferredList =
      storedPreferredList && isListShown(storedPreferredList, locale)
        ? storedPreferredList
        : undefined;

    // Opening a list shown under another choice (a `?list=` link, the
    // remembered list) switches to it — its exam, or « Listes personnalisées »
    // — rather than showing a library without it.
    if (preferredList && libraryChoiceOf(preferredList) !== storedExam) {
      storedExam = libraryChoiceOf(preferredList);
      writeExamChoice(storedExam);
    }
    setExam(storedExam);

    if (preferredList) {
      setSelectedListId(preferredList.id);
      setView("list");
    } else if (storedPreferredList && isListShown(storedPreferredList, DEFAULT_LOCALE)) {
      // Hidden by the language only (a bundled list with no version in it):
      // the link leaves the URL, the remembered list stays for French.
      removeListParamFromUrl();
    } else if (preferredListId) {
      writePreferredListId(null);
    }

    setUiHydrated(true);
  }, [store.hydrated, store.listMap, uiHydrated, locale]);

  // The language changed under an open list (or a mock exam) it does not
  // show: back to the library — or to the welcome screen, when the choice
  // itself is not shown either.
  useEffect(() => {
    if (!selectionHidden && !mockHidden) {
      return;
    }
    setMockRun(null);
    setSelectedListId(null);
    setView("home");
    if (selectionHiddenByLanguage) {
      // Same as a `?list=` link to it: out of the URL, still remembered.
      removeListParamFromUrl();
    } else {
      writePreferredListId(null);
    }
  }, [selectionHidden, selectionHiddenByLanguage, mockHidden]);

  // The language: stored, else a `?lang=` link, else inferred from existing
  // data, else none (the language screen). A link decides only over an
  // inferred language, and is then remembered — unless an exercise started in
  // the inferred language is in progress: `resolveLocale` then keeps the
  // inferred language (as the inline script did before the first paint) and
  // holds the link back as `deferredLink`, asked first like any other change.
  // `?lang=` leaves the URL either way, every other parameter (`?list=`) and
  // the hash (`#pair=`) kept.
  useEffect(() => {
    const resolution = readLocaleResolution();

    if (resolution.deferredLink) {
      setLocaleToConfirm(resolution.deferredLink);
    } else if (resolution.source === "link" && resolution.locale) {
      writeLocale(resolution.locale);
    }

    removeLocaleParamFromUrl();
    applyDocumentLocale(resolution.locale);
    setLocale(resolution.locale);
    setLocaleReady(true);
  }, []);

  useEffect(() => {
    setMockResults(readMockResults());
    setThemePreference(readThemePreference());
  }, []);

  // The report's subject and body are in the language of the interface.
  useEffect(() => {
    setFeedbackUrl(buildFeedbackUrl(messages));
  }, [messages]);

  // The inline script already applied the stored theme before the first
  // paint; this keeps it in step with the button and, on « Système », with
  // the device switching between light and dark.
  useEffect(() => {
    applyTheme(themePreference);
    if (themePreference !== "system") {
      return;
    }
    return watchSystemTheme(() => applyTheme("system"));
  }, [themePreference]);

  const cycleTheme = () => {
    const next = nextThemePreference(themePreference);
    writeThemePreference(next);
    setThemePreference(next);
  };

  // One quiz answer, on the list its card comes from: its progress, then the
  // account's count of the day. Null: a question that belongs to no list.
  const recordAttempt = (listId: string | null, attempt: QuizAttempt) => {
    if (listId) {
      store.recordQuizProgress(listId, [attempt]);
    }
    account.recordAnswer({
      listId,
      cardId: listId && attempt.itemId,
      correct: attempt.isCorrect
    });
  };
  // Before any effect of useDaily that records an answer.
  useLayoutEffect(() => {
    latestRecordAttempt.current = recordAttempt;
  });

  // Applies a language chosen on the language screen (or confirmed). A real
  // change drops the exercises in progress — their questions are in the old
  // language — never the progress. If storage refuses the write, the language
  // still applies for the visit rather than sending back to the language
  // screen. No page reload.
  const commitLocale = (next: Locale) => {
    if (next !== locale) {
      // An answer already checked but not yet « Suivant »-ed is progress too
      // (a quiz left on its verdict with ✕): « Suivant » would have recorded
      // it, so it is recorded before its series goes. A mock exam's virtual
      // list maps to the card's own bundled list, as while it runs; so does
      // the session of the day, whose cards left are drawn again.
      for (const { listId, attempt } of readPendingAttempts()) {
        const target = isDailyId(listId)
          ? daily.sourceListId(attempt.itemId)
          : listId.startsWith("mock:")
          ? store.lists.find(
              (list) =>
                isPublicListId(list.id) &&
                list.items.some((item) => item.id === attempt.itemId)
            )?.id
          : listId;
        if (target) {
          recordAttempt(target, attempt);
        }
      }
      clearAllQuizSessions();
      setQuizInitialSession(null);
    }
    writeLocale(next);
    applyDocumentLocale(next);
    setLocale(next);
    setLocaleToConfirm(null);
    if (pickingLocale) {
      setPickingLocale(false);
      setPendingFocusId("workspace");
    } else if (locale === null) {
      // The first choice: the language screen unmounts with the focused
      // card, so focus moves to what replaces it rather than to <body>.
      setPendingFocusId("workspace");
    }
  };

  // The first choice included: an exercise in progress (read from storage, a
  // paused mock exam included) is only dropped once confirmed. Choosing the
  // language already in use changes nothing but remembers it.
  const chooseLocale = (next: Locale) => {
    if (next !== locale && hasQuizSessionInProgress()) {
      setLocaleToConfirm(next);
      return;
    }
    commitLocale(next);
  };

  const openLanguagePicker = () => {
    setPickingLocale(true);
    window.scrollTo({ top: 0 });
  };

  const cancelLocaleChange = () => {
    setPickingLocale(false);
    setPendingFocusId("workspace");
  };

  // Anonymous usage events (lib/useUsageTracking.ts): inert unless the
  // production build has its endpoint. Nothing is shown.
  const usage = useUsageTracking(locale, appReady);

  // Leaving an exercise view, whatever the path (✕, « Quitter l'examen »,
  // « Retour à la liste », the logo-less home, a hidden list), ends the run as
  // « left » — a no-op once it has `finished`, or when none is open.
  const { endExercise } = usage;
  useEffect(() => {
    if (!inExercise) {
      endExercise("left");
    }
  }, [inExercise, endExercise]);

  // One run per session of the day: « Encore 10 » is another one, and a session
  // taken up again carries on the same (its quiz was saved).
  const { startExercise } = usage;
  const dailySessionId = dailyRun?.session.id ?? null;
  const latestDailyRun = useRef(dailyRun);
  useLayoutEffect(() => {
    latestDailyRun.current = dailyRun;
  });
  useEffect(() => {
    const run = latestDailyRun.current;
    if (dailySessionId && run) {
      startExercise(dailyExerciseOf(run.session), Boolean(run.saved));
    }
  }, [dailySessionId, startExercise]);

  // The time spent on exercises, for the account; nothing when it is off.
  const settleStudyTime = useStudyTime({
    studying: inExercise,
    idleMs: quizMode === "exam" && view === "quiz" ? EXAM_IDLE_MS : IDLE_MS,
    onTime: account.recordTime
  });

  // A series that went to its end; `score` is null when it has none.
  const recordFinished = (exercise: UsageExercise, score: number | null) => {
    settleStudyTime();
    account.recordSession(score);
    track({
      name: "exercise_done",
      format: exercise.format,
      family: exercise.family,
      // Already « local » for a list made in the app.
      list: toTrackedList(exercise.listId, true)
    });
  };

  // The last pile a card went to, to take the same answer back on « Annuler »;
  // and whether this pass of the deck has been counted: undoing its last card
  // and sorting it again finishes it a second time.
  const lastFlashcard = useRef<{ itemId: string; correct: boolean } | null>(null);
  const deckCounted = useRef(false);

  // Google Analytics (lib/track.ts): inert but on the production domain.
  useEffect(() => {
    if (NEXT_ENABLED && appReady && agreement.accepted) {
      startTracking();
    }
  }, [appReady, agreement.accepted]);

  const openedListId = selectedList?.id ?? null;
  const openedFamily = selectedList ? libraryChoiceOf(selectedList) : null;
  useEffect(() => {
    if (openedListId && openedFamily) {
      if (NEXT_ENABLED) {
        // What a new student last opened tells the subject of the day.
        setLastListId(openedListId);
      }
      track({
        name: "list_open",
        family: openedFamily,
        list: toTrackedList(openedListId, isPublicListId(openedListId))
      });
    }
  }, [openedListId, openedFamily]);

  // What signing in would interrupt: some answers of a first sign-in reload the
  // page (lib/account/sign-in-trip.ts), and the series is then taken up again.
  const tripExercise: TripExercise | null = dailySessionId
    ? { kind: "daily" }
    : openedListId && view === "quiz"
      ? { kind: "list", listId: openedListId, mode: quizMode }
      : null;
  const trip = useSignInTrip({
    status: account.state.status,
    exercise: tripExercise,
    onLogin: () => track({ name: "login" })
  });

  useEffect(() => {
    if (!pendingFocusId) {
      return;
    }
    const target = document.getElementById(pendingFocusId);
    // After the first language choice the lists load first: the loading
    // screen has no target yet, so the focus waits for the app.
    if (!target && !appReady) {
      return;
    }
    target?.focus({
      preventScroll:
        pendingFocusId === EXAM_PICKER_HEADING_ID ||
        // The session of the day stands above it, and must stay in view.
        (NEXT_ENABLED && pendingFocusId === LIBRARY_HEADING_ID)
    });
    setPendingFocusId(null);
  }, [pendingFocusId, appReady]);

  // Each list remembers its own quiz direction; refresh it on selection change.
  useEffect(() => {
    setQuizDirection(selectedListId ? readQuizDirection(selectedListId) : "forward");
  }, [selectedListId]);

  useEffect(() => {
    if (!transferNotice) {
      return;
    }

    const timeout = window.setTimeout(() => setTransferNotice(null), 5200);
    return () => window.clearTimeout(timeout);
  }, [transferNotice]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    const host = window.location.hostname;
    const isLocalDevHost =
      ["localhost", "127.0.0.1", "::1"].includes(host) ||
      /^10\./.test(host) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
      /^192\.168\./.test(host) ||
      /\.local$/.test(host);
    const canRegister = window.location.protocol === "https:" || isLocalDevHost;

    if (process.env.NODE_ENV !== "production" || !canRegister) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          registrations.forEach((registration) => registration.unregister())
        )
        .catch(() => undefined);
      return;
    }

    const registerServiceWorker = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => undefined);
    };

    if (document.readyState === "complete") {
      registerServiceWorker();
      return;
    }

    window.addEventListener("load", registerServiceWorker);
    return () => window.removeEventListener("load", registerServiceWorker);
  }, []);

  // `created`: a list just added, not yet in `store.listMap` (state updates
  // are not applied until the next render).
  const showList = (listId: string, created?: WordList) => {
    // Same rule as on load: a list shown under another choice brings it along.
    const list = created ?? store.listMap.get(listId);
    if (list && libraryChoiceOf(list) !== exam) {
      setExam(libraryChoiceOf(list));
      writeExamChoice(libraryChoiceOf(list));
    }
    daily.leave();
    setPickingExam(false);
    setMockRun(null);
    setSelectedListId(listId);
    setView("list");
    writePreferredListId(listId);
  };

  const goHome = () => {
    daily.leave();
    setPickingExam(false);
    setMockRun(null);
    setSelectedListId(null);
    setView("home");
    writePreferredListId(null);
  };

  const chooseExam = (nextExam: LibraryChoice) => {
    setExam(nextExam);
    writeExamChoice(nextExam);
    goHome();
    window.scrollTo({ top: 0 });
    setPendingFocusId(LIBRARY_HEADING_ID);
  };

  // « Changer d'examen » can sit far down the library on a phone: the picker
  // would otherwise open already scrolled past its heading.
  const changeExam = () => {
    goHome();
    setPickingExam(true);
    window.scrollTo({ top: 0 });
    setPendingFocusId(EXAM_PICKER_HEADING_ID);
  };

  const cancelExamChange = () => {
    goHome();
    setPendingFocusId(LIBRARY_HEADING_ID);
  };

  const openList = (listId: string) => {
    showList(listId);
  };

  const deleteList = (listId: string) => {
    const list = store.listMap.get(listId);
    if (!list) {
      return;
    }

    if (isPublicListId(listId)) {
      setTransferNotice({
        tone: "error",
        message: messages.shell.sharedListsKept
      });
      return;
    }

    if (window.confirm(messages.shell.deleteListConfirm(list.title))) {
      const result = store.deleteList(listId);
      if (result.deleted && selectedListId === listId) {
        goHome();
      }
    }
  };

  const submitListForm = (input: {
    title: string;
    language?: string;
    course?: string;
  }) => {
    const editedId =
      listFormState?.mode === "edit" ? listFormState.list.id : null;
    // A course typed as « physique » joins an existing « Physique ». The list
    // being edited is left out, so fixing the case of its own course works.
    const course = resolveCourse(
      input.course,
      listCourses(personalLists.filter((list) => list.id !== editedId), textLocale),
      textLocale
    );
    input = { ...input, course };

    if (listFormState?.mode === "edit") {
      const result = store.updateList(listFormState.list.id, input);
      if (result.copied) {
        showList(result.listId);
        setTransferNotice({
          tone: "success",
          message: messages.shell.localCopyCreated
        });
      }
      setListFormState(null);
      return;
    }

    const nextList = store.addList(input);
    showList(nextList.id, nextList);
    setListFormState(null);
  };

  const openAddWord = (listId = selectedListId) => {
    if (!listId) {
      return;
    }

    showList(listId);
    setListFormState(null);
    setWordFormListId(listId);
    setEditingWord(null);
    setWordFormSession((session) => session + 1);
    setWordFormOpen(true);
  };

  const submitWordForm = (input: WordInput) => {
    const activeListId = wordFormListId ?? selectedListId;

    if (!activeListId) {
      return;
    }

    showList(activeListId);
    setListFormState(null);

    const result = editingWord
      ? store.updateWord(activeListId, editingWord.id, input)
      : store.addWord(activeListId, input);

    if (result.copied) {
      showList(result.listId);
      setTransferNotice({
        tone: "success",
        message: messages.shell.localCopyCreated
      });
    }

    setWordFormOpen(false);
    setWordFormListId(null);
    setEditingWord(null);
  };

  const changeQuizDirection = (direction: QuizDirection) => {
    setQuizDirection(direction);
    if (selectedListId) {
      writeQuizDirection(selectedListId, direction);
    }
  };

  const startQuiz = (mode: QuizMode, list = selectedList) => {
    if (!list) {
      return;
    }

    const session = readQuizSession(list.id, mode);
    setQuizInitialSession(session);
    setScoreCelebration({
      celebrate: false,
      masteredAtStart: session ? null : masteredIds(list)
    });
    setQuizMode(mode);
    setQuizAttempts([]);
    setQuizOutcome({ unanswered: 0, timedOut: false });
    setView("quiz");
    usage.startExercise(exerciseOf(list, mode), Boolean(session));
  };

  /** The session of the day takes the screen, whatever was open. */
  const showDaily = () => {
    setPickingExam(false);
    setMockRun(null);
    setSelectedListId(null);
    setView("home");
    writePreferredListId(null);
    setQuizAttempts([]);
    window.scrollTo({ top: 0 });
  };

  const startDaily = (subject?: SubjectId) => {
    if (daily.start(subject)) {
      showDaily();
    }
  };

  const moreDaily = () => {
    if (daily.more()) {
      showDaily();
    }
  };

  const planSaved = (settings: PlanSettings) => {
    // Making a plan counts, changing it does not (`daily` is the one before).
    if (!daily.settings) {
      track({
        name: "plan_created",
        family: familyOf(settings.subject),
        daysLeft: settings.date ? daysBetween(daily.today, settings.date) : 0,
        minutes: settings.minutes
      });
    }
  };

  // Back from a sign-in that reloaded the page: the series goes on.
  useEffect(() => {
    const exercise = trip.resume;
    if (!exercise || !appReady || (exercise.kind === "daily" && !daily.view)) {
      return;
    }
    trip.resumed();
    if (exercise.kind === "daily") {
      if (daily.view?.status === "resume") {
        startDaily();
      }
      return;
    }
    const list = store.listMap.get(exercise.listId);
    if (list && isListShown(list, locale) && readQuizSession(list.id, exercise.mode)) {
      showList(list.id);
      startQuiz(exercise.mode, list);
    }
  });

  // From the press itself: Google's window opens at once, over the panel that
  // says what is going on (and why, if it stops).
  const withAgreement = (then: () => void) => {
    if (agreement.accepted) {
      then();
    } else {
      setAgreementAsked({ then });
    }
  };
  const signInNow = () =>
    withAgreement(() => {
      panelLeaves.current = true;
      setAccountPanelOpen(true);
      void account.signIn();
    });
  const openAccount = () => {
    if (account.state.status === "signed-out") {
      withAgreement(() => setAccountPanelOpen(true));
    } else {
      setAccountPanelOpen(true);
    }
  };
  const replyToAgreement = (accepted: boolean) => {
    agreement.reply(accepted);
    setAgreementAsked(null);
    if (accepted) {
      agreementAsked?.then();
    } else if (account.state.uid) {
      // No account without it.
      void account.signOut();
    }
  };

  const signInRef = useRef(signInNow);
  useEffect(() => {
    signInRef.current = signInNow;
  });
  const accountStatus = account.state.status;
  useEffect(() => {
    if (signInWaiting && accountStatus === "signed-out") {
      setSignInWaiting(false);
      signInRef.current();
    }
  }, [signInWaiting, accountStatus]);
  // A deleted account takes its agreement with it.
  const { notice } = account.state;
  const { forget } = agreement;
  useEffect(() => {
    if (notice === "data-deleted" || notice === "account-deleted") {
      setAgreementLater(true);
      forget();
    }
  }, [notice, forget]);
  useEffect(() => {
    if (panelLeaves.current && accountStatus === "signed-in") {
      panelLeaves.current = false;
      setAccountPanelOpen(false);
    }
  }, [accountStatus]);

  // « Demander au coach » under a wrong answer. The exercise stays behind the
  // account panel.
  const coach: CoachHooks = {
    owner: account.state.uid,
    agreed: agreement.accepted,
    onAgreement: () => withAgreement(() => undefined),
    onCoach: (source) => {
      track({ name: "coach_open", source });
      if (source === "live") {
        account.recordCoach();
      }
    },
    onReport: account.saveReport,
    onSignIn: signInNow
  };

  const startMock = (id: string) => {
    const mock = findMock(id);
    if (!mock) {
      return;
    }
    setMockToConfirm(null);
    setSelectedListId(null);
    writePreferredListId(null);
    setMockRun("run" in mock ? { exam: mock.exam, run: mock.run } : { courseExam: mock.id });
    const session = readQuizSession(mock.id, "exam");
    setQuizInitialSession(session);
    setScoreCelebration({
      celebrate: false,
      masteredAtStart: session || !("run" in mock) ? null : masteredIds(mock.list)
    });
    setQuizMode("exam");
    setQuizAttempts([]);
    setQuizOutcome({ unanswered: 0, timedOut: false });
    setView("quiz");
    window.scrollTo({ top: 0 });
    usage.startExercise(mockExerciseOf(mock), Boolean(session));
  };

  const startFlashcards = (list: WordList) => {
    const position = readFlashcardPosition(list.id, list.items.length);
    setFlashcardInitialIndex(position);
    lastFlashcard.current = null;
    deckCounted.current = false;
    setView("flashcards");
    // A deck reopened at its saved card carries on the same run, like a
    // resumed quiz. A finished deck saved its position back to 0: a new run.
    usage.startExercise(exerciseOf(list, "flashcards"), position > 0);
  };

  const reviewTest = (entry: TestHistoryEntry) => {
    setQuizInitialSession(null);
    setScoreCelebration({ celebrate: false, masteredAtStart: null });
    setQuizMode(entry.mode);
    setQuizAttempts(entry.attempts);
    setQuizOutcome({ unanswered: entry.unanswered ?? 0, timedOut: false });
    setView("score");
  };

  const deleteWord = (listId: string, itemId: string) => {
    const result = store.deleteWord(listId, itemId);
    if (result.copied) {
      showList(result.listId);
      setTransferNotice({
        tone: "success",
        message: messages.shell.localCopyCreated
      });
    }
  };

  // On a first choice there is no language yet: the question is asked in the
  // language being chosen.
  const confirmMessages = messagesFor(locale ?? localeToConfirm);
  const localeConfirmModal = (
    <Modal
      open={Boolean(localeToConfirm)}
      title={confirmMessages.app.changeLanguage.title}
      onClose={() => setLocaleToConfirm(null)}
      footer={
        <>
          <Button variant="ghost" onClick={() => setLocaleToConfirm(null)}>
            {confirmMessages.app.changeLanguage.cancel}
          </Button>
          <Button onClick={() => localeToConfirm && commitLocale(localeToConfirm)}>
            {confirmMessages.app.changeLanguage.confirm}
          </Button>
        </>
      }
    >
      <p className="modal-lead">{confirmMessages.app.changeLanguage.body}</p>
    </Modal>
  );

  if (!localeReady) {
    return <LoadingScreen />;
  }

  // The language screen replaces everything — topbar included — until a
  // language is known, on every width; and again when the « Langue » control
  // reopens it.
  if (!locale || pickingLocale) {
    return (
      <MessagesProvider locale={locale ?? DEFAULT_LOCALE} messages={messages}>
        <main id="workspace" tabIndex={-1} className="language-screen">
          <LanguagePicker
            currentLocale={pickingLocale ? locale : null}
            onChoose={chooseLocale}
            onCancel={pickingLocale && locale ? cancelLocaleChange : undefined}
            // First visit only: later, the button is on every other screen.
            onSignIn={
              NEXT_ENABLED && !locale
                ? (next) => {
                    setSignInWaiting(true);
                    chooseLocale(next);
                  }
                : undefined
            }
          />
        </main>
        {localeConfirmModal}
      </MessagesProvider>
    );
  }

  if (!store.hydrated || !uiHydrated) {
    return <LoadingScreen />;
  }

  // « Tout reste sur ton appareil » is no longer true once accounts exist.
  const welcomeIntro = canEditLibrary
    ? NEXT_ENABLED
      ? messages.shell.welcomeIntroEditableNext
      : messages.shell.welcomeIntroEditable
    : NEXT_ENABLED
      ? messages.shell.welcomeIntroCuratedNext
      : messages.shell.welcomeIntroCurated;

  const appFooter = (
    <footer className="app-footer">
      <span>{messages.shell.version(APP_BUILD_LABEL)}</span>
      {feedbackUrl ? (
        <a href={feedbackUrl}>
          <MessageSquare size={14} aria-hidden="true" /> {messages.shell.feedback}
        </a>
      ) : null}
      {NEXT_ENABLED ? <LegalLink>{messages.legal.link}</LegalLink> : null}
    </footer>
  );

  const appShell = (
    <div className={inExercise ? "app-shell app-shell-exercise" : "app-shell"}>
      <a className="skip-link" href="#workspace">
        {messages.shell.skipLink}
      </a>
      {inExercise ? (
        <header className="exercise-topbar">
          <BrandLogo />
        </header>
      ) : (
        <header className={cx("app-topbar", NEXT_ENABLED && "app-topbar-next")}>
          <button type="button" className="brand-button" onClick={NEXT_ENABLED ? changeExam : goHome}>
            <BrandLogo />
            <strong>{messages.shell.brand}</strong>
          </button>
          <div className="topbar-actions">
            {/* Not in an exercise: the exercise topbar holds only the logo. */}
            <IconButton
              className="language-toggle"
              label={messages.app.languageControl}
              onClick={openLanguagePicker}
            >
              <Languages size={19} />
            </IconButton>
            <IconButton
              className="theme-toggle"
              label={messages.shell.themeToggle(messages.shell.themeLabels[themePreference])}
              onClick={cycleTheme}
            >
              {themePreference === "dark" ? (
                <Moon size={19} />
              ) : themePreference === "light" ? (
                <Sun size={19} />
              ) : (
                <SunMoon size={19} />
              )}
            </IconButton>
            {NEXT_ENABLED ? (
              showExamPicker ? null : (
                <Button
                  className="topbar-exam"
                  variant="outline"
                  size="sm"
                  icon={<ArrowLeftRight size={16} aria-hidden="true" />}
                  onClick={changeExam}
                >
                  {messages.library.current.change}
                </Button>
              )
            ) : (
              <Button variant="ghost" size="sm" icon={<Home size={17} />} onClick={goHome}>
                {messages.shell.home}
              </Button>
            )}
            {cloudSync.cloudEnabled ? (
              <Button
                className="topbar-transfer"
                variant="secondary"
                size="sm"
                icon={<Smartphone size={17} />}
                onClick={() => setSyncModalOpen(true)}
                title={messages.shell.syncTitle(messages.shell.syncStatusLabels[cloudSync.status])}
              >
                <span className="topbar-action-label">{messages.shell.syncButton}</span>
              </Button>
            ) : null}
            {canEditLibrary ? (
              <Button
                className="topbar-new-list"
                size="sm"
                icon={<Plus size={17} />}
                onClick={() => setListFormState({ mode: "create" })}
              >
                <span className="topbar-new-label">{messages.shell.newList}</span>
              </Button>
            ) : null}
            <AccountButton
              state={account.state}
              compact={canEditLibrary}
              onOpen={openAccount}
              onSignIn={signInNow}
            />
          </div>
        </header>
      )}

      {store.storageError ? (
        <div className="transfer-notice transfer-notice-error" role="alert">
          {store.storageError}
        </div>
      ) : null}

      {transferNotice ? (
        <div
          className={`transfer-notice transfer-notice-${transferNotice.tone}`}
          role={transferNotice.tone === "error" ? "alert" : "status"}
        >
          {transferNotice.message}
        </div>
      ) : null}

      {!inExercise && !accountPanelOpen ? (
        <AccountBanner
          state={account.state}
          onOpen={openAccount}
          onDismiss={account.dismiss}
        />
      ) : null}
      <AccountPanel
        account={account}
        open={accountPanelOpen}
        inExercise={inExercise && !daily.end}
        onClose={() => setAccountPanelOpen(false)}
      />
      {NEXT_ENABLED ? (
        <AgreementDialog
          open={
            agreementAsked !== null ||
            (agreement.unanswered && !agreementLater && !inExercise && !accountPanelOpen)
          }
          onReply={replyToAgreement}
          // Asked by « Se connecter »: Google's window comes right after.
          onAcceptStart={agreementAsked ? account.prepareSignIn : undefined}
          onClose={() => {
            setAgreementAsked(null);
            setAgreementLater(true);
          }}
        />
      ) : null}
      {NEXT_ENABLED ? <ReminderKeeper account={account} /> : null}

      <SyncDeviceModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        makePairingLink={cloudSync.makePairingLink}
      />

      {showExamPicker ? (
        <main id="workspace" tabIndex={-1} className="workspace exam-home">
          <ExamPicker
            currentExam={exam}
            lists={visibleLists}
            onChoose={chooseExam}
            onCancel={exam && pickingExam ? cancelExamChange : undefined}
            onChangeLanguage={openLanguagePicker}
            invite={
              NEXT_ENABLED ? (
                <AccountInvite state={account.state} onSignIn={signInNow} />
              ) : undefined
            }
          />
          <div className="exam-home-foot">{appFooter}</div>
        </main>
      ) : (
        <main
          id="workspace"
          tabIndex={-1}
          className={cx(
            "workspace",
            hasWorkspaceSelection && "has-selection",
            inExercise && "exercise-mode"
          )}
        >
          <aside className="library-panel">
            {NEXT_ENABLED ? (
              <DailyHome
                daily={daily}
                onStart={startDaily}
                onMore={moreDaily}
                onStartMock={setMockToConfirm}
                onPlanCreated={planSaved}
              />
            ) : null}
            <ListLibrary
              // One main action: the session of the day replaces the greeting.
              greeting={!daily.view}
              canEdit={canEditLibrary}
              exam={exam}
              lists={libraryLists}
              selectedListId={selectedListId}
              onChangeExam={changeExam}
              onChangeLanguage={openLanguagePicker}
              onCreate={() => setListFormState({ mode: "create" })}
              onDelete={deleteList}
              onEdit={(list) => setListFormState({ mode: "edit", list })}
              onSelect={openList}
              mockExams={mockCards}
              courseExams={courseExamCards}
              onStartMock={setMockToConfirm}
            />
            {/* Deliberately in the library panel rather than the welcome panel:
                below 760px the welcome panel is display:none, so anything put
                there would never reach a phone. Hidden with the panel during
                an exercise. */}
            {appFooter}
          </aside>

          <section className="workspace-panel">
            {!hasWorkspaceSelection ? (
              <section className="welcome-panel" aria-labelledby="welcome-title">
                <div className="welcome-copy">
                  <p className="eyebrow">{messages.shell.brand}</p>
                  <h1 id="welcome-title">{messages.shell.welcomeTitle}</h1>
                  {/* The welcome panel is the one place a creation path survived
                      the curated-library lockdown: the topbar button was gated,
                      this one was not, and it shipped live to production. It is
                      display:none below 760px, so it hid from the mobile specs
                      too. Gate the copy with it — promising "crée tes listes"
                      to a tester who cannot is the same hollow offer. */}
                  <p>
                    {welcomeIntro}
                  </p>
                  <div className="welcome-actions">
                    {canEditLibrary ? (
                      <Button
                        icon={<Plus size={18} />}
                        onClick={() => setListFormState({ mode: "create" })}
                      >
                        {messages.shell.createList}
                      </Button>
                    ) : null}
                    <span className="welcome-metric">
                      <TaggedText
                        text={
                          canEditLibrary
                            ? messages.shell.listsStored(libraryLists.length)
                            : messages.shell.listsAvailable(libraryLists.length)
                        }
                        tags={{ 1: (count) => <strong>{count}</strong> }}
                      />
                    </span>
                  </div>
                  <InstallAppGuide />
                </div>
                <div className="mila-scene" aria-hidden="true">
                  <Mascot size={180} />
                  <span className="mila-scene-bubble mila-scene-bubble-a">{messages.shell.sceneBubbles.a}</span>
                  <span className="mila-scene-bubble mila-scene-bubble-b">{messages.shell.sceneBubbles.b}</span>
                  <span className="mila-scene-bubble mila-scene-bubble-c">{messages.shell.sceneBubbles.c}</span>
                </div>
              </section>
            ) : null}

            {hasSelectedList && !selectedList ? (
              <section className="detail" aria-labelledby="list-loading-title">
                <div className="empty-state">
                  <h2 id="list-loading-title">{messages.shell.listLoading}</h2>
                </div>
              </section>
            ) : null}

            {selectedList && view === "list" ? (
              <ListDetail
                canEdit={canEditLibrary}
                direction={quizDirection}
                list={selectedList}
                onAddWord={() => openAddWord(selectedList.id)}
                onBack={goHome}
                onDeleteList={() => deleteList(selectedList.id)}
                onDeleteWord={(itemId) => deleteWord(selectedList.id, itemId)}
                onDirectionChange={changeQuizDirection}
                onEditList={() => setListFormState({ mode: "edit", list: selectedList })}
                onEditWord={(item) => {
                  setWordFormListId(selectedList.id);
                  setEditingWord(item);
                  setWordFormSession((session) => session + 1);
                  setWordFormOpen(true);
                }}
                onResetProgress={() => setResetProgressList(selectedList)}
                onReviewTest={reviewTest}
                onStartFlashcards={() => startFlashcards(selectedList)}
                onStartQuiz={startQuiz}
              />
            ) : null}

            {selectedList && view === "flashcards" ? (
              <FlashcardMode
                initialIndex={flashcardInitialIndex}
                list={selectedList}
                onAssess={(itemId, outcome) => {
                  store.recordFlashcardProgress(selectedList.id, itemId, outcome);
                  const correct = outcome === "mastered";
                  lastFlashcard.current = { itemId, correct };
                  account.recordAnswer({ listId: selectedList.id, cardId: itemId, correct });
                }}
                onBack={() => setView("list")}
                onComplete={() => {
                  usage.endExercise("finished");
                  if (!deckCounted.current) {
                    deckCounted.current = true;
                    recordFinished(exerciseOf(selectedList, "flashcards"), null);
                  }
                }}
                onRestart={() => {
                  deckCounted.current = false;
                  usage.startExercise(exerciseOf(selectedList, "flashcards"), false);
                }}
                onPositionChange={(nextIndex) =>
                  writeFlashcardPosition(selectedList.id, nextIndex)
                }
                onUndo={(snapshot) => {
                  store.undoFlashcardAssessment(selectedList.id, snapshot);
                  const undone = lastFlashcard.current;
                  if (undone?.itemId === snapshot.id) {
                    lastFlashcard.current = null;
                    account.undoAnswer({
                      listId: selectedList.id,
                      cardId: undone.itemId,
                      correct: undone.correct
                    });
                  }
                }}
              />
            ) : null}

            {selectedList && view === "quiz" ? (
              <QuizRunner
                direction={quizDirection}
                initialSession={quizInitialSession}
                list={selectedList}
                mode={quizMode}
                coach={coach}
                onAttemptFinalized={(attempt) => recordAttempt(selectedList.id, attempt)}
                onBack={() => setView("list")}
                // « Quitter l'examen » (Chrono examen): the series is dropped,
                // so reopening the mode starts a fresh one instead of resuming.
                // No history entry: it is not a result. Answers already
                // finalized stay in the SRS, like any other.
                onAbandon={() => {
                  clearQuizSession(selectedList.id, quizMode);
                  setQuizInitialSession(null);
                  setView("list");
                }}
                onFinish={(attempts, outcome) => {
                  usage.endExercise("finished");
                  clearQuizSession(selectedList.id, quizMode);
                  // A timed run abandoned with « Retour » and reopened after its
                  // deadline has no answer at all: it is not a result, so it is
                  // not written to the history as a 0 %.
                  if (attempts.length > 0) {
                    store.addTestHistory(selectedList.id, {
                      attempts,
                      mode: quizMode,
                      unanswered: outcome.unanswered
                    });
                    recordFinished(
                      exerciseOf(selectedList, quizMode),
                      percentOf(attempts, outcome.unanswered)
                    );
                  }
                  setQuizAttempts(attempts);
                  setQuizOutcome(outcome);
                  setQuizInitialSession(null);
                  setScoreCelebration((value) => ({ ...value, celebrate: true }));
                  setView("score");
                }}
                onSessionChange={writeQuizSession}
              />
            ) : null}

            {dailyRun && !daily.end ? (
              <QuizRunner
                // « Encore 10 » is another series, not the same one resumed.
                key={dailyRun.key}
                direction="forward"
                initialSession={dailyRun.saved}
                list={dailyRun.session.list}
                mode={DAILY_MODE}
                sourceListOf={(itemId) => {
                  const listId = dailyRun.session.sourceListIds.get(itemId);
                  return visibleLists.find((list) => list.id === listId);
                }}
                coach={coach}
                onAttemptFinalized={(attempt) => {
                  // Absent when another tab already recorded this card.
                  const listId = daily.sourceListId(attempt.itemId);
                  if (listId) {
                    recordAttempt(listId, attempt);
                  }
                }}
                onBack={daily.leave}
                onFinish={(attempts, outcome) => {
                  usage.endExercise("finished");
                  setQuizAttempts(attempts);
                  daily.finish();
                  recordFinished(
                    dailyExerciseOf(dailyRun.session),
                    percentOf(attempts, outcome.unanswered)
                  );
                  track({
                    name: "daily_done",
                    cards: attempts.length,
                    withPlan: Boolean(daily.settings)
                  });
                }}
                onSessionChange={writeQuizSession}
              />
            ) : null}

            {dailyRun && daily.end ? (
              <DailyEnd
                end={daily.end}
                attempts={quizAttempts}
                lists={visibleLists}
                onMore={moreDaily}
                onBack={daily.leave}
              >
                <ReminderOffer
                  account={account}
                  onOpenAccount={openAccount}
                />
              </DailyEnd>
            ) : null}

            {activeMock && view === "quiz" ? (
              <QuizRunner
                direction="forward"
                examPlan={{
                  title: activeMock.title,
                  sections: activeMock.sections,
                  ordered: "run" in activeMock ? activeMock.ordered : true,
                  ...("contexts" in activeMock
                    ? { course: { contexts: activeMock.contexts } }
                    : {})
                }}
                initialSession={quizInitialSession}
                list={activeMock.list}
                mode="exam"
                onAttemptFinalized={(attempt) => {
                  // A course's exam has no list to record on.
                  const sourceListId =
                    "sourceListIds" in activeMock
                      ? activeMock.sourceListIds.get(attempt.itemId)
                      : undefined;
                  recordAttempt(sourceListId ?? null, attempt);
                }}
                onBack={goHome}
                onFinish={(attempts, outcome) => {
                  // « Arrêter l’examen » reaches the score too, but the student
                  // quit: it ends as « left » (spec), like ✕ and « Quitter ».
                  usage.endExercise(outcome.stopped ? "left" : "finished");
                  clearQuizSession(activeMock.id, "exam");
                  if (attempts.length > 0) {
                    const result = {
                      correct: attempts.filter((attempt) => attempt.isCorrect).length,
                      total: attempts.length + outcome.unanswered,
                      finishedAt: new Date().toISOString()
                    };
                    writeMockResult(activeMock.id, result);
                    setMockResults((results) => ({ ...results, [activeMock.id]: result }));
                    // « Arrêter l’examen » is not a finished one here either.
                    if (!outcome.stopped) {
                      recordFinished(
                        mockExerciseOf(activeMock),
                        percentOf(attempts, outcome.unanswered)
                      );
                    }
                  }
                  setQuizAttempts(attempts);
                  setQuizOutcome(outcome);
                  setQuizInitialSession(null);
                  setScoreCelebration((value) => ({ ...value, celebrate: true }));
                  setView("score");
                }}
                onSessionChange={writeQuizSession}
              />
            ) : null}

            {activeMock && view === "score" ? (
              <ScoreScreen
                mockTitle={messages.shell.mockScoreTitle(
                  activeMock.list.title,
                  activeMock.title
                )}
                correction={
                  "contexts" in activeMock ? (
                    <ExamCorrection exam={activeMock} attempts={quizAttempts} />
                  ) : undefined
                }
                list={activeMock.list}
                mode="exam"
                attempts={quizAttempts}
                unanswered={quizOutcome.unanswered}
                timedOut={quizOutcome.timedOut}
                stopped={quizOutcome.stopped}
                celebrate={scoreCelebration.celebrate}
                masteredAtStart={scoreCelebration.masteredAtStart}
                onBack={goHome}
                onRepeat={() => {
                  clearQuizSession(activeMock.id, "exam");
                  setQuizAttempts([]);
                  setQuizOutcome({ unanswered: 0, timedOut: false });
                  setQuizInitialSession(null);
                  setScoreCelebration({
                    celebrate: false,
                    masteredAtStart:
                      "run" in activeMock ? masteredIds(activeMock.list) : null
                  });
                  setView("quiz");
                  usage.startExercise(mockExerciseOf(activeMock), false);
                }}
              />
            ) : null}

            {selectedList && view === "score" ? (
              <ScoreScreen
                list={selectedList}
                mode={quizMode}
                attempts={quizAttempts}
                unanswered={quizOutcome.unanswered}
                timedOut={quizOutcome.timedOut}
                celebrate={scoreCelebration.celebrate}
                masteredAtStart={scoreCelebration.masteredAtStart}
                onBack={() => setView("list")}
                onRepeat={() => {
                  clearQuizSession(selectedList.id, quizMode);
                  setQuizAttempts([]);
                  setQuizOutcome({ unanswered: 0, timedOut: false });
                  setQuizInitialSession(null);
                  setScoreCelebration({
                    celebrate: false,
                    masteredAtStart: masteredIds(selectedList)
                  });
                  setView("quiz");
                  usage.startExercise(exerciseOf(selectedList, quizMode), false);
                }}
              />
            ) : null}
          </section>
        </main>
      )}

      <ListFormModal
        open={Boolean(listFormState)}
        list={listFormState?.mode === "edit" ? listFormState.list : null}
        courses={courseSuggestions}
        onClose={() => setListFormState(null)}
        onAddWord={(list) => {
          openAddWord(list.id);
        }}
        onSubmit={submitListForm}
      />

      <WordFormModal
        key={wordFormSession}
        open={wordFormOpen}
        item={editingWord}
        onClose={() => {
          setWordFormOpen(false);
          setWordFormListId(null);
          setEditingWord(null);
        }}
        onSubmit={submitWordForm}
      />

      <Modal
        open={Boolean(confirmingMock)}
        title={
          confirmingMock
            ? messages.shell.mockRules.title(
                confirmingMock.title,
                confirmingMock.list.title
              )
            : ""
        }
        onClose={() => setMockToConfirm(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMockToConfirm(null)}>
              {messages.shell.mockRules.cancel}
            </Button>
            <Button onClick={() => mockToConfirm && startMock(mockToConfirm)}>
              {confirmingCard?.inProgress
                ? messages.shell.mockRules.resume
                : messages.shell.mockRules.start}
            </Button>
          </>
        }
      >
        {confirmingMock && confirmingCard ? (
          <div className="mock-rules">
            <p className="mock-rules-summary">
              <TaggedText
                text={messages.shell.mockRules.summary(
                  confirmingCard.questionCount,
                  confirmingCard.duration
                )}
                tags={{
                  1: (text) => <strong>{text}</strong>,
                  2: (text) => <strong>{text}</strong>
                }}
              />
            </p>
            <ul>
              <li>
                {"run" in confirmingMock
                  ? messages.shell.mockRules.asOnTheDay
                  : messages.shell.mockRules.courseExam}
              </li>
              {confirmingMock.sections.length > 1 ? (
                <li>
                  {messages.shell.mockRules.parts(
                    confirmingMock.sections.map((section) => ({
                      label: section.label,
                      count: section.count,
                      duration: formatExamDuration(section.seconds, messages)
                    }))
                  )}
                </li>
              ) : null}
              <li>{messages.shell.mockRules.unanswered}</li>
              <li>{messages.shell.mockRules.pauseOrStop}</li>
              {!("run" in confirmingMock) ? (
                <li>{messages.shell.mockRules.courseSource}</li>
              ) : confirmingMock.run === "complet" ? (
                <li>{messages.shell.mockRules.fullExam}</li>
              ) : (
                <li>{messages.shell.mockRules.officialFormat}</li>
              )}
            </ul>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(resetProgressList)}
        title={messages.shell.resetProgress.title}
        onClose={() => setResetProgressList(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetProgressList(null)}>
              {messages.shell.resetProgress.cancel}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (resetProgressList) {
                  store.resetProgress(resetProgressList.id);
                  setTransferNotice({
                    tone: "success",
                    message: messages.shell.resetProgress.done(resetProgressList.title)
                  });
                }
                setResetProgressList(null);
              }}
            >
              {messages.shell.resetProgress.confirm}
            </Button>
          </>
        }
      >
        {resetProgressList ? (
          <>
            <p className="modal-lead">
              <TaggedText
                text={messages.shell.resetProgress.body(resetProgressList.items.length)}
                tags={{
                  1: () => (
                    <strong dir={cardDir(resetProgressList.title, textLocale)}>
                      {resetProgressList.title}
                    </strong>
                  )
                }}
              />
            </p>
            <p className="field-hint">{messages.shell.resetProgress.irreversible}</p>
          </>
        ) : null}
      </Modal>

      {localeConfirmModal}
    </div>
  );

  return (
    <MessagesProvider locale={locale ?? DEFAULT_LOCALE} messages={messages}>
      <NiqqudProvider enabled={!selectedList || hasBuiltinCards(selectedList.items)}>
        {appShell}
      </NiqqudProvider>
    </MessagesProvider>
  );
}
