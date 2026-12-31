// The whole account, against the Firestore emulator and the real rules: the
// real controller, sync, merge, day counter and Firestore adapter. Only Google's
// window and React are left out. Two phones, a cut, two people, a deletion.
//
// Run like firestore-tests/rules.test.mjs. Its own project id, so that the two
// files never clear each other's data; `demo-` never reaches a real project.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase/app";
import { collection, getDocs, setLogLevel } from "firebase/firestore";
import * as lite from "firebase/firestore/lite";
import { decodeCards, newestChange } from "../lib/account/card-codec.ts";
import { AFTER_SESSION_MS, createAccountController } from "../lib/account/controller.ts";
import { createFirestoreDb } from "../lib/account/firestore-db.ts";
import { createOwnerGuard } from "../lib/account/owner-guard.ts";
import { SUBCOLLECTIONS } from "../lib/account/sync.ts";
import { mergeCards } from "../lib/progress-merge.ts";

const PROJECT = "demo-mila-sync";
const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
const LISTS = "worddeck.v1.lists";
const ALPHA = "perso-stats-dispersion";
const BETA = "amirnet-mots-1";
const person = (uid) => ({ uid, firstName: uid, photoUrl: null, person: `google-${uid}` });

let environment;
const apps = [];
before(async () => {
  setLogLevel("error");
  lite.setLogLevel("silent");
  environment = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") }
  });
});
beforeEach(() => environment.clearFirestore());
after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  await environment?.cleanup();
});

/** Everything one account holds on the server, read past the rules. */
const server = async (uid) => {
  const found = {};
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const profiles = await getDocs(collection(db, "users"));
    found.profile = profiles.docs.find(({ id }) => id === uid)?.data() ?? null;
    for (const name of SUBCOLLECTIONS) {
      const { docs } = await getDocs(collection(db, `users/${uid}/${name}`));
      found[name] = Object.fromEntries(docs.map((entry) => [entry.id, entry.data()]));
    }
  });
  return found;
};
const attemptsOn = (stored, listId) =>
  decodeCards(listId, stored.progress[listId]?.cards ?? "")?.map(({ attempts }) => attempts) ?? [];

/** The real adapter, signed in as `uid` for the emulator; `net.off` cuts it. */
const databaseOf = (uid, net) => {
  const app = initializeApp({ apiKey: "demo", projectId: PROJECT, appId: "1" }, `app-${apps.length}`);
  apps.push(app);
  lite.connectFirestoreEmulator(lite.getFirestore(app), HOST, Number(PORT), {
    mockUserToken: { sub: uid, firebase: { sign_in_provider: "google.com" } }
  });
  return new Proxy(createFirestoreDb(app, lite), {
    get: (db, name) => (...args) =>
      net.off
        ? Promise.reject(Object.assign(new Error("offline"), { code: "unavailable" }))
        : db[name](...args)
  });
};

