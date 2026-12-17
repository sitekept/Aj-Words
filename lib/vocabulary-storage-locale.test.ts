import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createBuiltinCatalogue,
  type BuiltinVocabularyEntry
} from "./builtin-catalogue.ts";
import {
  applyAttemptsToItems,
  createLocalCopy,
  createTestHistoryEntry,
  loadLists,
  mergeStoredLists,
  resolveBuiltinContent,
  saveLists
} from "./vocabulary-storage.ts";
import { BACKUP_PREFIX } from "./local-backup.ts";
import type { Locale } from "./locale.ts";
import type { QuizAttempt, VocabularyItem, WordList } from "@/types/vocabulary";

// No progress is ever lost to a change of language: the bundled lists are
// re-read in the new language (content), their progress re-attached by card
// id, saved against the baseline of the language in memory, restored from the
// rotating backups in either language. Proved on a fixture catalogue whose
// Hebrew really differs from its French, through the real load and save paths
// (lib/vocabulary-storage.ts) over an in-memory localStorage.

const STORAGE_KEY = "worddeck.v1.lists";

class MemoryStorage {
  private values = new Map<string, string>();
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
    this.values.set(key, String(value));
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  clear() {
    this.values.clear();
  }
  entries() {
    return [...this.values.entries()];
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: { localStorage: MemoryStorage } }).window = {
  localStorage: storage
};

beforeEach(() => storage.clear());

const FIXTURE: BuiltinVocabularyEntry[] = [
  {
    id: "fx-amirnet",
    title: "Amirnet — Fixture",
    language: "Anglais / Français",
    exam: "amirnet",
    section: "vocabulary",
    he: { title: "אמירנט — בדיקה", language: "אנגלית / עברית" },
    terms: [
      { word: "ability", translation: "capacité", note: "nom", he: { translation: "יכולת", note: "" } },
      { word: "hence", translation: "donc", he: { translation: "לכן" } },
      { word: "yet", translation: "pourtant", he: { translation: "אולם" } },
      { word: "thus", translation: "ainsi", he: { translation: "כך" } }
    ]
  },
  {
    // No Hebrew version: hidden in Hebrew, never forgotten.
    id: "fx-yael",
    title: "YAEL — Fixture",
    language: "Hébreu / Français",
    exam: "yael",
    section: "connectors",
    terms: [
      { word: "אולם", translation: "cependant" },
      { word: "לכן", translation: "donc" },
      { word: "אף על פי כן", translation: "néanmoins" },
      { word: "כלומר", translation: "c'est-à-dire" }
    ]
  },
  {
    id: "fx-course",
    title: "Compta — Fixture",
    language: "Hébreu / Français",
    exam: null,
    section: "vocabulary",
    course: "Comptabilité",
    he: { title: "חשבונאות — בדיקה", course: "חשבונאות", language: "עברית / עברית" },
    terms: [
      { word: "נכס", translation: "Ressource", he: { translation: "משאב" } },
      { word: "התחייבות", translation: "Dette", he: { translation: "חוב" } },
      { word: "הון", translation: "Capitaux propres", he: { translation: "הון עצמי" } },
      { word: "רווח", translation: "Bénéfice", he: { translation: "רווח נקי" } }
    ]
  }
];

const catalogue = createBuiltinCatalogue(FIXTURE);

const load = (locale: Locale) => loadLists(locale, catalogue);
const save = (lists: WordList[], locale: Locale) => {
  const result = saveLists(lists, locale, catalogue);
  assert.deepEqual(result, { ok: true });
};
const stored = (): Array<Record<string, unknown>> =>
  JSON.parse(storage.getItem(STORAGE_KEY) ?? "null");
const byId = (lists: WordList[], id: string) => {
  const list = lists.find((candidate) => candidate.id === id);
  assert.ok(list, `${id} is loaded`);
  return list;
};

const PROGRESS_KEYS = [
  "status",
  "attempts",
  "correctCount",
  "wrongCount",
  "correctStreak",
  "wrongStreak",
  "lastTestedAt",
  "lastWrongAt",
  "box",
  "dueAt",
  "stability",
  "difficulty",
  "updatedAt"
] as const;

/**
 * Every card's progress, by card id, across all lists. A card never answered
 * is reduced to « untouched »: a restore from a backup infers an FSRS state
 * for it (normalizeItem sees counters at 0 as legacy stats) — the same in
 * French before the Hebrew version, and no progress either way.
 */
