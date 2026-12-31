"use client";

// The session of the day and the exam plan in the app: reads and writes
// `mila.plan` and `mila.daily`, and works out again what to show when the
// lists, the plan or the DAY change (midnight, a tab reopened the next morning).
// The logic is in lib/daily-session.ts, lib/exam-plan.ts and lib/daily-view.ts.
//
// With NEXT_ENABLED off, the hook is inert: no listener, no timer, no storage
// key read or written, `view` is null.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildDailySession,
  dailyId,
  drawMore,
  finishDaily,
  openDaily,
  readDaily,
  writeDaily,
  DAILY_STORAGE_KEY,
  type DailyInput,
  type DailySession,
  type DailyState
} from "@/lib/daily-session";
import {
  dailyEnd,
  dailySubject,
  dailyView,
  newCardsToday,
  previewDays,
  settleDaily,
  sourceListOf,
  type DailyEndData,
  type DailyView,
  type PreviewDay
} from "@/lib/daily-view";
import type { LibraryChoice } from "@/lib/exam-choice";
import {
  addDays,
  buildPlan,
  localDay,
  parsePlan,
  readPlan,
  serializePlan,
  startOfDay,
  writePlan,
  PLAN_STORAGE_KEY,
  type LocalDay,
  type PlanSettings,
  type StudyPlan
} from "@/lib/exam-plan";
import { NEXT_ENABLED } from "@/lib/features";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";
import type { MockExamResult } from "@/lib/mock-exam-results";
import {
  clearQuizSession,
  readPendingAttempts,
  readQuizSession
} from "@/lib/quiz-session-storage";
import { subjectsOf, type StudySubject, type SubjectId } from "@/lib/study-subject";
import type { QuizAttempt, QuizMode, QuizSessionState, WordList } from "@/types/vocabulary";

/** The mode QuizRunner plays the session in: practice, with second tries. */
export const DAILY_MODE: QuizMode = "mixed";

export interface UseDailyOptions {
  /** The app is ready: lists loaded, language known, stored choice read. */
  ready: boolean;
  /** What the student can open. Memoized by the caller, or all is worked out at each render. */
  visibleLists: readonly WordList[];
  choice: LibraryChoice | null;
  /** The last list opened, when known: it tells the subject of a new student. */
  lastListId?: string | null;
  mockResults: Readonly<Record<string, MockExamResult>>;
  locale: Locale;
  messages: Messages;
  /**
   * Records an answer that was checked but left before « Suivant », in a
   * session that will not be resumed (yesterday's): `store.recordQuizProgress`.
   */
  recordAttempt(listId: string, attempt: QuizAttempt): void;
}

export interface DailyRun {
  /** The virtual list to play, with the cards as they are now. */
  session: DailySession;
  /** The quiz to resume, null for a fresh start. */
  saved: QuizSessionState | null;
}

export interface Daily {
  /** What the card of the day shows; null while loading, or with nothing to study. */
  view: DailyView | null;
  today: LocalDay;
  /** The plan's settings, null without one. */
  settings: PlanSettings | null;
  /** The plan as it stands today; null when none of its lists is shown here. */
  plan: StudyPlan | null;
  /** The days after today, for the plan's card. */
  ahead: PreviewDay[];
  /** Every subject the student can open, for the plan's form. */
  subjects: StudySubject[];
  /** The subject of the day, null when only the student can tell. */
  subject: SubjectId | null;
  /** The session being played, or the one that just ended; null otherwise. */
  run: DailyRun | null;
  /** The end screen's data, once `finish` was called. */
  end: DailyEndData | null;
  /** Starts or resumes the session; `subject` answers « Quelle matière ? ». False: nothing to play. */
  start(subject?: SubjectId): boolean;
  /** « Encore 10 ». False: nothing to play. */
  more(): boolean;
  /** The last question was answered: the day is done. Clears the saved quiz. */
  finish(): void;
  /** Back to the library, whether the session is over or not. */
  leave(): void;
  /** Stores the plan (null removes it). False: kept for this visit only. */
  savePlan(settings: PlanSettings | null): boolean;
  /** For `useAccount({ plan, onPlan })`. */
  planText: string | undefined;
  adoptPlan(text: string): void;
  /** The list a card of today's session belongs to. */
  sourceListId(cardId: string): string | undefined;
}

