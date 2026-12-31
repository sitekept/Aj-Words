// The session of the day: ten cards of ONE subject, taken from several of its
// lists, that a student can finish in about five minutes. Pure module; the
// clock, the draw and the storage are injected.
//
// The cards are drawn once, when the student starts, and kept as pairs
// (list id, card id): a reload or a change of language finds the same session,
// and each answer is written to the card's own list, as for a mock exam
// (`sourceListIds`, lib/mock-exams.ts).
//
// Whoever runs the virtual list must still read from the card's OWN list what
// depends on it: the wrong options (`buildOptions`), the voice and `termFirst`.

import type { VocabularyItem, WordList } from "@/types/vocabulary";
import {
  EVE_CARDS,
  addDays,
  buildPlan,
  isLocalDay,
  localDay,
  startOfDay,
  type LocalDay,
  type PlanSettings,
  type StudyPlan
} from "./exam-plan.ts";
import { isExamId } from "./exams.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import { shuffle } from "./quiz-options.ts";
import {
  findSubject,
  isSubjectId,
  subjectCards,
  subjectLabel,
  type SubjectCard,
  type SubjectId
} from "./study-subject.ts";

export const DAILY_CARDS = 10;

/** How a session is shared out; an empty place goes to the next kind. */
const MIX = { blocked: 3, review: 4, new: 3 };
const PLAN_MIX = { blocked: 2, review: 3, new: 5 };
/** A second series shorter than this is not worth starting. */
const MIN_SERIES = 5;

/**
 * About 30 s a card, its second try and the reading of the explanation
 * included (8 cards: « environ 4 min »). An estimate, never measured.
 */
export const SECONDS_PER_CARD = 30;

/** Missed this many times running, a card rests. */
const PAUSE_STREAK = 3;
/** Whole days of rest after the day of the last miss. */
const PAUSE_DAYS = 2;

/**
 * - `blocked`: missed at least twice, the last answer included;
 * - `review`: seen, and due by tonight;
 * - `new`: never seen;
 * - `refresh`: seen and not due, when nothing else is left to ask.
 */
export const DAILY_KINDS = ["blocked", "review", "new", "refresh"] as const;
export type DailyKind = (typeof DAILY_KINDS)[number];

export interface DailyCard {
  listId: string;
  cardId: string;
  kind: DailyKind;
}

/** What is stored: the last session drawn. */
export interface DailyState {
  /** The local day it belongs to. */
  day: LocalDay;
  /** 1 for the session of the day, then one more per « Encore 10 ». */
  serial: number;
  subject: SubjectId;
  /** ISO date of the draw. */
  startedAt: string;
  /** New cards of the day's earlier series: they count in the plan's share. */
  newBefore: number;
  /** This series was played to the end. */
  finished: boolean;
  /** One series was finished today: the day is done, whatever follows. */
  dayDone: boolean;
  cards: DailyCard[];
}

export interface DailyInput {
  visibleLists: readonly WordList[];
  subject: SubjectId;
  /** Epoch milliseconds. */
  now: number;
  /** Used only when it is about `subject`. */
  settings?: PlanSettings | null;
  shuffleFn?: <T>(values: T[]) => T[];
}

// --------------------------------------------------------- what a card needs

/** Where the student is stuck: missed at least twice, the last time included. */
export const isBlocked = (item: Pick<VocabularyItem, "wrongCount" | "wrongStreak">): boolean =>
  item.wrongCount >= 2 && item.wrongStreak > 0;

/**
 * Missed three times running, a card rests for two whole days. No extra data is
 * needed: a series records a card once (its second tries are not recorded), so
 * `wrongStreak` counts series, those of the other exercises included.
 */
export const isPaused = (
  item: Pick<VocabularyItem, "wrongStreak" | "lastWrongAt">,
  day: LocalDay
): boolean => {
  const missedAt = Date.parse(item.lastWrongAt ?? "");
  return (
    item.wrongStreak >= PAUSE_STREAK &&
    Number.isFinite(missedAt) &&
    day <= addDays(localDay(missedAt), PAUSE_DAYS)
  );
};

