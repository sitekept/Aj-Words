import test from "node:test";
import assert from "node:assert/strict";
import { builtinLists } from "./builtin-vocabulary.ts";
import { MESSAGES, type Messages } from "./i18n/index.ts";
import { tagLabel } from "./tag-labels.ts";

const bundleTags = [
  ...new Set(builtinLists.flatMap((list) => list.items.flatMap((item) => item.tags ?? [])))
].sort();

test("French shows every tag as it is stored", () => {
  assert.ok(bundleTags.length > 0);
  for (const tag of bundleTags) {
    assert.equal(tagLabel(tag), tag);
    assert.equal(tagLabel(tag, MESSAGES.fr), tag);
  }
});

test("the table holds exactly the tags of the bundle", () => {
  assert.deepEqual(Object.keys(MESSAGES.fr.tags).sort(), bundleTags);
});

test("another dictionary's label is used", () => {
  const fake = {
    ...MESSAGES.fr,
    tags: { ...MESSAGES.fr.tags, nom: "NOM" }
  } as Messages;
  assert.equal(tagLabel("nom", fake), "NOM");
  assert.equal(tagLabel("verbe", fake), "verbe");
});

test("a tag the table does not know is shown as typed", () => {
  assert.equal(tagLabel("mon étiquette"), "mon étiquette");
  assert.equal(tagLabel("toString"), "toString");
  assert.equal(tagLabel("constructor", MESSAGES.fr), "constructor");
});
