import { COACH_STORAGE_KEYS } from "../coach/store.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeyValueStorage } from "../local-backup.ts";
import { mergeCards } from "../progress-merge.ts";
import type { ProgressCard } from "./card-codec.ts";
import { encodeCards, newestChange } from "./card-codec.ts";
import type { AccountClient, AccountUser } from "./client.ts";
import { AFTER_SESSION_MS, createAccountController, QUIET_MS } from "./controller.ts";
import { OWNER_KEY, PARKED_PREFIX, SESSION_KEY } from "./device-data.ts";
import { FakeDb, UID } from "./fake-db.ts";
import { createOwnerGuard } from "./owner-guard.ts";
import { eraseAccountData } from "./sync.ts";

const LISTS = "worddeck.v1.lists";
const T0 = Date.UTC(2026, 11, 31, 9);
const ANNA: AccountUser = { uid: UID, firstName: "Anna", photoUrl: null, person: "google-anna" };
const BEN: AccountUser = { uid: "uid-ben", firstName: "Ben", photoUrl: null, person: "google-ben" };
const fail = (code: string) => Object.assign(new Error(code), { code });

class MapStorage implements KeyValueStorage {
  data = new Map<string, string>();
  full = false;
  get length() { return this.data.size; }
  key(index: number) { return [...this.data.keys()][index] ?? null; }
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (this.full && !this.data.has(key)) throw fail("full");
    this.data.set(key, value);
  }
  removeItem(key: string) { this.data.delete(key); }
}

/** Firebase as the controller sees it: who is signed in, on one device. */
class FakeClient implements AccountClient {
  db;
  user: AccountUser | null = null;
  next: AccountUser = ANNA;
  signInError: Error | null = null;
  confirmError: Error | null = null;
  deleteErrors: Error[] = [];
  confirmations = 0;
  deleted: string[] = [];
  private listeners = new Set<(user: AccountUser | null) => void>();
  constructor(db: FakeDb) { this.db = db; }
  emit(user: AccountUser | null) { this.user = user; this.listeners.forEach((listener) => listener(user)); }
  onUser(listener: (user: AccountUser | null) => void) {
    this.listeners.add(listener);
    queueMicrotask(() => listener(this.user));
    return () => { this.listeners.delete(listener); };
  }
  async signIn() {
    if (this.signInError) throw this.signInError;
    this.emit(this.next);
    return this.next;
  }
  async signOut() { this.emit(null); }
  async confirmIdentity() {
    this.confirmations += 1;
    if (!this.user) throw fail("auth/null-user");
    if (this.confirmError) throw this.confirmError;
  }
  async deleteUser() {
    const error = this.deleteErrors.shift();
    if (error) throw error;
    if (!this.user) throw fail("auth/null-user");
    this.deleted.push(this.user.uid);
    this.emit(null);
  }
}

const settle = async () => { for (let index = 0; index < 60; index += 1) await new Promise((resolve) => setImmediate(resolve)); };

