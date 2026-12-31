import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyValueStorage } from "../local-backup.ts";
import {
  claimOwner,
  createSyncState,
  DIRTY_KEY,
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
const personal = (storage: FakeStorage) =>
  Object.fromEntries([...storage.data].filter(([key]) => isPersonalKey(key)).sort());

test("another account: set aside, then given back whole", () => {
  const storage = deviceOf("anna");
  const before = personal(storage);
  assert.deepEqual(switchOwner(storage, "ben"), { ok: true, reload: true });
  assert.equal(readOwner(storage), "ben");
  assert.deepEqual(personal(storage), {});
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