class Phone {
  net = { off: false };
  data = new Map();
  user = null;
  listeners = new Set();
  databases = new Map();
  constructor(id) {
    this.id = id;
    const { data } = this;
    this.storage = {
      get length() { return data.size; },
      key: (index) => [...data.keys()][index] ?? null,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, String(value)),
      removeItem: (key) => void data.delete(key)
    };
    this.open();
  }
  get db() {
    const uid = this.user?.uid ?? "nobody";
    if (!this.databases.has(uid)) this.databases.set(uid, databaseOf(uid, this.net));
    return this.databases.get(uid);
  }
  emit(user) { this.user = user; [...this.listeners].forEach((listener) => listener(user)); }
  /** Opens the app, or opens it again. */
  open() {
    this.controller?.stop();
    const currentDb = () => this.db;
    this.timers = [];
    this.reloads = 0;
    this.controller = createAccountController({
      storage: this.storage,
      guard: createOwnerGuard(this.storage),
      loadClient: async () => ({
        get db() { return currentDb(); },
        onUser: (listener) => {
          this.listeners.add(listener);
          queueMicrotask(() => listener(this.user));
          return () => this.listeners.delete(listener);
        },
        signIn: async () => { this.emit(this.next); return this.next; },
        signOut: async () => this.emit(null),
        confirmIdentity: async () => undefined,
        deleteUser: async () => this.emit(null)
      }),
      progress: {
        read: (listId) => this.cards(listId),
        accepts: () => true,
        merge: mergeCards,
        apply: async (overlays) => {
          overlays.forEach(({ listId, cards }) => this.write(listId, mergeCards(this.cards(listId), cards)));
          return true;
        }
      },
      listsWithProgress: () => Object.fromEntries(this.lists().map(({ id, items }) => [id, newestChange(items)])),
      profile: () => ({ locale: "fr", known: this.lists().length, missed: 0 }),
      onPlan: () => undefined,
      reload: () => { this.reloads += 1; },
      now: () => new Date(),
      schedule: (run, delay) => {
        const timer = { run, delay };
        this.timers.push(timer);
        return () => { this.timers = this.timers.filter((other) => other !== timer); };
      },
      newId: () => this.id
    });
    this.controller.start();
  }
  get state() { return this.controller.getState(); }
  lists() { return JSON.parse(this.storage.getItem(LISTS) ?? "[]"); }
  cards(listId) { return this.lists().find(({ id }) => id === listId)?.items ?? []; }
  attempts(listId) { return this.cards(listId).map(({ attempts }) => attempts); }
  write(listId, items) {
    const others = this.lists().filter(({ id }) => id !== listId);
    this.storage.setItem(LISTS, JSON.stringify([...others, { id: listId, items, testHistory: [] }]));
  }
  answer(listId, number = 1) {
    const id = `${listId}-term-00${number}`;
    const before = this.cards(listId).find((card) => card.id === id);
    const attempts = (before?.attempts ?? 0) + 1;
    const at = new Date(Math.max(Date.now(), Date.parse(before?.updatedAt ?? 0) + 1)).toISOString();
    this.write(listId, mergeCards(this.cards(listId), [{
      id, attempts, correctCount: attempts, wrongCount: 0, correctStreak: attempts, wrongStreak: 0,
      box: Math.min(attempts, 7), updatedAt: at, dueAt: at
    }]));
    this.controller.listsChanged({ [listId]: Date.parse(at) });
    this.controller.record({ type: "answer", listId, cardId: id, correct: true, bundled: true });
  }
  /** Until nothing is being sent or signed in. */
  async calm() {
    for (let quiet = 0, turn = 0; quiet < 5; turn += 1) {
      assert.ok(turn < 1000, `never calm: ${JSON.stringify(this.state)}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const busy = this.state.sync === "syncing" || ["starting", "signing-in", "deleting"].includes(this.state.status);
      quiet = busy ? 0 : quiet + 1;
    }
  }
  async finishExercise() {
    this.controller.record({ type: "session", score: 80 });
    const [timer] = this.timers.filter(({ delay }) => delay === AFTER_SESSION_MS);
    this.timers = this.timers.filter((other) => other !== timer);
    timer?.run();
    await this.calm();
  }
  async signIn(user, add) {
    this.next = user;
    await this.controller.signIn("fr");
    if (add !== undefined) {
      assert.equal(this.state.status, "asking");
      await this.controller.answerLocalProgress(add);
    }
    if (this.reloads) this.open();
    await this.calm();
    assert.deepEqual([this.state.status, this.state.sync], ["signed-in", "idle"]);
  }
}

test("two phones, a cut network, then the deletion of everything", async () => {
  const anna = person("anna");
  const one = new Phone("device-0001");
  one.answer(ALPHA);
  await one.signIn(anna, true);
  assert.deepEqual(attemptsOn(await server("anna"), ALPHA), [1]);

  const two = new Phone("device-0002");
  await two.signIn(anna);
  assert.deepEqual(two.attempts(ALPHA), [1]);
  two.answer(ALPHA);
  two.answer(BETA, 2);
  await two.finishExercise();
  assert.equal(two.state.sync, "idle");

  one.net.off = true;
  one.answer(ALPHA, 3);
  await one.finishExercise();
  assert.equal(one.state.sync, "offline");
  one.net.off = false;
  one.open();
  await one.calm();
  assert.deepEqual(one.attempts(ALPHA), [2, 1]);
  assert.deepEqual(one.attempts(BETA), [1]);

  let stored = await server("anna");
  assert.deepEqual([attemptsOn(stored, ALPHA), attemptsOn(stored, BETA)], [[2, 1], [1]]);
  assert.deepEqual(
    Object.entries(stored.days).map(([id, day]) => [id.split("_")[1], day.answers, day.sessions, day.scores]).sort(),
    [["device-0001", 1, 1, [80]], ["device-0002", 2, 1, [80]]]
  );
  assert.equal(await two.controller.saveDevice({ token: "t", tz: "Asia/Jerusalem", hour: 18, locale: "fr" }), true);
  assert.equal(await two.controller.saveReport({ listId: ALPHA, cardId: `${ALPHA}-term-001`, answer: "a", why: "b" }), true);

  await two.controller.deleteAccount();
  assert.deepEqual([two.state.status, two.state.notice], ["signed-out", "data-deleted"]);
  assert.deepEqual(two.attempts(ALPHA).length > 0, true);
  // The other phone was not told: it finds out, and brings nothing back.
  one.answer(BETA, 4);
  await one.finishExercise();
  assert.deepEqual([one.state.status, one.state.notice], ["signed-out", "account-deleted"]);
  stored = await server("anna");
  assert.deepEqual(stored, { profile: null, ...Object.fromEntries(SUBCOLLECTIONS.map((name) => [name, {}])) });
});

test("someone studies after Anna's sign-out, then signs in: no answer crosses", async () => {
  const phone = new Phone("device-0001");
  await phone.signIn(person("anna"));
  phone.answer(ALPHA);
  await phone.finishExercise();
  await phone.controller.signOut();

  phone.answer(ALPHA);
  phone.answer(BETA);
  await phone.signIn(person("ben"), true);
  assert.deepEqual([phone.attempts(ALPHA), phone.attempts(BETA)], [[1], [1]]);
  await phone.controller.signOut();
  await phone.signIn(person("anna"));
  assert.deepEqual([phone.attempts(ALPHA), phone.attempts(BETA)], [[1], []]);

  const [anna, ben] = [await server("anna"), await server("ben")];
  assert.deepEqual(Object.keys(anna.progress), [ALPHA]);
  assert.deepEqual(attemptsOn(anna, ALPHA), [1]);
  assert.deepEqual([attemptsOn(ben, ALPHA), attemptsOn(ben, BETA)], [[1], [1]]);
});
