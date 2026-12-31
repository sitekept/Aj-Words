import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createBuiltinCatalogue, type BuiltinVocabularyEntry } from "./builtin-catalogue.ts";
import {
  absorbEntries,
  absorbProgress,
  ACCOUNT_OWNER_KEY,
  addHistoryEntry,
  applyAttemptsToItems,
  applyFlashcardAssessmentToItems,
  collectProgress,
  createList,
  createListsTab,
  createTestHistoryEntry,
  LISTS_STORAGE_KEY,
  loadLists,
  removeList,
  replaceItemInList,
  resetItemsProgress,
  resetListProgress,
  touchList,
  type ListsSnapshot
} from "./vocabulary-storage.ts";
import { BACKUP_PREFIX } from "./local-backup.ts";
import type { Locale } from "./locale.ts";
import type { VocabularyItem, WordList } from "@/types/vocabulary";

// Several tabs on one storage: nobody's progress is erased, a deletion and a
// reset stay done, nothing is written twice, and a device that changed hands
// is left alone. The tabs below do what lib/useVocabularyStore.ts does with
// `createListsTab`: change in memory, save, take in what came back.

class MemoryStorage {
  values = new Map<string, string>();
  /** Number of `setItem` on the lists: a loop between tabs shows here. */
  writes = 0;
  /** Characters allowed in all, like a browser's quota. */
  limit = Number.POSITIVE_INFINITY;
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
    let size = key.length + value.length;
    for (const [name, text] of this.values) {
      size += name === key ? 0 : name.length + text.length;
    }
    if (size > this.limit) {
      throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
    }
    this.values.set(key, value);
    if (key === LISTS_STORAGE_KEY) {
      this.writes += 1;
    }
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

let storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = {
  get localStorage() {
    return storage;
  }
};
beforeEach(() => {
  storage = new MemoryStorage();
});

const terms = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    word: `mot ${index + 1}`,
    translation: `sens ${index + 1}`,
    he: { translation: `משמעות ${index + 1}` }
  }));
const ENTRIES: BuiltinVocabularyEntry[] = [
  { id: "fx-a", title: "A", language: "Fr", exam: null, section: "vocabulary", he: { title: "א", language: "עברית" }, terms: terms(6) },
  { id: "fx-b", title: "B", language: "Fr", exam: null, section: "vocabulary", he: { title: "ב", language: "עברית" }, terms: terms(6).map((term, index) => (index === 1 ? { ...term, retired: true } : term)) },
  { id: "fx-hidden", title: "C", exam: null, section: "vocabulary", terms: terms(4) }
];
const catalogue = createBuiltinCatalogue(ENTRIES);

const answer = (itemId: string, isCorrect = true) => ({
  itemId,
  questionType: "choice" as const,
  prompt: "p",
  correctAnswer: "a",
  userAnswer: isCorrect ? "a" : "b",
  isCorrect
});

const tabs = new Set<ReturnType<typeof openTab>>();
beforeEach(() => tabs.clear());

const openTab = (locale: Locale = "fr", bundle = catalogue) => {
  const hold = createListsTab(bundle);
  const tab = {
    state: hold.load(locale) as ListsSnapshot,
    reloaded: false,
    error: null as string | null,
    hold,
    save() {
      const before = storage.values.get(LISTS_STORAGE_KEY);
      const result = hold.save(tab.state, locale);
      if (result.status === "owner-changed") {
        tab.reloaded = true;
        return;
      }
      tab.error = result.status === "failed" ? result.message : null;
      if (result.status === "saved" && result.incoming) {
        const next = absorbEntries(tab.state, result.incoming, locale, bundle);
        if (next !== tab.state) {
          tab.state = next;
          tab.save();
        }
      }
      return storage.values.get(LISTS_STORAGE_KEY) !== before;
    },
    /** The `storage` event: another tab wrote. */
    notify() {
      const incoming = hold.readIncoming();
      if (incoming.status === "owner-changed") {
        tab.reloaded = true;
      } else if (incoming.entries) {
        tab.state = absorbEntries(tab.state, incoming.entries, locale, bundle);
        tab.save();
      }
    },
    change(update: (state: ListsSnapshot) => ListsSnapshot) {
      tab.state = update(tab.state);
      tab.save();
    },
    onList(listId: string, update: (list: WordList) => WordList) {
      tab.change((state) => ({
        ...state,
        lists: state.lists.map((list) => (list.id === listId ? update(list) : list))
      }));
    },
    answer(listId: string, number: number, isCorrect = true) {
      tab.onList(listId, (list) => ({
        ...touchList(list),
        items: applyAttemptsToItems(list.items, [answer(cardId(listId, number), isCorrect)])
      }));
    },
    list: (listId: string) => tab.state.lists.find((list) => list.id === listId),
    card: (listId: string, number: number): VocabularyItem => {
      const found = tab.list(listId)?.items.find((item) => item.id === cardId(listId, number));
      assert.ok(found, `${listId} ${number}`);
      return found;
    }
  };
  tabs.add(tab);
  return tab;
};
type Tab = ReturnType<typeof openTab>;

