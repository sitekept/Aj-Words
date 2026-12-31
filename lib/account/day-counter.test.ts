import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDay, MAX_MISSED_CARDS, MAX_SCORES } from "./model.ts";
import {
  confirmDay,
  localDay,
  MAX_DAY_SECONDS,
  MAX_KEPT_DAYS,
  parseDay,
  parseDays,
  recordDayEvent,
  trimDays,
  unsentDays,
  type DayEvent,
  type StoredDays
} from "./day-counter.ts";

const EVENING = new Date(2026, 11, 31, 23, 58);
const AFTER_MIDNIGHT = new Date(2027, 0, 1, 0, 3);

const answer = (correct: boolean, cardId = "stats-term-001", listId = "stats"): DayEvent => ({
  type: "answer", listId, cardId, correct, bundled: true
});
const run = (events: DayEvent[], now = EVENING, days: StoredDays = {}) =>
  events.reduce((current, event) => recordDayEvent(current, event, now), days);

test("answers, sessions, time and coach add up in one absolute document", () => {
  const days = run([
    answer(true), answer(false), answer(false),
    { type: "session", score: 33.4 }, { type: "session", score: null },
    { type: "time", seconds: 90.4 }, { type: "coach" }
  ]);
  assert.deepEqual(days, {
    "2026-12-31": {
      sent: false,
      doc: {
        date: "2026-12-31", answers: 3, correct: 1, wrong: 2, seconds: 90, sessions: 2,
        coach: 1, lists: { stats: 3 }, missed: { "stats-term-001": 2 }, scores: [33]
      }
    }
  });
});

test("a list created in the app is only « local », its cards are never named", () => {
  const { doc } = run([
    { type: "answer", listId: "8c1f-secret", cardId: "card-secret", correct: false, bundled: false }
  ])["2026-12-31"];
  assert.deepEqual(doc.lists, { local: 1 });
  assert.ok(!JSON.stringify(doc).includes("secret"));
});

test("a course exam question counts without a list", () => {
  const { doc } = run([{ type: "answer", listId: null, cardId: null, correct: true, bundled: false }])["2026-12-31"];
  assert.equal(doc.answers, 1);
  assert.deepEqual(doc.lists, {});
});

test("the local day changes at midnight", () => {
  assert.equal(localDay(EVENING), "2026-12-31");
  const days = run([answer(true)], AFTER_MIDNIGHT, run([answer(true)]));
  assert.deepEqual(Object.keys(days), ["2026-12-31", "2027-01-01"]);
});

test("an undo gives back exactly the day before the answer, even after midnight", () => {
  const before = run([answer(true), answer(false)]);
  for (const correct of [true, false]) {
    const undone = recordDayEvent(run([answer(correct)], EVENING, before), { ...answer(correct), type: "undo" } as DayEvent, AFTER_MIDNIGHT);
    assert.deepEqual(undone, before);
  }
});

test("an undo with nothing to take back changes nothing, never below zero", () => {
  const undo = { ...answer(false), type: "undo" } as DayEvent;
  assert.deepEqual(run([undo]), {});
  const days = run([answer(true)]);
  assert.equal(run([undo], EVENING, days), days);
});

test("bounds: missed cards, scores, seconds, odd values", () => {
  const events: DayEvent[] = [];
  for (let index = 0; index < 90; index += 1) {
    events.push(answer(false, `stats-term-${index}`), { type: "session", score: index });
  }
  events.push({ type: "time", seconds: 1e9 }, { type: "time", seconds: -5 }, { type: "time", seconds: NaN });
  events.push({ type: "session", score: 250 }, { type: "session", score: NaN });
  const { doc } = run(events)["2026-12-31"];
  assert.equal(Object.keys(doc.missed).length, MAX_MISSED_CARDS);
  assert.equal(doc.wrong, 90);
  assert.equal(doc.scores.length, MAX_SCORES);
  assert.equal(doc.scores.at(-1), 100);
  assert.equal(doc.seconds, MAX_DAY_SECONDS);
});

test("a day that moved on while being sent stays to send", () => {
  const first = run([answer(true)]);
  const sent = unsentDays(first)[0];
  assert.deepEqual(unsentDays(confirmDay(first, sent, EVENING)), []);
  const moved = run([answer(true)], EVENING, first);
  assert.equal(unsentDays(confirmDay(moved, sent, EVENING)).length, 1);
  // Sent, then answered again: to send again, with the full total.
  const again = run([answer(true)], EVENING, confirmDay(first, sent, EVENING));
  assert.equal(unsentDays(again)[0].answers, 2);
});

test("sent days leave the device after a day, unsent ones stay", () => {
  const old = run([answer(true)], new Date(2026, 11, 20));
  const older = run([answer(true)], new Date(2026, 11, 19), old);
  const after = confirmDay(older, older["2026-12-20"].doc, EVENING);
  assert.deepEqual(Object.keys(after), ["2026-12-19"]);
});

test("stored days: junk is dropped, never thrown", () => {
  for (const raw of [null, "", "x", "[]", "3", '{"2026-12-31":null}', '{"a":{"doc":{"date":"a"}}}']) {
    assert.deepEqual(parseDays(raw), {});
  }
  const days = run([answer(false), { type: "session", score: 50 }]);
  assert.deepEqual(parseDays(JSON.stringify(days)), days);
  assert.deepEqual(
    parseDay({ date: "2026-12-31", answers: "3", lists: { a: "x", b: 2 }, missed: [], scores: ["1", 50, 900] }),
    { ...emptyDay("2026-12-31"), lists: { b: 2 }, scores: [50] }
  );
});

test("a device never sent keeps a bounded number of days", () => {
  let days: StoredDays = {};
  for (let index = 0; index < 100; index += 1) {
    days = trimDays(run([answer(true)], new Date(2026, 0, 1 + index), days));
  }
  assert.equal(Object.keys(days).length, MAX_KEPT_DAYS);
  assert.ok(days[localDay(new Date(2026, 0, 100))]);
});
