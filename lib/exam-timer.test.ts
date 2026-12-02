import test from "node:test";
import assert from "node:assert/strict";
import {
  URGENT_THRESHOLD_MS,
  examDurationMs,
  formatCountdown,
  isExpired,
  isUrgent,
  remainingMs,
  timerAnnouncement
} from "./exam-timer.ts";
import { EXAMS } from "./exams.ts";

test("the series budget is questions × the exam's pace", () => {
  assert.equal(examDurationMs(8, EXAMS.amirnet.secondsPerQuestion), 8 * 60_000);
  assert.equal(examDurationMs(22, EXAMS.yael.secondsPerQuestion), 22 * 55_000);
  assert.equal(examDurationMs(0, 60), 0);
  assert.equal(examDurationMs(-3, 60), 0);
});

test("remainingMs counts down to zero and never below", () => {
  const deadline = 1_000_000;
  assert.equal(remainingMs(deadline, deadline - 90_000), 90_000);
  assert.equal(remainingMs(deadline, deadline), 0);
  assert.equal(remainingMs(deadline, deadline + 5_000), 0);
});

test("isExpired flips exactly at the deadline", () => {
  assert.equal(isExpired(1_000, 999), false);
  assert.equal(isExpired(1_000, 1_000), true);
  assert.equal(isExpired(1_000, 2_000), true);
});

test("formatCountdown shows mm:ss rounded up to the second", () => {
  assert.equal(formatCountdown(8 * 60_000), "08:00");
  assert.equal(formatCountdown(61_000), "01:01");
  assert.equal(formatCountdown(59_001), "01:00");
  assert.equal(formatCountdown(1), "00:01");
  assert.equal(formatCountdown(0), "00:00");
  assert.equal(formatCountdown(-500), "00:00");
  assert.equal(formatCountdown(22 * 55_000), "20:10");
});

test("urgency starts in the last minute", () => {
  assert.equal(isUrgent(URGENT_THRESHOLD_MS + 1), false);
  assert.equal(isUrgent(URGENT_THRESHOLD_MS), true);
  assert.equal(isUrgent(0), true);
});

test("the live announcement changes only at one minute and at time-up", () => {
  assert.equal(timerAnnouncement(5 * 60_000), "");
  assert.equal(timerAnnouncement(60_001), "");
  const lastMinute = timerAnnouncement(60_000);
  assert.ok(lastMinute.length > 0);
  // Same text for the whole last minute: no per-second re-announcement.
  assert.equal(timerAnnouncement(30_000), lastMinute);
  assert.equal(timerAnnouncement(1), lastMinute);
  assert.equal(timerAnnouncement(0), "Temps écoulé.");
});
