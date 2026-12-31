import test from "node:test";
import assert from "node:assert/strict";
import * as S from "./store.ts";
import type { CoachRequest } from "./prompt.ts";

export const memoryStore = (maxLength = Infinity) => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > maxLength) throw new Error("QuotaExceededError");
      data.set(key, value);
    },
    removeItem: (key: string) => void data.delete(key)
  };
};
const broken = {
  getItem: () => { throw new Error("no"); },
  setItem: () => { throw new Error("no"); },
  removeItem: () => { throw new Error("no"); }
};
const NOW = "2026-12-31T10:00:00.000Z";
const both = { google: true, adult: true };
const request: CoachRequest = { question: "q", correct: "c", answer: "a", note: "", language: "fr" };
const explanation = { verdict: "erreur" as const, why: "parce que", tip: "" };

test("the agreement needs both boxes, and belongs to one account", () => {
  const store = memoryStore();
  assert.equal(S.giveCoachConsent(store, "ana", { google: true, adult: false }, NOW), false);
  assert.equal(S.giveCoachConsent(store, "ana", { google: false, adult: true }, NOW), false);
  assert.equal(store.data.size, 0);
  assert.equal(S.giveCoachConsent(store, "", both, NOW), false);
  assert.equal(S.giveCoachConsent(store, "ana", both, NOW), true);
  assert.equal(S.hasCoachConsent(store, "ana"), true);
  assert.equal(S.hasCoachConsent(store, "ben"), false);
  assert.equal(S.hasCoachConsent(store, "toString"), false);
});

test("an agreement given to an older text does not count", () => {
  const store = memoryStore();
  store.setItem(S.COACH_CONSENT_KEY, JSON.stringify({ version: 0, owners: { ana: NOW } }));
  assert.equal(S.hasCoachConsent(store, "ana"), false);
});

test("fifteen calls a day per account, and a new day starts again", () => {
  const store = memoryStore();
  for (let call = 0; call < 15; call += 1) assert.equal(S.takeCoachCall(store, "ana", "2026-12-31"), true);
  assert.equal(S.takeCoachCall(store, "ana", "2026-12-31"), false);
  assert.equal(S.coachCallsLeft(store, "ana", "2026-12-31"), 0);
  assert.equal(S.takeCoachCall(store, "ben", "2026-12-31"), true);
  assert.equal(S.coachCallsLeft(store, "ana", "2026-12-31"), 0, "another account does not reset it");
  S.returnCoachCall(store, "ana", "2026-12-31");
  assert.equal(S.coachCallsLeft(store, "ana", "2026-12-31"), 1);
  assert.equal(S.coachCallsLeft(store, "ana", "2027-01-01"), 15);
});

test("a count that cannot be saved allows no call", () => {
  assert.equal(S.takeCoachCall(broken, "ana", "2026-12-31"), false);
  assert.equal(S.takeCoachCall(null, "ana", "2026-12-31"), false);
});

test("explanations are kept, bounded, oldest out first", () => {
  const store = memoryStore();
  for (let index = 0; index < S.COACH_CACHE_LIMIT + 5; index += 1) {
    S.writeCoachCache(store, `k${index}`, { ...explanation, why: String(index) });
  }
  assert.equal(S.readCoachCache(store, "k4"), null);
  assert.equal(S.readCoachCache(store, "k5")?.why, "5");
  assert.equal(JSON.parse(store.data.get(S.COACH_CACHE_KEY)!).length, S.COACH_CACHE_LIMIT);
});

test("a full storage keeps the newest explanations", () => {
  const store = memoryStore(400);
  for (let index = 0; index < 30; index += 1) S.writeCoachCache(store, `k${index}`, explanation);
  assert.ok(S.readCoachCache(store, "k29"));
});

test("the key follows the card, the answer, the language and the question type, and hides the answer", () => {
  const keys = [
    S.coachCacheKey(request, true),
    S.coachCacheKey(request, false),
    S.coachCacheKey({ ...request, note: "n" }, true),
    S.coachCacheKey({ ...request, answer: "b" }, true),
    S.coachCacheKey({ ...request, language: "he" }, true)
  ];
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(!S.coachCacheKey({ ...request, answer: "secret" }, true).includes("secret"));
});

test("damaged or refused storage never throws", () => {
  const store = memoryStore();
  for (const key of S.COACH_STORAGE_KEYS) store.setItem(key, "{oops");
  for (const each of [store, broken, null]) {
    assert.equal(S.hasCoachConsent(each, "ana"), false);
    assert.equal(S.coachCallsLeft(each, "ana", "2026-12-31"), 15);
    assert.equal(S.readCoachCache(each, "k"), null);
    S.returnCoachCall(each, "ana", "2026-12-31");
    S.clearCoachStorage(each);
  }
  assert.equal(S.writeCoachCache(broken, "k", explanation), false);
  assert.equal(store.data.size, 0);
  assert.ok(S.COACH_STORAGE_KEYS.every((key) => key.startsWith("mila.coach.")));
});
