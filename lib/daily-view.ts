// What the library shows about the session of the day and the exam plan, as
// data: which subject, how many cards, how many short series the plan asks for
// today, the days ahead, the sentence of the end screen. Pure module, between
// the logic (lib/daily-session.ts, lib/exam-plan.ts) and the components
// (components/daily/, components/plan/); lib/useDaily.ts feeds it.

import type { WordList } from "@/types/vocabulary";
import {
  DAILY_CARDS,
  SECONDS_PER_CARD,
  drawMore,
  estimateMinutes,
  finishDaily,
  openDaily,
  summarizeDaily,
  type DailyForecast,
  type DailyInput,
  type DailyState
} from "./daily-session.ts";
import { libraryChoiceOf, type LibraryChoice } from "./exam-choice.ts";
import {
  addDays,
  buildPlan,
  localDay,
  type LocalDay,
  type PlanSettings,
  type StudyPlan
} from "./exam-plan.ts";
import { DEFAULT_LOCALE, type Locale } from "./locale.ts";
import {
  chooseSubject,
  findSubject,
  subjectsOf,
  type StudySubject,
  type SubjectId
} from "./study-subject.ts";

/** One series lasts about this long: what « 10 min par jour » is cut into. */
const SERIES_MINUTES = (DAILY_CARDS * SECONDS_PER_CARD) / 60;

// Only sizes are shown before a session starts, and they do not depend on the
// draw: no shuffle, so that a render stays predictable.
const inOrder = <T>(values: T[]): T[] => [...values];

/**
 * The subject of today's session, or null to ask. A session begun today keeps
 * its own: answering one question of another course in between must not throw
 * it away. The plan comes first, then that session, then `chooseSubject`.
 */
export const dailySubject = (input: {
  stored: DailyState | null;
  today: LocalDay;
  visibleLists: readonly WordList[];
  planSubject?: SubjectId | null;
  choice?: LibraryChoice | null;
  lastListId?: string | null;
}): SubjectId | null => {
  const { stored, today, visibleLists, planSubject, choice } = input;
  const planned = Boolean(planSubject && findSubject(visibleLists, planSubject));
  if (!planned && stored?.day === today) {
    const lists = findSubject(visibleLists, stored.subject)?.lists ?? [];
    if (lists.some((list) => !choice || libraryChoiceOf(list) === choice)) {
      return stored.subject;
    }
  }
  return chooseSubject(input);
};

const answeredSince = (state: DailyState, lists: readonly WordList[]): Set<string> => {
  const start = Date.parse(state.startedAt);
  const ids = new Set(state.cards.map(({ cardId }) => cardId));
  return new Set(
    lists.flatMap((list) =>
      list.items
        .filter((item) => ids.has(item.id) && Date.parse(item.lastTestedAt ?? "") >= start)
        .map((item) => item.id)
    )
  );
};

/** New cards already met today: they come off the plan's share of the day. */
export const newCardsToday = (
  state: DailyState | null,
  lists: readonly WordList[],
  today: LocalDay
): number => {
  if (state?.day !== today) {
    return 0;
  }
  const answered = answeredSince(state, lists);
  return (
    state.newBefore +
    state.cards.filter(({ kind, cardId }) => kind === "new" && answered.has(cardId)).length
  );
};

/**
 * A session whose every card is answered and whose saved quiz is gone (a change
 * of language on the last question) is over: there is nothing left to resume.
 */
export const settleDaily = (
  state: DailyState | null,
  lists: readonly WordList[],
  hasSavedQuiz: boolean
): DailyState | null => {
  if (!state || state.finished || hasSavedQuiz) {
    return state;
  }
  const answered = answeredSince(state, lists);
  return answered.size && state.cards.every(({ cardId }) => answered.has(cardId))
    ? finishDaily(state)
    : state;
};

