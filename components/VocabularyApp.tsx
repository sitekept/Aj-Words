"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Home,
  MessageSquare,
  Plus,
  Smartphone
} from "lucide-react";
import { AJWordsScene } from "@/components/AJWordsScene";
import { BrandLogo } from "@/components/BrandLogo";
import { EXAM_PICKER_HEADING_ID, ExamPicker } from "@/components/ExamPicker";
import { FlashcardMode } from "@/components/FlashcardMode";
import { InstallAppGuide } from "@/components/InstallAppGuide";
import { ListDetail } from "@/components/ListDetail";
import { ListFormModal } from "@/components/ListFormModal";
import { LIBRARY_HEADING_ID, ListLibrary } from "@/components/ListLibrary";
import { QuizRunner } from "@/components/QuizRunner";
import { ScoreScreen } from "@/components/ScoreScreen";
import { SyncDeviceModal } from "@/components/SyncDeviceModal";
import { WordFormModal } from "@/components/WordFormModal";
import { Button, Modal, cx } from "@/components/ui";
import { canEditLibrary } from "@/lib/app-mode";
import { builtinLists } from "@/lib/builtin-vocabulary";
import {
  buildMockExam,
  mockExamDurationMs,
  mockExamLabel
} from "@/lib/mock-exam";
import { useCloudSync, type CloudSyncStatus } from "@/lib/useCloudSync";
import { APP_BUILD_LABEL, buildFeedbackUrl } from "@/lib/app-version";
import { readExamChoice, writeExamChoice } from "@/lib/exam-choice";
import { isExamId, type ExamId } from "@/lib/exams";
import { listCourses, resolveCourse } from "@/lib/courses";
import { readQuizDirection, writeQuizDirection } from "@/lib/quiz-preferences";
import {
  clearQuizSession,
  readQuizSession,
  writeQuizSession
} from "@/lib/quiz-session-storage";
import { useVocabularyStore, type WordInput } from "@/lib/useVocabularyStore";
import { isPublicListId } from "@/lib/vocabulary-storage";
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

// The raw CloudSyncStatus values leaked into the UI through the Sync button's
// tooltip ("Sync status: synced"). Keys stay as the type defines them; only the
// displayed wording is translated.
const SYNC_STATUS_LABELS: Record<CloudSyncStatus, string> = {
  disabled: "désactivée",
  connecting: "connexion…",
  syncing: "en cours…",
  synced: "à jour",
  error: "échec"
};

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

// « Examen de test ». Everything about it lives in this component's state and
// nowhere else: the synthetic list is never added to the store, its answers
// never reach the SRS or the test history, and its quiz session is never
// saved. Leaving the score screen (or reloading) loses the grade for good.
interface MockExamRun {
  exam: ExamId;
  /** The drawn exam as an in-memory list, in blueprint order. */
  list: WordList;
  /** Every card of the exam's bundled lists: where choice options come from. */
  pool: VocabularyItem[];
  durationMs: number;
}

/**
 * The bundled lists of `exam`, straight from the bundle: canonical cards, no
 * progress — a mock exam draws from the whole exam whatever the student has
 * studied, and local lists (even with an exam) are not part of it.
 */
const bundledExamLists = (exam: ExamId): WordList[] =>
  builtinLists.filter((list) => list.exam === exam);

const createMockExamRun = (exam: ExamId): MockExamRun | null => {
  const lists = bundledExamLists(exam);
  const questions = buildMockExam(lists, exam);
  if (!questions.length) {
    return null;
  }

  const now = new Date();
  const timestamp = now.toISOString();
  return {
    exam,
    list: {
      // Unique per run: QuizRunner rebuilds its questions when the id changes,
      // so « Recommencer » draws a new exam.
      id: `mock-exam-${exam}-${now.getTime()}`,
      title: mockExamLabel(exam),
      language: lists[0]?.language,
      exam,
      // Item ids are unique across the bundle (`<listId>-term-NNN`).
      items: questions.map((question) => question.item),
      testHistory: [],
      createdAt: timestamp,
      updatedAt: timestamp
    },
    pool: lists.flatMap((list) => list.items),
    durationMs: mockExamDurationMs(exam, questions)
  };
};

