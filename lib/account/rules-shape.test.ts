// firestore.rules cannot import model.ts, and its real tests need the emulator
// (firestore-tests/, not run by npm test). This one only compares the two
// texts: the same fields, the same limits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { builtinListsFor } from "../builtin-vocabulary.ts";
import { MAX_DAY_COUNT, MAX_DAY_LISTS, MAX_DAY_SECONDS } from "./day-counter.ts";
import * as model from "./model.ts";
import { SUBCOLLECTIONS } from "./sync.ts";

const rules = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
const body = (name: string) => {
  const start = rules.indexOf(`function ${name}(`);
  assert.ok(start > 0, name);
  return rules.slice(start, rules.indexOf(";", start));
};
const fields = (name: string) =>
  [...body(name).match(/hasFields\(data, \[([^\]]*)\]/)![1].matchAll(/'(\w+)'/g)].map((match) => match[1]).sort();

test("the fields of each document are those of model.ts", () => {
  const profile: Required<model.ProfileDoc> = { firstName: "", locale: "fr", createdAt: "", lastSeenAt: "", known: 0, missed: 0, plan: "" };
  const progress: Required<model.ProgressDoc> = { cards: "", updatedAt: null };
  const device: Required<model.DeviceDoc> = { token: "", tz: "", hour: 9, locale: "fr", updatedAt: "" };
  const report: Required<model.ReportDoc> = { listId: "", cardId: "", answer: "", why: "", updatedAt: "" };
  assert.deepEqual(fields("isProfile"), Object.keys(profile).sort());
  assert.deepEqual(fields("isProgress"), Object.keys(progress).sort());
  assert.deepEqual(fields("isDay"), Object.keys(model.emptyDay("2026-12-31")).sort());
  assert.deepEqual(fields("isDevice"), Object.keys(device).sort());
  assert.deepEqual(fields("isReport"), Object.keys(report).sort());
});

test("the limits are those of the code", () => {
  const has = (name: string, text: string) => assert.ok(body(name).includes(text), text);
  has("isProfile", `isText(data.firstName, ${model.MAX_FIRST_NAME})`);
  has("isProfile", `isText(data.plan, ${model.MAX_PLAN_LENGTH})`);
  has("isProgress", `isText(data.cards, ${model.MAX_CARDS_LENGTH})`);
  has("isDay", `isCount(data.answers, ${MAX_DAY_COUNT})`);
  has("isDay", `isCount(data.seconds, ${MAX_DAY_SECONDS})`);
  has("isDay", `data.lists.size() <= ${MAX_DAY_LISTS}`);
  has("isDay", `data.missed.size() <= ${model.MAX_MISSED_CARDS}`);
  has("isDay", `data.scores.size() <= ${model.MAX_SCORES}`);
});

test("every subcollection has its rule, every bundled list an accepted name", () => {
  for (const name of SUBCOLLECTIONS) {
    assert.ok(rules.includes(`match /${name}/{`), name);
  }
  const pattern = new RegExp(rules.match(/listId\.matches\('([^']+)'\)/)![1]);
  for (const { id } of builtinListsFor("fr")) {
    assert.match(id, pattern);
  }
  assert.ok(builtinListsFor("fr").length <= MAX_DAY_LISTS - 1);
});