const progressOf = (lists: WordList[]) =>
  Object.fromEntries(
    lists.flatMap((list) =>
      list.items.map((item) => [
        `${list.id}/${item.id}`,
        item.attempts === 0 && item.box === 0 && !item.lastTestedAt
          ? "untouched"
          : Object.fromEntries(PROGRESS_KEYS.map((key) => [key, item[key]]))
      ])
    )
  );

const attempt = (item: VocabularyItem, isCorrect: boolean): QuizAttempt => ({
  itemId: item.id,
  questionType: "written",
  prompt: item.word,
  correctAnswer: item.translation,
  userAnswer: isCorrect ? item.translation : "?",
  isCorrect
});

/** `lists` with one answer recorded on card `index` of list `listId`. */
const practise = (
  lists: WordList[],
  listId: string,
  index: number,
  isCorrect = true,
  timestamp = "2026-12-10T10:00:00.000Z"
) =>
  lists.map((list) =>
    list.id === listId
      ? {
          ...list,
          updatedAt: timestamp,
          items: applyAttemptsToItems(list.items, [attempt(list.items[index], isCorrect)], timestamp)
        }
      : list
  );

const withHistory = (lists: WordList[], listId: string) =>
  lists.map((list) =>
    list.id === listId
      ? {
          ...list,
          testHistory: [
            createTestHistoryEntry({
              mode: "test",
              attempts: [attempt(list.items[0], true), attempt(list.items[1], false)]
            }),
            ...list.testHistory
          ]
        }
      : list
  );

test("fr → he → fr with a save in each language loses no progress", () => {
  // French: progress on a list with a Hebrew version and on one without
  // (YAEL), plus a test history entry.
  let lists = load("fr");
  lists = practise(lists, "fx-amirnet", 0);
  lists = practise(lists, "fx-amirnet", 0, false, "2026-12-11T10:00:00.000Z");
  lists = practise(lists, "fx-yael", 2);
  lists = withHistory(lists, "fx-amirnet");
  save(lists, "fr");
  const afterFrench = progressOf(lists);
  const history = byId(lists, "fx-amirnet").testHistory;

  // Hebrew, from storage: content in Hebrew, progress intact, YAEL still
  // loaded (hidden is not forgotten).
  let hebrew = load("he");
  assert.equal(byId(hebrew, "fx-amirnet").title, "אמירנט — בדיקה");
  assert.equal(byId(hebrew, "fx-amirnet").items[0].translation, "יכולת");
  assert.equal(byId(hebrew, "fx-amirnet").items[0].note, undefined);
  assert.equal(byId(hebrew, "fx-yael").items[2].translation, "néanmoins");
  assert.deepEqual(progressOf(hebrew), afterFrench);
  assert.deepEqual(byId(hebrew, "fx-amirnet").testHistory, history);

  // A save in Hebrew, with new progress made in Hebrew.
  hebrew = practise(hebrew, "fx-amirnet", 1, true, "2026-12-12T10:00:00.000Z");
  hebrew = practise(hebrew, "fx-course", 3, true, "2026-12-12T11:00:00.000Z");
  save(hebrew, "he");
  const afterHebrew = progressOf(hebrew);
  // Nothing from French was dropped by the Hebrew save.
  for (const [key, value] of Object.entries(afterFrench)) {
    if (!key.startsWith("fx-amirnet/fx-amirnet-term-002") && !key.startsWith("fx-course/")) {
      assert.deepEqual(afterHebrew[key], value, key);
    }
  }

  // Back to French: everything is there, in French.
  const french = load("fr");
  assert.equal(byId(french, "fx-amirnet").title, "Amirnet — Fixture");
  assert.equal(byId(french, "fx-amirnet").items[0].translation, "capacité");
  assert.equal(byId(french, "fx-amirnet").items[0].note, "nom");
  assert.equal(byId(french, "fx-course").course, "Comptabilité");
  assert.deepEqual(progressOf(french), afterHebrew);
  assert.deepEqual(byId(french, "fx-amirnet").testHistory, history);
  assert.equal(byId(french, "fx-yael").items[2].attempts, 1);
  assert.equal(byId(french, "fx-course").items[3].attempts, 1);
  assert.equal(byId(french, "fx-amirnet").items[0].attempts, 2);
  assert.equal(byId(french, "fx-amirnet").items[1].attempts, 1);
});

