import test from "node:test";
import assert from "node:assert/strict";
import {
  URGENT_THRESHOLD_MS,
  examDurationMs,
  formatCountdown,
  isExpired,
  isUrgent,
  msUntilNextSecond,
  remainingMs,
  resolveDeadline,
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

test("only a run resuming its saved questions keeps the saved deadline", () => {
  const base = { questionCount: 8, secondsPerQuestion: 60, now: 1_000_000 };
  assert.equal(
    resolveDeadline({ ...base, savedDeadline: 1_200_000, resumesSavedQuestions: true }),
    1_200_000
  );
  // Every saved question's card is gone: the rebuilt series is a new run.
  assert.equal(
    resolveDeadline({ ...base, savedDeadline: 1_200_000, resumesSavedQuestions: false }),
    1_000_000 + 8 * 60_000
  );
  // A dropped (invalid) deadline: a fresh full budget, not an untimed run.
  assert.equal(
    resolveDeadline({ ...base, savedDeadline: undefined, resumesSavedQuestions: true }),
    1_000_000 + 8 * 60_000
  );
});

test("the next tick lands just past the next displayed-second change", () => {
  // 8:00.000 left → the display changes to 07:59 once a full second elapses.
  const atWhole = msUntilNextSecond(8_000);
  assert.ok(atWhole > 1_000 && atWhole < 1_020);
  // 7.25 s left ("00:08") → changes to "00:07" in 250 ms.
  const mid = msUntilNextSecond(7_250);
  assert.ok(mid > 250 && mid < 270);
  assert.equal(formatCountdown(7_250 - mid), "00:07");
  assert.equal(formatCountdown(8_000 - atWhole), "00:07");
  assert.equal(msUntilNextSecond(0), 0);
});
