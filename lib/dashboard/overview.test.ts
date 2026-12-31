import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyDay, type DayDoc } from "../account/model.ts";
import { isDay, lastDays, localDay, noonOf, shiftDay } from "./days.ts";
import { buildOverview, buildStudentDetail, mapLimited } from "./overview.ts";
import { readDay, readProfile, readReport, type StudentProfile } from "./read.ts";

const TODAY = "2026-12-31";
const day = (date: string, more: Partial<DayDoc> = {}): DayDoc => ({ ...emptyDay(date), ...more });
const student = (uid: string, created: string, seen: string): StudentProfile => ({
  uid,
  firstName: uid,
  createdAt: noonOf(created),
  lastSeenAt: noonOf(seen),
  known: 0,
  missed: 0
});

test("days cross months and years", () => {
  assert.equal(shiftDay("2027-01-01", -1), "2026-12-31");
  assert.deepEqual(lastDays("2026-03-01", 2), ["2026-02-28", "2026-03-01"]);
  assert.equal(localDay(new Date(2026, 11, 31, 23, 59)), "2026-12-31");
  assert.equal(isDay("2026-02-30"), false);
  assert.equal(isDay("2026-2-3"), false);
});

test("nobody yet: zeros, and no share invented", () => {
  const overview = buildOverview([], new Map(), TODAY);
  assert.equal(overview.students, 0);
  assert.equal(overview.activeWeek, 0);
  assert.equal(overview.returnedAfterWeek, null);
  assert.equal(overview.week.averageScore, null);
  assert.equal(overview.activeByDay.length, 7);
  assert.deepEqual(overview.rows, []);
});

test("two devices the same day are one active day, and their totals add up", () => {
  const overview = buildOverview(
    [student("a", "2026-12-01", TODAY)],
    new Map([
      [
        "a",
        [
          day(TODAY, { answers: 10, correct: 8, seconds: 60, sessions: 1, lists: { x: 10 }, scores: [80] }),
          day(TODAY, { answers: 5, correct: 1, seconds: 30, sessions: 1, lists: { x: 3, y: 2 }, scores: [21] })
        ]
      ]
    ]),
    TODAY
  );
  assert.equal(overview.activeToday, 1);
  assert.equal(overview.activeWeek, 1);
  assert.deepEqual(overview.rows[0].week, {
    activeDays: 1,
    answers: 15,
    correct: 9,
    sessions: 2,
    seconds: 90,
    coach: 0,
    averageScore: 51
  });
  assert.equal(overview.rows[0].lists, 2);
  assert.deepEqual(overview.topLists, [
    { id: "x", count: 13, students: 1 },
    { id: "y", count: 2, students: 1 }
  ]);
  assert.equal(overview.answersByDay.at(-1)?.value, 15);
});

test("opening without answering is not being active", () => {
  const overview = buildOverview(
    [student("a", TODAY, TODAY)],
    new Map([["a", [day(TODAY, { answers: 0 })]]]),
    TODAY
  );
  assert.equal(overview.activeToday, 0);
  assert.equal(overview.newStudents, 1);
});

test("a day outside the week does not count in it", () => {
  const overview = buildOverview(
    [student("a", "2026-12-01", "2026-12-24")],
    new Map([["a", [day("2026-12-24", { answers: 9 }), day("2027-01-01", { answers: 9 })]]]),
    TODAY
  );
  assert.equal(overview.activeWeek, 0);
  assert.equal(overview.week.answers, 0);
});

test("back after a week: only students old enough are counted", () => {
  const overview = buildOverview(
    [
      student("back", "2026-12-10", "2026-12-20"),
      student("gone", "2026-12-10", "2026-12-12"),
      student("new", "2026-12-30", "2026-12-31")
    ],
    new Map(),
    TODAY
  );
  assert.equal(overview.returnedAfterWeek, 0.5);
  assert.equal(overview.newStudents, 1);
  assert.deepEqual(
    overview.rows.map(({ uid }) => uid),
    ["new", "back", "gone"]
  );
});

test("the most missed cards count each student once", () => {
  const overview = buildOverview(
    [student("a", TODAY, TODAY), student("b", TODAY, TODAY)],
    new Map([
      ["a", [day(TODAY, { missed: { c1: 2 } }), day("2026-12-30", { missed: { c1: 1 } })]],
      ["b", [day(TODAY, { missed: { c1: 1, c2: 4 } })]]
    ]),
    TODAY
  );
  assert.deepEqual(overview.topMissed, [
    { id: "c1", count: 4, students: 2 },
    { id: "c2", count: 4, students: 1 }
  ]);
});

test("one student: everything loaded, the last scores in order", () => {
  const detail = buildStudentDetail(
    [
      day(TODAY, { answers: 4, scores: [90] }),
      day("2026-10-01", { answers: 6, scores: [40, 50], lists: { x: 6 } })
    ],
    TODAY
  );
  assert.equal(detail.total.activeDays, 2);
  assert.equal(detail.total.answers, 10);
  assert.deepEqual(detail.scores, [40, 50, 90]);
  assert.equal(detail.answersByDay.length, 30);
  assert.deepEqual(detail.lists, [{ id: "x", count: 6, students: 1 }]);
});

test("what a student stored is cut down to plain, bounded values", () => {
  const profile = readProfile("u", {
    firstName: `<img src=x>\u202e\u0000 ${"a".repeat(80)}`,
    createdAt: "not a date",
    lastSeenAt: 12,
    known: -4,
    missed: "9"
  });
  assert.equal(profile.firstName.length, 40);
  assert.ok(profile.firstName.startsWith("<img src=x> a"));
  assert.deepEqual(
    [profile.createdAt, profile.lastSeenAt, profile.known, profile.missed],
    ["", "", 0, 0]
  );
  assert.equal(readProfile("u", null).firstName, "");

  assert.equal(readDay({ date: "yesterday" }), null);
  assert.equal(readDay(undefined), null);
  const read = readDay({
    date: TODAY,
    answers: 1e12,
    seconds: 1e9,
    lists: { x: "2", y: 3 },
    missed: [],
    scores: [50, "a", 900, Number.NaN]
  });
  assert.equal(read?.answers, 100_000);
  assert.equal(read?.seconds, 86_400);
  assert.deepEqual(read?.lists, { y: 3 });
  assert.deepEqual(read?.missed, {});
  assert.deepEqual(read?.scores, [50, 100]);
  assert.equal(readReport("r", { why: "x".repeat(900) }).why.length, 600);
});

test("a key named like an object's own machinery stays a plain key", () => {
  const read = readDay({ date: TODAY, lists: JSON.parse('{"__proto__": 3, "constructor": 2}') });
  const overview = buildOverview([student("a", TODAY, TODAY)], new Map([["a", [read!]]]), TODAY);
  assert.deepEqual(overview.topLists.map(({ id }) => id).sort(), ["__proto__", "constructor"]);
});

test("the limited pool keeps the order and its limit", async () => {
  let running = 0;
  let most = 0;
  const results = await mapLimited([3, 1, 2, 5, 4], 2, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running -= 1;
    return n * 10;
  });
  assert.deepEqual(results, [30, 10, 20, 50, 40]);
  assert.equal(most, 2);
  assert.deepEqual(await mapLimited([], 2, async () => 1), []);
});