test("in memory (the store's path): resolveBuiltinContent, then a save in the new language", () => {
  let lists = load("fr");
  lists = practise(lists, "fx-amirnet", 0);
  lists = practise(lists, "fx-yael", 1);
  lists = withHistory(lists, "fx-yael");
  const local: WordList = {
    ...createLocalCopy(byId(lists, "fx-course")),
    id: "local-list",
    title: "Ma liste"
  };
  lists = [...lists, local];
  save(lists, "fr");
  const before = progressOf(lists);

  const hebrew = resolveBuiltinContent(lists, "he", catalogue);
  assert.deepEqual(progressOf(hebrew), before);
  assert.equal(byId(hebrew, "fx-amirnet").items[0].translation, "יכולת");
  assert.deepEqual(byId(hebrew, "fx-yael").testHistory, byId(lists, "fx-yael").testHistory);
  // Local lists are untouched: same object, same place.
  assert.equal(hebrew.at(-1), local);
  assert.deepEqual(
    hebrew.map((list) => list.id),
    lists.map((list) => list.id)
  );
  save(hebrew, "he");

  // The Hebrew save wrote the same overlays as the French one, but for the
  // display fields: not one more list, not one more card.
  const overlays = stored();
  assert.deepEqual(
    overlays.map((list) => list.id),
    ["fx-amirnet", "fx-yael", "local-list"]
  );
  assert.equal((overlays[0].items as unknown[]).length, 1);
  assert.equal((overlays[1].items as unknown[]).length, 1);

  // Back in French, the bundled lists are exactly what they were (as stored:
  // the merge spells absent progress fields as `undefined`, which JSON drops).
  const backToFrench = resolveBuiltinContent(hebrew, "fr", catalogue);
  assert.deepEqual(progressOf(backToFrench), before);
  const asStored = (value: unknown) => JSON.parse(JSON.stringify(value));
  assert.deepEqual(asStored(backToFrench), asStored(lists));
  save(backToFrench, "fr");
  assert.deepEqual(progressOf(load("fr")), before);
  assert.deepEqual(progressOf(load("he")), before);
});

test("an overlay stays compact in both languages; a list without progress is not written", () => {
  save(load("fr"), "fr");
  assert.deepEqual(stored(), []);
  save(load("he"), "he");
  assert.deepEqual(stored(), []);
  // Untouched lists re-read in the other language are still untouched.
  save(resolveBuiltinContent(load("fr"), "he", catalogue), "he");
  assert.deepEqual(stored(), []);
  save(resolveBuiltinContent(load("he"), "fr", catalogue), "fr");
  assert.deepEqual(stored(), []);

  // One card practised: one overlay holding one card, in either language.
  for (const locale of ["fr", "he"] as const) {
    storage.clear();
    save(practise(load(locale), "fx-course", 2), locale);
    const overlays = stored();
    assert.equal(overlays.length, 1, locale);
    assert.equal(overlays[0].id, "fx-course");
    const items = overlays[0].items as Array<Record<string, unknown>>;
    assert.equal(items.length, 1);
    // Progress only: no word, no translation, no Hebrew block.
    assert.equal("word" in items[0], false);
    assert.equal("translation" in items[0], false);
  }
});

test("the baseline must be the language in memory (why saveLists takes it)", () => {
  // Hebrew lists diffed against the French baseline would all look modified
  // (titles differ): every bundled list would be written. The right baseline
  // writes none.
  const hebrew = load("he");
  saveLists(hebrew, "fr", catalogue);
  assert.ok(stored().length > 0);
  storage.clear();
  save(hebrew, "he");
  assert.deepEqual(stored(), []);
});

test("nothing stored ever carries a he block, and the overlay shape does not change", () => {
  let lists = load("he");
  lists = practise(lists, "fx-amirnet", 0);
  lists = withHistory(lists, "fx-amirnet");
  save(lists, "he");
  const hebrewOverlay = stored()[0];
  storage.clear();
  save(resolveBuiltinContent(lists, "fr", catalogue), "fr");
  const frenchOverlay = stored()[0];
  assert.deepEqual(Object.keys(hebrewOverlay).sort(), Object.keys(frenchOverlay).sort());
  assert.deepEqual(hebrewOverlay.items, frenchOverlay.items);
  for (const [key, value] of storage.entries()) {
    assert.equal(/"he"\s*:/.test(value), false, key);
  }
});

