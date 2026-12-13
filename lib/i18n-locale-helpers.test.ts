import test, { after } from "node:test";
import assert from "node:assert/strict";
import { INTL_LOCALES, UI_LOCALE, uiLocale } from "./formatting.ts";
import {
  COURSE_LOCALE,
  courseLocale,
  groupListsByCourse,
  listCourses,
  resolveCourse
} from "./courses.ts";
import { LOCALES } from "./locale.ts";
import { MESSAGES } from "./i18n/index.ts";
import { createBuiltinCatalogue } from "./builtin-catalogue.ts";
import { loadLists, normalizeList, saveLists } from "./vocabulary-storage.ts";

// The language's `Intl` locale (dates, numbers, collation), and the texts the
// storage module writes or reports in the language it is given.

test("every language has its Intl locale; the French constants keep their value", () => {
  assert.deepEqual(Object.keys(INTL_LOCALES).sort(), [...LOCALES].sort());
  assert.equal(uiLocale("fr"), "fr-FR");
  assert.equal(uiLocale("he"), "he-IL");
  assert.equal(uiLocale(), "fr-FR");
  assert.equal(UI_LOCALE, "fr-FR");
  assert.equal(courseLocale("he"), "he-IL");
  assert.equal(courseLocale(), "fr-FR");
  assert.equal(COURSE_LOCALE, "fr-FR");
  for (const locale of LOCALES) {
    // A locale Intl knows (it would fall back silently otherwise).
    assert.equal(new Intl.DateTimeFormat(uiLocale(locale)).resolvedOptions().locale, uiLocale(locale));
  }
});

test("courses group and sort in the given language, French by default", () => {
  const lists = [
    { course: "maths" },
    { course: "Maths" },
    { course: "Économie 10" },
    { course: "économie 2" },
    { course: "חשבונאות" },
    { course: "סטטיסטיקה" },
    {}
  ];
  const french = groupListsByCourse(lists).map((group) => group.course);
  assert.deepEqual(french, ["économie 2", "Économie 10", "Maths", "חשבונאות", "סטטיסטיקה", null]);
  // Same groups and spellings in Hebrew, sorted by the Hebrew collation.
  const hebrewCollation = new Intl.Collator("he-IL", { sensitivity: "base", numeric: true });
  assert.deepEqual(groupListsByCourse(lists, "he").map((group) => group.course), [
    ...(french.slice(0, 5) as string[]).sort(hebrewCollation.compare),
    null
  ]);
  assert.deepEqual(listCourses(lists, "fr"), french.slice(0, 5));
  assert.equal(resolveCourse("PHYSIQUE ", ["Physique"], "he"), "Physique");
  assert.equal(resolveCourse("PHYSIQUE ", ["Physique"]), "Physique");
});

// The storage module derives its texts from the locale it already receives.
class MemoryStorage {
  values = new Map<string, string>();
  failWith: string | null = null;
  get length() {
    return this.values.size;
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWith) {
      const error = new Error("refused");
      error.name = this.failWith;
      throw error;
    }
    this.values.set(key, String(value));
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

const storage = new MemoryStorage();
const globals = globalThis as unknown as { window?: { localStorage: MemoryStorage } };
const previousWindow = globals.window;
globals.window = { localStorage: storage };
after(() => {
  globals.window = previousWindow;
});

const EMPTY = createBuiltinCatalogue([]);

test("a fresh install's demo list is written in the language of the moment", () => {
  for (const locale of LOCALES) {
    storage.values.clear();
    const [demo] = loadLists(locale, EMPTY);
    assert.equal(demo.title, MESSAGES[locale].storage.demo.title);
    assert.equal(demo.language, MESSAGES[locale].storage.demo.language);
  }
  storage.values.clear();
  assert.equal(loadLists(undefined, EMPTY)[0].title, "Démo — anglais › français");
});

test("a list stored without a title is named in the language of the load", () => {
  for (const locale of LOCALES) {
    storage.values.clear();
    storage.setItem("worddeck.v1.lists", JSON.stringify([{ id: "local-1", items: [] }]));
    const [list] = loadLists(locale, EMPTY);
    assert.equal(list.title, MESSAGES[locale].storage.untitledList);
  }
});

test("a refused save reports in the language of the save", () => {
  const lists = [normalizeList({ id: "local-1", title: "t" })];
  for (const [failure, key] of [
    ["QuotaExceededError", "full"],
    ["SecurityError", "other"]
  ] as const) {
    storage.failWith = failure;
    for (const locale of LOCALES) {
      assert.deepEqual(saveLists(lists, locale, EMPTY), {
        ok: false,
        message: MESSAGES[locale].storage.saveFailed[key]
      });
    }
    assert.deepEqual(saveLists(lists, undefined, EMPTY), {
      ok: false,
      message: MESSAGES.fr.storage.saveFailed[key]
    });
  }
  storage.failWith = null;
});
