import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  MOCK_EXAM_RUNS,
  buildMockExam,
  formatExamDuration,
  isMockExamId,
  mockExamId
} from "./mock-exams.ts";
import type { VocabularyItem, WordList } from "../types/vocabulary.ts";

const require = createRequire(import.meta.url);
const seed = require("./builtin-vocabulary-data.json") as Array<{
  id: string;
  title: string;
  exam?: string;
  section?: string;
  terms: Array<{ word: string; translation: string }>;
}>;

// The bundle, shaped as the app holds it (only the fields the module reads).
const lists = seed.map(
  (entry) =>
    ({
      id: entry.id,
      title: entry.title,
      exam: entry.exam,
      section: entry.section,
      items: entry.terms.map(
        (term, index) =>
          ({
            id: `${entry.id}-term-${String(index + 1).padStart(3, "0")}`,
            word: term.word,
            translation: term.translation
          }) as VocabularyItem
      ),
      testHistory: [],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z"
    }) as WordList
);

const sectionOf = (itemId: string, mock: NonNullable<ReturnType<typeof buildMockExam>>) =>
  lists.find((list) => list.id === mock.sourceListIds.get(itemId))?.section;

test("each exam has three mocks and a full exam", () => {
  for (const exam of ["amirnet", "yael"] as const) {
    for (const run of MOCK_EXAM_RUNS) {
      const mock = buildMockExam(exam, lists, run);
      assert.ok(mock, `${exam} ${run} is empty`);
      assert.equal(mock.id, mockExamId(exam, run));
      assert.ok(isMockExamId(mock.list.id));
      assert.equal(mock.list.exam, exam);
    }
  }
});

test("an AMIRNET mock follows the official order without reading comprehension: 18 questions, 24 minutes", () => {
  for (const run of ["blanc-1", "blanc-2", "blanc-3"] as const) {
    const mock = buildMockExam("amirnet", lists, run)!;
    const sections = mock.list.items.map((item) => sectionOf(item.id, mock));
    assert.deepEqual(sections, [
      ...Array(8).fill("completion"),
      ...Array(6).fill("restatement"),
      ...Array(4).fill("completion")
    ]);
    assert.equal(mock.totalSeconds, 24 * 60);
    assert.equal(mock.ordered, true);
  }
});

test("a YAEL mock is one series of 22 official questions, 55 s each", () => {
  for (const run of ["blanc-1", "blanc-2", "blanc-3"] as const) {
    const mock = buildMockExam("yael", lists, run)!;
    assert.equal(mock.list.items.length, 22);
    for (const item of mock.list.items) {
      assert.ok(
        ["completion", "restatement"].includes(sectionOf(item.id, mock) ?? ""),
        `${item.id} is not an official question type`
      );
    }
    assert.equal(mock.totalSeconds, 22 * 55);
  }
});

test("the three mocks of an exam share no question", () => {
  for (const exam of ["amirnet", "yael"] as const) {
    const seen = new Set<string>();
    for (const run of ["blanc-1", "blanc-2", "blanc-3"] as const) {
      for (const item of buildMockExam(exam, lists, run)!.list.items) {
        assert.ok(!seen.has(item.id), `${item.id} is in two ${exam} mocks`);
        seen.add(item.id);
      }
    }
  }
});

test("a mock is the same exam every time", () => {
  const first = buildMockExam("yael", lists, "blanc-2")!.list.items.map((item) => item.id);
  const second = buildMockExam("yael", lists, "blanc-2")!.list.items.map((item) => item.id);
  assert.deepEqual(first, second);
});

test("the full exam holds every card of the exam, each mapped to its list", () => {
  for (const exam of ["amirnet", "yael"] as const) {
    const mock = buildMockExam(exam, lists, "complet")!;
    const expected = lists
      .filter((list) => list.exam === exam)
      .reduce((sum, list) => sum + list.items.length, 0);
    assert.equal(mock.list.items.length, expected);
    assert.equal(new Set(mock.list.items.map((item) => item.id)).size, expected);
    for (const item of mock.list.items) {
      const source = lists.find((list) => list.id === mock.sourceListIds.get(item.id));
      assert.ok(source?.items.some((candidate) => candidate.id === item.id));
    }
    assert.equal(mock.ordered, false);
  }
});

test("the full AMIRNET exam runs at the official pace of each section", () => {
  const mock = buildMockExam("amirnet", lists, "complet")!;
  const restatements = mock.list.items.filter(
    (item) => sectionOf(item.id, mock) === "restatement"
  ).length;
  const others = mock.list.items.length - restatements;
  assert.equal(mock.totalSeconds, others * 60 + restatements * 120);
});

test("an exam without lists has no mock", () => {
  assert.equal(buildMockExam("amirnet", [], "blanc-1"), null);
});

test("durations read in minutes, then hours", () => {
  assert.equal(formatExamDuration(1440), "24 min");
  assert.equal(formatExamDuration(1210), "21 min");
  assert.equal(formatExamDuration(3600), "1 h");
  assert.equal(formatExamDuration(20000), "5 h 34");
});

test("AMIRNET mock parts are timed separately, like the real exam", () => {
  const mock = buildMockExam("amirnet", lists, "blanc-1")!;
  assert.deepEqual(
    mock.sections.map(({ count, seconds }) => [count, seconds]),
    [
      [4, 240],
      [4, 240],
      [3, 360],
      [3, 360],
      [4, 240]
    ]
  );
  assert.equal(
    mock.sections.reduce((sum, section) => sum + section.count, 0),
    mock.list.items.length
  );
});

test("a YAEL mock is one timed part; the full exam one part per kind of list", () => {
  assert.equal(buildMockExam("yael", lists, "blanc-3")!.sections.length, 1);
  const full = buildMockExam("amirnet", lists, "complet")!;
  assert.deepEqual(
    full.sections.map((section) => section.label),
    ["Mots", "Connecteurs", "Phrases à compléter", "Reformulation"]
  );
  assert.equal(
    full.sections.reduce((sum, section) => sum + section.count, 0),
    full.list.items.length
  );
});

test("a list copied from another adds no question: card ids are asked once", () => {
  const copies = lists
    .filter((list) => list.exam === "amirnet")
    .map((list) => ({ ...list, id: `${list.id}-copy`, title: `${list.title} (copie locale)` }));
  for (const run of MOCK_EXAM_RUNS) {
    const alone = buildMockExam("amirnet", lists, run)!;
    const doubled = buildMockExam("amirnet", [...lists, ...copies], run)!;
    assert.deepEqual(
      doubled.list.items.map((item) => item.id),
      alone.list.items.map((item) => item.id)
    );
    assert.equal(doubled.totalSeconds, alone.totalSeconds);
  }
});