/** One opening of the app on a device; `reopen` is what a reload does. */
class Tab {
  reloads = 0;
  timers: { run: () => void; at: number }[] = [];
  now = T0;
  plans: string[] = [];
  loadError: Error | null = null;
  loads = 0;
  controller;
  storage: MapStorage;
  client: FakeClient;
  constructor(storage: MapStorage, client: FakeClient, loadError: Error | null = null) {
    this.storage = storage; this.client = client; this.loadError = loadError;
    this.controller = createAccountController({
      storage, guard: createOwnerGuard(storage),
      loadClient: async () => { this.loads += 1; if (this.loadError) throw this.loadError; return client; },
      progress: {
        read: (listId) => this.cards(listId), accepts: () => true, merge: mergeCards,
        apply: async (overlays) => {
          for (const { listId, cards } of overlays) this.write(listId, mergeCards(this.cards(listId), cards));
          return true;
        }
      },
      listsWithProgress: () => Object.fromEntries(this.lists().map(({ id, items }) => [id, newestChange(items)])),
      profile: () => ({ locale: "fr", known: 0, missed: 0 }),
      onPlan: (plan) => this.plans.push(plan),
      reload: () => { this.reloads += 1; },
      now: () => new Date(this.now),
      schedule: (run, delay) => {
        const timer = { run, at: this.now + delay };
        this.timers.push(timer);
        return () => { this.timers = this.timers.filter((other) => other !== timer); };
      },
      newId: () => "device-0001"
    });
    this.controller.start();
  }
  lists(): { id: string; items: ProgressCard[] }[] { return JSON.parse(this.storage.getItem(LISTS) ?? "[]"); }
  cards(listId: string) { return this.lists().find(({ id }) => id === listId)?.items ?? []; }
  write(listId: string, items: ProgressCard[]) {
    this.storage.setItem(LISTS, JSON.stringify([...this.lists().filter(({ id }) => id !== listId), { id: listId, items, testHistory: [] }]));
  }
  attempts(listId: string) { return this.cards(listId).map(({ attempts }) => attempts); }
  answer(listId: string, number = 1) {
    const at = new Date((this.now += 1000)).toISOString();
    const card: ProgressCard = { id: `${listId}-term-00${number}`, attempts: 1, correctCount: 1, wrongCount: 0, correctStreak: 1, wrongStreak: 0, box: 1, updatedAt: at, dueAt: at };
    this.write(listId, mergeCards(this.cards(listId), [card]));
    this.controller.listsChanged({ [listId]: newestChange([card]) });
    this.controller.record({ type: "answer", listId, cardId: card.id, correct: true, bundled: true });
  }
  async advance(ms: number) {
    this.now += ms;
    const due = this.timers.filter(({ at }) => at <= this.now);
    this.timers = this.timers.filter(({ at }) => at > this.now);
    due.forEach(({ run }) => run());
    await settle();
  }
  get status() { return this.controller.getState().status; }
  get state() { return this.controller.getState(); }
  reopen(loadError: Error | null = null) { this.controller.stop(); return new Tab(this.storage, this.client, loadError); }
}

const setUp = () => {
  const db = new FakeDb();
  const client = new FakeClient(db);
  const storage = new MapStorage();
  return { db, client, storage, tab: new Tab(storage, client) };
};
const signIn = async (tab: Tab) => { await tab.controller.signIn("fr"); await settle(); };

test("never signed in: Firebase is not loaded, no key is written, answers are not counted", async () => {
  const { tab, storage } = setUp();
  tab.answer("alpha");
  tab.controller.record({ type: "session", score: 80 });
  tab.controller.pageChanged("hidden");
  tab.controller.pageChanged("visible");
  await settle();
  assert.equal(tab.loads, 0);
  assert.deepEqual([...storage.data.keys()], [LISTS]);
});

test("first sign-in on an empty phone: no question", async () => {
  const { db, tab, storage } = setUp();
  await signIn(tab);
  assert.deepEqual([tab.status, tab.state.sync, tab.reloads], ["signed-in", "idle", 0]);
  assert.equal(storage.getItem(OWNER_KEY), UID);
  assert.equal(db.profiles.get(UID)!.firstName, "Anna");
});

test("the account's id is known while signed in, offline included, and gone after", async () => {
  const { tab } = setUp();
  assert.equal(tab.state.uid, null);
  await signIn(tab);
  assert.equal(tab.state.uid, UID);
  const offline = tab.reopen(new Error("Failed to fetch"));
  assert.deepEqual([offline.status, offline.state.uid], ["starting", UID]);
  await offline.controller.signOut();
  assert.equal(offline.state.uid, null);
});

test("nothing answered yet, only an exam chosen: it stays, without a question nor a reload", async () => {
  const { tab, storage } = setUp();
  storage.setItem("ajwords.v1.exam", "amirnet");
  await signIn(tab);
  assert.deepEqual([tab.status, tab.reloads], ["signed-in", 0]);
  assert.equal(storage.getItem(OWNER_KEY), UID);
  assert.equal(storage.getItem("ajwords.v1.exam"), "amirnet");
});

