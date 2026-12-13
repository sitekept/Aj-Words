import test from "node:test";
import assert from "node:assert/strict";

const entries = new Map<string, string>();
let failing = false;

(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (key: string) => {
      if (failing) {
        throw new Error("storage unavailable");
      }
      return entries.has(key) ? (entries.get(key) as string) : null;
    },
    setItem: (key: string, value: string) => {
      if (failing) {
        throw new Error("quota exceeded");
      }
      entries.set(key, value);
    },
    removeItem: (key: string) => {
      if (failing) {
        throw new Error("storage unavailable");
      }
      entries.delete(key);
    }
  }
};

const {
  EXAM_CHOICE_STORAGE_KEY,
  PERSONAL_LIBRARY,
  libraryChoiceOf,
  readExamChoice,
  writeExamChoice
} = await import("./exam-choice.ts");

const reset = () => {
  entries.clear();
  failing = false;
};

test("uses the ajwords.v1.exam key", () => {
  assert.equal(EXAM_CHOICE_STORAGE_KEY, "ajwords.v1.exam");
});

test("no choice on a first visit", () => {
  reset();
  assert.equal(readExamChoice(), null);
});

test("round-trips each exam", () => {
  reset();
  writeExamChoice("amirnet");
  assert.equal(readExamChoice(), "amirnet");
  writeExamChoice("yael");
  assert.equal(readExamChoice(), "yael");
  assert.equal(entries.get(EXAM_CHOICE_STORAGE_KEY), "yael");
});

test("round-trips « Listes personnalisées »", () => {
  reset();
  writeExamChoice(PERSONAL_LIBRARY);
  assert.equal(entries.get(EXAM_CHOICE_STORAGE_KEY), "perso");
  assert.equal(readExamChoice(), "perso");
});

test("a list belongs to its exam, or to « Listes personnalisées »", () => {
  assert.equal(libraryChoiceOf({ exam: "yael" }), "yael");
  assert.equal(libraryChoiceOf({ exam: null }), "perso");
  assert.equal(libraryChoiceOf({}), "perso");
  assert.equal(libraryChoiceOf({ exam: "psychometric" }), "perso");
});

test("writing null forgets the choice", () => {
  reset();
  writeExamChoice("yael");
  writeExamChoice(null);
  assert.equal(readExamChoice(), null);
  assert.equal(entries.has(EXAM_CHOICE_STORAGE_KEY), false);
});

test("an unknown stored value reads as no choice", () => {
  reset();
  for (const bad of ["psychometric", "", "AMIRNET", '"amirnet"', "null", "PERSO"]) {
    entries.set(EXAM_CHOICE_STORAGE_KEY, bad);
    assert.equal(readExamChoice(), null, bad);
  }
});

test("an invalid exam is ignored and keeps the stored choice", () => {
  reset();
  writeExamChoice("amirnet");
  for (const bad of ["psychometric", "", undefined, 42]) {
    writeExamChoice(bad as never);
    assert.equal(entries.get(EXAM_CHOICE_STORAGE_KEY), "amirnet", String(bad));
    assert.equal(readExamChoice(), "amirnet");
  }
});

test("an invalid exam writes nothing when none is stored", () => {
  reset();
  writeExamChoice("psychometric" as never);
  assert.equal(entries.has(EXAM_CHOICE_STORAGE_KEY), false);
});

test("never throws when storage fails", () => {
  reset();
  failing = true;
  assert.doesNotThrow(() => writeExamChoice("amirnet"));
  assert.doesNotThrow(() => writeExamChoice(null));
  assert.equal(readExamChoice(), null);
});
