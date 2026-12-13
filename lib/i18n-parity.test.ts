import test from "node:test";
import assert from "node:assert/strict";
import { LOCALES } from "./locale.ts";
import { MESSAGES } from "./i18n/index.ts";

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

test("the Hebrew texts are written in Hebrew", () => {
  for (const [path, text] of strings(MESSAGES.he)) {
    assert.match(text, /\p{Script=Hebrew}/u, path);
  }
});
