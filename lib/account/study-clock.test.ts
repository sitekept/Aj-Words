import assert from "node:assert/strict";
import { test } from "node:test";
import { createStudyClock } from "./study-clock.ts";

const IDLE = 120_000;

test("counts the time between two signs of life", () => {
  const clock = createStudyClock();
  clock.start(0, IDLE);
  clock.touch(30_000);
  clock.stop(45_000);
  assert.equal(clock.take(), 45);
});

test("a phone left on the table counts for the idle time only", () => {
  const clock = createStudyClock();
  clock.start(0, IDLE);
  clock.touch(10_000);
  clock.touch(3_600_000);
  clock.stop(3_605_000);
  assert.equal(clock.take(), 10 + 120 + 5);
});

test("nothing counts while stopped", () => {
  const clock = createStudyClock();
  clock.touch(5_000);
  clock.start(10_000, IDLE);
  clock.stop(20_000);
  clock.touch(60_000);
  clock.stop(90_000);
  clock.start(100_000, IDLE);
  clock.stop(101_000);
  assert.equal(clock.take(), 11);
});

test("what is taken is not counted again, and fractions of a second are kept", () => {
  const clock = createStudyClock();
  clock.start(0, IDLE);
  clock.touch(1_600);
  assert.equal(clock.take(), 1);
  assert.equal(clock.take(), 0);
  clock.stop(2_000);
  assert.equal(clock.take(), 1);
});

test("a clock set back never takes time away", () => {
  const clock = createStudyClock();
  clock.start(50_000, IDLE);
  clock.touch(10_000);
  clock.stop(12_000);
  assert.equal(clock.take(), 2);
});

test("starting again while running keeps what was counted, with the new idle time", () => {
  const clock = createStudyClock();
  clock.start(0, IDLE);
  clock.start(5_000, 1_000);
  clock.stop(60_000);
  assert.equal(clock.take(), 6);
});
