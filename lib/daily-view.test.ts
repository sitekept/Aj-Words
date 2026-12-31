import test from "node:test";
import assert from "node:assert/strict";
import { builtinListsFor, isListVisibleIn } from "./builtin-vocabulary.ts";
import {
  drawMore,
  finishDaily,
  openDaily,
  type DailyInput,
  type DailyState
} from "./daily-session.ts";
import {
  dailyEnd,
  dailySubject,
  dailyView,
  defaultPlanSubject,
  formatDay,
  isAnswered,
  livePlan,
  newCardsToday,
  previewDays,
  seriesLeft,
  settleDaily,
  sourceListOf,
  type DailyViewInput
} from "./daily-view.ts";
import { addDays, startOfDay, type PlanSettings } from "./exam-plan.ts";
import { subjectsOf } from "./study-subject.ts";
import { applyAttemptsToItems } from "./vocabulary-storage.ts";
import type { VocabularyItem, WordList } from "../types/vocabulary.ts";

const TODAY = "2027-01-10";
const NOW = startOfDay(TODAY) + 8 * 3_600_000;
const MIDNIGHT = startOfDay(TODAY);

const cards = (prefix: string, count: number, state: Partial<VocabularyItem> = {}) =>
  Array.from({ length: count }, (_, index): VocabularyItem => ({
    id: `${prefix}${index}`,
    word: `${prefix}${index}`,
    translation: `${prefix}${index}`,
    status: "new",
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    correctStreak: 0,
    wrongStreak: 0,
    box: 0,
    dueAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...state
  }));

const YESTERDAY = new Date(startOfDay(addDays(TODAY, -1)) + 3_600_000).toISOString();
const DUE = { attempts: 1, correctCount: 1, correctStreak: 1, box: 1, lastTestedAt: YESTERDAY };
const MISSED = {
  attempts: 2,
  wrongCount: 2,
  wrongStreak: 2,
  lastTestedAt: YESTERDAY,
  lastWrongAt: YESTERDAY
};

const list = (id: string, items: VocabularyItem[], course = "Physique"): WordList => ({
  id,
  title: id,
  course,
  items,
  testHistory: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z"
});

const plan = (inDays: number, extra: Partial<PlanSettings> = {}): PlanSettings => ({
  subject: "course:physique",
  date: addDays(TODAY, inDays),
  minutes: 10,
  excluded: [],
  since: TODAY,
  ...extra
});

const input = (visibleLists: WordList[], settings: PlanSettings | null = null): DailyInput => ({
  visibleLists,
  subject: "course:physique",
  now: NOW,
  settings,
  shuffleFn: (values) => [...values]
});

const view = (visibleLists: WordList[], extra: Partial<DailyViewInput> = {}) =>
  dailyView({
    stored: null,
    today: TODAY,
    now: MIDNIGHT,
    visibleLists,
    subject: "course:physique",
    settings: null,
    ...extra
  });

/** The lists once `ids` (all by default) were answered at `now`. */
const answer = (
  lists: WordList[],
  state: DailyState,
  count = state.cards.length,
  isCorrect = true,
  now = NOW + 60_000
) => {
  const ids = new Set(state.cards.slice(0, count).map(({ cardId }) => cardId));
  return lists.map((entry) => ({
    ...entry,
    items: applyAttemptsToItems(
      entry.items,
      entry.items
        .filter((item) => ids.has(item.id))
        .map((item) => ({
          itemId: item.id,
          questionType: "written" as const,
          prompt: "",
          correctAnswer: "",
          userAnswer: "",
          isCorrect
        })),
      new Date(now).toISOString()
    )
  }));
};

