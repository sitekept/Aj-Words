import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_RETRIES_PER_ITEM,
  RETRY_GAP,
  insertRetry,
  retriesMissedCards,
  retryInsertIndex,
  shouldQueueRetry
} from "./quiz-retry.ts";

const q = (itemId: string, retry = false) => (retry ? { itemId, retry } : { itemId });

test("practice modes retry missed cards; test and exam do not", () => {
  for (const mode of ["written", "choice", "mixed", "full-review"] as const) {
    assert.equal(retriesMissedCards(mode), true, mode);
  }
  assert.equal(retriesMissedCards("test"), false);
  assert.equal(retriesMissedCards("exam"), false);
  assert.equal(retriesMissedCards("mock-exam"), false);
});

test("a miss queues a retry; a correct answer never does", () => {
  const questions = [q("a"), q("b")];
  assert.equal(shouldQueueRetry(questions, "a", false, "written"), true);
  assert.equal(shouldQueueRetry(questions, "a", true, "written"), false);
});

test("graded modes never queue a retry, even on a miss", () => {
  const questions = [q("a"), q("b")];
  assert.equal(shouldQueueRetry(questions, "a", false, "test"), false);
  assert.equal(shouldQueueRetry(questions, "a", false, "exam"), false);
});

test("a card comes back at most MAX_RETRIES_PER_ITEM times", () => {
  const retries = Array.from({ length: MAX_RETRIES_PER_ITEM }, () => q("a", true));
  assert.equal(shouldQueueRetry([q("a"), ...retries.slice(1)], "a", false, "choice"), true);
  assert.equal(shouldQueueRetry([q("a"), ...retries], "a", false, "choice"), false);
  // Another card's retries do not count against this one.
  assert.equal(shouldQueueRetry([q("b"), ...retries], "b", false, "choice"), true);
});

test("the retry lands RETRY_GAP questions later, or at the end", () => {
  assert.equal(retryInsertIndex(0, 10), 1 + RETRY_GAP);
  assert.equal(retryInsertIndex(0, 10, 3), 4);
  assert.equal(retryInsertIndex(7, 10, 3), 10);
  assert.equal(retryInsertIndex(9, 10, 3), 10);
  // Defensive clamps.
  assert.equal(retryInsertIndex(-5, 10, 3), 4);
  assert.equal(retryInsertIndex(0, 10, -2), 1);
});

test("insertRetry leaves the input untouched and keeps everything else in order", () => {
  const questions = ["q0", "q1", "q2", "q3", "q4", "q5"];
  const result = insertRetry(questions, 1, "R", 3);
  assert.deepEqual(result, ["q0", "q1", "q2", "q3", "q4", "R", "q5"]);
  assert.deepEqual(questions, ["q0", "q1", "q2", "q3", "q4", "q5"]);
});

test("a miss on the last question appends the retry, so the session goes on", () => {
  const questions = ["q0", "q1", "q2"];
  const result = insertRetry(questions, 2, "R");
  assert.deepEqual(result, ["q0", "q1", "q2", "R"]);
  assert.notEqual(2, result.length - 1);
});