/**
 * Due before midnight, not at this minute: a card answered at 9 pm is due at
 * 9 pm, and would be missing from the next morning's session. `dueAt` is only
 * read.
 */
const isDueBy = (item: VocabularyItem, end: number): boolean => {
  const due = Date.parse(item.dueAt);
  return !Number.isFinite(due) || due < end;
};

const testedOn = (item: VocabularyItem, day: LocalDay): boolean => {
  const at = Date.parse(item.lastTestedAt ?? "");
  return Number.isFinite(at) && localDay(at) === day;
};

/** Weakest first: missed last time, then a low box, then often missed. */
const byWeakness = ({ item: a }: SubjectCard, { item: b }: SubjectCard): number =>
  b.wrongStreak - a.wrongStreak || a.box - b.box || b.wrongCount - a.wrongCount;

const dueTime = (item: VocabularyItem) => Date.parse(item.dueAt) || 0;

// ------------------------------------------------------------ today's plan

export type PlanInput = Parameters<typeof buildPlan>[0];

/**
 * The plan as it stands today: the one place that says how many new cards the
 * day holds, for its card, the series drawn and their count.
 *
 * On the first day there is nothing to review: the plan's few new cards would
 * make a series of three. They are rounded up to whole series, which always
 * fits in the minutes chosen (ten new cards take five). « First day »: every
 * card seen so far was met today, so it holds halfway through a series too.
 */
export const todayPlan = (input: PlanInput): StudyPlan | null => {
  const plan = buildPlan(input);
  const { newToday = 0 } = input;
  if (plan?.phase !== "running" || !plan.perDay || plan.total - plan.unseen > newToday) {
    return plan;
  }
  const share = Math.ceil(plan.perDay / DAILY_CARDS) * DAILY_CARDS - newToday;
  const [today, ...rest] = plan.days;
  return {
    ...plan,
    days: [{ ...today, newCards: Math.max(0, Math.min(plan.unseen, share)) }, ...rest]
  };
};

// ------------------------------------------------------------------ the draw

const toCards = (kind: DailyKind, chosen: readonly SubjectCard[]): DailyCard[] =>
  chosen.map(({ list, item }) => ({ listId: list.id, cardId: item.id, kind }));