test("progress on the phone: asked, then added", async () => {
  const { db, tab } = setUp();
  tab.answer("alpha");
  await signIn(tab);
  assert.equal(tab.status, "asking");
  assert.equal(db.progress.size, 0);
  await tab.controller.answerLocalProgress(true);
  await settle();
  assert.equal(tab.status, "signed-in");
  assert.equal(db.text("alpha"), encodeCards("alpha", tab.cards("alpha")));
});

test("progress on the phone: refused, set aside, the page reloads into the account", async () => {
  const { db, tab, storage } = setUp();
  tab.answer("alpha");
  await signIn(tab);
  await tab.controller.answerLocalProgress(false);
  assert.equal(tab.reloads, 1);
  const next = tab.reopen();
  await settle();
  assert.equal(next.status, "signed-in");
  assert.equal(db.progress.size, 0);
  assert.equal(storage.getItem(LISTS), null);
  assert.ok(storage.getItem(`${PARKED_PREFIX}local`)?.includes("alpha"));
});

test("two accounts on one phone never mix, and each finds its unsent answers again", async () => {
  const { db, client, tab } = setUp();
  await signIn(tab);
  db.failAt(1);
  tab.answer("alpha");
  await tab.controller.signOut();
  db.failAt(0);
  assert.equal(db.progress.size, 0);

  client.next = BEN;
  await signIn(tab);
  assert.equal(tab.reloads, 1);
  const ben = tab.reopen();
  await settle();
  assert.equal(ben.status, "signed-in");
  assert.deepEqual(ben.lists(), []);
  assert.equal(db.progress.size, 0);
  await ben.controller.signOut();

  client.next = ANNA;
  await signIn(ben);
  const anna = ben.reopen();
  await settle();
  assert.equal(anna.status, "signed-in");
  assert.deepEqual([...db.progress.keys()], ["alpha"]);
  assert.equal(db.days.get("2026-12-31_device-0001")!.answers, 1);
});

/** Anna signed out, her last answer unsent; then someone answers « beta ». */
const answeredAfterSignOut = async () => {
  const all = setUp();
  await signIn(all.tab);
  all.db.failAt(1);
  all.tab.answer("alpha");
  await all.tab.controller.signOut();
  all.db.failAt(0);
  all.tab.answer("beta");
  return all;
};

test("someone answers after Anna's sign-out, then signs in: asked, and Anna never gets them", async () => {
  for (const add of [true, false]) {
    const { db, client, tab } = await answeredAfterSignOut();
    client.next = BEN;
    await signIn(tab);
    assert.equal(tab.status, "asking");
    await tab.controller.answerLocalProgress(add);
    assert.equal(tab.reloads, 1);
    const ben = tab.reopen();
    await settle();
    assert.equal(ben.status, "signed-in");
    assert.deepEqual([ben.attempts("alpha"), ben.attempts("beta")], [[], add ? [1] : []]);
    assert.deepEqual([...db.progress.keys()], add ? ["beta"] : []);

    await ben.controller.signOut();
    db.progress.clear();
    client.next = ANNA;
    await signIn(ben);
    const anna = ben.reopen();
    await settle();
    assert.deepEqual([anna.status, anna.attempts("alpha"), anna.attempts("beta")], ["signed-in", [1], []]);
    assert.deepEqual([...db.progress.keys()], ["alpha"]);
  }
});

test("Anna comes back after answers given signed out: one gesture, nothing lost", async () => {
  const { db, tab } = await answeredAfterSignOut();
  await signIn(tab);
  assert.equal(tab.status, "asking");
  assert.deepEqual([...db.progress.keys()], []);
  await tab.controller.answerLocalProgress(true);
  await settle();
  assert.deepEqual([tab.status, tab.reloads], ["signed-in", 0]);
  assert.deepEqual([...db.progress.keys()].sort(), ["alpha", "beta"]);
});

