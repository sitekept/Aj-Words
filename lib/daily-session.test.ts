import test from "node:test";
import assert from "node:assert/strict";
import { builtinListsFor, isListVisibleIn } from "./builtin-vocabulary.ts";
import {
  buildDailySession,
  dailyId,
  drawMore,
  finishDaily,
  isDailyId,
  isPaused,
  openDaily,
  parseDaily,
  readDaily,
  serializeDaily,
  summarizeDaily,
  writeDaily,
  type DailyInput,
  type DailyState
} from "./daily-session.ts";
import { addDays, localDay, startOfDay, type PlanSettings } from "./exam-plan.ts";
import { subjectOf } from "./study-subject.ts";
import { applyAttemptsToItems } from "./vocabulary-storage.ts";
import type { VocabularyItem, WordList } from "../types/vocabulary.ts";

const TODAY = "2027-01-10";
const HOUR = 3_600_000;
const at = (day: string, hour: number) => startOfDay(day) + hour * HOUR;
const NOW = at(TODAY, 8);
const keep = <T>(values: T[]): T[] => [...values];

const base: VocabularyItem = {
  id: "",
  word: "",
  translation: "",
  status: "new",
  attempts: 0,
  correctCount: 0,
  wrongCount: 0,
  correctStreak: 0,
  wrongStreak: 0,
  box: 0,
  dueAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z"
};

const cards = (prefix: string, count: number, state: Partial<VocabularyItem> = {}) =>
  Array.from({ length: count }, (_, index) => ({
    ...base,
    ...state,
    id: `${prefix}${index}`,
    word: `${prefix}${index}`,
    translation: `${prefix}${index}`
  }));

