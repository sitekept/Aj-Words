import test from "node:test";
import assert from "node:assert/strict";
import {
  ENCOURAGEMENT_PHRASES,
  LOW_SCORE_THRESHOLD,
  MOTIVATION_PHRASES,
  encouragementFor,
  isLowScore,
  motivationFor
} from "./motivation.ts";

test("only positive multiples of ten get a phrase", () => {
  for (const count of [0, 1, 9, 11, 15, 19, 21, -10, 10.5, Number.NaN]) {
    assert.equal(motivationFor(count), null, `count ${count}`);
  }
  for (const count of [10, 20, 30, 100]) {
    assert.equal(typeof motivationFor(count), "string", `count ${count}`);
  }
});

test("there are about fifteen distinct phrases, some with the count", () => {
  assert.ok(MOTIVATION_PHRASES.length >= 12);
  assert.equal(new Set(MOTIVATION_PHRASES).size, MOTIVATION_PHRASES.length);
  assert.ok(MOTIVATION_PHRASES.some((phrase) => phrase.includes("{n}")));
  assert.ok(MOTIVATION_PHRASES.some((phrase) => !phrase.includes("{n}")));
});

test("the {n} placeholder is filled with the count", () => {
  const index = MOTIVATION_PHRASES.findIndex((phrase) => phrase.includes("{n}"));
  const random = () => (index + 0.5) / MOTIVATION_PHRASES.length;
  const phrase = motivationFor(30, null, random);

  assert.ok(phrase);
  assert.ok(phrase.includes("30"));
  assert.ok(!phrase.includes("{n}"));
  for (const count of [10, 20, 40, 70]) {
    for (let i = 0; i < 40; i += 1) {
      assert.ok(!motivationFor(count)?.includes("{n}"));
    }
  }
});

test("deterministic with an injected random", () => {
  assert.equal(motivationFor(10, null, () => 0), motivationFor(10, null, () => 0));
  assert.equal(
    motivationFor(10, null, () => 0),
    MOTIVATION_PHRASES[0].split("{n}").join("10")
  );
  // A random() of exactly 1 (out of contract) still picks a phrase.
  assert.equal(typeof motivationFor(10, null, () => 1), "string");
});

test("never repeats the previous phrase, even with another count", () => {
  let previous: string | null = null;
  for (let i = 1; i <= 500; i += 1) {
    const next = motivationFor(i * 10, previous);
    assert.ok(next);
    assert.notEqual(next, previous);
    if (previous) {
      // Same template with a new number is still a repeat.
      const template = MOTIVATION_PHRASES.find(
        (phrase) => phrase.split("{n}").join(String((i - 1) * 10)) === previous
      );
      if (template) {
        assert.notEqual(next, template.split("{n}").join(String(i * 10)));
      }
    }
    previous = next;
  }
});

test("a forced pick of the previous template moves to another one", () => {
  const previous = motivationFor(10, null, () => 0);
  const next = motivationFor(20, previous, () => 0);
  assert.notEqual(next, MOTIVATION_PHRASES[0].split("{n}").join("20"));
});

test("every phrase stays short enough for one line on a phone", () => {
  for (const phrase of MOTIVATION_PHRASES) {
    const filled = phrase.split("{n}").join("100");
    assert.ok(filled.length <= 44, `${filled} (${filled.length})`);
  }
});

test("the low-score threshold is 50 %, strictly below", () => {
  assert.equal(LOW_SCORE_THRESHOLD, 50);
  assert.equal(isLowScore(49), true);
  assert.equal(isLowScore(49.9), true);
  assert.equal(isLowScore(0), true);
  assert.equal(isLowScore(50), false);
  assert.equal(isLowScore(100), false);
  assert.equal(isLowScore(Number.NaN), false);
});

test("an encouragement below the threshold, none from 50 % up", () => {
  for (const percent of [0, 12, 33, 49]) {
    const phrase = encouragementFor(percent);
    assert.ok(phrase && ENCOURAGEMENT_PHRASES.includes(phrase), `percent ${percent}`);
  }
  for (const percent of [50, 51, 80, 100]) {
    assert.equal(encouragementFor(percent), null, `percent ${percent}`);
  }
});

test("about ten distinct encouragements, all in « tu »", () => {
  assert.ok(ENCOURAGEMENT_PHRASES.length >= 8);
  assert.equal(new Set(ENCOURAGEMENT_PHRASES).size, ENCOURAGEMENT_PHRASES.length);
  for (const phrase of ENCOURAGEMENT_PHRASES) {
    const lower = ` ${phrase.toLowerCase()} `;
    assert.ok(!/[\s'’]vous[\s,.!?:;]/.test(lower), phrase);
    assert.ok(!/\bvotre\b|\bvos\b/.test(lower), phrase);
    assert.ok(!phrase.includes("{n}"), phrase);
  }
});

test("the encouragement is deterministic with an injected random", () => {
  assert.equal(encouragementFor(10, () => 0), ENCOURAGEMENT_PHRASES[0]);
  assert.equal(
    encouragementFor(10, () => 0.999),
    ENCOURAGEMENT_PHRASES[ENCOURAGEMENT_PHRASES.length - 1]
  );
  assert.equal(encouragementFor(30, () => 0.42), encouragementFor(30, () => 0.42));
  // A random() of exactly 1 (out of contract) still picks a phrase.
  assert.equal(typeof encouragementFor(10, () => 1), "string");
});