test("ready, resume, done: sizes and minutes are those of the series", () => {
  const lists = [list("a", cards("a", 30))];
  const ready = view(lists);
  assert.equal(ready?.status, "ready");
  assert.deepEqual(
    ready?.status === "ready" && [ready.cards, ready.minutes, ready.series, ready.extra],
    [10, 5, 1, false]
  );

  const state = openDaily(null, input(lists))!;
  const half = answer(lists, state, 4);
  const resumed = view(half, { stored: state });
  assert.deepEqual(resumed?.status === "resume" && [resumed.cards, resumed.minutes], [6, 3]);
  // The saved quiz knows better: a missed card is asked again.
  const saved = view(half, { stored: state, savedLeft: 7 });
  assert.equal(saved?.status === "resume" && saved.cards, 7);

  const after = answer(lists, state);
  assert.deepEqual(view(after, { stored: finishDaily(state) }), {
    status: "done",
    more: 10,
    planWantsMore: false
  });
});

test("nothing more to ask: no « Encore », and no session", () => {
  const lists = [list("a", cards("a", 4))];
  const state = openDaily(null, input(lists))!;
  const after = answer(lists, state);
  assert.deepEqual(view(after, { stored: finishDaily(state) }), {
    status: "done",
    more: 0,
    planWantsMore: false
  });
  const resting = [list("a", cards("a", 3, { ...MISSED, wrongStreak: 3 }))];
  assert.equal(view(resting)?.status, "empty");
});

test("yesterday's session, finished or not, gives way to today's", () => {
  const lists = [list("a", cards("a", 30))];
  const old = openDaily(null, { ...input(lists), now: NOW - 24 * 3_600_000 })!;
  assert.equal(view(lists, { stored: old })?.status, "ready");
  assert.equal(view(lists, { stored: finishDaily(old) })?.status, "ready");
});

test("an « Encore 10 » left halfway keeps the day done", () => {
  const lists = [list("a", cards("a", 40))];
  const first = finishDaily(openDaily(null, input(lists))!);
  const after = answer(lists, first);
  const more = drawMore(first, input(after))!;
  const shown = view(after, { stored: more });
  assert.equal(shown?.status === "resume" && shown.extra, true);
});

test("every card answered and no saved quiz: the session is over", () => {
  const lists = [list("a", cards("a", 30))];
  const state = openDaily(null, input(lists))!;
  const after = answer(lists, state);
  assert.equal(settleDaily(state, after, false)?.finished, true);
  assert.equal(settleDaily(state, after, true)?.finished, false);
  assert.equal(settleDaily(state, answer(lists, state, 9), false)?.finished, false);
  assert.equal(view(after, { stored: state })?.status, "done");
});

test("the subject: the plan, then today's session, then what was studied; else ask", () => {
  const lists = [
    list("a", cards("a", 12), "Physique"),
    list("b", cards("b", 12), "Chimie")
  ];
  const base = { stored: null, today: TODAY, visibleLists: lists };
  assert.equal(dailySubject(base), null);
  const asked = view(lists, { subject: null });
  assert.deepEqual(asked?.status === "ask" && asked.subjects.map(({ id }) => id), [
    "course:chimie",
    "course:physique"
  ]);

  const stored = openDaily(null, input(lists))!;
  // One question of chemistry since: the session begun stays.
  const studied = [lists[0], list("b", cards("b", 12, DUE), "Chimie")];
  assert.equal(dailySubject({ ...base, stored, visibleLists: studied }), "course:physique");
  assert.equal(dailySubject({ ...base, visibleLists: studied }), "course:chimie");
  assert.equal(
    dailySubject({ ...base, stored, today: addDays(TODAY, 1), visibleLists: studied }),
    "course:chimie"
  );
  assert.equal(dailySubject({ ...base, stored, planSubject: "course:chimie" }), "course:chimie");
  // The library was switched to an exam: its own subject.
  const withExam = [...lists, { ...list("e", cards("e", 5)), exam: "amirnet" as const }];
  assert.equal(
    dailySubject({ ...base, stored, visibleLists: withExam, choice: "amirnet" }),
    "amirnet"
  );
});

