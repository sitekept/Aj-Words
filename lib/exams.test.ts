import test from "node:test";
import assert from "node:assert/strict";
import {
  EXAMS,
  EXAM_IDS,
  examPaceFor,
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

test("examPaceFor gives Amirnet restatement its official pace: 3 questions, 120 s each", () => {
  assert.deepEqual(examPaceFor("amirnet", "restatement"), {
    secondsPerQuestion: 120,
    seriesLength: 3
  });
});

test("examPaceFor keeps the exam default for every other section", () => {
  for (const section of ["vocabulary", "connectors", "completion"] as const) {
    assert.deepEqual(examPaceFor("amirnet", section), {
      secondsPerQuestion: EXAMS.amirnet.secondsPerQuestion,
      seriesLength: EXAMS.amirnet.seriesLength
    });
  }
  assert.equal(examPaceFor("amirnet", "completion").secondsPerQuestion, 60);
  for (const section of ["vocabulary", "connectors", "completion", "restatement"] as const) {
    assert.deepEqual(examPaceFor("yael", section), {
      secondsPerQuestion: EXAMS.yael.secondsPerQuestion,
      seriesLength: EXAMS.yael.seriesLength
    });
  }
});

test("examPaceFor falls back to the exam default without a section", () => {
  for (const id of EXAM_IDS) {
    for (const section of [undefined, null]) {
      assert.deepEqual(examPaceFor(id, section), {
        secondsPerQuestion: EXAMS[id].secondsPerQuestion,
        seriesLength: EXAMS[id].seriesLength
      });
    }
  }
});

test("examPaceFor returns a copy, never the shared registry entry", () => {
  const pace = examPaceFor("yael");
  pace.seriesLength = 1;
  assert.equal(EXAMS.yael.seriesLength, 22);
  assert.equal(examPaceFor("yael").seriesLength, 22);
});
