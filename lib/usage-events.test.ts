import test from "node:test";
import assert from "node:assert/strict";

import { APP_STORAGE_PREFIXES } from "./locale.ts";
import {
  USAGE_DEVICE_KEY,
  USAGE_QUEUE_CAP,
  USAGE_QUEUE_KEY,
  appendToQueue,
  createRunTracker,
  isUsageEvent,
  readDeviceId,
  readQueue,
  shouldReopen,
  usageListId,
  writeQueue,
  type KeyValueStore,
  type UsageEvent,
  type UsageExercise,
} from "./usage-events.ts";

const makeStore = (initial: Record<string, string> = {}) => {
  const entries = new Map(Object.entries(initial));
  const store: KeyValueStore = {
    getItem: (key) => (entries.has(key) ? (entries.get(key) as string) : null),
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
  return { store, entries };
};

const throwingStore: KeyValueStore = {
  getItem: () => {
    throw new Error("storage unavailable");
  },
  setItem: () => {
    throw new Error("quota exceeded");
  },
};

const event = (overrides: Partial<UsageEvent> = {}): UsageEvent => ({
  device: "device-1",
  kind: "open",
  format: null,
  locale: "fr",
  family: null,
  list_id: null,
  ended: null,
  build: "0.1.0",
  at: "2026-12-14T10:00:00.000Z",
  ...overrides,
});

test("storage keys stay outside the app prefixes", () => {
  assert.ok(
    !APP_STORAGE_PREFIXES.some(
      (p) => USAGE_DEVICE_KEY.startsWith(p) || USAGE_QUEUE_KEY.startsWith(p),
    ),
  );
});

test("usageListId keeps a bundled list id", () => {
  assert.equal(usageListId("amirnet-mots-1-v2", true), "amirnet-mots-1-v2");
});

test("usageListId keeps a mock id", () => {
  assert.equal(usageListId("mock:amirnet:1", false), "mock:amirnet:1");
});

test("usageListId hides the id of a list made in the app", () => {
  assert.equal(usageListId("list-1734-abc", false), "local");
});

test("readDeviceId reuses a stored id", () => {
  const { store } = makeStore({ [USAGE_DEVICE_KEY]: "abc" });
  assert.equal(readDeviceId(store, () => "fresh"), "abc");
});

test("readDeviceId writes a fresh id when absent", () => {
  const { store, entries } = makeStore();
  assert.equal(readDeviceId(store, () => "fresh"), "fresh");
  assert.equal(entries.get(USAGE_DEVICE_KEY), "fresh");
});

test("readDeviceId without a store returns a fresh id", () => {
  assert.equal(readDeviceId(null, () => "fresh"), "fresh");
});

test("readDeviceId survives a throwing store", () => {
  assert.equal(readDeviceId(throwingStore, () => "fresh"), "fresh");
});

test("readDeviceId replaces a bad stored value", () => {
  for (const bad of ["", "x".repeat(65)]) {
    const { store, entries } = makeStore({ [USAGE_DEVICE_KEY]: bad });
    assert.equal(readDeviceId(store, () => "fresh"), "fresh");
    assert.equal(entries.get(USAGE_DEVICE_KEY), "fresh");
  }
});

test("readQueue is empty without a store, a key, or on a throwing store", () => {
  assert.deepEqual(readQueue(null), []);
  assert.deepEqual(readQueue(makeStore().store), []);
  assert.deepEqual(readQueue(throwingStore), []);
});

test("readQueue reads corrupted values as empty", () => {
  for (const raw of ["not json", "{}", "null", '"x"']) {
    assert.deepEqual(readQueue(makeStore({ [USAGE_QUEUE_KEY]: raw }).store), []);
  }
});

test("readQueue keeps only valid events", () => {
  const good = event();
  const raw = JSON.stringify([1, { kind: "nope" }, good, null]);
  assert.deepEqual(readQueue(makeStore({ [USAGE_QUEUE_KEY]: raw }).store), [good]);
});

test("appendToQueue caps at 200, dropping the oldest, without mutating", () => {
  const queue = Array.from({ length: USAGE_QUEUE_CAP }, (_, i) =>
    event({ device: `d${i}` }),
  );
  const added = event({ device: "new" });
  const next = appendToQueue(queue, added);
  assert.equal(next.length, USAGE_QUEUE_CAP);
  assert.equal(next[0].device, "d1");
  assert.equal(next[next.length - 1], added);
  assert.equal(queue.length, USAGE_QUEUE_CAP);
  assert.equal(queue[0].device, "d0");
});

test("writeQueue does not throw when storage does", () => {
  assert.doesNotThrow(() => writeQueue(throwingStore, [event()]));
  assert.doesNotThrow(() => writeQueue(null, [event()]));
});

test("writeQueue round-trips through readQueue", () => {
  const { store } = makeStore();
  writeQueue(store, [event()]);
  assert.deepEqual(readQueue(store), [event()]);
});

test("isUsageEvent accepts a valid event and rejects bad fields", () => {
  assert.equal(isUsageEvent(event()), true);
  assert.equal(
    isUsageEvent(
      event({
        kind: "exercise_start",
        format: "mock",
        family: "yael",
        list_id: "mock:yael:1",
        ended: "left",
      }),
    ),
    true,
  );
  const bad = (o: Record<string, unknown>) => isUsageEvent({ ...event(), ...o });
  assert.equal(bad({ kind: "click" }), false);
  assert.equal(bad({ format: "karaoke" }), false);
  assert.equal(bad({ locale: "en" }), false);
  assert.equal(bad({ family: "toefl" }), false);
  assert.equal(bad({ list_id: "x".repeat(81) }), false);
  assert.equal(bad({ at: "not a date" }), false);
  assert.equal(isUsageEvent(null), false);
  assert.equal(isUsageEvent("x"), false);
});

test("shouldReopen follows the 30 minute rule", () => {
  const now = 10_000_000_000;
  assert.equal(shouldReopen(null, now), false);
  assert.equal(shouldReopen(now - 29 * 60_000, now), false);
  assert.equal(shouldReopen(now - 30 * 60_000, now), true);
});

const exA: UsageExercise = { format: "written", family: "amirnet", listId: "list-a" };
const exB: UsageExercise = { format: "flashcards", family: "perso", listId: "local" };

test("RunTracker: start then finished end", () => {
  const t = createRunTracker();
  assert.deepEqual(t.start(exA, false), [
    { kind: "exercise_start", format: "written", family: "amirnet", list_id: "list-a", ended: null },
  ]);
  assert.deepEqual(t.end("finished"), [
    { kind: "exercise_end", format: "written", family: "amirnet", list_id: "list-a", ended: "finished" },
  ]);
  assert.deepEqual(t.end("left"), []);
});

test("RunTracker: end with no run is empty", () => {
  assert.deepEqual(createRunTracker().end("left"), []);
});

test("RunTracker: a resumed run emits no start but can end", () => {
  const t = createRunTracker();
  assert.deepEqual(t.start(exA, true), []);
  assert.deepEqual(t.end("left"), [
    { kind: "exercise_end", format: "written", family: "amirnet", list_id: "list-a", ended: "left" },
  ]);
});

test("RunTracker: a new start ends the open run as left", () => {
  const t = createRunTracker();
  t.start(exA, false);
  assert.deepEqual(t.start(exB, false), [
    { kind: "exercise_end", format: "written", family: "amirnet", list_id: "list-a", ended: "left" },
    { kind: "exercise_start", format: "flashcards", family: "perso", list_id: "local", ended: null },
  ]);
});
