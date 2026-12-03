"use client";

import { useEffect, useState } from "react";
import {
  Home,
  MessageSquare,
  Plus,
  Smartphone
} from "lucide-react";
import { ActivityHeatmap } from "@/components/ActivityHeatmap";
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
import { SourcesFooter } from "@/components/SourcesFooter";
import { SyncDeviceModal } from "@/components/SyncDeviceModal";
import { WordFormModal } from "@/components/WordFormModal";
import { Button, Modal } from "@/components/ui";
import { canEditLibrary } from "@/lib/app-mode";
import { useCloudSync, type CloudSyncStatus } from "@/lib/useCloudSync";
import { APP_BUILD_LABEL, buildFeedbackUrl } from "@/lib/app-version";
import { recordActivity } from "@/lib/activity-log";
import { readExamChoice, writeExamChoice } from "@/lib/exam-choice";
import { isExamId, type ExamId } from "@/lib/exams";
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
  const [flashcardInitialIndex, setFlashcardInitialIndex] = useState(0);
  const [activityVersion, setActivityVersion] = useState(0);
  // The list whose progress is about to be wiped, held until confirmed.
  const [resetProgressList, setResetProgressList] = useState<WordList | null>(
    null
  );

  // Log a review (or an undo, delta -1) to the activity journal and refresh the
  // heatmap. The timestamp is captured here, at the call site.
  const logActivity = (delta: number) => {
    recordActivity(delta, new Date().toISOString());
    setActivityVersion((version) => version + 1);
  };

  // A curated build shows the bundled library only. Local lists left in storage
  // by an earlier build (the old demo list, a list made before the library was
  // locked) stay stored but out of sight: a tester could neither edit nor delete
  // them here, and they are not part of the library being tested.
  const visibleLists = canEditLibrary
    ? store.lists
    : store.lists.filter((list) => isPublicListId(list.id));
  const visibleSelectedList = selectedListId
    ? store.listMap.get(selectedListId) ?? null
    : null;
  const selectedList =
    visibleSelectedList &&
    (canEditLibrary || isPublicListId(visibleSelectedList.id))
      ? visibleSelectedList
      : null;
  const hasSelectedList = Boolean(selectedListId);
  const hasWorkspaceSelection = hasSelectedList;
  // The welcome screen replaces both panels until an exam is chosen, and again
  // while changing it. An open list wins: `?list=` must land on the list.
  const showExamPicker = !hasWorkspaceSelection && (!exam || pickingExam);
  // What the library shows for the chosen exam: its lists, plus the lists that
  // belong to no exam (« Mes listes »), which the choice never hides.
  const libraryLists = exam
    ? visibleLists.filter(
        (list) => list.exam === exam || !isExamId(list.exam)
      )
    : visibleLists;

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
    setSelectedListId(listId);
    setView("list");
    writePreferredListId(listId);
  };

  const goHome = () => {
    setPickingExam(false);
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

  // « Changer d'examen » sits below the heatmap: on a phone the picker would
  // otherwise open already scrolled past its heading.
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
          "Les listes partagées restent disponibles pour tout le monde. Modifiez-la ou ajoutez un mot pour en créer votre copie locale."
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
  }) => {
    if (listFormState?.mode === "edit") {
      const result = store.updateList(listFormState.list.id, input);
      if (result.copied) {
        showList(result.listId);
        setTransferNotice({
          tone: "success",
          message: "Une copie locale a été créée pour vos modifications."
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
        message: "Une copie locale a été créée pour vos modifications."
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

    setQuizInitialSession(readQuizSession(selectedList.id, mode));
    setQuizMode(mode);
    setQuizAttempts([]);
    setQuizOutcome({ unanswered: 0, timedOut: false });
    setView("quiz");
  };

  const startFlashcards = (list: WordList) => {
    setFlashcardInitialIndex(readFlashcardPosition(list.id, list.items.length));
    setView("flashcards");
  };

  const reviewTest = (entry: TestHistoryEntry) => {
    setQuizInitialSession(null);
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
        message: "Une copie locale a été créée pour vos modifications."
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
    <div className="app-shell">
      <a className="skip-link" href="#workspace">
        Aller au contenu
      </a>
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
          <div className="exam-home-foot">
            <SourcesFooter exam={exam} />
            {appFooter}
          </div>
        </main>
      ) : (
        <main
          id="workspace"
          tabIndex={-1}
          className={`workspace ${hasWorkspaceSelection ? "has-selection" : ""}`}
        >
          <aside className="library-panel">
            <ActivityHeatmap refreshToken={activityVersion} />
            <ListLibrary
              canEdit={canEditLibrary}
              exam={exam}
              lists={libraryLists}
              selectedListId={selectedListId}
              onChangeExam={changeExam}
              onCreate={() => setListFormState({ mode: "create" })}
              onDelete={deleteList}
              onEdit={(list) => setListFormState({ mode: "edit", list })}
              onSelect={openList}
            />
            {/* Deliberately in the library panel rather than the welcome panel:
                below 760px the welcome panel is display:none, so anything put
                there would never reach a phone. */}
            <SourcesFooter exam={exam} />
            {appFooter}
          </aside>

          <section className="workspace-panel">
            {!hasWorkspaceSelection ? (
              <section className="welcome-panel" aria-labelledby="welcome-title">
                <div className="welcome-copy">
                  <p className="eyebrow">AJ Words</p>
                  <h1 id="welcome-title">
                    Apprenez vos mots avec rythme et concentration
                  </h1>
                  {/* The welcome panel is the one place a creation path survived
                      the curated-library lockdown: the topbar button was gated,
                      this one was not, and it shipped live to production. It is
                      display:none below 760px, so it hid from the mobile specs
                      too. Gate the copy with it — promising "créez vos listes"
                      to a tester who cannot is the same hollow offer. */}
                  <p>
                    {canEditLibrary
                      ? "Créez vos listes de vocabulaire, révisez-les en cartes mémo et testez votre mémoire. Tout reste sur votre appareil."
                      : "Choisissez une liste, révisez-la en cartes mémo et testez votre mémoire. Tout reste sur votre appareil."}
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
                  logActivity(1);
                }}
                onBack={() => setView("list")}
                onPositionChange={(nextIndex) =>
                  writeFlashcardPosition(selectedList.id, nextIndex)
                }
                onUndo={(snapshot) => {
                  store.undoFlashcardAssessment(selectedList.id, snapshot);
                  logActivity(-1);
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
                  logActivity(1);
                }}
                onBack={() => setView("list")}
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
                  setView("score");
                }}
                onSessionChange={writeQuizSession}
              />
            ) : null}

            {selectedList && view === "score" ? (
              <ScoreScreen
                list={selectedList}
                mode={quizMode}
                attempts={quizAttempts}
                unanswered={quizOutcome.unanswered}
                timedOut={quizOutcome.timedOut}
                onBack={() => setView("list")}
                onRepeat={() => {
                  clearQuizSession(selectedList.id, quizMode);
                  setQuizAttempts([]);
                  setQuizOutcome({ unanswered: 0, timedOut: false });
                  setQuizInitialSession(null);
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