/** The cards of one series, by kind; how many, and which ones. */
const pickCards = (
  input: DailyInput,
  serial: number,
  newBefore: number
): { chosen: DailyCard[]; items: Map<string, VocabularyItem> } => {
  const { visibleLists, now, shuffleFn = shuffle } = input;
  const today = localDay(now);
  const settings = input.settings?.subject === input.subject ? input.settings : null;
  const plan = settings
    ? todayPlan({ settings, visibleLists, today, newToday: newBefore })
    : null;
  const pool = subjectCards(
    findSubject(visibleLists, input.subject)?.lists ?? [],
    settings?.excluded
  );
  const items = new Map(pool.map(({ item }) => [item.id, item]));
  const unseen = pool.filter(({ item }) => item.attempts === 0);
  // Shuffled first: the sorts below are stable, so equal cards come at random.
  const seen = shuffleFn(pool.filter(({ item }) => item.attempts > 0));
  const end = startOfDay(addDays(today, 1));
  const kindOf = (item: VocabularyItem): DailyKind =>
    isBlocked(item) ? "blocked" : isDueBy(item, end) ? "review" : "refresh";

  // The eve and the day of the exam: the weakest cards, due, resting or not,
  // and nothing new unless everything is.
  if (plan?.phase === "eve" || plan?.phase === "today") {
    const size = plan.phase === "eve" ? EVE_CARDS : DAILY_CARDS;
    if (!seen.length) {
      return { chosen: toCards("new", unseen.slice(0, size)), items };
    }
    const weakest = [...seen].sort(
      (a, b) =>
        Number(testedOn(a.item, today)) - Number(testedOn(b.item, today)) || byWeakness(a, b)
    );
    return {
      chosen: weakest.slice(0, size).flatMap((card) => toCards(kindOf(card.item), [card])),
      items
    };
  }

  const running = plan?.phase === "running" ? plan : null;
  const resting = running?.perDay === 0;
  const extra = serial > 1;
  // The day's series keep to the plan's share of new cards. Once it is met,
  // « Encore 10 » is free, but never in the last days, which have none.
  const share = running?.days[0].newCards ?? 0;
  const newLimit = resting ? 0 : running && (share || !extra) ? share : Infinity;

  // First day: new cards only, in the order of the app.
  if (!seen.length) {
    return {
      chosen: toCards("new", unseen.slice(0, Math.min(DAILY_CARDS, newLimit))),
      items
    };
  }

  // A card already asked today waits for tomorrow.
  const open = seen.filter(({ item }) => !testedOn(item, today) && !isPaused(item, today));
  const blocked = open.filter(({ item }) => isBlocked(item)).sort(byWeakness);
  const review = open
    .filter(({ item }) => kindOf(item) === "review")
    .sort((a, b) => dueTime(a.item) - dueTime(b.item));
  const refresh = open.filter(({ item }) => kindOf(item) === "refresh").sort(byWeakness);

  // One or two new cards would be left for a series with nothing else in it:
  // they join this one.
  const leftOver = share - PLAN_MIX.new;
  const others = open.length - (DAILY_CARDS - PLAN_MIX.new);
  const joined = leftOver > 0 && leftOver <= 2 && leftOver + Math.max(0, others) < MIN_SERIES;
  const planMix = joined
    ? { blocked: PLAN_MIX.blocked, review: PLAN_MIX.review - leftOver, new: share }
    : PLAN_MIX;
  const mix = running ? planMix : MIX;
  const counts = { blocked: 0, review: 0, new: 0 };
  const available = {
    blocked: blocked.length,
    review: review.length,
    new: Math.min(unseen.length, newLimit)
  };
  let empty = 0;
  for (const kind of ["blocked", "review", "new"] as const) {
    const places = mix[kind] + empty;
    counts[kind] = Math.min(places, available[kind]);
    empty = places - counts[kind];
  }
  // What the new cards could not fill goes back to the first two kinds, the
  // cards to review first: a series of misses only would put anyone off.
  for (const kind of ["review", "blocked"] as const) {
    const more = Math.min(empty, available[kind] - counts[kind]);
    counts[kind] += more;
    empty -= more;
  }

  const chosen = [
    ...toCards("blocked", blocked.slice(0, counts.blocked)),
    ...toCards("review", review.slice(0, counts.review)),
    ...toCards("new", unseen.slice(0, counts.new))
  ];
  // Cards that are not due bring little, so a short session stays short; they
  // only serve when the student asks for more, in the last days, or when there
  // is nothing else.
  if (extra || resting || !chosen.length) {
    chosen.push(...toCards("refresh", refresh.slice(0, DAILY_CARDS - chosen.length)));
  }
  return { chosen, items };
};

/**
 * The order of the series: it opens and closes on a card to review, the ones
 * most likely to be right, and the rest is mixed.
 */
const arrange = (
  chosen: DailyCard[],
  items: ReadonlyMap<string, VocabularyItem>,
  shuffleFn: <T>(values: T[]) => T[]
): DailyCard[] => {
  const strength = ({ cardId }: DailyCard) => {
    const item = items.get(cardId);
    return item ? (item.wrongStreak ? -item.wrongStreak : 1 + item.box) : 0;
  };
  const known = chosen
    .filter(({ kind }) => kind === "review" || kind === "refresh")
    .sort((a, b) => strength(b) - strength(a));
  const [first, last] = known;
  const middle = shuffleFn(chosen.filter((card) => card !== first && card !== last));
  return [...(first ? [first] : []), ...middle, ...(last ? [last] : [])];
};

const draw = (
  input: DailyInput,
  serial: number,
  newBefore: number,
  dayDone: boolean
): DailyState | null => {
  const { chosen, items } = pickCards(input, serial, newBefore);
  return chosen.length
    ? {
        day: localDay(input.now),
        serial,
        subject: input.subject,
        startedAt: new Date(input.now).toISOString(),
        newBefore,
        finished: false,
        dayDone,
        cards: arrange(chosen, items, input.shuffleFn ?? shuffle)
      }
    : null;
};

