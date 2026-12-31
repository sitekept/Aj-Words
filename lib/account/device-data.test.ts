import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyValueStorage } from "../local-backup.ts";
import {
  changedSinceSignOut,
  claimOwner,
  createSyncState,
  DIRTY_KEY,
  endSession,
  hasLocalProgress,
  holdsCards,
  isPersonalKey,
  OWNER_KEY,
  PARKED_PREFIX,
  readDeviceId,
  readOwner,
  readSession,
  recoverSwitch,
  releaseOwner,
  SWITCH_KEY,
  switchOwner,
  writeSession
} from "./device-data.ts";
import { createOwnerGuard } from "./owner-guard.ts";
import { PLAN_STORAGE_KEY } from "../exam-plan.ts";

/** localStorage with a quota, and a kill switch to cut it at the n-th change. */
class FakeStorage implements KeyValueStorage {
  data = new Map<string, string>();
  quota = Infinity;
  changesLeft = Infinity;
  get length() { return this.data.size; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  private spend() {
    if (this.changesLeft <= 0) throw new Error("killed");
    this.changesLeft -= 1;
  }
  setItem(key: string, value: string) {
    this.spend();
    let size = key.length + value.length;
    for (const [other, content] of this.data) if (other !== key) size += other.length + content.length;
    if (size > this.quota) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
    this.data.set(key, value);
  }
  removeItem(key: string) { this.spend(); this.data.delete(key); }
}

const LISTS = "worddeck.v1.lists";
const progress = (name: string) =>
  JSON.stringify([{ id: name, items: [{ id: `${name}-term-001`, attempts: 2 }], testHistory: [] }]);

const deviceOf = (owner: string | null, name = "anna") => {
  const storage = new FakeStorage();
  storage.data = new Map([
    [LISTS, progress(name)],
    ["worddeck.v1.backup.2026-12-30T10:00:00.000Z", `backup ${name}`],
    ["ajwords.v1.quizSessions", `sessions ${name}`],
    ["mila.plan", `plan ${name}`],
    [DIRTY_KEY, '{"anna":5}'],
    ["ajwords.v1.locale", "fr"],
    ["ajwords.v1.theme", "dark"],
    ["mila.usage.device", "usage"]
  ]);
  if (owner) storage.data.set(OWNER_KEY, owner);
  return storage;
};
/** What an account finds again. The rotating backups are only copies of it. */
const isBackup = (key: string) => key.startsWith("worddeck.v1.backup.");
const personal = (storage: FakeStorage) =>
  Object.fromEntries([...storage.data].filter(([key]) => isPersonalKey(key) && !isBackup(key)).sort());

test("another account: set aside, then given back whole", () => {
  const storage = deviceOf("anna");
  const before = personal(storage);
  assert.deepEqual(switchOwner(storage, "ben"), { ok: true, reload: true });
  assert.equal(readOwner(storage), "ben");
  assert.deepEqual(personal(storage), {});
  // Not left for ben, whose lists would be restored from them; not copied either.
  assert.ok(![...storage.data].some(([key, value]) => isBackup(key) || value.includes("backup anna")));
  assert.equal(storage.getItem("ajwords.v1.theme"), "dark");
  assert.equal(storage.getItem("ajwords.v1.locale"), "fr");

  storage.setItem(LISTS, progress("ben"));
  assert.deepEqual(switchOwner(storage, "anna"), { ok: true, reload: true });
  assert.deepEqual(personal(storage), before);
  assert.equal(storage.getItem(`${PARKED_PREFIX}anna`), null);

  switchOwner(storage, "ben");
  assert.equal(storage.getItem(LISTS), progress("ben"));
});

test("the same account changes nothing", () => {
  const storage = deviceOf("anna");
  const before = new Map(storage.data);
  assert.deepEqual(switchOwner(storage, "anna"), { ok: true, reload: false });
  assert.deepEqual(storage.data, before);
});

test("nobody's progress is set aside under a name that is never reused", () => {
  const storage = deviceOf(null);
  switchOwner(storage, "ben");
  assert.ok(storage.getItem(`${PARKED_PREFIX}local`)?.includes("anna"));
  releaseOwner(storage, "ben");
  storage.setItem(LISTS, progress("carl"));
  switchOwner(storage, "ben");
  assert.ok(storage.getItem(`${PARKED_PREFIX}local`)?.includes("anna"));
  assert.ok(storage.getItem(`${PARKED_PREFIX}local.2`)?.includes("carl"));
});

test("a full storage refuses the change and leaves the device as it was", () => {
  const reference = deviceOf("anna");
  reference.data.set(`${PARKED_PREFIX}ben`, JSON.stringify({ [LISTS]: progress("ben") }));
  let used = 0;
  for (const [key, value] of reference.data) used += key.length + value.length;
  let refused = 0;
  for (let room = 0; room < 900; room += 7) {
    const storage = new FakeStorage();
    storage.data = new Map(reference.data);
    storage.quota = used + room;
    if (!switchOwner(storage, "ben").ok) {
      refused += 1;
      assert.deepEqual(new Map([...storage.data].sort()), new Map([...reference.data].sort()), `room ${room}`);
    } else {
      assert.equal(storage.getItem(LISTS), progress("ben"));
    }
  }
  assert.ok(refused > 10 && refused < 128, String(refused));
});

test("killed at any step: after recovery both accounts are whole", () => {
  for (let cut = 0; cut < 40; cut += 1) {
    const storage = deviceOf("anna");
    storage.data.set(`${PARKED_PREFIX}ben`, JSON.stringify({ [LISTS]: progress("ben") }));
    const anna = personal(storage);
    storage.changesLeft = cut;
    // A killed tab runs no clean-up either: every later change throws too.
    switchOwner(storage, "ben");
    storage.changesLeft = Infinity;
    recoverSwitch(storage);
    assert.equal(storage.getItem(SWITCH_KEY), null);

    const owner = readOwner(storage);
    if (owner === "anna") {
      assert.deepEqual(personal(storage), anna, `cut ${cut}`);
      switchOwner(storage, "ben");
      assert.equal(storage.getItem(LISTS), progress("ben"), `cut ${cut}`);
    } else {
      assert.equal(storage.getItem(LISTS), progress("ben"), `cut ${cut}`);
      switchOwner(storage, "anna");
      assert.deepEqual(personal(storage), anna, `cut ${cut}`);
    }
  }
});

test("no journal: recovery touches nothing", () => {
  const storage = deviceOf("anna");
  const before = new Map(storage.data);
  assert.equal(recoverSwitch(storage), false);
  assert.deepEqual(storage.data, before);
});

test("what deserves the question « add this phone's progress? »", () => {
  const ask = (lists: string | null, results?: string) => {
    const storage = new FakeStorage();
    if (lists !== null) storage.setItem(LISTS, lists);
    if (results) storage.setItem("ajwords.v1.mockResults", results);
    return hasLocalProgress(storage);
  };
  assert.equal(ask(null), false);
  assert.equal(ask("[]"), false);
  assert.equal(ask(JSON.stringify([{ id: "a", items: [{ id: "a1", attempts: 0 }], testHistory: [] }])), false);
  assert.equal(ask(progress("a")), true);
  assert.equal(ask(JSON.stringify([{ id: "a", items: [], testHistory: [{}] }])), true);
  assert.equal(ask(JSON.stringify([{ id: "mine", items: [{ word: "chat", attempts: 0 }] }])), true);
  assert.equal(ask("{broken"), true);
  assert.equal(ask(null, '{"mock:x":{"score":3}}'), true);
  const planned = new FakeStorage();
  planned.setItem(PLAN_STORAGE_KEY, '{"subject":"yael"}');
  assert.equal(hasLocalProgress(planned), true);
});

test("a deleted account leaves the progress, as nobody's", () => {
  const storage = deviceOf("anna");
  writeSession(storage, "anna");
  releaseOwner(storage, "anna");
  assert.equal(readOwner(storage), null);
  assert.equal(readSession(storage), null);
  assert.equal(storage.getItem(DIRTY_KEY), null);
  assert.equal(storage.getItem(LISTS), progress("anna"));
});

test("the queue of lists to send survives a reload; a later change is not cleared", () => {
  const storage = new FakeStorage();
  createSyncState(storage).markDirty({ a: 10, b: 20 });
  const state = createSyncState(storage);
  state.markDirty({ a: 15, b: 5 });
  assert.deepEqual(state.dirty(), { a: 15, b: 20 });
  state.clearDirty("a", 10);
  state.clearDirty("b", 20);
  assert.deepEqual(state.dirty(), { a: 15 });
});

test("a full or blocked storage keeps the queue in memory, junk reads as empty", () => {
  const full = new FakeStorage();
  full.quota = 5;
  const state = createSyncState(full);
  state.markDirty({ a: 10 });
  assert.deepEqual(state.dirty(), { a: 10 });
  const junk = new FakeStorage();
  for (const key of ["dirty", "pull", "days"]) junk.setItem(`mila.account.${key}`, "{x");
  const read = createSyncState(junk);
  assert.deepEqual([read.dirty(), read.pull(), read.days()], [{}, { at: null, held: [] }, {}]);
});

test("the device id is kept, and replaced when it is not one", () => {
  const storage = new FakeStorage();
  assert.equal(readDeviceId(storage, () => "device-0001"), "device-0001");
  assert.equal(readDeviceId(storage, () => "device-0002"), "device-0001");
  storage.setItem("mila.account.device", "../x");
  assert.equal(readDeviceId(storage, () => "device-0003"), "device-0003");
});

test("the guard sees another tab change the owner", () => {
  const storage = deviceOf("anna");
  const guard = createOwnerGuard(storage);
  assert.equal(guard.changed(), false);
  switchOwner(storage, "ben");
  assert.equal(guard.changed(), true);
  claimOwner(storage, "carl");
  guard.accept();
  assert.equal(guard.changed(), false);
});

test("proof that cards read from the account are saved on the device", () => {
  const storage = new FakeStorage();
  const card = (at: string, id = "a1") => [{ listId: "a", cards: [{ id, updatedAt: at }] }];
  const day = (number: number) => `2026-12-0${number}T10:00:00.000Z`;
  assert.equal(holdsCards(storage, card(day(1))), false);
  storage.setItem(LISTS, JSON.stringify([{ id: "a", items: [{ id: "a1", updatedAt: day(2) }] }]));
  assert.equal(holdsCards(storage, card(day(1))), true);
  assert.equal(holdsCards(storage, card(day(2))), true);
  assert.equal(holdsCards(storage, card(day(3))), false);
  assert.equal(holdsCards(storage, card(day(1), "a2")), false);
  assert.equal(holdsCards(storage, []), true);
});

// --- After a sign-out, someone else may use the phone ---------------------------

const DAY_1 = "2026-12-30T10:00:00.000Z";
const LEFT_AT = Date.parse("2026-12-30T12:00:00.000Z");
const DAY_2 = "2026-12-31T10:00:00.000Z";
interface Card { id: string; attempts: number; correctCount: number; wrongCount: number; correctStreak: number; wrongStreak: number; box: number; updatedAt: string; dueAt: string }
const card = (id: string, right: number, wrong: number, at: string): Card => ({
  id, attempts: right + wrong, correctCount: right, wrongCount: wrong, correctStreak: right, wrongStreak: 0,
  box: right, updatedAt: at, dueAt: at
});
const list = (id: string, items: object[], history: object[] = []) => ({ id, items, testHistory: history, updatedAt: DAY_1 });
const listsOf = (storage: FakeStorage) => JSON.parse(storage.getItem(LISTS) ?? "[]") as ReturnType<typeof list>[];
const cardsOf = (storage: FakeStorage, id: string) => (listsOf(storage).find((entry) => entry.id === id)?.items ?? []) as Card[];

/** Anna: 6 right answers on a1, 1 on a2, a plan; signed out. */
const signedOutPhone = () => {
  const storage = new FakeStorage();
  storage.setItem(OWNER_KEY, "anna");
  writeSession(storage, "anna");
  storage.setItem(LISTS, JSON.stringify([list("a", [card("a1", 6, 0, DAY_1), card("a2", 1, 0, DAY_1)], [{ id: "h1", createdAt: DAY_1 }])]));
  storage.setItem("mila.plan", "plan anna");
  storage.setItem(DIRTY_KEY, '{"a":5}');
  endSession(storage, LEFT_AT);
  return storage;
};
/** Then someone answers: a1 once more, wrong then right on b1, one finished series. */
const thenAnswered = (storage: FakeStorage) => {
  storage.setItem(LISTS, JSON.stringify([
    list("a", [card("a1", 7, 0, DAY_2), card("a2", 1, 0, DAY_1)], [{ id: "h2", createdAt: DAY_2 }, { id: "h1", createdAt: DAY_1 }]),
    list("b", [{ ...card("b1", 1, 1, DAY_2), box: 1 }])
  ]));
  storage.setItem(DIRTY_KEY, '{"a":6,"b":6}');
};

test("signing out alone is not a change", () => {
  const storage = signedOutPhone();
  assert.equal(readSession(storage), null);
  assert.equal(changedSinceSignOut(storage), false);
  // The app rewrites the same content in its own way.
  storage.setItem(LISTS, JSON.stringify(listsOf(storage).map((entry) => ({ ...entry, title: "A" }))));
  storage.setItem("ajwords.v1.ui", "x");
  assert.equal(changedSinceSignOut(storage), false);
  thenAnswered(storage);
  assert.equal(changedSinceSignOut(storage), true);
});

test("a plan, a mock exam or a series after the sign-out is a change", () => {
  for (const [key, value] of [
    ["mila.plan", "plan ben"],
    ["ajwords.v1.mockResults", '{"mock:x":{"correct":3}}'],
    [LISTS, JSON.stringify([list("a", [card("a1", 6, 0, DAY_1), card("a2", 1, 0, DAY_1)], [{ id: "h9", createdAt: DAY_2 }])])]
  ]) {
    const storage = signedOutPhone();
    storage.setItem(key, value);
    assert.equal(changedSinceSignOut(storage), true, key);
  }
});

test("someone else adds their answers: they get theirs only, the owner keeps hers only", () => {
  const storage = signedOutPhone();
  const anna = personal(storage);
  thenAnswered(storage);
  assert.deepEqual(switchOwner(storage, "ben", { add: true }), { ok: true, reload: true });
  assert.equal(readOwner(storage), "ben");
  const [a1, ...others] = cardsOf(storage, "a");
  assert.deepEqual(others, []);
  assert.deepEqual([a1.attempts, a1.correctCount, a1.correctStreak, a1.box, a1.updatedAt], [1, 1, 1, 1, DAY_2]);
  const [b1] = cardsOf(storage, "b");
  assert.deepEqual([b1.attempts, b1.correctCount, b1.wrongCount, b1.box], [2, 1, 1, 1]);
  assert.deepEqual(listsOf(storage)[0].testHistory.map((entry) => (entry as { id: string }).id), ["h2"]);
  assert.equal(storage.getItem("mila.plan"), null);
  assert.deepEqual(createSyncState(storage).dirty(), { a: Date.parse(DAY_2), b: Date.parse(DAY_2) });

  switchOwner(storage, "anna");
  assert.deepEqual(personal(storage), anna);
});

test("someone else adds their answers to those they had left on this phone", () => {
  const storage = signedOutPhone();
  storage.setItem(`${PARKED_PREFIX}ben`, JSON.stringify({
    [LISTS]: JSON.stringify([list("b", [card("b2", 3, 0, DAY_1)]), list("c", [card("c1", 1, 0, DAY_1)])]),
    [DIRTY_KEY]: '{"c":7}', "mila.plan": "plan ben"
  }));
  thenAnswered(storage);
  switchOwner(storage, "ben", { add: true });
  assert.deepEqual(cardsOf(storage, "b").map(({ id }) => id).sort(), ["b1", "b2"]);
  assert.equal(cardsOf(storage, "c").length, 1);
  assert.equal(storage.getItem("mila.plan"), "plan ben");
  assert.deepEqual(Object.keys(createSyncState(storage).dirty()).sort(), ["a", "b", "c"]);
});

test("someone else does not add them: set aside, neither account has them", () => {
  const storage = signedOutPhone();
  const anna = personal(storage);
  thenAnswered(storage);
  const all = storage.getItem(LISTS);
  switchOwner(storage, "ben");
  assert.deepEqual(personal(storage), {});
  assert.equal(JSON.parse(storage.getItem(`${PARKED_PREFIX}local`)!)[LISTS], all);
  switchOwner(storage, "anna");
  assert.deepEqual(personal(storage), anna);
});

test("the owner comes back: yes changes nothing, no brings back what she had left", () => {
  const yes = signedOutPhone();
  thenAnswered(yes);
  const before = personal(yes);
  assert.deepEqual(switchOwner(yes, "anna", { add: true }), { ok: true, reload: false });
  assert.deepEqual(personal(yes), before);

  const no = signedOutPhone();
  const anna = personal(no);
  thenAnswered(no);
  const guard = createOwnerGuard(no);
  assert.deepEqual(switchOwner(no, "anna"), { ok: true, reload: true });
  assert.deepEqual(personal(no), anna);
  assert.ok(no.getItem(`${PARKED_PREFIX}local`)?.includes("b1"));
  assert.equal(changedSinceSignOut(no), false);
  // The other tabs still hold the refused answers: they must reload too.
  assert.equal(guard.changed(), true);
});

test("no room for the copy at the sign-out: later answers are never given away silently", () => {
  const storage = signedOutPhone();
  storage.removeItem(`${PARKED_PREFIX}anna`);
  assert.equal(changedSinceSignOut(storage), false);
  thenAnswered(storage);
  assert.equal(changedSinceSignOut(storage), true);
  const before = new Map(storage.data);
  assert.deepEqual(switchOwner(storage, "ben", { add: true }), { ok: false });
  assert.deepEqual(switchOwner(storage, "anna"), { ok: false });
  assert.deepEqual(storage.data, before);
  assert.deepEqual(switchOwner(storage, "anna", { add: true }), { ok: true, reload: false });
});

test("killed at any step of these changes: nobody loses or receives anything", () => {
  for (const [to, add] of [["ben", true], ["ben", false], ["anna", false]] as const) {
    for (let cut = 0; cut < 40; cut += 1) {
      const storage = signedOutPhone();
      const anna = personal(storage);
      thenAnswered(storage);
      const all = personal(storage);
      storage.changesLeft = cut;
      switchOwner(storage, to, { add });
      storage.changesLeft = Infinity;
      recoverSwitch(storage);
      const label = `${to} ${add} cut ${cut}`;
      assert.equal(storage.getItem(SWITCH_KEY), null, label);
      if (readOwner(storage) === "anna" && JSON.stringify(personal(storage)) === JSON.stringify(all)) {
        assert.deepEqual(switchOwner(storage, to, { add }).ok, true, label);
      }
      if (to === "ben") {
        assert.equal(readOwner(storage), "ben", label);
        assert.deepEqual(cardsOf(storage, "a").map((entry) => entry.attempts), add ? [1] : [], label);
        switchOwner(storage, "anna");
      }
      assert.deepEqual(personal(storage), anna, label);
    }
  }
});

test("a full storage refuses these changes too, and leaves the device as it was", () => {
  for (const [to, add] of [["ben", true], ["ben", false], ["anna", false]] as const) {
    const reference = signedOutPhone();
    thenAnswered(reference);
    reference.setItem("worddeck.v1.backup.2026-12-30T10:00:00.000Z", "x".repeat(300));
    let used = 0;
    for (const [key, value] of reference.data) used += key.length + value.length;
    let refused = 0;
    for (let room = 0; room < 6000; room += 40) {
      const storage = new FakeStorage();
      storage.data = new Map(reference.data);
      storage.quota = used + room;
      if (!switchOwner(storage, to, { add }).ok) {
        refused += 1;
        assert.deepEqual(new Map([...storage.data].sort()), new Map([...reference.data].sort()), `${to} ${add} ${room}`);
      }
    }
    assert.ok(refused > 3 && refused < 150, `${to} ${add} ${refused}`);
  }
});

// --- A recovery can never reload the page for ever --------------------------------

const cutInTheMiddle = () => {
  const storage = deviceOf("anna");
  storage.data.set(`${PARKED_PREFIX}ben`, JSON.stringify({ [LISTS]: progress("ben"), "mila.plan": "plan ben" }));
  for (let cut = 1; ; cut += 1) {
    const copy = new FakeStorage();
    copy.data = new Map(storage.data);
    copy.changesLeft = cut;
    switchOwner(copy, "ben");
    copy.changesLeft = Infinity;
    if (readOwner(copy) === "ben") return copy;
  }
};

test("a recovery that cannot write reloads once at most, and keeps the copy", () => {
  const storage = cutInTheMiddle();
  storage.quota = 0;
  const reloads = [1, 2, 3, 4].map(() => recoverSwitch(storage));
  assert.deepEqual(reloads, [true, false, false, false]);
  assert.ok(storage.getItem(`${PARKED_PREFIX}ben`)?.includes("ben"));
  assert.equal(storage.getItem(LISTS), null);

  // Ben answers meanwhile; once there is room, his old and new cards are both there.
  storage.quota = Infinity;
  storage.setItem(LISTS, JSON.stringify([list("new", [card("n1", 1, 0, DAY_2)])]));
  assert.equal(recoverSwitch(storage), true);
  assert.deepEqual(listsOf(storage).map(({ id }) => id).sort(), ["ben", "new"]);
  assert.equal(storage.getItem("mila.plan"), "plan ben");
  assert.equal(recoverSwitch(storage), false);
});

test("a storage that accepts nothing, not even a removal: no reload at all", () => {
  const storage = cutInTheMiddle();
  storage.changesLeft = 0;
  assert.deepEqual([recoverSwitch(storage), recoverSwitch(storage)], [false, false]);
  const deaf = cutInTheMiddle();
  deaf.removeItem = () => undefined;
  assert.deepEqual([recoverSwitch(deaf), recoverSwitch(deaf)], [false, false]);
});