/** `lists` once every card of `state` is answered, for a dry run. */
const afterSeries = (lists: readonly WordList[], state: DailyState, now: number): WordList[] => {
  const ids = new Set(state.cards.map(({ cardId }) => cardId));
  const at = new Date(now).toISOString();
  return lists.map((list) =>
    list.items.some((item) => ids.has(item.id))
      ? {
          ...list,
          items: list.items.map((item) =>
            ids.has(item.id) ? { ...item, attempts: item.attempts + 1, lastTestedAt: at } : item
          )
        }
      : list
  );
};

/**
 * The short series today's share of the plan still takes, the one waiting
 * included: played out with the very functions that draw them, and never more
 * than the minutes a day the student chose. 0 when the share is met.
 * Without a plan, or in its last days, a single series makes the day.
 */
export const seriesLeft = (state: DailyState | null, input: DailyInput): number => {
  const today = localDay(input.now);
  const current = state?.day === today ? state : null;
  const settings = input.settings?.subject === input.subject ? input.settings : null;
  const played = current ? current.serial - (current.finished ? 0 : 1) : 0;
  const limit = settings ? settings.minutes / SERIES_MINUTES : 1;
  const dayDone = current?.dayDone ?? false;

  let lists: readonly WordList[] = input.visibleLists;
  let last = current;
  let count = 0;
  for (;;) {
    if (count > 0 || dayDone) {
      const plan = settings
        ? buildPlan({
            settings,
            visibleLists: lists,
            today,
            newToday: newCardsToday(last, lists, today)
          })
        : null;
      if (plan?.phase !== "running" || !plan.days[0].newCards || played + count >= limit) {
        return count;
      }
    }
    const next = { ...input, visibleLists: lists, shuffleFn: inOrder };
    const series: DailyState | null = last?.finished ? drawMore(last, next) : openDaily(last, next);
    if (!series) {
      return count;
    }
    lists = afterSeries(lists, series, Date.parse(series.startedAt));
    last = finishDaily(series);
    count += 1;
  }
};

export type DailyView =
  /** Several subjects, and nothing tells which: one tap answers and starts. */
  | { status: "ask"; subjects: StudySubject[] }
  /** No card to ask today: the difficult ones rest, the others are done. */
  | { status: "empty"; subject: StudySubject }
  | {
      status: "ready" | "resume";
      subject: StudySubject;
      /** Cards of the series; when resuming, those left. */
      cards: number;
      minutes: number;
      /** Series today's plan holds, this one included; 1 without a plan. */
      series: number;
      /** An « Encore 10 » left halfway: the day is already done. */
      extra: boolean;
    }
  | {
      status: "done";
      /** Cards « Encore 10 » would really bring; 0 hides the button. */
      more: number;
      /** The plan's share of the day is not met by the series played. */
      planWantsMore: boolean;
    };

export interface DailyViewInput {
  stored: DailyState | null;
  today: LocalDay;
  /** Epoch milliseconds, on the day `today`. */
  now: number;
  visibleLists: readonly WordList[];
  subject: SubjectId | null;
  settings: PlanSettings | null;
  choice?: LibraryChoice | null;
  /** Questions left in the saved quiz, null when none is saved. */
  savedLeft?: number | null;
  locale?: Locale;
}

export const moreCards = (state: DailyState, input: DailyInput): number =>
  drawMore(state, { ...input, shuffleFn: inOrder })?.cards.length ?? 0;

