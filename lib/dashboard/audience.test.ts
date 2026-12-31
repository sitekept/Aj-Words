import assert from "node:assert/strict";
import { test } from "node:test";
import {
  audienceRequest,
  batchUrl,
  parsePropertyId,
  readAudience,
  readRealtime
} from "./audience.ts";
import { demoAudience, demoStudents } from "./demo.ts";
import { buildOverview } from "./overview.ts";
import { analyticsProblem, problemOf } from "./problems.ts";
import { axisTop, showChange, showCount, showDay, showDuration, showShare } from "./show.ts";

const TODAY = "2026-12-31";
const report = (...rows: Array<[string[], string[]]>) => ({
  rows: rows.map(([dimensions, metrics]) => ({
    dimensionValues: dimensions.map((value) => ({ value })),
    metricValues: metrics.map((value) => ({ value }))
  }))
});

test("a property is a number, never the measurement id", () => {
  assert.equal(parsePropertyId(" 512345678 "), "512345678");
  assert.equal(parsePropertyId("properties/512345678"), "512345678");
  for (const value of ["G-9HHHCRSY2Q", "", "12/../34567", "512345678:x"]) {
    assert.equal(parsePropertyId(value), null, value);
  }
  assert.equal(
    batchUrl("512345678"),
    "https://analyticsdata.googleapis.com/v1beta/properties/512345678:batchRunReports"
  );
});

test("one batch holds at most the five reports the API accepts", () => {
  assert.equal(audienceRequest().requests.length, 5);
});

test("the reports are read, missing days are zeros", () => {
  const audience = readAudience(
    {
      reports: [
        // The API orders the two periods as it likes.
        report([["previous"], ["5", "2", "9", "60.4"]], [["current"], ["10", "3", "20", "90.6"]]),
        report([["20261231"], ["4"]], [["20261204"], ["1"]]),
        report([["IL"], ["9"]]),
        report([["mobile"], ["8"]]),
        report([["list_open"], ["30"]])
      ]
    },
    TODAY
  );
  assert.deepEqual(audience.current, { visitors: 10, newVisitors: 3, visits: 20, seconds: 91 });
  assert.equal(audience.previous.visitors, 5);
  assert.equal(audience.byDay.length, 28);
  assert.deepEqual(audience.byDay[0], { day: "2026-12-04", value: 1 });
  assert.deepEqual(audience.byDay.at(-1), { day: TODAY, value: 4 });
  assert.equal(audience.byDay[5].value, 0);
  assert.deepEqual(audience.countries, [{ id: "IL", value: 9 }]);
});

test("an empty property, or an unexpected answer, reads as nothing", () => {
  for (const answer of [{ reports: [{}, {}, {}, {}, {}] }, {}, null, { reports: "x" }]) {
    const audience = readAudience(answer, TODAY);
    assert.equal(audience.current.visitors, 0);
    assert.deepEqual(audience.events, []);
  }
  assert.equal(readRealtime({}), 0);
  assert.equal(readRealtime(report([[], ["3"]])), 3);
});

test("each failure gets its own sentence", () => {
  assert.equal(problemOf({ code: "permission-denied" }), "refused");
  assert.equal(problemOf({ code: "resource-exhausted" }), "quota");
  assert.equal(problemOf({ code: "auth/popup-closed-by-user" }), "cancelled");
  assert.equal(problemOf({ code: "auth/user-mismatch" }), "other-account");
  assert.equal(problemOf(new TypeError("Failed to fetch")), "offline");
  assert.equal(problemOf(new Error("x")), "error");
  assert.equal(problemOf(null), "error");
  assert.deepEqual([401, 403, 429, 404, 500].map(analyticsProblem), [
    "expired",
    "refused",
    "quota",
    "property",
    "error"
  ]);
});

test("figures are written the French way", () => {
  assert.equal(showCount(0, "élève", "élèves"), "0\u00a0élève");
  assert.equal(showCount(2, "élève", "élèves"), "2\u00a0élèves");
  assert.equal(showShare(0.505), "51\u00a0%");
  assert.equal(showDuration(0), "0\u00a0min");
  assert.equal(showDuration(20), "moins d'une minute");
  assert.equal(showDuration(3_900), "1\u00a0h\u00a005");
  assert.equal(showChange(12, 10), "+20\u00a0%");
  assert.equal(showChange(5, 10), "\u221250\u00a0%");
  assert.equal(showChange(5, 0), null);
  assert.equal(showDay("2026-12-31"), "31 déc.");
});

test("an axis has a whole number in its middle", () => {
  assert.deepEqual([0, 1, 2, 3, 7, 11, 35, 41, 230].map(axisTop), [2, 2, 2, 4, 10, 20, 40, 100, 400]);
});

test("the simulated figures are the same each time and hold together", () => {
  const data = demoStudents(TODAY);
  assert.deepEqual(data, demoStudents(TODAY));
  const overview = buildOverview(data.profiles, data.days, TODAY);
  assert.ok(overview.activeWeek > 0 && overview.activeWeek < overview.students);
  assert.ok(overview.topLists.length > 1);
  for (const days of data.days.values()) {
    for (const day of days) {
      assert.equal(day.correct + day.wrong, day.answers);
      assert.ok(day.date <= TODAY);
    }
  }
  assert.equal(demoAudience(TODAY).byDay.length, 28);
});