/** Blocked storage: everything still works for the visit. */
const deviceStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

interface Stored {
  loaded: boolean;
  settings: PlanSettings | null;
  daily: DailyState | null;
}

interface ActiveRun {
  /** The session, with the only cards still to answer when it is taken up again. */
  state: DailyState;
  saved: QuizSessionState | null;
  finished: boolean;
}

/** The day on this device's clock; `active` false: no timer, no listener. */
const useToday = (active: boolean): LocalDay => {
  const [today, setToday] = useState(() => localDay(Date.now()));

  useEffect(() => {
    if (!active) {
      return;
    }
    let timer = 0;
    const check = () => {
      const now = Date.now();
      const day = localDay(now);
      setToday(day);
      window.clearTimeout(timer);
      timer = window.setTimeout(check, startOfDay(addDays(day, 1)) - now + 1_000);
    };
    check();
    // A phone puts timers to sleep: what counts is the moment it comes back.
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
    };
  }, [active]);

  return today;
};

export const useDaily = ({
  ready,
  visibleLists,
  choice,
  lastListId = null,
  mockResults,
  locale,
  messages,
  recordAttempt
}: UseDailyOptions): Daily => {
  const active = NEXT_ENABLED && ready;
  const today = useToday(active);
  const [stored, setStored] = useState<Stored>({ loaded: false, settings: null, daily: null });
  const [run, setRun] = useState<ActiveRun | null>(null);
  const { loaded, settings, daily } = stored;

  useEffect(() => {
    if (!active) {
      return;
    }
    const load = () => {
      const storage = deviceStorage();
      setStored({
        loaded: true,
        settings: storage && readPlan(storage),
        daily: storage && readDaily(storage)
      });
    };
    load();
    // Another tab made a plan or played the session. A null key: all was cleared.
    const onStorage = ({ key }: StorageEvent) => {
      if (key === null || key === PLAN_STORAGE_KEY || key === DAILY_STORAGE_KEY) {
        load();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [active]);

  const keepDaily = useCallback((state: DailyState) => {
    const storage = deviceStorage();
    if (storage) {
      writeDaily(storage, state);
    }
    setStored((current) => ({ ...current, daily: state }));
  }, []);

  /** Forgets the saved quiz of a session nobody will resume, its last answer recorded. */
  const dropQuiz = useCallback(
    (state: DailyState) => {
      const id = dailyId(state);
      for (const { listId, attempt } of readPendingAttempts()) {
        const source = listId === id ? sourceListOf(state, attempt.itemId) : undefined;
        if (source) {
          recordAttempt(source, attempt);
        }
      }
      if (readQuizSession(id, DAILY_MODE)) {
        clearQuizSession(id, DAILY_MODE);
      }
    },
    [recordAttempt]
  );

  useEffect(() => {
    if (loaded && !run && daily && !daily.finished && daily.day !== today) {
      dropQuiz(daily);
    }
  }, [loaded, run, daily, today, dropQuiz]);

  const subject = useMemo(
    () =>
      loaded
        ? dailySubject({
            stored: daily,
            today,
            visibleLists,
            planSubject: settings?.subject,
            choice,
            lastListId
          })
        : null,
    [loaded, daily, today, visibleLists, settings, choice, lastListId]
  );

  // Out of an exercise only: during one, the card of the day is not on screen,
  // and each answer changes the lists.
  const view = useMemo(() => {
    if (!loaded || run) {
      return null;
    }
    const saved = daily ? readQuizSession(dailyId(daily), DAILY_MODE) : null;
    return dailyView({
      stored: daily,
      today,
      now: startOfDay(today),
      visibleLists,
      subject,
      settings,
      choice,
      savedLeft: saved ? saved.questions.length - saved.index : null,
      locale
    });
  }, [loaded, run, daily, today, visibleLists, subject, settings, choice, locale]);

  const plan = useMemo(
    () =>
      loaded && !run && settings
        ? buildPlan({
            settings,
            visibleLists,
            today,
            newToday:
              daily?.subject === settings.subject ? newCardsToday(daily, visibleLists, today) : 0,
            mockResults
          })
        : null,
    [loaded, run, settings, visibleLists, today, daily, mockResults]
  );
  const ahead = useMemo(
    () => (plan && settings ? previewDays(plan, settings.date) : []),
    [plan, settings]
  );
  const subjects = useMemo(
    () => (loaded && !run ? subjectsOf(visibleLists, locale) : []),
    [loaded, run, visibleLists, locale]
  );

  const session = useMemo(
    () => (run ? buildDailySession(run.state, visibleLists, messages) : null),
    [run, visibleLists, messages]
  );

  const end = useMemo(
    () =>
      run?.finished && daily
        ? dailyEnd(daily, {
            visibleLists,
            subject: daily.subject,
            now: startOfDay(daily.day),
            settings
          })
        : null,
    [run, daily, visibleLists, settings]
  );

  const play = useCallback(
    (state: DailyState | null): boolean => {
      if (!state) {
        return false;
      }
      const saved = readQuizSession(dailyId(state), DAILY_MODE);
      // Without its quiz (the language changed), only the cards not answered yet.
      const left = saved
        ? null
        : buildDailySession(state, visibleLists, messages, { unansweredOnly: true });
      if (!saved && !left) {
        return false;
      }
      keepDaily(state);
      setRun({
        state: left
          ? { ...state, cards: state.cards.filter(({ cardId }) => left.sourceListIds.has(cardId)) }
          : state,
        saved,
        finished: false
      });
      return true;
    },
    [visibleLists, messages, keepDaily]
  );

  const start = useCallback(
    (picked?: SubjectId): boolean => {
      const asked = picked ?? subject;
      if (!asked) {
        return false;
      }
      const input: DailyInput = { visibleLists, subject: asked, now: Date.now(), settings };
      const hasQuiz = daily !== null && readQuizSession(dailyId(daily), DAILY_MODE) !== null;
      const current = settleDaily(daily, visibleLists, hasQuiz);
      const next = openDaily(current, input);
      if (!next || next.finished) {
        return false;
      }
      if (daily && next !== current) {
        dropQuiz(daily);
      }
      return play(next);
    },
    [subject, visibleLists, settings, daily, dropQuiz, play]
  );

  const more = useCallback((): boolean => {
    const current = daily && settleDaily(daily, visibleLists, false);
    return current
      ? play(
          drawMore(current, {
            visibleLists,
            subject: subject ?? current.subject,
            now: Date.now(),
            settings
          })
        )
      : false;
  }, [daily, visibleLists, subject, settings, play]);

  const finish = useCallback(() => {
    if (!run) {
      return;
    }
    clearQuizSession(dailyId(run.state), DAILY_MODE);
    // `daily` holds all its cards, `run.state` those that were left; another
    // tab may have gone further meanwhile.
    if (daily && dailyId(daily) === dailyId(run.state)) {
      keepDaily(finishDaily(daily));
    }
    setRun({ ...run, finished: true });
  }, [run, daily, keepDaily]);

  const leave = useCallback(() => setRun(null), []);

  const savePlan = useCallback((next: PlanSettings | null): boolean => {
    setStored((current) => ({ ...current, settings: next }));
    const storage = deviceStorage();
    return storage !== null && writePlan(storage, next);
  }, []);

  const adoptPlan = useCallback(
    (text: string) => {
      savePlan(parsePlan(text));
    },
    [savePlan]
  );

  const sourceListId = useCallback((cardId: string) => sourceListOf(daily, cardId), [daily]);

  const saved = run?.saved ?? null;
  return useMemo(
    () => ({
      view,
      today,
      settings,
      plan,
      ahead,
      subjects,
      subject,
      run: session ? { session, saved } : null,
      end,
      start,
      more,
      finish,
      leave,
      savePlan,
      planText: loaded ? (settings ? serializePlan(settings) : "") : undefined,
      adoptPlan,
      sourceListId
    }),
    [
      view,
      today,
      settings,
      plan,
      ahead,
      subjects,
      subject,
      session,
      saved,
      end,
      start,
      more,
      finish,
      leave,
      savePlan,
      loaded,
      adoptPlan,
      sourceListId
    ]
  );
};
