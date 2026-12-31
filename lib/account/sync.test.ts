import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyValueStorage } from "../local-backup.ts";
import { mergeCards } from "../progress-merge.ts";
import { decodeCards, encodeCards, newestChange, type ProgressCard } from "./card-codec.ts";
import { recordDayEvent } from "./day-counter.ts";
import { createSyncState } from "./device-data.ts";
import { FakeDb, UID } from "./fake-db.ts";
import type { ProfileDoc } from "./model.ts";
import {
  createAccountSync,
  eraseAccountData,
  resolvePlan,
  type AccountDb,
  type ProfileFields
} from "./sync.ts";

const T0 = Date.UTC(2026, 11, 31, 9);

const memoryStorage = (): KeyValueStorage => {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key)
  };
};

const profile = (overrides: Partial<ProfileDoc> = {}): ProfileDoc => ({
  firstName: "Anna", locale: "fr", createdAt: new Date(T0).toISOString(),
  lastSeenAt: new Date(T0).toISOString(), known: 0, missed: 0, plan: "", ...overrides
});

/** One device: its lists, its queue, its sync. */
class Device {
  lists = new Map<string, Map<string, ProgressCard>>();
  storage = memoryStorage();
  state = createSyncState(this.storage);
  knownLists = ["alpha", "beta"];
  knownCards = 9;
  saves = true;
  stopped = false;
  fields: ProfileFields = { locale: "fr", known: 0, missed: 0 };
  plans: string[] = [];
  onApply: () => void = () => undefined;
  sync;
  constructor(db: AccountDb, id: string) {
    const accepts = (listId: string, cardId?: string) =>
      this.knownLists.includes(listId) &&
      (cardId === undefined || Number(cardId.slice(-3)) <= this.knownCards);
    this.sync = createAccountSync({
      uid: UID, deviceId: id, db, state: this.state, now: () => new Date(T0),
      stopped: () => this.stopped,
      profile: () => this.fields,
      onPlan: (plan) => { this.plans.push(plan); this.fields = { ...this.fields, plan }; },
      progress: {
        read: (listId) => [...(this.lists.get(listId)?.values() ?? [])],
        accepts,
        merge: mergeCards,
        apply: async (overlays) => {
          this.onApply();
          if (!this.saves) return false;
          for (const { listId, cards } of overlays) {
            const merged = mergeCards(this.cards(listId), cards.filter((card) => accepts(listId, card.id)));
            this.lists.set(listId, new Map(merged.map((card) => [card.id, card])));
          }
          return true;
        }
      }
    });
  }
  cards(listId: string) { return [...(this.lists.get(listId)?.values() ?? [])]; }
  text(listId: string) { return encodeCards(listId, this.cards(listId)); }
  answer(listId: string, number: number, minute: number, correct = true) {
    const id = `${listId}-term-${String(number).padStart(3, "0")}`;
    const old = this.lists.get(listId)?.get(id);
    const at = new Date(T0 + minute * 60_000).toISOString();
    const card: ProgressCard = {
      id, attempts: (old?.attempts ?? 0) + 1, correctCount: (old?.correctCount ?? 0) + Number(correct),
      wrongCount: (old?.wrongCount ?? 0) + Number(!correct), correctStreak: correct ? (old?.correctStreak ?? 0) + 1 : 0,
      wrongStreak: correct ? 0 : (old?.wrongStreak ?? 0) + 1, box: correct ? 1 : 0,
      updatedAt: at, dueAt: at, lastTestedAt: at, stability: 3.173, difficulty: 5.2
    };
    this.lists.set(listId, new Map(this.lists.get(listId)).set(id, card));
    this.state.markDirty({ [listId]: newestChange([card]) });
    this.state.saveDays(recordDayEvent(this.state.days(),
      { type: "answer", listId, cardId: id, correct, bundled: true }, new Date(T0)));
  }
  dirty() { return Object.keys(this.state.dirty()); }
}

const setUp = () => {
  const db = new FakeDb();
  db.profiles.set(UID, profile());
  return { db, a: new Device(db, "device-aaaa"), b: new Device(db, "device-bbbb") };
};
const DONE = { status: "done", refused: false };

