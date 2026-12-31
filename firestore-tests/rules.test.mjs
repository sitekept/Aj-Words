// The rules of firestore.rules, against the Firestore emulator.
//
// NOT part of `npm test`: the emulator needs Java. Start it and run in one go:
//
//   npx firebase-tools emulators:exec --only firestore --project demo-mila \
//     "node --test --test-concurrency=1 firestore-tests/*.test.mjs"
//
// or, with an emulator already listening:
//
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-mila \
//     node --test firestore-tests/rules.test.mjs
//
// The `demo-` prefix keeps the emulator from ever reaching the real project.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from "@firebase/rules-unit-testing";
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  where,
  writeBatch
} from "firebase/firestore";

const NOW = "2026-12-31T10:00:00.000Z";
const DAY = "2026-12-31_device-0001";

const profile = {
  firstName: "Anna", locale: "fr", createdAt: NOW, lastSeenAt: NOW, known: 3, missed: 1, plan: ""
};
const day = {
  date: "2026-12-31", answers: 3, correct: 2, wrong: 1, seconds: 90, sessions: 1, coach: 0,
  lists: { "perso-stats-dispersion": 3 }, missed: { "perso-stats-dispersion-term-001": 1 }, scores: [67]
};
const device = { token: "token", tz: "Asia/Jerusalem", hour: 18, locale: "fr", updatedAt: NOW };
const report = { listId: "amirnet-1", cardId: "amirnet-1-term-001", answer: "a", why: "b", updatedAt: NOW };
const progress = () => ({ cards: "1|x", updatedAt: serverTimestamp() });

let environment;

const as = (uid, provider = "google.com") =>
  environment.authenticatedContext(uid, { firebase: { sign_in_provider: provider } }).firestore();
const anna = () => as("anna");
const ben = () => as("ben");
const admin = () => as("admin");
const nobody = () => environment.unauthenticatedContext().firestore();

/** Every document of Anna's, with a valid content. */
const documents = () => [
  ["users/anna", profile],
  ["users/anna/progress/perso-stats-dispersion", progress()],
  [`users/anna/days/${DAY}`, day],
  ["users/anna/devices/device-0001", device],
  ["users/anna/reports/report-0001", report]
];

before(async () => {
  setLogLevel("error");
  environment = await initializeTestEnvironment({
    projectId: "demo-mila",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") }
  });
});
after(() => environment?.cleanup());
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "admins/admin"), {});
    for (const [path, data] of documents()) {
      await setDoc(doc(db, path), data);
    }
    await setDoc(doc(db, "users/ben"), { ...profile, firstName: "Ben" });
    await setDoc(doc(db, `users/ben/days/${DAY}`), day);
  });
});

test("a student reads, writes and deletes everything of their own", async () => {
  for (const [path, data] of documents()) {
    await assertSucceeds(getDoc(doc(anna(), path)));
    await assertSucceeds(setDoc(doc(anna(), path), data));
  }
  for (const name of ["progress", "days", "devices", "reports"]) {
    await assertSucceeds(getDocs(collection(anna(), `users/anna/${name}`)));
  }
  for (const [path] of documents().reverse()) {
    await assertSucceeds(deleteDoc(doc(anna(), path)));
  }
});

test("the query of the sync: the lists changed since a date", async () => {
  await assertSucceeds(
    getDocs(query(
      collection(anna(), "users/anna/progress"),
      where("updatedAt", ">", Timestamp.fromMillis(0)),
      orderBy("updatedAt")
    ))
  );
});

test("another student gets nothing", async () => {
  for (const [path, data] of documents()) {
    await assertFails(getDoc(doc(ben(), path)));
    await assertFails(setDoc(doc(ben(), path), data));
    await assertFails(deleteDoc(doc(ben(), path)));
  }
  await assertFails(getDocs(collection(ben(), "users/anna/days")));
  await assertFails(getDocs(collection(ben(), "users")));
});

