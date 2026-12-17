import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  createNiqqud,
  hebrewWordsOf,
  NIQQUD_STORAGE_KEY,
  readNiqqudShown,
  stripNiqqud,
  writeNiqqudShown
} from "./niqqud.ts";

const READ = "הוא קורא ספר";
const BARBER = "אצל ספר";
const niqqud = createNiqqud(
  {
    words: {
      הוא: "הוּא",
      קורא: "קוֹרֵא",
      ספר: "סֵפֶר",
      אצל: "אֵצֶל",
      'ע"י': 'ע"י'
    },
    texts: { [BARBER]: { "1": "סַפָּר" } }
  },
  [READ, BARBER, "הוא ____ ספר", "note : $\\text{ספר} = 1$ ספר", 'ע"י', "livre"]
);

test("a bundled text gets its vowels, and keeps its letters", () => {
  assert.equal(niqqud.pointed(READ), "הוּא קוֹרֵא סֵפֶר");
  assert.equal(stripNiqqud(niqqud.pointed(READ)), READ);
});

test("the sentence decides between two readings of one word", () => {
  assert.equal(niqqud.pointed(BARBER), "אֵצֶל סַפָּר");
});

test("a formula is left alone, the words around it are pointed", () => {
  assert.equal(
    niqqud.pointed("note : $\\text{ספר} = 1$ ספר"),
    "note : $\\text{ספר} = 1$ סֵפֶר"
  );
});

test("a gap-fill sentence is known whatever the length of its blank", () => {
  assert.equal(niqqud.pointed("הוא ______ ספר"), "הוּא ______ סֵפֶר");
});

test("a text that is not in the bundle is shown as typed", () => {
  assert.equal(niqqud.pointed("ספר קורא"), "ספר קורא");
  assert.equal(niqqud.hasNiqqud("ספר קורא"), false);
});

test("hasNiqqud: only when something would change", () => {
  assert.equal(niqqud.hasNiqqud(READ), true);
  assert.equal(niqqud.hasNiqqud("livre"), false);
  assert.equal(niqqud.hasNiqqud('ע"י'), false);
});

test("hebrewWordsOf: abbreviations are one word, maqaf separates, markup is skipped", () => {
  assert.deepEqual(hebrewWordsOf('ע"י בית־ספר `קוד` $\\text{אב}$ ש-'), ['ע"י', "בית", "ספר", "ש"]);
});

const scope = globalThis as { window?: unknown };
afterEach(() => {
  delete scope.window;
});

test("the choice: shown by default, « off » stored, back to no key", () => {
  const store = new Map<string, string>();
  scope.window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    }
  };
  assert.equal(readNiqqudShown(), true);
  writeNiqqudShown(false);
  assert.equal(store.get(NIQQUD_STORAGE_KEY), "off");
  assert.equal(readNiqqudShown(), false);
  writeNiqqudShown(true);
  assert.equal(store.size, 0);
});

test("the choice never throws when storage does", () => {
  assert.equal(readNiqqudShown(), true);
  assert.doesNotThrow(() => writeNiqqudShown(false));
});