test("two devices end up with the same cards, whatever each did", async () => {
  const { db, a, b } = setUp();
  a.answer("alpha", 1, 1); a.answer("alpha", 2, 5, false);
  b.answer("alpha", 1, 3, false); b.answer("beta", 4, 2);
  assert.deepEqual(await a.sync.run({ pull: true }), DONE);
  assert.deepEqual(await b.sync.run({ pull: true }), DONE);
  assert.deepEqual(await a.sync.run({ pull: true }), DONE);
  for (const list of ["alpha", "beta"]) {
    assert.equal(a.text(list), b.text(list));
    assert.equal(db.text(list), a.text(list));
  }
  assert.equal(a.lists.get("alpha")!.get("alpha-term-001")!.wrongCount, 1);
  assert.deepEqual([a.dirty(), b.dirty()], [[], []]);
});

test("once settled, further runs write no list: no device fights the other", async () => {
  const { db, a, b } = setUp();
  a.answer("alpha", 1, 1); b.answer("alpha", 1, 1, false); b.answer("alpha", 2, 2);
  for (let round = 0; round < 3; round += 1) {
    await a.sync.run({ pull: true });
    await b.sync.run({ pull: true });
  }
  const writes = db.listWrites;
  for (let round = 0; round < 5; round += 1) {
    a.state.markDirty({ alpha: T0 }); b.state.markDirty({ alpha: T0 });
    await a.sync.run({ pull: true });
    await b.sync.run({ pull: true });
  }
  assert.equal(db.listWrites, writes);
  assert.equal(a.text("alpha"), b.text("alpha"));
});

test("only the lists changed elsewhere are read again", async () => {
  const { db, a, b } = setUp();
  a.answer("alpha", 1, 1);
  await a.sync.run({ pull: true });
  db.clock += 60_000;
  a.answer("beta", 1, 1);
  await a.sync.run();
  await b.sync.run({ pull: true });
  db.clock += 60_000;
  a.answer("beta", 2, 70);
  await a.sync.run();
  db.rowsRead = 0;
  await b.sync.run({ pull: true });
  assert.equal(db.rowsRead, 1);
  assert.equal(b.text("beta"), a.text("beta"));
});

test("cut at every operation, before or after it reached the server: nothing lost nor counted twice", async () => {
  for (const applied of [false, true]) {
    for (let cut = 1; cut <= 9; cut += 1) {
      const { db, a, b } = setUp();
      b.answer("beta", 3, 1);
      await b.sync.run({ pull: true });
      a.answer("alpha", 1, 1); a.answer("alpha", 2, 2, false); a.answer("beta", 1, 3);
      db.failAt(cut, { code: "unknown" }, applied);
      const first = await a.sync.run({ pull: true });
      assert.equal(first.status, db.failed ? "retry" : "done", `cut ${cut}`);
      db.failAt(0);
      assert.deepEqual(await a.sync.run({ pull: true }), DONE);
      assert.deepEqual(a.dirty(), []);
      assert.equal(db.text("alpha"), a.text("alpha"));
      assert.equal(decodeCards("beta", db.text("beta"))!.length, 2);
      const day = db.days.get("2026-12-31_device-aaaa")!;
      assert.deepEqual([day.answers, day.correct, day.wrong], [3, 2, 1]);
      assert.equal(a.text("beta"), db.text("beta"));
    }
  }
});

test("sending the same thing again changes nothing", async () => {
  const { db, a } = setUp();
  a.answer("alpha", 1, 1);
  await a.sync.run({ pull: true });
  const before = [db.text("alpha"), JSON.stringify([...db.days])];
  a.state.markDirty({ alpha: T0 + 60_000 });
  const again = new Device(db, "device-aaaa");
  again.lists = a.lists;
  again.state.markDirty({ alpha: T0 + 60_000 });
  again.state.saveDays(a.state.days());
  await again.sync.run({ pull: true });
  assert.deepEqual([db.text("alpha"), JSON.stringify([...db.days])], before);
});