test("not signed in, or signed in otherwise than with Google: nothing", async () => {
  for (const db of [nobody(), as("anna", "anonymous"), as("anna", "password"), as("admin", "anonymous")]) {
    for (const [path, data] of documents()) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), data));
      await assertFails(deleteDoc(doc(db, path)));
    }
    await assertFails(getDocs(collectionGroup(db, "days")));
  }
});

test("a field too many, or one missing", async () => {
  for (const [path, data] of documents()) {
    await assertFails(setDoc(doc(anna(), path), { ...data, email: "x" }));
    for (const field of Object.keys(data)) {
      const rest = Object.fromEntries(Object.entries(data).filter(([name]) => name !== field));
      await assertFails(setDoc(doc(anna(), path), rest));
    }
  }
});

test("a wrong type, or a value out of bounds", async () => {
  const wrong = {
    "users/anna": [
      { firstName: 3 }, { firstName: "x".repeat(41) }, { locale: "en" }, { known: "3" },
      { known: -1 }, { missed: 1.5 }, { plan: "x".repeat(4001) }, { plan: {} },
      { lastSeenAt: "yesterday" }, { lastSeenAt: Timestamp.now() }
    ],
    "users/anna/progress/perso-stats-dispersion": [
      { cards: ["1|x"] }, { cards: "x".repeat(60001) },
      { updatedAt: NOW }, { updatedAt: Timestamp.fromMillis(0) }
    ],
    [`users/anna/days/${DAY}`]: [
      { date: "2026-12-30" }, { date: 3 }, { answers: "3" }, { correct: -1 }, { seconds: 86401 },
      { lists: [] }, { missed: "x" }, { scores: {} },
      { scores: Array(41).fill(1) },
      { missed: Object.fromEntries(Array.from({ length: 61 }, (_, index) => [`c${index}`, 1])) },
      { lists: Object.fromEntries(Array.from({ length: 101 }, (_, index) => [`l${index}`, 1])) }
    ],
    "users/anna/devices/device-0001": [
      { token: "" }, { token: 1 }, { hour: 8 }, { hour: 22 }, { hour: "18" }, { tz: "x".repeat(65) }
    ],
    "users/anna/reports/report-0001": [{ why: "x".repeat(1001) }, { answer: null }, { cardId: 1 }]
  };
  for (const [path, data] of documents()) {
    for (const change of wrong[path]) {
      await assertFails(setDoc(doc(anna(), path), { ...data, ...change }));
    }
  }
});

const numbered = (count, prefix, value) =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`${prefix}${String(index).padStart(3, "0")}`, value]));

// Not here: a map inside `missed` or `scores`. It is refused as well, but an
// emulator started on a computer set to French crashes on its own error message
// (« Can't find bundle … locale fr ») and the client then retries for ever.
test("a day cannot carry anything but short names and counts", async () => {
  const at = `users/anna/days/${DAY}`;
  for (const change of [
    { lists: { a: "x".repeat(100_000) } }, { missed: { a: "x".repeat(100_000) } }, { scores: ["x".repeat(100_000)] },
    { lists: numbered(100, "k".repeat(79), 1) }, { missed: numbered(60, "k".repeat(119), 1) },
    { lists: { a: "one" } }, { scores: ["1.5"] }, { lists: { a: "1 000" } },
    { lists: { a: -1 } }, { missed: { a: 1.5 } }, { scores: [-1] }, { lists: { a: null } }, { missed: { a: true } }
  ]) {
    await assertFails(setDoc(doc(anna(), at), { ...day, ...change }));
  }
});

test("the emptiest and the fullest day the app can send are accepted", async () => {
  const at = `users/anna/days/${DAY}`;
  await assertSucceeds(setDoc(doc(anna(), at), { ...day, lists: {}, missed: {}, scores: [] }));
  await assertSucceeds(setDoc(doc(anna(), at), {
    ...day,
    answers: 20000, correct: 0, wrong: 20000, seconds: 86400, sessions: 20000, coach: 20000,
    lists: numbered(100, "l".repeat(77), 20000),
    missed: numbered(60, "c".repeat(117), 20000),
    scores: Array(40).fill(100)
  }));
});