test("Anna says these answers are not hers: her account does not get them, the phone keeps them", async () => {
  const { db, tab, storage } = await answeredAfterSignOut();
  await signIn(tab);
  await tab.controller.answerLocalProgress(false);
  assert.equal(tab.reloads, 1);
  const next = tab.reopen();
  await settle();
  assert.equal(next.status, "signed-in");
  assert.deepEqual([...db.progress.keys()], ["alpha"]);
  assert.deepEqual(next.attempts("beta"), []);
  assert.ok(storage.getItem(`${PARKED_PREFIX}local`)?.includes("beta"));
});

test("Anna comes back and nobody answered meanwhile: no question", async () => {
  const { tab } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  await tab.controller.signOut();
  await signIn(tab);
  assert.deepEqual([tab.status, tab.reloads], ["signed-in", 0]);
});

test("the question left without an answer is asked again, for the same answers", async () => {
  const { client, tab } = await answeredAfterSignOut();
  client.next = BEN;
  await signIn(tab);
  await tab.controller.signOut();
  const again = tab.reopen();
  await signIn(again);
  assert.equal(again.status, "asking");
  await again.controller.answerLocalProgress(true);
  const ben = again.reopen();
  await settle();
  assert.deepEqual([ben.attempts("alpha"), ben.attempts("beta")], [[], [1]]);
});

test("the session died, then someone answers and Anna signs in: asked too", async () => {
  const { client, tab } = setUp();
  await signIn(tab);
  client.emit(null);
  await settle();
  tab.answer("beta");
  await signIn(tab);
  assert.equal(tab.status, "asking");
});

test("only an exam plan on the phone: asked, not erased", async () => {
  const { tab, storage } = setUp();
  storage.setItem("mila.plan", "P1");
  await signIn(tab);
  assert.equal(tab.status, "asking");
  await tab.controller.answerLocalProgress(true);
  assert.equal(storage.getItem("mila.plan"), "P1");
});

test("a change of account that can never be finished does not reload for ever", async () => {
  const { client, tab, storage } = await answeredAfterSignOut();
  client.next = BEN;
  await signIn(tab);
  const refuse = storage.setItem;
  // Killed right after the owner changed, on a phone that then refuses writes.
  storage.setItem = function (key, value) {
    refuse.call(this, key, value);
    if (key === OWNER_KEY) storage.setItem = storage.removeItem = () => { throw fail("killed"); };
  };
  const { removeItem } = MapStorage.prototype;
  await tab.controller.answerLocalProgress(true);
  storage.removeItem = removeItem;
  let page = tab;
  for (let opening = 0; opening < 6; opening += 1) page = page.reopen();
  assert.equal(page.reloads, 0);
});

test("a phone too full to set the other progress aside: refused, nothing moved", async () => {
  const { client, tab, storage } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  await tab.controller.signOut();
  const before = tab.lists();
  client.next = BEN;
  storage.full = true;
  await signIn(tab);
  assert.deepEqual([tab.status, tab.state.error, tab.reloads], ["signed-out", "storage", 0]);
  assert.equal(storage.getItem(OWNER_KEY), UID);
  assert.deepEqual(tab.lists(), before);
  assert.equal(client.user, null);
});

test("sign-in errors come out classified", async () => {
  for (const [code, kind] of [
    ["auth/popup-closed-by-user", "closed"], ["auth/popup-blocked", "blocked"],
    ["auth/network-request-failed", "network"], ["auth/unauthorized-domain", "domain"], ["auth/x", "unknown"]
  ]) {
    const { client, tab, storage } = setUp();
    client.signInError = fail(code);
    await signIn(tab);
    assert.deepEqual([tab.status, tab.state.error], ["signed-out", kind]);
    assert.equal(storage.data.size, 0);
  }
  const { tab } = setUp();
  tab.loadError = new TypeError("Failed to fetch dynamically imported module: /_next/x.js");
  await signIn(tab);
  assert.equal(tab.state.error, "network");
});

