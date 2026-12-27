import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createBuiltinCatalogue,
  isListVisibleWith,
  shownBuiltinEntries,
  withoutRetiredItems,
  type BuiltinVocabularyEntry
} from "./builtin-catalogue.ts";
import {
  applyAttemptsToItems,
  loadLists,
  resolveBuiltinContent,
  saveLists
} from "./vocabulary-storage.ts";
import { BACKUP_PREFIX } from "./local-backup.ts";
import type { WordList } from "@/types/vocabulary";

// Retiring a bundled card or list (`"retired": true`) takes it off every
// screen and loses nobody's progress: what a learner had on it stays stored
// under its id, through loads, saves, a change of language and a restore from
// the backups, and is back if the flag is ever removed.

const STORAGE_KEY = "worddeck.v1.lists";
const values = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, String(value)),
    removeItem: (key: string) => void values.delete(key)
  }
};
beforeEach(() => values.clear());

const terms = ["un", "deux", "trois", "quatre", "cinq"].map((word, index) => ({
  word,
  translation: `sens ${index + 1}`,
  he: { translation: `משמעות ${index + 1}` }
}));
const LISTS: BuiltinVocabularyEntry[] = [
  { id: "fx-a", title: "A", exam: null, section: "vocabulary", he: { title: "א" }, terms },
  { id: "fx-b", title: "B", exam: null, section: "vocabulary", he: { title: "ב" }, terms }
];
/** The same bundle, one release later: card 2 of A retired, B retired whole. */
const RETIRED: BuiltinVocabularyEntry[] = [
  { ...LISTS[0], terms: terms.map((term, index) => (index === 1 ? { ...term, retired: true } : term)) },
  { ...LISTS[1], retired: true }
];
const before = createBuiltinCatalogue(LISTS);
const after = createBuiltinCatalogue(RETIRED);

const study = (lists: WordList[], itemIds: string[]) =>
  lists.map((list) => ({
    ...list,
    items: applyAttemptsToItems(
      list.items,
      itemIds
        .filter((id) => id.startsWith(list.id))
        .map((itemId) => ({
          itemId,
          questionType: "choice" as const,
          prompt: "p",
          correctAnswer: "a",
          userAnswer: "a",
          isCorrect: true
        }))
    )
  }));
const attemptsOf = (lists: WordList[], id: string) =>
  lists.flatMap((list) => list.items).find((item) => item.id === id)?.attempts;

const STUDIED = ["fx-a-term-002", "fx-a-term-003", "fx-b-term-001"];

test("a retired card keeps the others' ids and is on no screen", () => {
  const list = withoutRetiredItems(after.get("fx-a")!);
  assert.deepEqual(
    list.items.map((item) => item.id),
    ["fx-a-term-001", "fx-a-term-003", "fx-a-term-004", "fx-a-term-005"]
  );
  const untouched = after.get("fx-b")!;
  assert.equal(withoutRetiredItems(untouched), untouched, "same object when nothing is retired");
});

test("a retired list is shown in no language, and is still a bundled list", () => {
  for (const locale of ["fr", "he"] as const) {
    assert.equal(isListVisibleWith(before, { id: "fx-b" }, locale), true);
    assert.equal(isListVisibleWith(after, { id: "fx-b" }, locale), false);
  }
  assert.equal(after.has("fx-b"), true);
  assert.equal(after.listsFor("fr").length, 2);
});

test("shownBuiltinEntries drops what no learner sees, and only that", () => {
  const shown = shownBuiltinEntries(RETIRED);
  assert.deepEqual(shown.map((entry) => entry.id), ["fx-a"]);
  assert.equal(shown[0].terms?.length, 4);
  assert.equal(shownBuiltinEntries(LISTS)[0], LISTS[0]);
});

test("progress on a retired card or list survives load, save, language and return", () => {
  saveLists(study(loadLists("fr", before), STUDIED), "fr", before);

  let lists = loadLists("fr", after);
  for (const id of STUDIED) assert.equal(attemptsOf(lists, id), 1, `${id} after the update`);

  // Studying something else rewrites the whole store.
  lists = study(lists, ["fx-a-term-004"]);
  saveLists(lists, "fr", after);
  lists = resolveBuiltinContent(loadLists("fr", after), "he", after);
  saveLists(study(lists, ["fx-a-term-005"]), "he", after);

  const back = loadLists("fr", before);
  for (const id of [...STUDIED, "fx-a-term-004", "fx-a-term-005"]) {
    assert.equal(attemptsOf(back, id), 1, `${id} once the flag is gone`);
  }
});

test("progress on a retired card survives a restore from the backups", () => {
  saveLists(study(loadLists("fr", before), STUDIED), "fr", before);
  saveLists(study(loadLists("fr", after), ["fx-a-term-004"]), "fr", after);
  assert.ok([...values.keys()].some((key) => key.startsWith(BACKUP_PREFIX)));
  values.set(STORAGE_KEY, "{broken");
  const lists = loadLists("fr", after);
  for (const id of STUDIED) assert.equal(attemptsOf(lists, id), 1, id);
});

test("the stored overlay of a retired card is progress only, like any other", () => {
  saveLists(study(loadLists("fr", after), STUDIED), "fr", after);
  const item = JSON.parse(values.get(STORAGE_KEY)!)
    .find((list: WordList) => list.id === "fx-a")
    .items.find((candidate: { id: string }) => candidate.id === "fx-a-term-002");
  assert.equal(item.attempts, 1);
  assert.equal("retired" in item || "word" in item, false);
});
