import test from "node:test";
import assert from "node:assert/strict";
import { LOCALES } from "./locale.ts";
import { MESSAGES, pendingScreens, type Messages, type Screen } from "./i18n/index.ts";

// The Hebrew dictionary must have exactly the French shape: the type system
// already refuses a missing or extra key (`satisfies Messages`), this also
// catches what types cannot — an empty text, a function taking a different
// number of values (a plural that forgets its count).

type Shape = Map<string, string>;

const shapeOf = (value: unknown, path: string, shape: Shape = new Map()): Shape => {
  if (typeof value === "function") {
    shape.set(path, `function/${value.length}`);
  } else if (typeof value === "string") {
    shape.set(path, "string");
  } else if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      shapeOf(child, path ? `${path}.${key}` : key, shape);
    }
  } else {
    shape.set(path, `unexpected ${Array.isArray(value) ? "array" : typeof value}`);
  }
  return shape;
};

const strings = (value: unknown, path = ""): Array<[string, string]> => {
  if (typeof value === "string") {
    return [[path, value]];
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      strings(child, path ? `${path}.${key}` : key)
    );
  }
  return [];
};

test("every locale has a dictionary", () => {
  assert.deepEqual(Object.keys(MESSAGES).sort(), [...LOCALES].sort());
});

test("fr and he have the same keys, and functions of the same arity", () => {
  const reference = shapeOf(MESSAGES.fr, "");
  assert.ok(reference.size > 0);
  for (const kind of reference.values()) {
    assert.ok(!kind.startsWith("unexpected"), kind);
  }
  for (const locale of LOCALES) {
    assert.deepEqual(
      [...shapeOf(MESSAGES[locale], "").entries()].sort(),
      [...reference.entries()].sort(),
      locale
    );
  }
});

test("no text is empty", () => {
  for (const locale of LOCALES) {
    for (const [path, text] of strings(MESSAGES[locale])) {
      assert.ok(text.trim().length > 0, `${locale}: ${path}`);
    }
  }
});

// A screen whose Hebrew file only re-exports the French object is « pending »
// (phase 2 moves the texts, phase 3 translates them): it is the only thing
// this test skips.
// The few texts of the Hebrew version that hold no Hebrew letter on purpose:
// the app's name where it stands alone, and the English word of the welcome
// scene (the Hebrew version teaches English). The test below also refuses an
// entry of this list that has become Hebrew or has gone, so it cannot go stale.
const NOT_HEBREW_ON_PURPOSE = new Set(["shell.brand", "welcome.brand", "shell.sceneBubbles.a"]);

test("the Hebrew texts are written in Hebrew", () => {
  const pending = new Set<string>(pendingScreens(MESSAGES.he));
  const exempted = new Set<string>();
  for (const [screen, texts] of Object.entries(MESSAGES.he)) {
    if (pending.has(screen)) {
      continue;
    }
    for (const [path, text] of strings(texts, screen)) {
      if (NOT_HEBREW_ON_PURPOSE.has(path)) {
        assert.doesNotMatch(text, /\p{Script=Hebrew}/u, `${path} is Hebrew now: take it off the list`);
        exempted.add(path);
        continue;
      }
      assert.match(text, /\p{Script=Hebrew}/u, path);
    }
  }
  assert.deepEqual([...exempted].sort(), [...NOT_HEBREW_ON_PURPOSE].sort());
});

test("every Hebrew screen is translated, none is pending", () => {
  assert.deepEqual(pendingScreens(MESSAGES.he), []);
  for (const screen of Object.keys(MESSAGES.fr) as Screen[]) {
    assert.notEqual(MESSAGES.he[screen], MESSAGES.fr[screen], screen);
  }
});

test("pendingScreens lists exactly the screens that are the French object", () => {
  const screens = Object.keys(MESSAGES.fr) as Screen[];
  assert.deepEqual(pendingScreens(MESSAGES.fr), screens);
  assert.deepEqual(
    pendingScreens(MESSAGES.he),
    screens.filter((screen) => MESSAGES.he[screen] === MESSAGES.fr[screen])
  );

  // A dictionary that re-exports every French screen but one: only that one
  // is translated — a copy, even equal in content, is not the French object.
  const oneTranslated: Messages = { ...MESSAGES.fr, timer: { ...MESSAGES.fr.timer } };
  assert.deepEqual(
    pendingScreens(oneTranslated),
    screens.filter((screen) => screen !== "timer")
  );
});