test("a plan that needs more says how many series, within the minutes chosen", () => {
  // 10 new cards a day, with 20 to review: five of them fit in a series.
  const lists = [list("a", [...cards("r", 40, DUE), ...cards("a", 300)])];
  assert.equal(seriesLeft(null, input(lists, plan(20))), 2);
  assert.equal(seriesLeft(null, input(lists, plan(20, { minutes: 5 }))), 1);
  assert.equal(seriesLeft(null, input(lists, plan(20, { minutes: 20 }))), 4);
  assert.equal(seriesLeft(null, input(lists)), 1);
  // Nothing to review: ten new cards hold in one series.
  assert.equal(seriesLeft(null, input([list("a", cards("a", 300))], plan(20))), 1);
  // Few cards a day: one series.
  assert.equal(
    seriesLeft(null, input([list("a", [...cards("r", 40, DUE), ...cards("a", 20)])], plan(20))),
    1
  );
  // The eve and the day of the exam.
  assert.equal(seriesLeft(null, input(lists, plan(1))), 1);
  assert.equal(seriesLeft(null, input(lists, plan(0))), 1);
});

test("series are counted down as they are played, and a day done stays done", () => {
  const lists = [list("a", [...cards("r", 40, DUE), ...cards("a", 300)])];
  const settings = plan(20);
  const first = openDaily(null, input(lists, settings))!;
  // Halfway through the first series: still two, the one in progress included.
  assert.equal(seriesLeft(first, input(answer(lists, first, 5), settings)), 2);

  const once = answer(lists, first);
  const done = finishDaily(first);
  assert.equal(newCardsToday(done, once, TODAY), 5);
  const shown = view(once, { stored: done, settings });
  assert.deepEqual(shown, { status: "done", more: 10, planWantsMore: true });

  const second = drawMore(done, input(once, settings))!;
  const twice = answer(once, second);
  assert.deepEqual(view(twice, { stored: finishDaily(second), settings }), {
    status: "done",
    more: 10,
    planWantsMore: false
  });
});

test("the days ahead: five, the practice exams, then the exam", () => {
  const visibleLists = builtinListsFor("fr").filter((entry) => isListVisibleIn(entry, "fr"));
  const settings = plan(20, { subject: "amirnet" });
  const days = previewDays(livePlan({ settings, visibleLists, today: TODAY })!, settings.date);
  assert.deepEqual(
    days.map(({ date, kind }) => [date, kind]),
    [
      ...[1, 2, 3, 4, 5].map((offset) => [addDays(TODAY, offset), "study"]),
      [addDays(TODAY, 10), "mock"],
      [addDays(TODAY, 17), "mock"],
      [addDays(TODAY, 20), "exam"]
    ]
  );
  const eve = plan(1, { subject: "amirnet" });
  assert.deepEqual(
    previewDays(livePlan({ settings: eve, visibleLists, today: TODAY })!, eve.date),
    []
  );
});

test("the end: one true sentence, and tomorrow's promise", () => {
  const fresh = [list("a", cards("a", 30))];
  const state = openDaily(null, input(fresh))!;
  const end = dailyEnd(finishDaily(state), input(answer(fresh, state)));
  assert.deepEqual(end.fact, { kind: "discovered", count: 10 });
  assert.ok(end.tomorrow && end.tomorrow !== "exam" && end.tomorrow.newCards > 0);
  assert.equal(end.more, 10);

  const missed = [list("a", [...cards("m", 2, MISSED), ...cards("a", 30)])];
  const second = openDaily(null, input(missed))!;
  assert.equal(
    dailyEnd(finishDaily(second), input(answer(missed, second))).fact.kind,
    "recovered"
  );

  const known = [list("a", cards("r", 3, DUE))];
  const third = openDaily(null, input(known))!;
  assert.deepEqual(dailyEnd(finishDaily(third), input(answer(known, third))).fact, {
    kind: "reviewed",
    count: 3
  });
  assert.equal(sourceListOf(third, "r0"), "a");
  assert.equal(sourceListOf(null, "r0"), undefined);

  const eve = plan(1);
  const last = openDaily(null, input(missed, eve))!;
  assert.equal(
    dailyEnd(finishDaily(last), input(answer(missed, last), eve)).tomorrow,
    "exam"
  );
});

