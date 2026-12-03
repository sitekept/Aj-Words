import test from "node:test";
import assert from "node:assert/strict";
import {
  LIST_SECTIONS,
  LIST_SECTION_INFO,
  groupListsBySection,
  isListSection,
  normalizeListSection
} from "./list-sections.ts";

test("every section has a French label and description", () => {
  for (const section of LIST_SECTIONS) {
    assert.ok(LIST_SECTION_INFO[section].label.trim());
    assert.ok(LIST_SECTION_INFO[section].description.trim());
  }
});

test("only known sections pass the guard", () => {
  assert.equal(isListSection("completion"), true);
  assert.equal(isListSection("Completion"), false);
  assert.equal(isListSection(undefined), false);
  assert.equal(normalizeListSection("restatement"), "restatement");
  assert.equal(normalizeListSection("grammar"), undefined);
});

test("groups follow LIST_SECTIONS order, keep list order, and end with the unsectioned", () => {
  const lists = [
    { id: "a", section: "completion" },
    { id: "b" },
    { id: "c", section: "vocabulary" },
    { id: "d", section: "completion" },
    { id: "e", section: "nope" }
  ];
  const groups = groupListsBySection(lists);
  assert.deepEqual(
    groups.map((group) => [group.section, group.lists.map((list) => list.id)]),
    [
      ["vocabulary", ["c"]],
      ["completion", ["a", "d"]],
      [null, ["b", "e"]]
    ]
  );
});

test("empty input gives no groups", () => {
  assert.deepEqual(groupListsBySection([]), []);
});