export const dailyView = (view: DailyViewInput): DailyView | null => {
  const { stored, today, now, visibleLists, settings, choice, savedLeft = null } = view;
  const current =
    stored?.day === today ? settleDaily(stored, visibleLists, savedLeft !== null) : null;
  const subjectId = view.subject ?? (current?.finished ? current.subject : null);
  const subject = subjectId ? findSubject(visibleLists, subjectId) : null;

  if (current?.finished) {
    const input = { visibleLists, subject: subject?.id ?? current.subject, now, settings };
    return {
      status: "done",
      more: moreCards(current, input),
      planWantsMore: seriesLeft(current, input) > 0
    };
  }
  if (!subject) {
    const lists = choice
      ? visibleLists.filter((list) => libraryChoiceOf(list) === choice)
      : visibleLists;
    const subjects = subjectsOf(lists, view.locale ?? DEFAULT_LOCALE);
    return subjects.length ? { status: "ask", subjects } : null;
  }

  const input: DailyInput = { visibleLists, subject: subject.id, now, settings, shuffleFn: inOrder };
  const series = openDaily(current, input);
  if (!series) {
    return { status: "empty", subject };
  }
  const resumed = series === current;
  const cards = resumed
    ? (savedLeft ?? series.cards.length - answeredSince(series, visibleLists).size)
    : series.cards.length;
  return {
    status: resumed ? "resume" : "ready",
    subject,
    cards,
    minutes: estimateMinutes(cards),
    series: series.dayDone ? 1 : seriesLeft(current, input),
    extra: series.dayDone
  };
};

// ------------------------------------------------------------ the days ahead

/** Days shown one by one before only the marked ones are. */
export const PREVIEW_DAYS = 5;

export interface PreviewDay {
  date: LocalDay;
  newCards: number;
  /** `exam`: the day itself. */
  kind: "study" | "mock" | "exam";
}

/** Tomorrow and the days after, then the practice exams, then the exam. */
export const previewDays = (plan: StudyPlan, examDate: LocalDay | null): PreviewDay[] => {
  if (!examDate || plan.phase !== "running") {
    return [];
  }
  const ahead = plan.days
    .slice(1)
    .filter((day, index) => index < PREVIEW_DAYS || day.mock)
    .map(({ date, newCards, mock }): PreviewDay => ({
      date,
      newCards,
      kind: mock ? "mock" : "study"
    }));
  return [...ahead, { date: examDate, newCards: 0, kind: "exam" }];
};

// ------------------------------------------------------------- the end screen

/** One true, precise sentence about the series that just ended. */
export type DailyFact =
  | { kind: "recovered"; listId: string; cardId: string }
  | { kind: "discovered"; count: number }
  | { kind: "reviewed"; count: number };

export interface DailyEndData {
  fact: DailyFact;
  /** `exam`: tomorrow is the day itself, no need to announce cards. */
  tomorrow: DailyForecast | "exam" | null;
  more: number;
  planWantsMore: boolean;
}

/**
 * With the lists as they are after the last answer. « Demain » follows the day
 * the session belongs to: finished at five past midnight, it still announces
 * the session that comes after a night's sleep.
 */
export const dailyEnd = (state: DailyState, input: DailyInput): DailyEndData => {
  const { settings } = input;
  const summary = summarizeDaily(state, { ...input, shuffleFn: inOrder });
  const answered = answeredSince(state, input.visibleLists);
  const discovered = state.cards.filter(
    ({ kind, cardId }) => kind === "new" && answered.has(cardId)
  ).length;
  const examTomorrow =
    settings?.subject === input.subject && settings.date === addDays(localDay(input.now), 1);
  return {
    fact: summary.recovered
      ? { kind: "recovered", ...summary.recovered }
      : discovered
        ? { kind: "discovered", count: discovered }
        : { kind: "reviewed", count: answered.size },
    tomorrow: examTomorrow ? "exam" : summary.tomorrow,
    more: moreCards(state, input),
    planWantsMore: seriesLeft(state, input) > 0
  };
};

/** The list a card of today's session belongs to (an answer to record). */
export const sourceListOf = (state: DailyState | null, cardId: string): string | undefined =>
  state?.cards.find((card) => card.cardId === cardId)?.listId;

/** The subject a new plan starts from: the one being studied, else the only one. */
export const defaultPlanSubject = (
  subjects: readonly StudySubject[],
  studied: SubjectId | null
): SubjectId | null =>
  subjects.find(({ id }) => id === studied)?.id ?? (subjects.length === 1 ? subjects[0].id : null);

