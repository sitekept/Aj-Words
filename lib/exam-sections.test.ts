import test from "node:test";
import assert from "node:assert/strict";
import {
  nextSectionStart,
  sectionIndexOf,
  sectionStart,
  totalExamSeconds
} from "./exam-sections.ts";

const sections = [
  { label: "A", count: 4, seconds: 240 },
  { label: "A", count: 4, seconds: 240 },
  { label: "B", count: 3, seconds: 360 }
];

test("finds the part holding a question", () => {
  assert.deepEqual(
    [0, 3, 4, 7, 8, 10, 99].map((index) => sectionIndexOf(sections, index)),
    [0, 0, 1, 1, 2, 2, 2]
  );
});

test("finds where a part starts and where the next one does", () => {
  assert.equal(sectionStart(sections, 2), 8);
  assert.equal(nextSectionStart(sections, 1), 4);
  assert.equal(nextSectionStart(sections, 5), 8);
  assert.equal(nextSectionStart(sections, 9), null);
});

test("adds up the budgets", () => {
  assert.equal(totalExamSeconds(sections), 840);
});
