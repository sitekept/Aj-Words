import assert from "node:assert/strict";
import test from "node:test";
import {
  AGREEMENT_KEY,
  answerOf,
  claimedBy,
  readAgreement,
  writeAgreement,
  type AgreementStore
} from "./agreement.ts";

const memory = (): AgreementStore => {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key)
  };
};
const NOW = "2026-12-31T10:00:00.000Z";

test("an answer is kept, yes or no, and can be forgotten", () => {
  const store = memory();
  assert.equal(readAgreement(store), null);
  for (const accepted of [true, false]) {
    writeAgreement(store, { accepted, owner: null }, NOW);
    assert.deepEqual(readAgreement(store), { accepted, owner: null });
  }
  writeAgreement(store, null, NOW);
  assert.equal(readAgreement(store), null);
});

test("anything else in the storage is no answer, and a blocked storage never throws", () => {
  const store = memory();
  for (const raw of ["", "yes", "true", "[]", '{"accepted":true}', '{"version":1,"accepted":"yes"}', '{"version":0,"accepted":true}']) {
    store.setItem(AGREEMENT_KEY, raw);
    assert.equal(readAgreement(store), null, raw);
  }
  const blocked = (): never => {
    throw new Error("blocked");
  };
  const wall = { getItem: blocked, setItem: blocked, removeItem: blocked };
  assert.equal(readAgreement(wall), null);
  writeAgreement(wall, { accepted: true, owner: null }, NOW);
  writeAgreement(null, null, NOW);
});

test("the first account takes the answer, another one is asked again", () => {
  const yes = { accepted: true, owner: null };
  const mine = claimedBy(yes, "ana");
  assert.deepEqual(mine, { accepted: true, owner: "ana" });
  assert.deepEqual(claimedBy(mine, "ben"), mine);
  assert.deepEqual(answerOf(mine, "ana"), mine);
  assert.deepEqual(answerOf(mine, null), mine, "signed out: nothing to ask again");
  assert.equal(answerOf(mine, "ben"), null);
  const no = { accepted: false, owner: null };
  assert.deepEqual(claimedBy(no, "ana"), no);
});