test("one batch cannot delete the profile and leave a document behind it", async () => {
  for (const [path, data] of documents().slice(1)) {
    const db = anna();
    const batch = writeBatch(db);
    batch.delete(doc(db, "users/anna"));
    batch.set(doc(db, path), data);
    await assertFails(batch.commit());
  }
  await assertSucceeds(getDoc(doc(anna(), "users/anna")));
  // Everything at once, or the profile alone, still goes.
  const db = anna();
  const all = writeBatch(db);
  documents().forEach(([path]) => all.delete(doc(db, path)));
  await assertSucceeds(all.commit());
});

test("the week of one student, as /tableau asks for it", async () => {
  const week = (db) => query(
    collection(db, "users/anna/days"),
    where("date", ">=", "2026-12-25"), where("date", "<=", "2027-01-01"),
    orderBy("date", "desc"), limit(70)
  );
  await assertSucceeds(setDoc(doc(anna(), "users/anna/days/9999-12-31_device-0001"), { ...day, date: "9999-12-31" }));
  const found = await assertSucceeds(getDocs(week(admin())));
  assert.deepEqual(found.docs.map(({ id }) => id), [DAY]);
  await assertFails(getDocs(week(ben())));
});

test("a document name that is not one", async () => {
  await assertFails(setDoc(doc(anna(), "users/anna/progress/Not A List"), progress()));
  await assertFails(setDoc(doc(anna(), "users/anna/days/2026-12-31"), day));
  await assertFails(setDoc(doc(anna(), "users/anna/devices/x"), device));
  await assertFails(setDoc(doc(anna(), "users/anna/reports/x"), report));
  await assertFails(setDoc(doc(anna(), "users/anna/other/device-0001"), {}));
  await assertFails(setDoc(doc(anna(), "other/anna"), {}));
});

test("the creation date of a profile never changes", async () => {
  await assertSucceeds(updateDoc(doc(anna(), "users/anna"), { known: 9 }));
  await assertFails(updateDoc(doc(anna(), "users/anna"), { createdAt: "2027-01-01T10:00:00.000Z" }));
});

test("without a profile, nothing is written; the leftovers can be deleted", async () => {
  await assertSucceeds(deleteDoc(doc(anna(), "users/anna")));
  await assertFails(updateDoc(doc(anna(), "users/anna"), { known: 9 }));
  for (const [path, data] of documents().slice(1)) {
    await assertFails(setDoc(doc(anna(), path), data));
    await assertSucceeds(getDoc(doc(anna(), path)));
    await assertSucceeds(deleteDoc(doc(anna(), path)));
  }
});

test("an administrator reads everyone and writes nobody", async () => {
  await assertSucceeds(getDocs(query(collection(admin(), "users"), orderBy("lastSeenAt", "desc"))));
  for (const [path, data] of documents()) {
    await assertSucceeds(getDoc(doc(admin(), path)));
    await assertFails(setDoc(doc(admin(), path), data));
    await assertFails(deleteDoc(doc(admin(), path)));
  }
});

test("a query over everybody's days: the administrator only", async () => {
  const days = (db) => query(collectionGroup(db, "days"), where("date", ">=", "2026-12-25"));
  await assertSucceeds(getDocs(days(admin())));
  await assertFails(getDocs(days(anna())));
  await assertFails(getDocs(collectionGroup(anna(), "progress")));
  await assertFails(getDocs(collectionGroup(admin(), "devices")));
});

test("admins: each reads their own entry, nobody writes one", async () => {
  await assertSucceeds(getDoc(doc(admin(), "admins/admin")));
  // How /tableau learns that a student is not one: allowed, and empty.
  await assertSucceeds(getDoc(doc(anna(), "admins/anna")));
  await assertFails(getDoc(doc(anna(), "admins/admin")));
  await assertFails(getDocs(collection(anna(), "admins")));
  await assertFails(getDocs(collection(admin(), "admins")));
  for (const db of [anna(), admin()]) {
    await assertFails(setDoc(doc(db, "admins/anna"), {}));
    await assertFails(deleteDoc(doc(db, "admins/admin")));
  }
});