test("opened offline while signed in: answers count, then everything is sent", async () => {
  const { db, tab } = setUp();
  await signIn(tab);
  const next = tab.reopen(new Error("Loading chunk 12 failed"));
  await settle();
  assert.deepEqual([next.status, next.state.sync], ["starting", "offline"]);
  next.answer("alpha");
  next.loadError = null;
  next.controller.pageChanged("online");
  await settle();
  assert.equal(next.status, "signed-in");
  assert.equal(db.days.get("2026-12-31_device-0001")!.answers, 1);
  assert.equal(db.progress.size, 1);
});

test("sent after an exercise, after a quiet minute, and when the page is hidden", async () => {
  const { db, tab } = setUp();
  await signIn(tab);
  tab.answer("alpha", 1);
  await tab.advance(QUIET_MS - 1);
  assert.equal(db.listWrites, 0);
  await tab.advance(1);
  assert.equal(db.listWrites, 1);
  tab.answer("alpha", 2);
  tab.controller.record({ type: "session", score: 100 });
  tab.controller.record({ type: "time", seconds: 30 });
  await tab.advance(AFTER_SESSION_MS);
  assert.equal(db.listWrites, 2);
  tab.answer("alpha", 3);
  tab.controller.pageChanged("hidden");
  await settle();
  assert.equal(db.listWrites, 3);
  assert.deepEqual(tab.timers, []);
});

test("a cut connection is tried again by itself, later and later", async () => {
  const { db, tab } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  db.failAt(1);
  tab.controller.pageChanged("hidden");
  await settle();
  assert.equal(tab.state.sync, "offline");
  await tab.advance(30_000);
  assert.equal(tab.state.sync, "idle");
  assert.equal(db.listWrites, 1);
});

test("the session dies: signed out, owner and queue kept, nothing recreated", async () => {
  const { db, client, tab, storage } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  client.emit(null);
  await settle();
  assert.deepEqual([tab.status, tab.state.notice], ["signed-out", "session-ended"]);
  assert.equal(storage.getItem(OWNER_KEY), UID);
  assert.equal(storage.getItem(SESSION_KEY), null);
  await tab.advance(QUIET_MS * 2);
  assert.equal(db.progress.size, 0);
});

test("the account is deleted elsewhere: signed out for good, the progress stays on the phone", async () => {
  const { db, tab, storage } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  await tab.advance(QUIET_MS);
  await eraseAccountData(db, UID);
  const next = tab.reopen();
  await settle();
  assert.deepEqual([next.status, next.state.notice], ["signed-out", "account-deleted"]);
  assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
  assert.equal(storage.getItem(OWNER_KEY), null);
  assert.equal(next.cards("alpha").length, 1);
});

test("the same person signs in again after deleting elsewhere: asked, not parked", async () => {
  const { client, tab } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  client.emit(null);
  client.next = { ...ANNA, uid: "uid-anna-2" };
  await signIn(tab);
  assert.equal(tab.status, "asking");
  assert.equal(tab.cards("alpha").length, 1);
});

test("deleting: data, then account; the progress stays, as nobody's", async () => {
  const { db, client, tab, storage } = setUp();
  await signIn(tab);
  tab.answer("alpha");
  await tab.advance(QUIET_MS);
  for (const key of COACH_STORAGE_KEYS) {
    storage.setItem(key, UID);
  }
  await tab.controller.deleteAccount();
  assert.deepEqual([tab.status, tab.state.notice], ["signed-out", "data-deleted"]);
  assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
  assert.deepEqual(client.deleted, [UID]);
  assert.equal(client.confirmations, 1);
  assert.deepEqual([...storage.data.keys()].sort(), ["mila.account.device", LISTS].sort());
});

