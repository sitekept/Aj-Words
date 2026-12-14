import test from "node:test";
import assert from "node:assert/strict";
import {
  QUIZ_MODES,
  allowsSelfCorrection,
  isQuizMode,
  normalizeQuizMode,
  type QuizMode
} from "./quiz-modes.ts";

test("recognizes supported quiz modes and rejects the removed daily review", () => {
  assert.deepEqual(QUIZ_MODES, [
    "written",
    "choice",
    "mixed",
    "test",
    "full-review",
    "exam"
  ]);
  assert.equal(isQuizMode("review-due"), false);
  assert.equal(normalizeQuizMode("review-due"), "test");
});

test("normalizes unknown quiz modes to the requested fallback", () => {
  assert.equal(isQuizMode("daily"), false);
  assert.equal(normalizeQuizMode("daily"), "test");
  assert.equal(normalizeQuizMode("daily", "written"), "written");
});

test("the timed exam mode is a persisted, valid mode", () => {
  assert.equal(isQuizMode("exam"), true);
  assert.equal(normalizeQuizMode("exam", "written"), "exam");
});

test("the short-lived « mock-exam » mode is gone (it was never stored)", () => {
  assert.equal(isQuizMode("mock-exam"), false);
  assert.equal(normalizeQuizMode("mock-exam", "written"), "written");
});

test("« J'avais raison » is offered in every mode but the timed exam", () => {
  // Every mode takes a side here, so a mode added later has to be decided.
  const expected: Record<QuizMode, boolean> = {
    written: true,
    choice: true,
    mixed: true,
    test: true,
    "full-review": true,
    exam: false
  };
  assert.deepEqual(Object.keys(expected).sort(), [...QUIZ_MODES].sort());
  for (const mode of QUIZ_MODES) {
    assert.equal(allowsSelfCorrection(mode), expected[mode], mode);
  }
});