const countNew = (cards: readonly DailyCard[]) =>
  cards.filter(({ kind }) => kind === "new").length;

/**
 * Today's session: the stored one while it is of today and still about the
 * same subject (or already finished), else a fresh draw. Null when the subject
 * has no card to ask.
 */
export const openDaily = (stored: DailyState | null, input: DailyInput): DailyState | null => {
  const today = stored?.day === localDay(input.now) ? stored : null;
  if (!today) {
    return draw(input, 1, 0, false);
  }
  const usable =
    today.finished ||
    (today.subject === input.subject && resolveCards(today, input.visibleLists).length > 0);
  // A new serial: the quiz session saved under the old id must not come back.
  return usable
    ? today
    : draw(
        input,
        today.serial + 1,
        today.subject === input.subject ? today.newBefore : 0,
        today.dayDone
      );
};

/** « Encore 10 », once `state` is finished. */
export const drawMore = (state: DailyState, input: DailyInput): DailyState | null => {
  if (state.day !== localDay(input.now)) {
    return draw(input, 1, 0, false);
  }
  const newBefore =
    state.subject === input.subject ? state.newBefore + countNew(state.cards) : 0;
  return draw(input, state.serial + 1, newBefore, state.dayDone);
};

export const finishDaily = (state: DailyState): DailyState => ({
  ...state,
  finished: true,
  dayDone: true
});

// ----------------------------------------------------------- the virtual list

const DAILY_PREFIX = "daily:";

export const isDailyId = (id: string): boolean => id.startsWith(DAILY_PREFIX);

/** The virtual list's id, hence the quiz-session key. */
export const dailyId = ({ day, serial }: Pick<DailyState, "day" | "serial">): string =>
  `${DAILY_PREFIX}${day}:${serial}`;

/** The frozen pairs still on screen: a list may be deleted, or hidden. */
const resolveCards = (
  state: DailyState,
  visibleLists: readonly WordList[]
): (SubjectCard & { kind: DailyKind })[] => {
  const byId = new Map(visibleLists.map((list) => [list.id, list]));
  return state.cards.flatMap(({ listId, cardId, kind }) => {
    const list = byId.get(listId);
    const item = list?.items.find((entry) => entry.id === cardId);
    return list && item && !item.retired ? [{ list, item, kind }] : [];
  });
};

export interface DailySession {
  id: string;
  subject: SubjectId;
  /** The virtual list QuizRunner runs: the session's cards, in order. */
  list: WordList;
  /** Card id → id of the list it belongs to. */
  sourceListIds: Map<string, string>;
}

/**
 * The session as a virtual list, in the shape of `buildMockExam`, with the
 * cards as they are now. `unansweredOnly` leaves out the cards answered since
 * the draw: for a session whose saved quiz is gone (a change of language
 * clears it), so that no card is recorded twice.
 */
export const buildDailySession = (
  state: DailyState,
  visibleLists: readonly WordList[],
  messages: Messages = MESSAGES.fr,
  options: { unansweredOnly?: boolean } = {}
): DailySession | null => {
  const start = Date.parse(state.startedAt);
  const cards = resolveCards(state, visibleLists).filter(
    ({ item }) => !options.unansweredOnly || !(Date.parse(item.lastTestedAt ?? "") >= start)
  );
  const subject = findSubject(visibleLists, state.subject);
  if (!cards.length || !subject) {
    return null;
  }
  const id = dailyId(state);
  return {
    id,
    subject: state.subject,
    list: {
      id,
      title: subjectLabel(subject, messages),
      ...(isExamId(state.subject) ? { exam: state.subject } : {}),
      items: cards.map(({ item }) => item),
      testHistory: [],
      createdAt: state.startedAt,
      updatedAt: state.startedAt
    },
    sourceListIds: new Map(cards.map(({ list, item }) => [item.id, list.id]))
  };
};

// ---------------------------------------------------------------- the summary