const cardId = (listId: string, number: number) =>
  `${listId}-term-${String(number).padStart(3, "0")}`;

/**
 * Delivers the `storage` events until nobody writes any more. More rounds than
 * a handful would be two tabs answering each other.
 */
const settle = (...open: Tab[]) => {
  for (let round = 0; round < 10; round += 1) {
    const before = storage.writes;
    open.forEach((tab) => tab.notify());
    if (storage.writes === before) {
      return round;
    }
  }
  return assert.fail("the tabs never stop writing");
};

const progress = (state: ListsSnapshot) =>
  JSON.parse(
    JSON.stringify(
      state.lists.map(({ id, items, testHistory }) => ({
        id,
        testHistory,
        items: items.map(({ id: item, attempts, box, dueAt, updatedAt }) => [item, attempts, box, dueAt, updatedAt])
      }))
    )
  );

test("two tabs open: five cards in one, then one in the other, and all six are kept", () => {
  const a = openTab();
  const b = openTab();
  [1, 2, 3, 4, 5].forEach((number) => a.answer("fx-a", number));
  // B never heard of it (a frozen tab gets no event) and saves over it.
  b.answer("fx-b", 1);
  b.answer("fx-a", 6);

  const reopened = openTab();
  [1, 2, 3, 4, 5, 6].forEach((number) => assert.equal(reopened.card("fx-a", number).attempts, 1));
  assert.equal(reopened.card("fx-b", 1).attempts, 1);
  // B took A's cards in as it saved; A gets B's with the event.
  assert.equal(b.card("fx-a", 3).attempts, 1);
  settle(a, b);
  assert.deepEqual(progress(a.state), progress(reopened.state));
  assert.deepEqual(progress(b.state), progress(reopened.state));
});

test("an event with nothing new to say writes nothing", () => {
  const a = openTab();
  const b = openTab();
  a.answer("fx-a", 1);
  const { writes } = storage;
  b.notify();
  b.notify();
  a.notify();
  assert.equal(storage.writes, writes);
  const { state } = b;
  b.notify();
  assert.equal(b.state, state, "not even a new state in memory");
  assert.equal(b.list("fx-hidden"), state.lists.find((list) => list.id === "fx-hidden"));
});

test("a French tab and a Hebrew tab lose nothing and do not answer each other", () => {
  const french = openTab("fr");
  const hebrew = openTab("he");
  french.answer("fx-a", 1);
  french.answer("fx-hidden", 2);
  hebrew.answer("fx-a", 2);
  assert.ok(settle(french, hebrew) <= 2);

  for (const [tab, title] of [[french, "A"], [hebrew, "א"]] as const) {
    assert.equal(tab.list("fx-a")?.title, title, "each keeps its language");
    assert.equal(tab.card("fx-a", 1).attempts, 1);
    assert.equal(tab.card("fx-a", 2).attempts, 1);
    assert.equal(tab.card("fx-hidden", 2).attempts, 1);
  }
  assert.equal(hebrew.card("fx-a", 1).translation, "משמעות 1");
  const { writes } = storage;
  settle(french, hebrew);
  assert.equal(storage.writes, writes);
});

