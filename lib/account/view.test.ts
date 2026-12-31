import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT_OFF, type AccountState, type AccountStatus } from "./controller.ts";
import { bannerOf, panelStep, savingOf } from "./view.ts";

const state = (patch: Partial<AccountState>): AccountState => ({
  ...ACCOUNT_OFF,
  status: "signed-out",
  ...patch
});

test("one panel per moment of the account", () => {
  const steps: [AccountStatus, string | null][] = [
    ["off", null],
    ["signed-out", "sign-in"],
    ["signing-in", "sign-in"],
    ["asking", "ask"],
    ["starting", "profile"],
    ["signed-in", "profile"],
    ["deleting", "deleting"],
    ["deletion-pending", "pending"]
  ];
  for (const [status, step] of steps) {
    assert.equal(panelStep(state({ status }), false), step, status);
  }
});

test("the confirmation of a deletion only exists over a profile that can be deleted", () => {
  assert.equal(panelStep(state({ status: "signed-in" }), true), "confirm-delete");
  assert.equal(panelStep(state({ status: "starting" }), true), "profile");
  assert.equal(panelStep(state({ status: "signed-out" }), true), "sign-in");
});

test("the state of the saving never says « enregistrée » before it is", () => {
  assert.equal(savingOf(state({ status: "starting" }), false), "connecting");
  assert.equal(savingOf(state({ status: "starting", sync: "offline" }), false), "offline");
  assert.equal(savingOf(state({ status: "signed-in", sync: "syncing" }), false), "syncing");
  assert.equal(savingOf(state({ status: "signed-in", sync: "offline" }), false), "offline");
  assert.equal(savingOf(state({ status: "signed-in", sync: "refused" }), false), "refused");
  assert.equal(savingOf(state({ status: "signed-in" }), false), "saved");
  // Answers wait a quiet minute on the device before they are sent.
  assert.equal(savingOf(state({ status: "signed-in" }), true), "syncing");
  assert.equal(savingOf(state({ status: "signed-in", sync: "offline" }), true), "offline");
});

test("the banner: nothing while all is well, nor when the student closed Google's window", () => {
  for (const status of ["off", "signed-out", "signing-in", "starting", "signed-in", "deleting"] as const) {
    assert.equal(bannerOf(state({ status })), null, status);
  }
  assert.equal(bannerOf(state({ error: "closed" })), null);
  assert.equal(bannerOf(state({ status: "signed-in", error: "closed" })), null);
});

test("the banner: what the student must know, or still has to answer", () => {
  assert.deepEqual(bannerOf(state({ notice: "session-ended" })), {
    kind: "notice", notice: "session-ended", action: "sign-in"
  });
  assert.deepEqual(bannerOf(state({ notice: "account-deleted" })), {
    kind: "notice", notice: "account-deleted", action: null
  });
  assert.deepEqual(bannerOf(state({ error: "network" })), {
    kind: "error", error: "network", action: "retry"
  });
  assert.deepEqual(bannerOf(state({ status: "asking" })), { kind: "ask", action: "answer" });
  assert.deepEqual(bannerOf(state({ status: "deletion-pending", error: "network" })), {
    kind: "pending", action: "finish"
  });
});
