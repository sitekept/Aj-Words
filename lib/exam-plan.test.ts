import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PLAN_LENGTH } from "./account/model.ts";
import { builtinListsFor, isListVisibleIn } from "./builtin-vocabulary.ts";
import {
  PLAN_STORAGE_KEY,
  addDays,
  buildPlan,
  daysBetween,
  isLocalDay,
  localDay,
  parsePlan,
  readPlan,
  serializePlan,
  startOfDay,
  validatePlan,
  writePlan,
  type PlanSettings,
  type PlanStorage
} from "./exam-plan.ts";
import type { VocabularyItem, WordList } from "../types/vocabulary.ts";

const TODAY = "2027-01-10";

const inZone = (zone: string, run: () => void) => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    run();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
};

const card = (id: string, attempts: number): VocabularyItem => ({
  id,
  word: id,
  translation: id,
  status: attempts ? "learning" : "new",
  attempts,
  correctCount: attempts,
  wrongCount: 0,
  correctStreak: attempts,
  wrongStreak: 0,
  box: attempts,
  dueAt: "2027-01-01T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z"
});

/** A list of the course « Physique »: `seen` cards already met, then the new ones. */
const course = (id: string, unseen: number, seen = 0): WordList => ({
  id,
  title: id,
  course: "Physique",
  items: Array.from({ length: seen + unseen }, (_, index) =>
    card(`${id}-${index}`, index < seen ? 1 : 0)
  ),
  testHistory: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z"
});

const settings = (inDays: number | null, extra: Partial<PlanSettings> = {}): PlanSettings => ({
  subject: "course:physique",
  date: inDays === null ? null : addDays(TODAY, inDays),
  minutes: 10,
  excluded: [],
  ...extra
});

const plan = (lists: WordList[], inDays: number | null, extra: Partial<PlanSettings> = {}) =>
  buildPlan({ settings: settings(inDays, extra), visibleLists: lists, today: TODAY })!;

const shares = (days: { newCards: number }[]) => days.map(({ newCards }) => newCards);

test("days are counted on the calendar, across a change of clock", () => {
  for (const zone of ["Asia/Jerusalem", "Europe/Paris", "America/Santiago", "Pacific/Auckland"]) {
    inZone(zone, () => {
      // A whole year of days, whatever the clock does in between.
      for (let offset = 0; offset < 366; offset += 1) {
        const day = addDays("2027-01-01", offset);
        const start = startOfDay(day);
        assert.equal(localDay(start), day, `${zone} ${day}`);
        assert.equal(localDay(start - 1), addDays(day, -1), `${zone} before ${day}`);
        assert.equal(daysBetween("2027-01-01", day), offset);
      }
    });
  }
  // Late in the evening it is already tomorrow in UTC, not for the student.
  inZone("America/New_York", () =>
    assert.equal(localDay(new Date(2027, 0, 10, 23, 30)), "2027-01-10")
  );
  inZone("Asia/Jerusalem", () =>
    assert.equal(localDay(new Date(2027, 0, 10, 0, 30)), "2027-01-10")
  );
});

test("only real days are accepted", () => {
  assert.equal(isLocalDay("2028-02-29"), true);
  for (const value of ["2027-02-29", "2027-13-01", "2027-1-5", "10/01/2027", "", null, 5]) {
    assert.equal(isLocalDay(value), false, String(value));
  }
});

test("exam in 6, 20 and 90 days: one, two and three last days without new cards", () => {
  // 40 cards over 5 days: 8 a day.
  const six = plan([course("a", 40)], 6);
  assert.deepEqual(shares(six.days), [8, 8, 8, 8, 8, 0]);
  assert.equal(six.phase, "running");
  assert.equal(six.reduced, false);
  assert.equal(six.days.at(-1)!.date, addDays(TODAY, 5));

  // 90 cards over 18 days: 5 a day.
  const twenty = plan([course("a", 90)], 20);
  assert.deepEqual(shares(twenty.days), [...Array(18).fill(5), 0, 0]);

  // 300 cards over 87 days: 4 a day, done early.
  const ninety = plan([course("a", 300)], 90);
  assert.equal(ninety.perDay, 4);
  assert.equal(ninety.days.length, 90);
  assert.equal(shares(ninety.days).reduce((sum, count) => sum + count, 0), 300);
  assert.deepEqual(shares(ninety.days).slice(-3), [0, 0, 0]);
});

test("the countdown shows under 30 days only", () => {
  const lists = [course("a", 10)];
  assert.equal(plan(lists, 90).countdown, null);
  assert.equal(plan(lists, 30).countdown, null);
  assert.equal(plan(lists, 29).countdown, 29);
  assert.equal(plan(lists, 0).countdown, 0);
  assert.equal(plan(lists, -1).countdown, null);
});