export interface DailyForecast {
  /** Cards already seen: stuck, due or brought back. */
  toReview: number;
  newCards: number;
  minutes: number;
}

export interface DailySummary {
  /** A card missed before today's session and right in it, if there is one. */
  recovered: { listId: string; cardId: string } | null;
  /** Tomorrow's session if nothing else is studied; null when it has no card. */
  tomorrow: DailyForecast | null;
}

export const estimateMinutes = (cards: number): number =>
  Math.ceil((cards * SECONDS_PER_CARD) / 60);

const forecast = (cards: readonly DailyCard[]): DailyForecast | null => {
  const newCards = countNew(cards);
  return cards.length
    ? { toReview: cards.length - newCards, newCards, minutes: estimateMinutes(cards.length) }
    : null;
};

/**
 * What to say at the end, as data. Call it with the lists as they are AFTER
 * the last answer was recorded. Tomorrow is counted by the very function that
 * will draw it, so the promise is kept.
 */
export const summarizeDaily = (state: DailyState, input: DailyInput): DailySummary => {
  const start = Date.parse(state.startedAt);
  const recovered = resolveCards(state, input.visibleLists)
    .filter(
      ({ item }) =>
        item.wrongCount > 0 &&
        item.wrongStreak === 0 &&
        Date.parse(item.lastTestedAt ?? "") >= start &&
        Date.parse(item.lastWrongAt ?? "") < start
    )
    // Missed the time before beats missed long ago; then the most missed.
    .sort(
      ({ item: a }, { item: b }) =>
        Number(b.correctStreak === 1) - Number(a.correctStreak === 1) ||
        b.wrongCount - a.wrongCount
    )[0];
  const tomorrow = startOfDay(addDays(localDay(input.now), 1));
  return {
    recovered: recovered ? { listId: recovered.list.id, cardId: recovered.item.id } : null,
    tomorrow: forecast(pickCards({ ...input, now: tomorrow }, 1, 0).chosen)
  };
};

// -------------------------------------------------------------------- storage

export const DAILY_STORAGE_KEY = "mila.daily";

export type DailyStorage = Pick<Storage, "getItem" | "setItem">;

export const serializeDaily = (state: DailyState): string => JSON.stringify(state);

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const isDailyCard = (value: unknown): value is DailyCard => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { listId, cardId, kind } = value as Record<string, unknown>;
  return (
    typeof listId === "string" &&
    typeof cardId === "string" &&
    DAILY_KINDS.some((known) => known === kind)
  );
};

/** The stored session, or null when it is not one (a new one is then drawn). */
export const parseDaily = (raw: string | null | undefined): DailyState | null => {
  try {
    const value: unknown = JSON.parse(raw || "null");
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const { day, serial, subject, startedAt, newBefore, finished, dayDone, cards } =
      value as Record<string, unknown>;
    const valid = Array.isArray(cards) ? cards.filter(isDailyCard) : [];
    if (
      !isLocalDay(day) ||
      !isCount(serial) ||
      serial < 1 ||
      !isSubjectId(subject) ||
      typeof startedAt !== "string" ||
      !Number.isFinite(Date.parse(startedAt)) ||
      !valid.length
    ) {
      return null;
    }
    return {
      day,
      serial,
      subject,
      startedAt,
      newBefore: isCount(newBefore) ? newBefore : 0,
      finished: finished === true,
      dayDone: dayDone === true || finished === true,
      cards: [...new Map(valid.map((card) => [card.cardId, card])).values()]
        .slice(0, EVE_CARDS)
        .map(({ listId, cardId, kind }) => ({ listId, cardId, kind }))
    };
  } catch {
    return null;
  }
};

export const readDaily = (storage: DailyStorage): DailyState | null => {
  try {
    return parseDaily(storage.getItem(DAILY_STORAGE_KEY));
  } catch {
    return null;
  }
};

/** False when the storage refused: the session then lives for this visit only. */
export const writeDaily = (storage: DailyStorage, state: DailyState): boolean => {
  try {
    storage.setItem(DAILY_STORAGE_KEY, serializeDaily(state));
    return true;
  } catch {
    return false;
  }
};