test("the rotating backups restore the progress in the other language", () => {
  let hebrew = load("he");
  hebrew = practise(hebrew, "fx-amirnet", 3);
  hebrew = practise(hebrew, "fx-yael", 0);
  hebrew = withHistory(hebrew, "fx-course");
  save(hebrew, "he");
  const expected = progressOf(hebrew);
  const backups = storage.entries().filter(([key]) => key.startsWith(BACKUP_PREFIX));
  assert.equal(backups.length, 1, "a backup was written");
  assert.equal(/"he"\s*:/.test(backups[0][1]), false);

  // The main key is lost: restored from the (Hebrew) backup, in French.
  storage.setItem(STORAGE_KEY, "{ not json");
  const french = load("fr");
  assert.equal(byId(french, "fx-amirnet").items[3].translation, "ainsi");
  assert.equal(byId(french, "fx-amirnet").title, "Amirnet — Fixture");
  assert.deepEqual(progressOf(french), expected);
  assert.equal(byId(french, "fx-course").testHistory.length, 1);

  // And in Hebrew.
  storage.setItem(STORAGE_KEY, JSON.stringify({ not: "an array" }));
  const again = load("he");
  assert.equal(byId(again, "fx-amirnet").items[3].translation, "כך");
  assert.deepEqual(progressOf(again), expected);
});

test("a local copy of a bundled list keeps its content and progress, the original too", () => {
  let hebrew = load("he");
  hebrew = practise(hebrew, "fx-amirnet", 0);
  // Copy-on-write while in Hebrew: the copy is a list of its own, written as
  // it was in Hebrew, and stays so in French.
  const copy = { ...createLocalCopy(byId(hebrew, "fx-amirnet")), id: "copy-1" };
  hebrew = [...hebrew, copy];
  save(hebrew, "he");

  const french = load("fr");
  const loadedCopy = byId(french, "copy-1");
  assert.equal(loadedCopy.items[0].translation, "יכולת");
  assert.equal(loadedCopy.title, "אמירנט — בדיקה (copie locale)");
  assert.equal(loadedCopy.items[0].attempts, 1);
  assert.equal(byId(french, "fx-amirnet").items[0].translation, "capacité");
  assert.equal(byId(french, "fx-amirnet").items[0].attempts, 1);
  // Untouched by a change of language.
  const rehebrew = resolveBuiltinContent(french, "he", catalogue);
  assert.equal(byId(rehebrew, "copy-1"), loadedCopy);
  save(rehebrew, "he");
  assert.equal(byId(load("fr"), "copy-1").items[0].translation, "יכולת");
});

test("retired lists stay retired in both languages; a live overlay is kept", () => {
  const overlayOf = (id: string) => ({
    id,
    title: "",
    items: [{ id: `${id}-term-001`, attempts: 3, box: 2, dueAt: "2026-12-01T00:00:00.000Z" }],
    testHistory: [],
    createdAt: "2026-04-30T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z"
  });
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify([
      // A retired id with real content: the tombstone wins.
      { ...overlayOf("starter-en-fr-v1"), items: [{ id: "x", word: "cat", translation: "chat" }] },
      // An orphaned overlay (textless, not bundled): dropped.
      overlayOf("gone-list"),
      // The overlay of a list that ships: kept, in both languages.
      overlayOf("fx-yael")
    ])
  );
  for (const locale of ["fr", "he"] as const) {
    const lists = load(locale);
    assert.deepEqual(
      lists.map((list) => list.id),
      ["fx-amirnet", "fx-yael", "fx-course"],
      locale
    );
    assert.equal(byId(lists, "fx-yael").items[0].attempts, 3, locale);
    assert.equal(byId(lists, "fx-yael").items[0].word, "אולם");
  }

  // Even a catalogue that bundles a retired id never re-attaches its data.
  const withRetired = createBuiltinCatalogue([
    { ...FIXTURE[0], id: "starter-en-fr-v1", he: { title: "ישן", language: "אנגלית / עברית" } }
  ]);
  const merged = mergeStoredLists(
    [{ ...overlayOf("starter-en-fr-v1"), items: [] } as unknown as WordList],
    "he",
    withRetired
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].title, "ישן");
  assert.equal(merged[0].items.every((item) => item.attempts === 0), true);
});

test("French stays the default of every entry point", () => {
  let lists = load("fr");
  lists = practise(lists, "fx-amirnet", 0);
  saveLists(lists, undefined, catalogue);
  assert.equal(stored().length, 1);
  assert.deepEqual(loadLists(undefined, catalogue), load("fr"));
  // With no catalogue given, the real bundle (63 lists, in French).
  storage.clear();
  const real = loadLists();
  assert.equal(real.length, 63);
  assert.equal(real[0].title, "Amirnet — Mots 1");
  assert.deepEqual(mergeStoredLists([]), real);
});