test("at least three new cards a day, at most one a minute", () => {
  assert.equal(plan([course("a", 10)], 20).perDay, 3);
  assert.deepEqual(shares(plan([course("a", 10)], 20).days).slice(0, 5), [3, 3, 3, 1, 0]);
  assert.equal(plan([course("a", 500)], 20, { minutes: 5 }).perDay, 5);
  assert.equal(plan([course("a", 500)], 20, { minutes: 20 }).perDay, 20);
});

test("too much for the days left: the programme shrinks, in the order of the app", () => {
  const result = plan([course("a", 30), course("b", 30), course("c", 30)], 6);
  assert.equal(result.reduced, true);
  assert.equal(result.planned, 50);
  assert.equal(result.unseen, 90);
  assert.ok(result.days.every(({ newCards }) => newCards <= 10));
  assert.deepEqual(
    result.days.map(({ listIds }) => listIds),
    [["a"], ["a"], ["a"], ["b"], ["b"], []]
  );
});

test("a missed day spreads over the days left", () => {
  const lists = [course("a", 40)];
  const next = buildPlan({
    settings: settings(6),
    visibleLists: lists,
    today: addDays(TODAY, 1)
  })!;
  assert.deepEqual(shares(next.days), [10, 10, 10, 10, 0]);
});

test("the reserve is that of the day the date was chosen", () => {
  const since = addDays(TODAY, -40);
  // Four days left out of 44: today is the last day with new cards.
  const lists = [course("a", 50, 100)];
  assert.deepEqual(shares(plan(lists, 4, { since }).days), [10, 0, 0, 0]);
  const last = plan(lists, 3, { since });
  assert.equal(last.perDay, 0);
  assert.equal(last.reduced, true);
  // Never followed: better to see something than to revise nothing.
  assert.deepEqual(shares(plan([course("a", 50)], 3, { since }).days), [10, 10, 0]);
});

test("new cards already met today come off today's share only", () => {
  // The day began with 40 unseen; 5 were met since.
  const result = buildPlan({
    settings: settings(6),
    visibleLists: [course("a", 35, 5)],
    today: TODAY,
    newToday: 5
  })!;
  assert.deepEqual(shares(result.days), [3, 8, 8, 8, 8, 0]);
  const more = buildPlan({
    settings: settings(6),
    visibleLists: [course("a", 30, 10)],
    today: TODAY,
    newToday: 10
  })!;
  assert.equal(more.days[0].newCards, 0);
});

test("everything seen: no new card, nothing dropped", () => {
  const result = plan([course("a", 0, 30)], 20);
  assert.ok(result.days.every(({ newCards, listIds }) => !newCards && !listIds.length));
  assert.equal(result.reduced, false);
  assert.equal(result.unseen, 0);
});

test("exam tomorrow: nothing new, unless everything is", () => {
  const seen = plan([course("a", 30, 5)], 1);
  assert.equal(seen.phase, "eve");
  assert.deepEqual(shares(seen.days), [0]);
  assert.equal(seen.days[0].mock, null);
  assert.deepEqual(shares(plan([course("a", 30)], 1).days), [20]);
});

test("exam today, past, or no date", () => {
  const lists = [course("a", 30, 5)];
  assert.equal(plan(lists, 0).phase, "today");
  assert.deepEqual(plan(lists, 0).days, []);
  assert.equal(plan(lists, -1).phase, "past");
  assert.deepEqual(plan(lists, -1).days, []);
  const undated = plan(lists, null);
  assert.equal(undated.phase, "undated");
  assert.equal(undated.daysLeft, null);
});

test("unticked lists do not count; nothing ticked is no plan", () => {
  const lists = [course("a", 10), course("b", 20)];
  assert.equal(plan(lists, 20, { excluded: ["a"] }).unseen, 20);
  assert.equal(
    buildPlan({
      settings: settings(20, { excluded: ["a", "b"] }),
      visibleLists: lists,
      today: TODAY
    }),
    null
  );
});

const visible = (locale: "fr" | "he") =>
  builtinListsFor(locale).filter((list) => isListVisibleIn(list, locale));

test("a subject hidden by the language has no plan; a shown one has the same", () => {
  const build = (subject: PlanSettings["subject"], locale: "fr" | "he") =>
    buildPlan({
      settings: settings(20, { subject }),
      visibleLists: visible(locale),
      today: TODAY
    });
  assert.ok(build("yael", "fr"));
  assert.equal(build("yael", "he"), null);
  assert.deepEqual(build("course:micro-economie", "he"), build("course:micro-economie", "fr"));
});