test("deleting: the identity window is closed, nothing is deleted", async () => {
  const { db, client, tab } = setUp();
  await signIn(tab);
  client.confirmError = fail("auth/popup-closed-by-user");
  await tab.controller.deleteAccount();
  assert.deepEqual([tab.status, tab.state.error], ["signed-in", "closed"]);
  assert.equal(db.profiles.size, 1);
  tab.answer("alpha");
  await tab.advance(QUIET_MS);
  assert.equal(db.progress.size, 1);
});

test("deleting: Firebase asks to sign in again at the last step", async () => {
  const { client, tab } = setUp();
  await signIn(tab);
  client.deleteErrors = [fail("auth/requires-recent-login")];
  await tab.controller.deleteAccount();
  assert.equal(client.confirmations, 2);
  assert.deepEqual(client.deleted, [UID]);
});

test("deleting cut by the network: never sends again, finishes at the next opening", async () => {
  for (const cut of [1, 3, 5, 7, 9]) {
    const { db, client, tab } = setUp();
    await signIn(tab);
    tab.answer("alpha");
    await tab.advance(QUIET_MS);
    db.failAt(cut);
    await tab.controller.deleteAccount();
    assert.deepEqual([tab.status, tab.state.error], ["deletion-pending", "network"]);
    tab.answer("alpha", 2);
    await tab.advance(QUIET_MS * 10);
    db.failAt(0);
    const next = tab.reopen();
    await settle();
    assert.deepEqual([next.status, next.state.notice], ["signed-out", "data-deleted"], `cut ${cut}`);
    assert.deepEqual([db.profiles.size, db.progress.size, db.days.size], [0, 0, 0]);
    assert.deepEqual(client.deleted, [UID]);
  }
});

test("another tab changes the owner: this one stops and reloads, without merging", async () => {
  const { db, tab, storage } = setUp();
  await signIn(tab);
  storage.setItem(OWNER_KEY, "uid-ben");
  tab.answer("alpha");
  tab.controller.storageChanged();
  await tab.advance(QUIET_MS);
  assert.equal(tab.reloads, 1);
  assert.equal(db.progress.size, 0);
});

test("the plan of the account comes to a new phone", async () => {
  const { db, tab } = setUp();
  tab.controller.setPlan("P1");
  await signIn(tab);
  assert.equal(db.profiles.get(UID)!.plan, "P1");
  const other = new Tab(new MapStorage(), new FakeClient(db));
  other.controller.setPlan("");
  await signIn(other);
  assert.deepEqual(other.plans, ["P1"]);
  assert.equal(db.profiles.get(UID)!.plan, "P1");
});

test("a reminder and a report are saved only when signed in", async () => {
  const { db, tab } = setUp();
  const device = { token: "t", tz: "Asia/Jerusalem", hour: 18, locale: "fr" as const };
  const report = { listId: "alpha", cardId: "alpha-term-001", answer: "a", why: "b" };
  assert.deepEqual([await tab.controller.saveDevice(device), await tab.controller.saveReport(report)], [false, false]);
  await signIn(tab);
  assert.deepEqual([await tab.controller.saveDevice(device), await tab.controller.saveReport(report)], [true, true]);
  assert.deepEqual([db.devices.size, db.reports.size], [1, 1]);
  await tab.controller.signOut();
  assert.equal(db.devices.size, 0);
});

test("back on the app: what the other device sent arrives after a minute, not on every return", async () => {
  const { db, tab } = setUp();
  await signIn(tab);
  const other = new Tab(new MapStorage(), new FakeClient(db));
  await signIn(other);
  tab.answer("alpha");
  tab.controller.pageChanged("hidden");
  await settle();

  await other.advance(30_000);
  other.controller.pageChanged("visible");
  await settle();
  assert.deepEqual(other.attempts("alpha"), [], "too soon: nothing is asked");

  await other.advance(31_000);
  other.controller.pageChanged("visible");
  await settle();
  assert.deepEqual(other.attempts("alpha"), [1]);
  assert.equal(other.reloads, 0, "taken in memory: an exercise under way goes on");
});