test("300 random sessions of three tabs in two languages: they all end up with the same", () => {
  let seed = 1;
  const random = (max: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
  for (let session = 0; session < 300; session += 1) {
    storage = new MemoryStorage();
    const open = [openTab("fr"), openTab("he"), openTab("fr")];
    for (let step = 0; step < 12; step += 1) {
      const tab = open[random(3)];
      const listId = ["fx-a", "fx-b", "fx-hidden"][random(3)];
      const number = 1 + random(4);
      const kind = random(10);
      if (kind < 6) {
        tab.answer(listId, number, random(3) > 0);
      } else if (kind === 6) {
        tab.onList(listId, resetListProgress);
      } else if (kind === 7) {
        const snapshot = tab.card(listId, number);
        tab.answer(listId, number);
        tab.onList(listId, (list) => ({ ...touchList(list), items: replaceItemInList(list.items, snapshot) }));
      } else if (kind === 8) {
        tab.onList(listId, (list) =>
          addHistoryEntry(list, createTestHistoryEntry({ attempts: [answer("x")], mode: "test" }))
        );
      } else {
        tab.change((state) => ({ ...state, lists: [createList({ title: `L${step}` }), ...state.lists] }));
      }
      if (random(3) === 0) {
        open[random(3)].notify();
      }
    }
    settle(...open);
    const sorted = (state: ListsSnapshot) =>
      progress(state).sort((x: { id: string }, y: { id: string }) => (x.id < y.id ? -1 : 1));
    const expected = sorted(openTab().state);
    open.forEach((tab, index) => assert.deepEqual(sorted(tab.state), expected, `session ${session}, tab ${index}`));
  }
});

test("tabs of two versions of the app: what the older one does not know stays, without a loop", () => {
  const newer = createBuiltinCatalogue([
    { ...ENTRIES[0], terms: terms(8) },
    ...ENTRIES.slice(1),
    { id: "fx-new", title: "N", exam: null, section: "vocabulary", terms: terms(4) }
  ]);
  const recent = openTab("fr", newer);
  const old = openTab("fr");
  recent.answer("fx-new", 1);
  recent.answer("fx-a", 8);
  old.notify();
  old.answer("fx-a", 1);
  settle(recent, old);
  old.answer("fx-b", 1);
  assert.equal(old.list("fx-new"), undefined, "never a list of blank cards");

  const reopened = openTab("fr", newer);
  assert.equal(reopened.card("fx-new", 1).attempts, 1);
  assert.equal(reopened.card("fx-a", 8).attempts, 1);
  assert.equal(reopened.card("fx-a", 1).attempts, 1);
});

test("a tab of the version before this one overwrites: the other puts its cards back, once", () => {
  const a = openTab();
  a.answer("fx-a", 1);
  storage.setItem(LISTS_STORAGE_KEY, JSON.stringify([]));
  const { writes } = storage;
  a.notify();
  assert.equal(storage.writes, writes + 1);
  assert.equal(openTab().card("fx-a", 1).attempts, 1);
});

test("undoing a card: the old state under a new date, and it stays undone", () => {
  const a = openTab();
  const b = openTab();
  const fresh = a.card("fx-a", 1);
  a.onList("fx-a", (list) => ({
    ...touchList(list),
    items: applyFlashcardAssessmentToItems(list.items, fresh.id, "mastered")
  }));
  b.notify();
  assert.equal(b.card("fx-a", 1).attempts, 1);
  const answered = a.card("fx-a", 1);
  a.onList("fx-a", (list) => ({ ...touchList(list), items: replaceItemInList(list.items, fresh) }));
  assert.ok(a.card("fx-a", 1).updatedAt > answered.updatedAt);

  // B still holds the answer, and saves something else.
  b.answer("fx-a", 2);
  settle(a, b);
  const reopened = openTab();
  for (const tab of [a, b, reopened]) {
    const undone = tab.card("fx-a", 1);
    assert.equal(tab.card("fx-a", 2).attempts, 1);
    // As new as before: nothing for the scheduler to take for a past review.
    for (const key of ["status", "attempts", "box", "dueAt", "stability", "difficulty", "lastTestedAt"] as const) {
      assert.equal(undone[key], fresh[key], key);
    }
  }
});

test("a reset is not undone by a tab that still holds the progress", () => {
  const a = openTab();
  const b = openTab();
  a.answer("fx-a", 1);
  a.onList("fx-a", (list) =>
    addHistoryEntry(list, createTestHistoryEntry({ attempts: [answer("x")], mode: "test" }))
  );
  b.notify();
  assert.equal(b.list("fx-a")?.testHistory.length, 1);
  a.onList("fx-a", resetListProgress);
  b.answer("fx-a", 2);
  settle(a, b);
  const reopened = openTab();
  for (const tab of [a, b, reopened]) {
    assert.equal(tab.card("fx-a", 1).attempts, 0);
    assert.equal(tab.card("fx-a", 1).stability, undefined);
    assert.equal(tab.card("fx-a", 2).attempts, 1);
    assert.deepEqual(tab.list("fx-a")?.testHistory, []);
  }
});

test("dates only move forward, even with the clock set back", () => {
  const [list] = loadLists("fr", catalogue);
  const id = list.items[0].id;
  const future = "2030-01-01T00:00:00.000Z";
  const now = "2026-12-31T10:00:00.000Z";
  const ahead = applyAttemptsToItems(list.items, [answer(id)], future);
  assert.equal(ahead[0].updatedAt, future);

  const [again] = applyAttemptsToItems(ahead, [answer(id), answer(id)], now);
  assert.equal(again.updatedAt, "2030-01-01T00:00:00.001Z");
  assert.equal(again.lastTestedAt, now, "the date of the review itself is the clock's");
  assert.equal(again.attempts, 3);
  assert.equal(
    applyFlashcardAssessmentToItems(ahead, id, "learning", now)[0].updatedAt,
    "2030-01-01T00:00:00.001Z"
  );
  assert.equal(replaceItemInList(ahead, list.items[0])[0].updatedAt, "2030-01-01T00:00:00.001Z");
  assert.equal(resetItemsProgress(ahead)[0].updatedAt, "2030-01-01T00:00:00.001Z");
  assert.equal(touchList({ ...list, updatedAt: future }).updatedAt, "2030-01-01T00:00:00.001Z");

  // A run finished after a reset « in the future » is still kept.
  const run = createTestHistoryEntry({ attempts: [answer(id)], mode: "test" });
  const reset = resetListProgress({ ...list, testHistory: [{ ...run, createdAt: future }] });
  const next = addHistoryEntry(reset, run);
  assert.equal(next.testHistory[0].id, run.id);
  assert.equal(next.testHistory[0].createdAt, "2030-01-01T00:00:00.002Z");
});

test("local lists: one deleted here does not come back from another tab, one added there appears", () => {
  const a = openTab();
  const mine = createList({ title: "Ma liste", items: [{ word: "un", translation: "one" }] });
  a.change((state) => ({ ...state, lists: [mine, ...state.lists] }));
  const b = openTab();
  assert.equal(b.list(mine.id)?.title, "Ma liste");

  a.change((state) => removeList(state, mine.id));
  const added = createList({ title: "Une autre" });
  b.change((state) => ({ ...state, lists: [added, ...state.lists] }));
  settle(a, b);
  const reopened = openTab();
  for (const tab of [a, b, reopened]) {
    assert.equal(tab.list(mine.id), undefined);
    assert.equal(tab.list(added.id)?.title, "Une autre");
    assert.equal(tab.state.lists.length, 4, "the mark is no list");
  }
  // The build before this one drops the mark too (no text at all).
  assert.equal(loadLists("fr", catalogue).length, 4);
  assert.equal(removeList(a.state, "unknown"), a.state);
});

test("the order of local lists is the learner's, as before", () => {
  const a = openTab();
  const [one, two, three] = ["1", "2", "3"].map((title) => createList({ title }));
  a.change((state) => ({ ...state, lists: [two, three, one, ...state.lists] }));
  assert.deepEqual(
    openTab().state.lists.slice(3).map((list) => list.title),
    ["2", "3", "1"]
  );
});

test("the device changed hands: nothing more is written, the tab reloads", () => {
  storage.setItem(ACCOUNT_OWNER_KEY, "someone");
  const a = openTab();
  a.answer("fx-a", 1);
  storage.setItem(ACCOUNT_OWNER_KEY, "someone-else");
  storage.setItem(LISTS_STORAGE_KEY, "[]");

  const { writes } = storage;
  a.answer("fx-a", 2);
  assert.equal(a.reloaded, true);
  assert.equal(storage.writes, writes);
  assert.equal(storage.getItem(LISTS_STORAGE_KEY), "[]");
  // For good, even if the first one comes back: this tab's lists are stale.
  storage.setItem(ACCOUNT_OWNER_KEY, "someone");
  a.answer("fx-a", 3);
  assert.equal(storage.getItem(LISTS_STORAGE_KEY), "[]");

  // Seen from the event as well, and signing in from nobody is a change too.
  storage.removeItem(ACCOUNT_OWNER_KEY);
  const b = openTab();
  storage.setItem(ACCOUNT_OWNER_KEY, "someone");
  b.notify();
  assert.equal(b.reloaded, true);
});

test("no owner, ever: no effect and no key", () => {
  const a = openTab();
  a.answer("fx-a", 1);
  a.notify();
  assert.equal(a.reloaded, false);
  assert.deepEqual(
    [...storage.values.keys()].filter((key) => !key.startsWith(BACKUP_PREFIX)),
    [LISTS_STORAGE_KEY]
  );
});

test("the account code of this very tab may keep the lists it holds", () => {
  const a = openTab();
  storage.setItem(ACCOUNT_OWNER_KEY, "someone");
  a.hold.acceptOwner();
  a.answer("fx-a", 1);
  assert.equal(a.reloaded, false);
  assert.equal(openTab().card("fx-a", 1).attempts, 1);
});

test("storage full: the oldest backup goes, the answer is saved", () => {
  const a = openTab();
  a.answer("fx-a", 1);
  for (const day of [1, 2, 3]) {
    storage.setItem(`${BACKUP_PREFIX}2026-12-0${day}T00:00:00.000Z`, "x".repeat(2000));
  }
  [...storage.values.keys()]
    .filter((key) => key.startsWith(BACKUP_PREFIX) && !key.includes("2026-12-0"))
    .forEach((key) => storage.removeItem(key));
  let size = 0;
  storage.values.forEach((value, key) => (size += key.length + value.length));
  storage.limit = size + 10;

  a.answer("fx-a", 2);
  assert.equal(a.error, null);
  assert.equal(openTab().card("fx-a", 2).attempts, 1);
  assert.equal(storage.getItem(`${BACKUP_PREFIX}2026-12-01T00:00:00.000Z`), null);
  assert.ok(storage.getItem(`${BACKUP_PREFIX}2026-12-03T00:00:00.000Z`));
});

test("storage full with no backup left: the error, and the next save tries again", () => {
  const a = openTab();
  a.answer("fx-a", 1);
  [...storage.values.keys()].filter((key) => key.startsWith(BACKUP_PREFIX)).forEach((key) => storage.removeItem(key));
  storage.limit = 100;
  a.answer("fx-a", 2);
  assert.match(a.error ?? "", /./);
  storage.limit = Number.POSITIVE_INFINITY;
  a.save();
  assert.equal(a.error, null);
  assert.equal(openTab().card("fx-a", 2).attempts, 1);
});

test("the whole progress goes out, retired cards and hidden lists included", () => {
  const a = openTab("he");
  a.answer("fx-b", 2);
  a.answer("fx-hidden", 1, false);
  const sent = collectProgress(a.state.lists, "he", catalogue);
  assert.deepEqual(
    sent.map(({ listId, cards }) => [listId, cards.map((card) => card.id)]),
    [["fx-b", [cardId("fx-b", 2)]], ["fx-hidden", [cardId("fx-hidden", 1)]]]
  );
  assert.equal("status" in sent[0].cards[0], false);
  assert.equal(Object.values(sent[0].cards[0]).includes(undefined), false);
  // A list that did not change keeps the same object.
  a.answer("fx-b", 1);
  const next = collectProgress(a.state.lists, "he", catalogue);
  assert.notEqual(next[0], sent[0]);
  assert.equal(next[1], sent[1]);
});

test("another device's progress comes in card by card, and creates nothing", () => {
  const phone = openTab();
  phone.answer("fx-a", 1);
  phone.answer("fx-b", 2);
  const sent = JSON.parse(JSON.stringify(collectProgress(phone.state.lists, "fr", catalogue)));

  storage = new MemoryStorage();
  const laptop = openTab("he");
  laptop.answer("fx-a", 1);
  laptop.answer("fx-a", 1);
  laptop.answer("fx-a", 3);
  const newest = laptop.card("fx-a", 1);
  laptop.change((state) => absorbProgress(state, sent, "he", catalogue));
  assert.deepEqual(laptop.card("fx-a", 1), newest, "the more recent state stays");
  assert.equal(laptop.card("fx-a", 3).attempts, 1);
  assert.equal(laptop.card("fx-b", 2).attempts, 1);
  assert.equal(laptop.card("fx-b", 2).status, "learning", "derived, never received");
  assert.equal(laptop.state.lists.length, 3);
  assert.equal(openTab().card("fx-b", 2).attempts, 1, "and it is saved");

  // The same again, or things this build does not know: the same object back.
  const { state } = laptop;
  const card = sent[0].cards[0];
  for (const odd of [
    sent,
    [],
    [{ listId: "unknown", cards: [card] }],
    [{ listId: "fx-a", cards: [{ ...card, id: "unknown", updatedAt: "2031-01-01T00:00:00.000Z" }] }],
    [{ listId: "fx-a", cards: [{ ...card, updatedAt: "banane" }] }]
  ]) {
    assert.equal(absorbProgress(state, odd, "he", catalogue), state);
  }
});
