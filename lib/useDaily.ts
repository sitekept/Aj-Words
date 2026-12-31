"use client";

// The session of the day and the exam plan in the app: reads and writes
// `mila.plan` and `mila.daily`, and works out again what to show when the
// lists, the plan or the DAY change (midnight, a tab reopened the next morning).
// The logic is in lib/daily-session.ts, lib/exam-plan.ts and lib/daily-view.ts.
//
// With NEXT_ENABLED off, the hook is inert: no listener, no timer, no storage
// key read or written, `view` is null.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  isAnswered,
  livePlan,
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
  /**
   * The key of the quiz: changes with the session, and when another tab took it
   * further, so that the quiz starts again from what is saved.
   */
  key: string;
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
  /**
   * The list on which to record an answer of the session; undefined when the
   * card was already answered in it, in another tab: it counts once.
   */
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
  /** Bumped when the quiz is read again from storage. */
  turn: number;
  /** The whole session once finished, whatever another tab does next. */
  ended: DailyState | null;
}

/** When the saved quiz of a session was last written, by any tab. */
const quizStamp = (state: DailyState): string | null =>
  readQuizSession(dailyId(state), DAILY_MODE)?.updatedAt ?? null;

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
  // The storage refused the last write: this visit knows better than it does.
  const unsaved = useRef(false);

  useEffect(() => {
    if (!active) {
      return;
    }
    const load = () => {
      const storage = deviceStorage();
      const next: Stored = {
        loaded: true,
        settings: storage && readPlan(storage),
        daily: storage && readDaily(storage)
      };
      setStored((current) =>
        JSON.stringify(current) === JSON.stringify(next) ? current : next
      );
    };
    const reload = () => {
      if (!unsaved.current) {
        load();
      }
    };
    load();
    // Another tab made a plan or played the session. A null key: all was cleared.
    const onStorage = ({ key }: StorageEvent) => {
      if (key === null || key === PLAN_STORAGE_KEY || key === DAILY_STORAGE_KEY) {
        load();
      }
    };
    window.addEventListener("storage", onStorage);
    // A page the phone had frozen received no such event.
    window.addEventListener("pageshow", reload);
    window.addEventListener("focus", reload);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", reload);
      window.removeEventListener("focus", reload);
    };
  }, [active]);

  const keepDaily = useCallback((state: DailyState) => {
    const storage = deviceStorage();
    unsaved.current = !storage || !writeDaily(storage, state);
    setStored((current) => ({ ...current, daily: state }));
  }, []);

  const latestLists = useRef(visibleLists);
  useEffect(() => {
    latestLists.current = visibleLists;
  });

  /** Forgets the saved quiz of a session nobody will resume, its last answer recorded. */
  const dropQuiz = useCallback(
    (state: DailyState) => {
      const id = dailyId(state);
      for (const { listId, attempt } of readPendingAttempts()) {
        const source = listId === id ? sourceListOf(state, attempt.itemId) : undefined;
        if (source && !isAnswered(state, latestLists.current, attempt.itemId)) {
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
        ? livePlan({
            settings,
            visibleLists,
            today,
            newToday:
              daily?.subject === settings.subject ? newCardsToday(daily, visibleLists, today) : 0,
            mockResults,
            dayDone: daily?.day === today && daily.dayDone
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
      run?.ended
        ? dailyEnd(run.ended, {
            visibleLists,
            subject: run.ended.subject,
            now: startOfDay(run.ended.day),
            settings
          })
        : null,
    [run, visibleLists, settings]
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
      setRun((current) => ({
        state: left
          ? { ...state, cards: state.cards.filter(({ cardId }) => left.sourceListIds.has(cardId)) }
          : state,
        saved,
        turn: (current?.turn ?? 0) + 1,
        ended: null
      }));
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
    const current =
      daily && settleDaily(daily, visibleLists, readQuizSession(dailyId(daily), DAILY_MODE) !== null);
    if (!current) {
      return false;
    }
    // Another tab already asked for ten more: the same ones.
    if (current.day === today && !current.finished) {
      return play(current);
    }
    return play(
      drawMore(current, {
        visibleLists,
        subject: subject ?? current.subject,
        now: Date.now(),
        settings
      })
    );
  }, [daily, today, visibleLists, subject, settings, play]);

  // The same session in two tabs. One is played at a time: the tab left behind
  // steps out when the other finished it (or drew another), and takes up the
  // quiz where the other left it when the student comes back to it. The saved
  // quiz holds a checked answer too, so nothing is lost on the way.
  const running = run && !run.ended ? run.state : null;
  useEffect(() => {
    if (
      running &&
      daily &&
      (dailyId(daily) !== dailyId(running) || daily.finished)
    ) {
      setRun(null);
    }
  }, [running, daily]);

  const latestPlay = useRef(play);
  useEffect(() => {
    latestPlay.current = play;
  });
  useEffect(() => {
    if (!running) {
      return;
    }
    // Written by this tab until it is left; by another one after that.
    let stamp: string | null | undefined;
    const onLeave = () => {
      stamp = quizStamp(running);
    };
    const onReturn = () => {
      const storage = deviceStorage();
      const latest = storage && readDaily(storage);
      const moved = stamp !== undefined && quizStamp(running) !== stamp;
      stamp = undefined;
      // Another session, or this one finished: the effect above.
      if (moved && latest && dailyId(latest) === dailyId(running) && !latest.finished) {
        if (!latestPlay.current(latest)) {
          setRun(null);
        }
      }
    };
    const onVisibility = () => (document.hidden ? onLeave() : onReturn());
    window.addEventListener("blur", onLeave);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [running]);

  const finish = useCallback(() => {
    if (!run) {
      return;
    }
    clearQuizSession(dailyId(run.state), DAILY_MODE);
    // `daily` holds all its cards, `run.state` those that were left; another
    // tab may have gone further meanwhile.
    const same = daily !== null && dailyId(daily) === dailyId(run.state);
    const ended = finishDaily(same ? daily : run.state);
    if (same) {
      keepDaily(ended);
    }
    setRun({ ...run, ended });
  }, [run, daily, keepDaily]);

  const leave = useCallback(() => setRun(null), []);

  const savePlan = useCallback((next: PlanSettings | null): boolean => {
    setStored((current) => ({ ...current, settings: next }));
    const storage = deviceStorage();
    const saved = storage !== null && writePlan(storage, next);
    unsaved.current = !saved;
    return saved;
  }, []);

  const adoptPlan = useCallback(
    (text: string) => {
      savePlan(parsePlan(text));
    },
    [savePlan]
  );

  const sourceListId = useCallback(
    (cardId: string) =>
      daily && !isAnswered(daily, visibleLists, cardId) ? sourceListOf(daily, cardId) : undefined,
    [daily, visibleLists]
  );

  const saved = run?.saved ?? null;
  const runKey = run && session ? `${session.id}#${run.turn}` : "";
  return useMemo(
    () => ({
      view,
      today,
      settings,
      plan,
      ahead,
      subjects,
      subject,
      run: session ? { key: runKey, session, saved } : null,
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
      runKey,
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
