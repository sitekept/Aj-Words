import assert from "node:assert/strict";
import test from "node:test";
import { addMonths, clampDay, monthWeeks, shiftMonth, weekdayOf } from "./month-grid.ts";

test("a month starts under its weekday, Monday or Sunday first", () => {
  // 1 March 2027 is a Monday.
  assert.equal(weekdayOf("2027-03-01"), 1);
  assert.equal(monthWeeks("2027-03", 1)[0][0], "2027-03-01");
  assert.deepEqual(monthWeeks("2027-03", 0)[0].slice(0, 2), [null, "2027-03-01"]);
});

test("every day once, in full rows, clock changes and leap years included", () => {
  for (const [month, count] of [["2027-03", 31], ["2027-10", 31], ["2028-02", 29], ["2027-02", 28]] as const) {
    const weeks = monthWeeks(month, 0);
    assert.ok(weeks.every((week) => week.length === 7));
    const days = weeks.flat().filter(Boolean);
    assert.equal(days.length, count);
    assert.equal(new Set(days).size, count);
  }
});

test("months follow each other over the year, and a short one keeps its last day", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2027-01-31", 1), "2027-02-28");
  assert.equal(shiftMonth("2027-03-14", -1), "2027-02-14");
  assert.equal(clampDay("2026-12-01", "2026-12-31", "2027-12-31"), "2026-12-31");
});