test("a new plan starts from the subject studied, else from the only one", () => {
  const two = subjectsOf([list("a", cards("a", 1)), list("b", cards("b", 1), "Chimie")]);
  assert.equal(defaultPlanSubject(two, "course:physique"), "course:physique");
  assert.equal(defaultPlanSubject(two, null), null);
  assert.equal(defaultPlanSubject(two.slice(0, 1), null), "course:chimie");
});

// ---------------------------------------- one number, whoever says it (2027-01)

const amirnetLists = builtinListsFor("fr").filter((entry) => isListVisibleIn(entry, "fr"));
const newOf = (state: DailyState | null) =>
  state?.cards.filter(({ kind }) => kind === "new").length ?? 0;

/** Plays every series the card announces for the day; the new cards of each. */
const playDay = (
  start: WordList[],
  settings: PlanSettings,
  day: string,
  isCorrect: boolean
): { lists: WordList[]; state: DailyState | null; news: number[]; sizes: number[] } => {
  let lists = start;
  let state: DailyState | null = null;
  let now = startOfDay(day) + 8 * 3_600_000;
  const news: number[] = [];
  const sizes: number[] = [];
  const at = () => ({ ...input(lists, settings), subject: settings.subject, now });
  while (seriesLeft(state, at())) {
    state = state ? drawMore(state, at()) : openDaily(null, at());
    news.push(newOf(state));
    sizes.push(state!.cards.length);
    lists = answer(lists, state!, state!.cards.length, isCorrect, now + 60_000);
    state = finishDaily(state!);
    now += 3_600_000;
  }
  return { lists, state, news, sizes };
};

test("the plan's number for today is what the day's series hold, from the first day on", () => {
  for (const minutes of [5, 10, 20] as const) {
    for (const inDays of [2, 6, 12, 20, 33, 60, 180]) {
      const settings = plan(inDays, { subject: "amirnet", minutes });
      let lists = amirnetLists;
      for (let offset = 0; offset < Math.min(5, inDays - 1); offset += 1) {
        const today = addDays(TODAY, offset);
        const label = `${minutes} min, ${inDays} days, day ${offset}`;
        const announced = livePlan({ settings, visibleLists: lists, today })!.days[0].newCards;
        const day = playDay(lists, settings, today, offset % 2 === 0);
        assert.equal(
          day.news.reduce((sum, count) => sum + count, 0),
          announced,
          label
        );
        const played = day.sizes.reduce((sum, count) => sum + count, 0);
        assert.ok(played / 2 <= minutes, `${label}: ${played} cards`);
        assert.ok(day.sizes.every((size) => size >= 3), `${label}: ${day.sizes}`);
        if (!offset) {
          assert.ok(day.sizes.every((size) => size === 10), `${label}: ${day.sizes}`);
        }
        lists = day.lists;
      }
    }
  }
});

test("first day, exam in 60 days, 5 min: ten new cards everywhere, halfway through too", () => {
  const settings = plan(60, { subject: "amirnet", minutes: 5 });
  const at = (lists: WordList[]) => ({ ...input(lists, settings), subject: "amirnet" as const });
  const state = openDaily(null, at(amirnetLists))!;
  const today = (lists: WordList[], stored: DailyState | null) =>
    livePlan({
      settings,
      visibleLists: lists,
      today: TODAY,
      newToday: newCardsToday(stored, lists, TODAY)
    })!.days[0].newCards;
  assert.equal(today(amirnetLists, null), 10);
  assert.equal(newOf(state), 10);
  const half = answer(amirnetLists, state, 4);
  assert.equal(today(half, state), 6);
  assert.equal(today(answer(amirnetLists, state), finishDaily(state)), 0);
});