const noop = () => undefined;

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

export function VocabularyApp() {
  const store = useVocabularyStore();
  const cloudSync = useCloudSync(store);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  // The exam chosen on the welcome screen (null until chosen), and whether the
  // student is on the picker to change it. Read with the UI state, after mount.
  const [exam, setExam] = useState<ExamId | null>(null);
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
  const [quizOutcome, setQuizOutcome] = useState({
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
  // The « Examen de test » being taken, or whose score is on screen.
  const [mockExam, setMockExam] = useState<MockExamRun | null>(null);

  // A curated build shows the bundled library only. Local lists left in storage
  // by an earlier build (the old demo list, a list made before the library was
  // locked) stay stored but out of sight: a tester could neither edit nor delete
  // them here, and they are not part of the library being tested.
  const visibleLists = canEditLibrary
    ? store.lists
    : store.lists.filter((list) => isPublicListId(list.id));
  // The « Cours » field of the list form offers the courses already in use,
  // so one course is not split by a typo. Only lists without an exam: a
  // course on an exam list is never shown, so it must not be offered either.
  const personalLists = useMemo(
    () => visibleLists.filter((list) => !isExamId(list.exam)),
    [visibleLists]
  );
  const courseSuggestions = useMemo(
    () => listCourses(personalLists),
    [personalLists]
  );
  const visibleSelectedList = selectedListId
    ? store.listMap.get(selectedListId) ?? null
    : null;
  const selectedList =
    visibleSelectedList &&
    (canEditLibrary || isPublicListId(visibleSelectedList.id))
      ? visibleSelectedList
      : null;
  const hasSelectedList = Boolean(selectedListId);
  const hasWorkspaceSelection = hasSelectedList || Boolean(mockExam);
  // The welcome screen replaces both panels until an exam is chosen, and again
  // while changing it. An open list wins: `?list=` must land on the list.
  const showExamPicker = !hasWorkspaceSelection && (!exam || pickingExam);
  // An exercise (quiz, flashcards, the score that ends a quiz) gets the screen
  // to itself: no topbar actions, no library, no footer — only the logo and the
  // exercise, left through its own ✕ (« Quitter l'exercice »). The logo is not
  // a button there, so a stray tap cannot abandon a session.
  const inExercise =
    (Boolean(selectedList) || Boolean(mockExam)) &&
    (view === "quiz" || view === "flashcards" || view === "score");
  // What the library shows for the chosen exam: its lists, plus the lists that
  // belong to no exam (« Listes personnalisées »), which the choice never hides.
  const libraryLists = exam
    ? visibleLists.filter(
        (list) => list.exam === exam || !isExamId(list.exam)
      )
    : visibleLists;
  // What the library's « Examen de test » entry announces for the chosen exam:
  // the length and the time of a draw. Null hides the entry (an exam with no
  // bundled card).
  const mockExamSummary = useMemo(() => {
    if (!exam) {
      return null;
    }
    const questions = buildMockExam(bundledExamLists(exam), exam);
    return questions.length
      ? {
          exam,
          questionCount: questions.length,
          durationMs: mockExamDurationMs(exam, questions)
        }
      : null;
  }, [exam]);

  useEffect(() => {
    if (!store.hydrated || uiHydrated) {
      return;
    }

    const preferredListId = readPreferredListId();
    let chosenExam = readExamChoice();
    const preferredList = preferredListId
      ? store.listMap.get(preferredListId)
      : undefined;

    // Opening a list of the other exam (a `?list=` link, the remembered list)
    // switches to that exam rather than showing a library without it.
    if (
      preferredList &&
      (canEditLibrary || isPublicListId(preferredList.id)) &&
      isExamId(preferredList.exam) &&
      preferredList.exam !== chosenExam
    ) {
      chosenExam = preferredList.exam;
      writeExamChoice(chosenExam);
    }
    setExam(chosenExam);

    // Same visibility rule as `selectedList`: restoring a list a curated build
    // hides would leave the panel stuck on its loading state.
    if (
      preferredListId &&
      store.listMap.has(preferredListId) &&
      (canEditLibrary || isPublicListId(preferredListId))
    ) {
      setSelectedListId(preferredListId);
      setView("list");
    } else if (preferredListId) {
      writePreferredListId(null);
    }

    setUiHydrated(true);
  }, [store.hydrated, store.listMap, uiHydrated]);

  useEffect(() => {
    setFeedbackUrl(buildFeedbackUrl());
  }, []);

  useEffect(() => {
    if (!pendingFocusId) {
      return;
    }
    document
      .getElementById(pendingFocusId)
      ?.focus({ preventScroll: pendingFocusId === EXAM_PICKER_HEADING_ID });
    setPendingFocusId(null);
  }, [pendingFocusId]);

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

  const showList = (listId: string) => {
    // Same rule as on load: a list of the other exam brings its exam along.
    const list = store.listMap.get(listId);
    if (list && isExamId(list.exam) && list.exam !== exam) {
      setExam(list.exam);
      writeExamChoice(list.exam);
    }
    setPickingExam(false);
    setMockExam(null);
    setSelectedListId(listId);
    setView("list");
    writePreferredListId(listId);
  };

  const goHome = () => {
    setPickingExam(false);
    setMockExam(null);
    setSelectedListId(null);
    setView("home");
    writePreferredListId(null);
  };

  const chooseExam = (nextExam: ExamId) => {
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
        message:
          "Les listes partagées restent disponibles pour tout le monde. Modifie-la ou ajoute un mot pour en créer ta copie locale."
      });
      return;
    }

    if (window.confirm(`Supprimer « ${list.title} » et tous ses mots ?`)) {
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
      listCourses(personalLists.filter((list) => list.id !== editedId))
    );
    input = { ...input, course };

    if (listFormState?.mode === "edit") {
      const result = store.updateList(listFormState.list.id, input);
      if (result.copied) {
        showList(result.listId);
        setTransferNotice({
          tone: "success",
          message: "Une copie locale a été créée pour tes modifications."
        });
      }
      setListFormState(null);
      return;
    }

    const nextList = store.addList(input);
    showList(nextList.id);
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
        message: "Une copie locale a été créée pour tes modifications."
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

  const startQuiz = (mode: QuizMode) => {
    if (!selectedList) {
      return;
    }

    const session = readQuizSession(selectedList.id, mode);
    setQuizInitialSession(session);
    setScoreCelebration({
      celebrate: false,
      masteredAtStart: session ? null : masteredIds(selectedList)
    });
    setQuizMode(mode);
    setQuizAttempts([]);
    setQuizOutcome({ unanswered: 0, timedOut: false });
    setView("quiz");
  };

  // Draws a new exam every time (the first run and « Recommencer » alike).
  // The open list, if any, is closed on screen but `?list=` is left alone: the
  // mock exam has no address, and a reload simply lands back in the app.
  const startMockExam = (examId: ExamId) => {
    const run = createMockExamRun(examId);
    if (!run) {
      return;
    }
    setPickingExam(false);
    setSelectedListId(null);
    setMockExam(run);
    setQuizInitialSession(null);
    setScoreCelebration({ celebrate: false, masteredAtStart: null });
    setQuizMode("mock-exam");
    setQuizAttempts([]);
    setQuizOutcome({ unanswered: 0, timedOut: false });
    setView("quiz");
    window.scrollTo({ top: 0 });
  };

  // ✕ and « Retour aux listes »: back to the library of that exam. The run,
  // its answers and its score are dropped with the state.
  // Like goHome, minus writePreferredListId: a mock exam must leave storage
  // exactly as it found it, the remembered list included.
  const leaveMockExam = () => {
    setPickingExam(false);
    setMockExam(null);
    setSelectedListId(null);
    setView("home");
    setPendingFocusId(LIBRARY_HEADING_ID);
  };

  const startFlashcards = (list: WordList) => {
    setFlashcardInitialIndex(readFlashcardPosition(list.id, list.items.length));
    setView("flashcards");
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
        message: "Une copie locale a été créée pour tes modifications."
      });
    }
  };

  if (!store.hydrated || !uiHydrated) {
    return (
      <main className="loading-screen">
        <div className="loading-card">
          <BrandLogo />
          <span>Chargement d&rsquo;AJ Words</span>
        </div>
      </main>
    );
  }

  const appFooter = (
    <footer className="app-footer">
      <span>Version {APP_BUILD_LABEL}</span>
      {feedbackUrl ? (
        <a href={feedbackUrl}>
          <MessageSquare size={14} aria-hidden="true" /> Donner mon avis
        </a>
      ) : null}
    </footer>
  );

  return (
    <div className={inExercise ? "app-shell app-shell-exercise" : "app-shell"}>
      <a className="skip-link" href="#workspace">
        Aller au contenu
      </a>
      {inExercise ? (
        <header className="exercise-topbar">
          <BrandLogo />
        </header>
      ) : (
        <header className="app-topbar">
          <button type="button" className="brand-button" onClick={goHome}>
            <BrandLogo />
            <strong>AJ Words</strong>
          </button>
          <div className="topbar-actions">
            <Button variant="ghost" size="sm" icon={<Home size={17} />} onClick={goHome}>
              Accueil
            </Button>
            {cloudSync.cloudEnabled ? (
              <Button
                className="topbar-transfer"
                variant="secondary"
                size="sm"
                icon={<Smartphone size={17} />}
                onClick={() => setSyncModalOpen(true)}
                title={`Synchronisation : ${SYNC_STATUS_LABELS[cloudSync.status]}`}
              >
                <span className="topbar-action-label">Synchroniser</span>
              </Button>
            ) : null}
            {canEditLibrary ? (
              <Button
                className="topbar-new-list"
                size="sm"
                icon={<Plus size={17} />}
                onClick={() => setListFormState({ mode: "create" })}
              >
                <span className="topbar-new-label">Nouvelle liste</span>
              </Button>
            ) : null}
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
            <ListLibrary
              canEdit={canEditLibrary}
              exam={exam}
              lists={libraryLists}
              mockExam={mockExamSummary}
              selectedListId={selectedListId}
              onChangeExam={changeExam}
              onStartMockExam={startMockExam}
              onCreate={() => setListFormState({ mode: "create" })}
              onDelete={deleteList}
              onEdit={(list) => setListFormState({ mode: "edit", list })}
              onSelect={openList}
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
                  <p className="eyebrow">AJ Words</p>
                  <h1 id="welcome-title">
                    Apprends tes mots avec rythme et concentration
                  </h1>
                  {/* The welcome panel is the one place a creation path survived
                      the curated-library lockdown: the topbar button was gated,
                      this one was not, and it shipped live to production. It is
                      display:none below 760px, so it hid from the mobile specs
                      too. Gate the copy with it — promising "crée tes listes"
                      to a tester who cannot is the same hollow offer. */}
                  <p>
                    {canEditLibrary
                      ? "Crée tes listes de vocabulaire, révise-les en cartes mémo et teste ta mémoire. Tout reste sur ton appareil."
                      : "Choisis une liste, révise-la en cartes mémo et teste ta mémoire. Tout reste sur ton appareil."}
                  </p>
                  <div className="welcome-actions">
                    {canEditLibrary ? (
                      <Button
                        icon={<Plus size={18} />}
                        onClick={() => setListFormState({ mode: "create" })}
                      >
                        Créer une liste
                      </Button>
                    ) : null}
                    <span className="welcome-metric">
                      <strong>{libraryLists.length}</strong>
                      {canEditLibrary
                        ? libraryLists.length <= 1
                          ? " liste enregistrée"
                          : " listes enregistrées"
                        : libraryLists.length <= 1
                          ? " liste disponible"
                          : " listes disponibles"}
                    </span>
                  </div>
                  <InstallAppGuide />
                </div>
                <AJWordsScene />
              </section>
            ) : null}

            {hasSelectedList && !selectedList ? (
              <section className="detail" aria-labelledby="list-loading-title">
                <div className="empty-state">
                  <h2 id="list-loading-title">Chargement de la liste</h2>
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
                }}
                onBack={() => setView("list")}
                onPositionChange={(nextIndex) =>
                  writeFlashcardPosition(selectedList.id, nextIndex)
                }
                onUndo={(snapshot) => {
                  store.undoFlashcardAssessment(selectedList.id, snapshot);
                }}
              />
            ) : null}

            {selectedList && view === "quiz" ? (
              <QuizRunner
                direction={quizDirection}
                initialSession={quizInitialSession}
                list={selectedList}
                mode={quizMode}
                onAttemptFinalized={(attempt) => {
                  store.recordQuizProgress(selectedList.id, [attempt]);
                }}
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

            {mockExam && view === "quiz" ? (
              <QuizRunner
                // A new draw is a new run: never carry state across.
                key={mockExam.list.id}
                direction="forward"
                distractorPool={mockExam.pool}
                initialSession={null}
                list={mockExam.list}
                mode="mock-exam"
                // Nothing of a mock exam is recorded: no SRS, no history, no
                // resumable session.
                onAttemptFinalized={noop}
                // ✕ and « Quitter l'examen » alike: the run is dropped with
                // the state, and nothing was ever saved.
                onAbandon={leaveMockExam}
                onBack={leaveMockExam}
                onFinish={(attempts, outcome) => {
                  setQuizAttempts(attempts);
                  setQuizOutcome(outcome);
                  setScoreCelebration({ celebrate: true, masteredAtStart: null });
                  setView("score");
                }}
                onSessionChange={noop}
                persistSession={false}
                timeLimitMs={mockExam.durationMs}
              />
            ) : null}

            {mockExam && view === "score" ? (
              <ScoreScreen
                list={mockExam.list}
                mode="mock-exam"
                attempts={quizAttempts}
                unanswered={quizOutcome.unanswered}
                timedOut={quizOutcome.timedOut}
                celebrate={scoreCelebration.celebrate}
                masteredAtStart={null}
                onBack={leaveMockExam}
                onRepeat={() => startMockExam(mockExam.exam)}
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
        open={Boolean(resetProgressList)}
        title="Réinitialiser la progression ?"
        onClose={() => setResetProgressList(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetProgressList(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (resetProgressList) {
                  store.resetProgress(resetProgressList.id);
                  setTransferNotice({
                    tone: "success",
                    message: `Progression réinitialisée pour « ${resetProgressList.title} ».`
                  });
                }
                setResetProgressList(null);
              }}
            >
              Réinitialiser
            </Button>
          </>
        }
      >
        {resetProgressList ? (
          <>
            <p className="modal-lead">
              Toutes les cartes de{" "}
              <strong dir="auto">{resetProgressList.title}</strong> repassent à
              l&rsquo;état « nouveau » : tentatives, séries, planification des
              révisions et historique des tests sont effacés.{" "}
              {resetProgressList.items.length <= 1
                ? "Le mot lui-même est conservé"
                : `Les ${resetProgressList.items.length} mots eux-mêmes sont conservés`}
              .
            </p>
            <p className="field-hint">C&rsquo;est irréversible.</p>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