const DUE: Partial<VocabularyItem> = {
  attempts: 1,
  correctCount: 1,
  correctStreak: 1,
  box: 1,
  lastTestedAt: new Date(at(TODAY, -60)).toISOString(),
  // Due tonight at 9 pm: today's, whatever the time it is.
  dueAt: new Date(at(TODAY, 21)).toISOString()
};
const LATER = { ...DUE, dueAt: new Date(at(addDays(TODAY, 4), 9)).toISOString() };
const STUCK: Partial<VocabularyItem> = {
  attempts: 2,
  wrongCount: 2,
  wrongStreak: 2,
  lastTestedAt: new Date(at(TODAY, -30)).toISOString(),
  lastWrongAt: new Date(at(TODAY, -30)).toISOString(),
  dueAt: new Date(at(TODAY, 1)).toISOString()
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

const input = (visibleLists: WordList[], extra: Partial<DailyInput> = {}): DailyInput => ({
  visibleLists,
  subject: "course:physique",
  now: NOW,
  shuffleFn: keep,
  ...extra
});

const plan = (inDays: number | null, extra: Partial<PlanSettings> = {}): PlanSettings => ({
  subject: "course:physique",
  date: inDays === null ? null : addDays(TODAY, inDays),
  minutes: 5,
  excluded: [],
  ...extra
});

const kinds = (state: DailyState | null) => {
  const count = { blocked: 0, review: 0, new: 0, refresh: 0 };
  state?.cards.forEach(({ kind }) => (count[kind] += 1));
  return count;
};

const answer = (lists: WordList[], state: DailyState, isCorrect: (id: string) => boolean, now: number) =>
  lists.map((entry) => ({
    ...entry,
    items: applyAttemptsToItems(
      entry.items,
      state.cards
        .filter(({ listId }) => listId === entry.id)
        .map(({ cardId }) => ({
          itemId: cardId,
          questionType: "choice" as const,
          prompt: "",
          correctAnswer: "",
          userAnswer: "",
          isCorrect: isCorrect(cardId)
        })),
      new Date(now).toISOString()
    )
  }));

const full = [
  list("a", [...cards("s", 6, STUCK), ...cards("d", 9, DUE)]),
  list("b", [...cards("n", 20), ...cards("l", 5, LATER)])
];

test("the mix: 3 stuck, 4 to review, 3 new; with a plan 2, 3 and 5", () => {
  assert.deepEqual(kinds(openDaily(null, input(full))), { blocked: 3, review: 4, new: 3, refresh: 0 });
  assert.deepEqual(
    kinds(openDaily(null, input(full, { settings: plan(5) }))),
    { blocked: 2, review: 3, new: 5, refresh: 0 }
  );
  // Going on without a date, or after it, is the ordinary mix.
  for (const days of [null, -1]) {
    assert.deepEqual(kinds(openDaily(null, input(full, { settings: plan(days) }))).new, 3);
  }
  // A plan about another subject changes nothing.
  assert.equal(
    kinds(openDaily(null, input(full, { settings: plan(8, { subject: "amirnet" }) }))).new,
    3
  );
});

test("an empty place goes to the next kind", () => {
  const without = (prefix: string) =>
    full.map((entry) => ({
      ...entry,
      items: entry.items.filter((item) => !item.id.startsWith(prefix))
    }));
  assert.deepEqual(kinds(openDaily(null, input(without("s")))), { blocked: 0, review: 7, new: 3, refresh: 0 });
  assert.deepEqual(kinds(openDaily(null, input(without("d")))), { blocked: 3, review: 0, new: 7, refresh: 0 });
  // Nothing new left: back to the first kinds, never to a card that is not due.
  assert.deepEqual(kinds(openDaily(null, input(without("n")))), { blocked: 3, review: 7, new: 0, refresh: 0 });
});

test("the plan's share of new cards is a ceiling for the first series", () => {
  const lists = [list("a", [...cards("d", 3, DUE), ...cards("n", 200)])];
  const first = openDaily(null, input(lists, { settings: plan(20) }))!;
  assert.deepEqual(kinds(first), { blocked: 0, review: 3, new: 5, refresh: 0 });
  // « Encore 10 » is free.
  const done = answer(lists, first, () => true, NOW + HOUR);
  const more = drawMore(finishDaily(first), input(done, { settings: plan(20), now: NOW + 2 * HOUR }))!;
  assert.equal(more.cards.length, 10);
  assert.equal(more.newBefore, 5);
  assert.equal(more.dayDone, true);
  assert.equal(more.finished, false);
  // …but the last days have nothing new, even then.
  const resting = { settings: plan(3, { since: addDays(TODAY, -30) }) };
  assert.equal(kinds(openDaily(null, input(lists, resting))).new, 0);
  assert.equal(kinds(drawMore(finishDaily(first), input(done, { ...resting, now: NOW + 2 * HOUR }))).new, 0);
});

test("the eve: at most 20 cards, the weakest first, nothing new", () => {
  const lists = [
    list("a", [...cards("n", 30), ...cards("l", 25, { ...LATER, box: 4 }), ...cards("s", 6, STUCK)])
  ];
  const state = openDaily(null, input(lists, { settings: plan(1) }))!;
  assert.equal(state.cards.length, 20);
  assert.equal(kinds(state).new, 0);
  assert.equal(kinds(state).blocked, 6);
  assert.equal(openDaily(null, input(lists, { settings: plan(0) }))!.cards.length, 10);
  const untouched = [list("a", cards("n", 30))];
  assert.equal(kinds(openDaily(null, input(untouched, { settings: plan(1) }))).new, 20);
});

test("it opens and closes on a card to review", () => {
  // Reversed, so that the order cannot come from the draw.
  const state = openDaily(null, input(full, { shuffleFn: (values) => [...values].reverse() }))!;
  assert.equal(state.cards[0].kind, "review");
  assert.equal(state.cards.at(-1)!.kind, "review");
  const one = [list("a", [...cards("d", 1, DUE), ...cards("n", 20)])];
  assert.equal(openDaily(null, input(one))!.cards[0].kind, "review");
});

test("a card answered today is not asked again today; tomorrow's count keeps its word", () => {
  let lists = full;
  const first = openDaily(null, input(lists))!;
  lists = answer(lists, first, (id) => !id.startsWith("s"), NOW + HOUR);
  const after = input(lists, { now: NOW + 2 * HOUR });
  const more = drawMore(finishDaily(first), after)!;
  const asked = new Set(first.cards.map(({ cardId }) => cardId));
  assert.ok(more.cards.every(({ cardId }) => !asked.has(cardId)));

  const { tomorrow } = summarizeDaily(finishDaily(first), after);
  const next = openDaily(finishDaily(first), { ...after, now: at(addDays(TODAY, 1), 7) })!;
  assert.equal(next.serial, 1);
  assert.equal(next.dayDone, false);
  assert.equal(tomorrow!.newCards, kinds(next).new);
  assert.equal(tomorrow!.toReview, next.cards.length - kinds(next).new);
});

test("« Demain : 3 cartes à reprendre et 5 nouvelles, environ 4 min. »", () => {
  const lists = [
    list("a", [
      ...cards("d", 3, { ...DUE, dueAt: new Date(at(addDays(TODAY, 1), 22)).toISOString() }),
      ...cards("n", 200)
    ])
  ];
  const state = finishDaily({ ...openDaily(null, input(lists))!, cards: [] });
  assert.deepEqual(summarizeDaily(state, input(lists, { settings: plan(20) })).tomorrow, {
    toReview: 3,
    newCards: 5,
    minutes: 4
  });
});

test("three misses running: two whole days of rest, then back", () => {
  const missed = { wrongStreak: 3, lastWrongAt: new Date(at(TODAY, 22)).toISOString() };
  const paused = [0, 1, 2, 3].map((days) => isPaused(missed, addDays(TODAY, days)));
  assert.deepEqual(paused, [true, true, true, false]);
  assert.equal(isPaused({ ...missed, wrongStreak: 2 }, TODAY), false);

  const resting = cards("p", 2, { ...STUCK, wrongCount: 3, wrongStreak: 3 });
  const lists = [list("a", [...resting, ...cards("n", 20)])];
  assert.equal(kinds(openDaily(null, input(lists))).blocked, 0);
  assert.equal(kinds(openDaily(null, input(lists, { now: at(addDays(TODAY, 2), 8) }))).blocked, 2);
});

test("the frozen session is found again, and is the same in both languages", () => {
  const visible = (locale: "fr" | "he") =>
    builtinListsFor(locale).filter((entry) => isListVisibleIn(entry, locale));
  const subject = "course:micro-economie" as const;
  const first = openDaily(null, { visibleLists: visible("fr"), subject, now: NOW })!;
  // A first session: ten new cards of the subject chosen, and of it alone.
  assert.equal(kinds(first).new, 10);
  assert.ok(first.cards.every(({ listId }) => listId.startsWith("perso-micro-")));

  const again = openDaily(first, { visibleLists: visible("he"), subject, now: NOW + HOUR })!;
  assert.equal(again, first);
  const french = buildDailySession(first, visible("fr"))!;
  const hebrew = buildDailySession(first, visible("he"))!;
  assert.deepEqual(
    hebrew.list.items.map(({ id }) => id),
    french.list.items.map(({ id }) => id)
  );
  // Not on one card: the order is drawn, and some are the same in both.
  assert.notDeepEqual(
    hebrew.list.items.map(({ translation }) => translation),
    french.list.items.map(({ translation }) => translation)
  );
  assert.equal(french.id, dailyId(first));
  assert.equal(french.id, `daily:${TODAY}:1`);
  assert.equal(isDailyId(french.id), true);
  assert.equal(french.list.title, "Micro-économie");
  for (const item of french.list.items) {
    assert.ok(item.id.startsWith(french.sourceListIds.get(item.id)!));
  }

  // YAEL is hidden in Hebrew: nothing to resume there.
  const yael = openDaily(null, { visibleLists: visible("fr"), subject: "yael", now: NOW })!;
  assert.equal(buildDailySession(yael, visible("he")), null);
});

test("a new day, another subject or lost cards draw again under a new id", () => {
  const lists = [...full, list("c", cards("c", 20), "Chimie")];
  const first = openDaily(null, input(lists))!;
  assert.equal(openDaily(first, input(lists, { now: at(addDays(TODAY, 1), 0) }))!.day, addDays(TODAY, 1));
  const other = openDaily(first, input(lists, { subject: "course:chimie" }))!;
  assert.equal(other.subject, "course:chimie");
  assert.equal(other.serial, 2);
  assert.equal(other.dayDone, false);
  // Finished: the day is done, whatever the subject now is.
  const done = finishDaily(first);
  assert.equal(openDaily(done, input(lists, { subject: "course:chimie" })), done);
  const gone = [list("z", cards("z", 20))];
  assert.equal(openDaily(first, input(gone))!.serial, 2);
  assert.equal(openDaily(null, input([])), null);
});

test("answered cards can be left out after a change of language", () => {
  const first = openDaily(null, input(full))!;
  const part = { ...first, cards: first.cards.slice(0, 4) };
  const lists = answer(full, part, () => true, NOW + HOUR);
  assert.equal(buildDailySession(first, lists)!.list.items.length, 10);
  assert.equal(
    buildDailySession(first, lists, undefined, { unansweredOnly: true })!.list.items.length,
    6
  );
});

test("the good news is a card missed before and right today, or nothing", () => {
  const first = openDaily(null, input(full))!;
  const right = answer(full, first, () => true, NOW + HOUR);
  const { recovered } = summarizeDaily(finishDaily(first), input(right, { now: NOW + 2 * HOUR }));
  assert.match(recovered!.cardId, /^s/);
  const wrong = answer(full, first, (id) => !id.startsWith("s"), NOW + HOUR);
  assert.equal(
    summarizeDaily(finishDaily(first), input(wrong, { now: NOW + 2 * HOUR })).recovered,
    null
  );
});

test("everything seen and nothing due: a session all the same, the weakest cards", () => {
  const lists = [list("a", cards("l", 15, LATER))];
  assert.deepEqual(kinds(openDaily(null, input(lists))), { blocked: 0, review: 0, new: 0, refresh: 10 });
});

test("the stored session is read whatever it holds", () => {
  const state = openDaily(null, input(full))!;
  assert.deepEqual(parseDaily(serializeDaily(state)), state);
  for (const raw of [null, "", "{", "[]", "{}", JSON.stringify({ ...state, day: "x" }),
    JSON.stringify({ ...state, cards: [{ listId: 1 }] }), JSON.stringify({ ...state, serial: 0 })]) {
    assert.equal(parseDaily(raw), null, String(raw));
  }
  const mended = parseDaily(
    JSON.stringify({ ...state, newBefore: -1, finished: "yes", cards: [...state.cards, ...state.cards, 3] })
  )!;
  assert.deepEqual(mended, state);

  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value)
  };
  assert.equal(writeDaily(storage, state), true);
  assert.deepEqual(readDaily(storage), state);
  const refuse = () => {
    throw new Error("full");
  };
  assert.equal(writeDaily({ getItem: refuse, setItem: refuse }, state), false);
  assert.equal(readDaily({ getItem: refuse, setItem: refuse }), null);
});

test("fixtures: one subject", () => {
  assert.equal(subjectOf(full[0]), "course:physique");
  assert.equal(localDay(NOW), TODAY);
});