test("tomorrow: the sentence, the preview and the session drawn say the same", () => {
  for (const minutes of [5, 10, 20] as const) {
    for (const inDays of [3, 6, 12, 20, 33, 60]) {
      const label = `${minutes} min, ${inDays} days`;
      const settings = plan(inDays, { subject: "amirnet", minutes });
      const at = (lists: WordList[], now = NOW) => ({
        ...input(lists, settings),
        subject: "amirnet" as const,
        now
      });
      const first = openDaily(null, at(amirnetLists))!;
      const lists = answer(amirnetLists, first);
      const state = finishDaily(first);
      const { tomorrow } = dailyEnd(state, at(lists));
      assert.ok(tomorrow && tomorrow !== "exam", label);

      const live = livePlan({
        settings,
        visibleLists: lists,
        today: TODAY,
        newToday: newCardsToday(state, lists, TODAY),
        dayDone: true
      })!;
      const next = addDays(TODAY, 1);
      const shown = previewDays(live, settings.date)[0];
      assert.equal(shown.date, next);
      const drawn = playDay(lists, settings, next, true);
      assert.equal(shown.newCards, drawn.news.reduce((sum, count) => sum + count, 0), label);
      assert.equal(tomorrow.newCards, drawn.news[0] ?? 0, label);
      assert.equal(tomorrow.toReview + tomorrow.newCards, drawn.sizes[0], label);
      assert.equal(tomorrow.first, drawn.news.length > 1, label);
    }
  }
});

test("the days ahead are the numbers each morning's plan will give", () => {
  for (const [inDays, minutes, since] of [
    [2, 5, 0],
    [7, 20, 0],
    [12, 10, -30],
    [33, 20, 0],
    [60, 5, 0],
    [180, 5, undefined]
  ] as const) {
    const settings = plan(inDays, {
      subject: "amirnet",
      minutes,
      since: since === undefined ? undefined : addDays(TODAY, since)
    });
    const ahead = livePlan({ settings, visibleLists: amirnetLists, today: TODAY })!;
    const met = new Set<string>();
    const order = subjectsOf(amirnetLists)
      .find(({ id }) => id === "amirnet")!
      .lists.flatMap((entry) => entry.items);
    ahead.days.forEach((day, offset) => {
      const visibleLists = amirnetLists.map((entry) => ({
        ...entry,
        items: entry.items.map((item) => (met.has(item.id) ? { ...item, attempts: 1 } : item))
      }));
      const morning = livePlan({ settings, visibleLists, today: day.date })!;
      assert.equal(morning.days[0].newCards, day.newCards, `${inDays}, ${minutes}: day ${offset}`);
      order
        .filter((item) => !met.has(item.id))
        .slice(0, day.newCards)
        .forEach((item) => met.add(item.id));
    });
  }
});

test("without a plan, tomorrow is one session", () => {
  const lists = [list("a", cards("a", 30))];
  const state = openDaily(null, input(lists))!;
  const { tomorrow } = dailyEnd(finishDaily(state), input(answer(lists, state)));
  assert.equal(tomorrow && tomorrow !== "exam" && tomorrow.first, false);
});

test("a card answered since the draw is not recorded twice", () => {
  const lists = [list("a", cards("r", 12, DUE))];
  const state = openDaily(null, input(lists))!;
  const [done, open] = state.cards.map(({ cardId }) => cardId);
  assert.equal(isAnswered(state, lists, done), false);
  const after = answer(lists, state, 1);
  assert.equal(isAnswered(state, after, done), true);
  assert.equal(isAnswered(state, after, open), false);
  assert.equal(isAnswered(state, after, "elsewhere"), false);
});

test("the first of the month is « 1er » in French, and there only", () => {
  const long = { day: "numeric", month: "long" } as const;
  const short = { weekday: "short", day: "numeric", month: "short" } as const;
  assert.equal(formatDay("2027-03-01", "fr", long), "1er mars");
  assert.equal(formatDay("2027-03-11", "fr", long), "11 mars");
  assert.equal(formatDay("2027-03-01", "fr", short), "lun. 1er mars");
  assert.equal(formatDay("2027-03-01", "he", long), "1 במרץ");
});