test("an answer given while its list is being sent stays in the queue", async () => {
  const { db, a } = setUp();
  a.answer("alpha", 1, 1);
  db.beforeCommit = () => { db.beforeCommit = () => undefined; a.answer("alpha", 2, 1); };
  await a.sync.run({ pull: true });
  assert.deepEqual(a.dirty(), ["alpha"]);
  await a.sync.run();
  assert.deepEqual(a.dirty(), []);
  assert.equal(db.text("alpha"), a.text("alpha"));
  assert.equal(db.days.get("2026-12-31_device-aaaa")!.answers, 2);
});

test("another device writes in the middle of the transaction: it is run again on what it wrote", async () => {
  const { db, a, b } = setUp();
  a.answer("alpha", 1, 1); b.answer("alpha", 2, 2);
  const other = b.text("alpha");
  db.beforeCommit = () => { db.beforeCommit = () => undefined; db.put("alpha", other); };
  await a.sync.run();
  assert.equal(decodeCards("alpha", db.text("alpha"))!.length, 2);
});

test("a reset travels: the cleared card beats the older answers", async () => {
  const { a, b } = setUp();
  a.answer("alpha", 1, 1);
  await a.sync.run({ pull: true });
  await b.sync.run({ pull: true });
  const id = "alpha-term-001";
  const at = new Date(T0 + 600_000).toISOString();
  a.lists.get("alpha")!.set(id, { id, attempts: 0, correctCount: 0, wrongCount: 0, correctStreak: 0, wrongStreak: 0, box: 0, updatedAt: at, dueAt: new Date(T0).toISOString() });
  a.state.markDirty({ alpha: T0 + 600_000 });
  await a.sync.run();
  await b.sync.run({ pull: true });
  assert.equal(b.lists.get("alpha")!.get(id)!.attempts, 0);
  assert.equal("stability" in b.lists.get("alpha")!.get(id)!, false);
});

test("what could not be saved on the device is asked for again", async () => {
  const { a, b } = setUp();
  a.answer("alpha", 1, 1);
  await a.sync.run({ pull: true });
  b.saves = false;
  await b.sync.run({ pull: true });
  assert.equal(b.text("alpha"), "");
  b.saves = true;
  await b.sync.run({ pull: true });
  assert.equal(b.text("alpha"), a.text("alpha"));
});

test("an older build keeps the cards and lists it does not know, and gets them once updated", async () => {
  const { db, a, b } = setUp();
  b.knownLists = ["alpha"]; b.knownCards = 2;
  a.answer("alpha", 1, 1); a.answer("alpha", 5, 1); a.answer("beta", 1, 1);
  await a.sync.run({ pull: true });
  await b.sync.run({ pull: true });
  b.answer("alpha", 2, 9);
  await b.sync.run();
  assert.equal(decodeCards("alpha", db.text("alpha"))!.length, 3);
  db.clock += 3_600_000;
  b.knownLists = ["alpha", "beta"]; b.knownCards = 9;
  await b.sync.run({ pull: true });
  assert.equal(b.cards("alpha").length, 3);
  assert.equal(b.text("beta"), a.text("beta"));
  assert.deepEqual(b.state.pull().held, []);
});

test("a document in a newer format is never overwritten", async () => {
  const { db, a } = setUp();
  db.put("alpha", "2|from-the-future");
  a.answer("alpha", 1, 1); a.answer("beta", 1, 1);
  assert.deepEqual(await a.sync.run({ pull: true }), { status: "done", refused: true });
  assert.equal(db.text("alpha"), "2|from-the-future");
  assert.equal(db.text("beta"), a.text("beta"));
  assert.deepEqual(a.dirty(), ["alpha"]);
});

test("one refused document does not hold the others back", async () => {
  const { db, a } = setUp();
  a.answer("alpha", 1, 1); a.answer("beta", 1, 1);
  db.refuse.add("alpha");
  assert.deepEqual(await a.sync.run({ pull: true }), { status: "done", refused: true });
  assert.equal(db.text("beta"), a.text("beta"));
  assert.deepEqual(a.dirty(), ["alpha"]);
});

