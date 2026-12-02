import test from "node:test";
import assert from "node:assert/strict";
import {
  EXAMS,
  EXAM_IDS,
  groupListsByExam,
  isExamId,
  normalizeExamId
} from "./exams.ts";

test("every exam id has a label and positive pacing", () => {
  assert.deepEqual([...EXAM_IDS], ["amirnet", "yael"]);
  for (const id of EXAM_IDS) {
    assert.ok(EXAMS[id].label.trim());
    assert.ok(EXAMS[id].secondsPerQuestion > 0);
    assert.ok(Number.isInteger(EXAMS[id].seriesLength));
    assert.ok(EXAMS[id].seriesLength > 0);
  }
});

test("isExamId accepts only known ids", () => {
  assert.equal(isExamId("amirnet"), true);
  assert.equal(isExamId("yael"), true);
  for (const bad of ["", "Amirnet", "psychometric", " yael", null, undefined, 1, {}, []]) {
    assert.equal(isExamId(bad), false);
  }
});

test("normalizeExamId keeps a valid id and drops anything else", () => {
  assert.equal(normalizeExamId("yael"), "yael");
  assert.equal(normalizeExamId("amirnet"), "amirnet");
  assert.equal(normalizeExamId("toefl"), undefined);
  assert.equal(normalizeExamId(undefined), undefined);
  assert.equal(normalizeExamId(42), undefined);
});

test("groupListsByExam orders sections by EXAM_IDS then local lists, skipping empty ones", () => {
  const lists = [
    { id: "a", exam: "yael" as const },
    { id: "b" },
    { id: "c", exam: "amirnet" as const },
    { id: "d", exam: "yael" as const },
    { id: "e", exam: "bogus" }
  ];
  const groups = groupListsByExam(lists);
  assert.deepEqual(
    groups.map((group) => [group.exam, group.lists.map((list) => list.id)]),
    [
      ["amirnet", ["c"]],
      ["yael", ["a", "d"]],
      [null, ["b", "e"]]
    ]
  );
});

test("groupListsByExam omits empty groups and handles no lists", () => {
  assert.deepEqual(groupListsByExam([]), []);
  assert.deepEqual(groupListsByExam([{ id: "x" }]), [{ exam: null, lists: [{ id: "x" }] }]);
  assert.deepEqual(
    groupListsByExam([{ id: "y", exam: "yael" as const }]).map((group) => group.exam),
    ["yael"]
  );
});