test("practice exams: ten and three days before, for the subjects that have some", () => {
  const build = (subject: PlanSettings["subject"], inDays: number, mockResults = {}) =>
    buildPlan({
      settings: settings(inDays, { subject }),
      visibleLists: visible("fr"),
      today: TODAY,
      mockResults
    })!.days.flatMap(({ daysLeft, mock }) => (mock ? [{ daysLeft, ...mock }] : []));

  assert.deepEqual(build("amirnet", 20), [
    { daysLeft: 10, id: "mock:amirnet:blanc-1", done: false },
    { daysLeft: 3, id: "mock:amirnet:blanc-2", done: false }
  ]);
  assert.deepEqual(
    build("course:micro-economie", 9).map(({ daysLeft }) => daysLeft),
    [3]
  );
  assert.deepEqual(build("course:comptabilite", 20), []);
  assert.deepEqual(build("amirnet", 1), []);

  // One already sat: the next ones. Sat today: today's is done.
  const at = (day: string) => ({ finishedAt: new Date(startOfDay(day) + 3_600_000).toISOString() });
  assert.deepEqual(
    build("amirnet", 3, { "mock:amirnet:blanc-1": at(addDays(TODAY, -7)) }),
    [{ daysLeft: 3, id: "mock:amirnet:blanc-2", done: false }]
  );
  assert.deepEqual(build("amirnet", 3, { "mock:amirnet:blanc-2": at(TODAY) }), [
    { daysLeft: 3, id: "mock:amirnet:blanc-2", done: true }
  ]);
});

test("the form: every mistake is named, a good one gives the settings", () => {
  const visibleLists = [course("a", 10)];
  const context = { today: TODAY, visibleLists };
  const good = { subject: "course:physique", date: addDays(TODAY, 9), minutes: 5 };
  assert.deepEqual(validatePlan(good, context), {
    ok: true,
    settings: { ...good, excluded: [], since: TODAY }
  });
  const errors = (change: object) => {
    const result = validatePlan({ ...good, ...change }, context);
    return result.ok ? [] : result.errors;
  };
  assert.deepEqual(errors({ subject: "yael" }), ["subject"]);
  assert.deepEqual(errors({ date: addDays(TODAY, -1) }), ["date-past"]);
  assert.deepEqual(errors({ date: addDays(TODAY, 400) }), ["date-far"]);
  assert.deepEqual(errors({ date: "" }), ["date"]);
  assert.deepEqual(errors({ minutes: 7 }), ["minutes"]);
  assert.deepEqual(errors({ excluded: ["a"] }), ["lists"]);
  assert.deepEqual(errors({ date: TODAY }), []);
  assert.deepEqual(errors({ date: null }), []);

  // Editing the minutes keeps the day the date was chosen; a new date does not.
  const previous = settings(9, { since: addDays(TODAY, -20) });
  const edit = (change: object) => {
    const result = validatePlan({ ...good, ...change }, { ...context, previous });
    return result.ok && result.settings.since;
  };
  assert.equal(edit({ minutes: 20 }), previous.since);
  assert.equal(edit({ date: addDays(TODAY, 15) }), TODAY);
});

test("stored settings are read whatever they hold", () => {
  const stored = settings(9, { since: TODAY, excluded: ["a"] });
  assert.deepEqual(parsePlan(serializePlan(stored)), stored);
  for (const raw of [null, undefined, "", "{", "[]", "3", '{"subject":"nope"}']) {
    assert.equal(parsePlan(raw), null, String(raw));
  }
  assert.deepEqual(
    parsePlan('{"subject":"amirnet","date":"2027-02-30","minutes":"x","excluded":[1,"a","a"],"since":4}'),
    { subject: "amirnet", date: null, minutes: 10, excluded: ["a"] }
  );
  const long = parsePlan(
    JSON.stringify({ ...stored, excluded: Array.from({ length: 500 }, (_, i) => `${i}`.padEnd(64, "x")) })
  )!;
  assert.ok(serializePlan(long).length <= MAX_PLAN_LENGTH);
});

test("storage: written, removed, and never throwing", () => {
  const data = new Map<string, string>();
  const storage: PlanStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key)
  };
  assert.equal(writePlan(storage, settings(9)), true);
  assert.deepEqual(readPlan(storage), settings(9));
  assert.equal(writePlan(storage, null), true);
  assert.equal(data.has(PLAN_STORAGE_KEY), false);
  const refuse = () => {
    throw new Error("full");
  };
  const broken: PlanStorage = { getItem: refuse, setItem: refuse, removeItem: refuse };
  assert.equal(readPlan(broken), null);
  assert.equal(writePlan(broken, settings(9)), false);
});