test("account deleted elsewhere: closed, and nothing is created again", async () => {
  for (const pull of [true, false]) {
    const { db, a, b } = setUp();
    a.answer("alpha", 1, 1);
    await a.sync.run({ pull: true });
    await b.sync.run({ pull: true });
    await eraseAccountData(db, UID);
    b.answer("alpha", 2, 5); b.answer("beta", 1, 5);
    assert.deepEqual(await b.sync.run({ pull }), { status: "closed", reason: "deleted" });
    assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
    assert.equal(b.cards("alpha").length, 2);
  }
});

test("deleting while another device sends leaves nothing behind", async () => {
  const { db, a, b } = setUp();
  a.answer("alpha", 1, 1); b.answer("beta", 1, 1);
  await a.sync.run({ pull: true });
  const clear = db.clear.bind(db);
  let sent = false;
  db.clear = async (uid, name) => {
    await clear(uid, name);
    if (name === "reports" && !sent) { sent = true; await b.sync.run({ pull: true }); }
  };
  await eraseAccountData(db, UID);
  assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
});

test("a deletion cut at any step can be resumed", async () => {
  for (let cut = 1; cut <= 9; cut += 1) {
    const { db, a } = setUp();
    a.answer("alpha", 1, 1);
    await a.sync.run({ pull: true });
    db.failAt(cut, { code: "unknown" });
    await assert.rejects(eraseAccountData(db, UID));
    db.failAt(0);
    await eraseAccountData(db, UID);
    assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
  }
});

test("a sign-in no longer valid closes the session, the queue is kept", async () => {
  const { db, a } = setUp();
  a.answer("alpha", 1, 1);
  db.failAt(1, { code: "auth/user-token-expired" });
  assert.deepEqual(await a.sync.run({ pull: true }), { status: "closed", reason: "session" });
  assert.deepEqual(a.dirty(), ["alpha"]);
});

test("the device changes hands during a run: nothing more is sent nor merged", async () => {
  const { db, a, b } = setUp();
  b.answer("beta", 1, 1);
  await b.sync.run({ pull: true });
  a.answer("alpha", 1, 1);
  db.beforeRead = () => { a.stopped = true; };
  assert.deepEqual(await a.sync.run({ pull: true }), { status: "stopped" });
  assert.equal(db.progress.has("alpha"), false);
  assert.equal(a.cards("beta").length, 0);
});

test("two runs at once become one after the other", async () => {
  const { db, a } = setUp();
  a.answer("alpha", 1, 1);
  await Promise.all([a.sync.run({ pull: true }), a.sync.run(), a.sync.run({ pull: true }), a.sync.run()]);
  assert.equal(db.maxConcurrent, 1);
  assert.equal(db.listWrites, 1);
});

test("the profile is written on opening, then only when something in it changed", async () => {
  const { db, a } = setUp();
  await a.sync.run({ pull: true });
  assert.equal(db.profileWrites, 1);
  await a.sync.run();
  assert.equal(db.profileWrites, 1);
  a.fields = { ...a.fields, known: 4 };
  await a.sync.run();
  assert.equal(db.profileWrites, 2);
  assert.equal(db.profiles.get(UID)!.known, 4);
  assert.equal(db.profiles.get(UID)!.firstName, "Anna");
});

test("the plan follows the side that changed since they last agreed", async () => {
  assert.equal(resolvePlan(null, "", "R"), "remote");
  assert.equal(resolvePlan(null, "L", "R"), "local");
  assert.equal(resolvePlan("R", "R", "R2"), "remote");
  assert.equal(resolvePlan("R", "L", "R"), "local");
  assert.equal(resolvePlan("R", "", "R"), "local");

  const { db, a, b } = setUp();
  a.fields = { ...a.fields, plan: "P1" }; b.fields = { ...b.fields, plan: "" };
  await a.sync.run({ pull: true });
  await b.sync.run({ pull: true });
  assert.deepEqual(b.plans, ["P1"]);
  b.fields = { ...b.fields, plan: "" };
  await b.sync.run();
  assert.equal(db.profiles.get(UID)!.plan, "");
  await a.sync.run({ pull: true });
  assert.deepEqual(a.plans, [""]);
});
