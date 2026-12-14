import test from "node:test";
import assert from "node:assert/strict";
import { summarizeUsage } from "./usage-report.ts";
import type { UsageEvent } from "./usage-events.ts";

const NOW = new Date("2026-12-14T12:00:00Z");

const event = (over: Partial<UsageEvent>): UsageEvent => ({
  device: "device-aaaa",
  kind: "open",
  format: null,
  locale: "fr",
  family: null,
  list_id: null,
  ended: null,
  build: "test",
  at: "2026-12-14T08:00:00Z",
  ...over
});

const start = (over: Partial<UsageEvent>): UsageEvent =>
  event({ kind: "exercise_start", format: "written", family: "amirnet", list_id: "l1", ...over });

test("an empty list gives zeros and a full activeByDay", () => {
  const s = summarizeUsage([], NOW, 7);
  assert.equal(s.devices, 0);
  assert.equal(s.newDevices, 0);
  assert.equal(s.returningDevices, 0);
  assert.equal(s.activeByDay.length, 7);
  assert.equal(s.activeByDay[0].day, "2026-12-08");
  assert.equal(s.activeByDay[6].day, "2026-12-14");
  assert.ok(s.activeByDay.every((d) => d.devices === 0));
  assert.deepEqual(s.returnedAfter, { d1: 0, d7: 0, d30: 0 });
  assert.equal(s.avgActiveDaysPerWeek, 0);
  assert.equal(s.exercises, 0);
  assert.deepEqual(s.byFormat, {});
  assert.deepEqual(s.byList, []);
  assert.equal(s.finishedShare, 0);
});

test("two devices over three days: one returns the next day, one is seen once", () => {
  const s = summarizeUsage(
    [
      event({ device: "device-aaaa", at: "2026-12-10T09:00:00Z" }),
      event({ device: "device-aaaa", at: "2026-12-11T09:00:00Z" }),
      event({ device: "device-bbbb", at: "2026-12-10T10:00:00Z" })
    ],
    NOW,
    7
  );
  assert.equal(s.devices, 2);
  assert.equal(s.newDevices, 2);
  assert.equal(s.returningDevices, 0);
  assert.equal(s.returnedAfter.d1, 0.5);
  assert.equal(s.returnedAfter.d7, 0);
  assert.equal(s.activeByDay.find((d) => d.day === "2026-12-10")?.devices, 2);
  assert.equal(s.activeByDay.find((d) => d.day === "2026-12-11")?.devices, 1);
  // aaaa active 2 days, bbbb 1 day: mean 1.5 days over a 7-day window.
  assert.equal(s.avgActiveDaysPerWeek, 1.5);
});

test("a device seen first less than N days ago is not counted in dN", () => {
  const s = summarizeUsage(
    [
      event({ device: "device-aaaa", at: "2026-12-13T09:00:00Z" }),
      event({ device: "device-aaaa", at: "2026-12-14T09:00:00Z" })
    ],
    NOW,
    7
  );
  assert.equal(s.returnedAfter.d1, 1);
  assert.equal(s.returnedAfter.d7, 0);
});

test("byList is sorted by starts then listId; only exercise_start counts in by*", () => {
  const s = summarizeUsage(
    [
      start({ list_id: "b", format: "choice", family: "yael", locale: "he" }),
      start({ list_id: "a", format: "choice", family: "yael", locale: "he" }),
      start({ list_id: "c" }),
      start({ list_id: "c", at: "2026-12-14T08:05:00Z" }),
      event({ kind: "exercise_end", format: "written", family: "amirnet", list_id: "z", ended: "finished" }),
      event({ kind: "open" })
    ],
    NOW,
    7
  );
  assert.deepEqual(s.byList, [
    { listId: "c", starts: 2 },
    { listId: "a", starts: 1 },
    { listId: "b", starts: 1 }
  ]);
  assert.equal(s.exercises, 4);
  assert.deepEqual(s.byFormat, { choice: 2, written: 2 });
  assert.deepEqual(s.byLocale, { he: 2, fr: 2 });
  assert.deepEqual(s.byFamily, { yael: 2, amirnet: 2 });
});

test("finishedShare is finished ends over starts", () => {
  const s = summarizeUsage(
    [
      start({}),
      start({ at: "2026-12-14T08:05:00Z" }),
      event({ kind: "exercise_end", ended: "finished", format: "written" }),
      event({ kind: "exercise_end", ended: "left", format: "written" })
    ],
    NOW,
    7
  );
  assert.equal(s.finishedShare, 0.5);
});

test("events outside the window are ignored, except to make a device returning", () => {
  const s = summarizeUsage(
    [
      event({ device: "device-old1", at: "2026-11-01T09:00:00Z" }),
      event({ device: "device-old1", at: "2026-12-13T09:00:00Z" }),
      event({ device: "device-new1", at: "2026-12-13T09:00:00Z" }),
      start({ device: "device-old1", list_id: "outside", at: "2026-11-01T09:00:00Z" })
    ],
    NOW,
    7
  );
  assert.equal(s.devices, 2);
  assert.equal(s.newDevices, 1);
  assert.equal(s.returningDevices, 1);
  assert.equal(s.exercises, 0);
  assert.deepEqual(s.byList, []);
});

test("the window starts on its first day; earlier and future events are ignored", () => {
  const s = summarizeUsage(
    [
      start({ list_id: "in", at: "2026-12-08T00:00:00Z" }),
      start({ list_id: "before", at: "2026-12-07T23:59:59Z" }),
      start({ list_id: "future", at: "2026-12-15T00:00:00Z" })
    ],
    NOW,
    7
  );
  assert.equal(s.exercises, 1);
  assert.deepEqual(s.byList, [{ listId: "in", starts: 1 }]);
  assert.equal(s.devices, 1);
});

test("duplicate rows count once; different kinds at the same instant both count", () => {
  const at = "2026-12-14T09:00:00Z";
  const s = summarizeUsage(
    [
      start({ at }),
      start({ at }),
      event({ kind: "exercise_end", format: "written", family: "amirnet", list_id: "l1", ended: "finished", at }),
      event({ kind: "exercise_end", format: "written", family: "amirnet", list_id: "l1", ended: "finished", at })
    ],
    NOW,
    7
  );
  assert.equal(s.exercises, 1);
  assert.equal(s.finishedShare, 1);
  assert.deepEqual(s.byList, [{ listId: "l1", starts: 1 }]);
});

test("rows differing only by format or list are not duplicates", () => {
  const at = "2026-12-14T09:00:00Z";
  const s = summarizeUsage([start({ at }), start({ at, format: "choice" }), start({ at, list_id: "l2" })], NOW, 7);
  assert.equal(s.exercises, 3);
});

test("finishedShare never exceeds 1", () => {
  // Ends whose start fell before the window (or was never sent).
  const s = summarizeUsage(
    [
      start({ at: "2026-12-14T09:00:00Z" }),
      event({ kind: "exercise_end", format: "written", family: "amirnet", list_id: "l1", ended: "finished", at: "2026-12-14T09:10:00Z" }),
      event({ kind: "exercise_end", format: "choice", family: "amirnet", list_id: "l1", ended: "finished", at: "2026-12-14T09:20:00Z" })
    ],
    NOW,
    7
  );
  assert.equal(s.finishedShare, 1);
});
