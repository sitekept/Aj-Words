import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXAMS } from "./exams.ts";
import {
  MOCK_EXAM_BLUEPRINT,
  MOCK_SCORE_MAX,
  MOCK_SCORE_MIN,
  buildMockExam,
  estimateMockScore,
  mockExamDurationMs,
  mockExamLabel,
  mockExamLength
} from "./mock-exam.ts";

/** mulberry32: a tiny deterministic PRNG for reproducible draws. */
const seeded = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

type Item = { id: string; word: string; translation: string };
type List = { id: string; exam?: string; section?: string; items: Item[] };

const makeList = (id: string, exam: string, section: string, size: number): List => ({
  id,
  exam,
  section,
  items: Array.from({ length: size }, (_, index) => ({
    id: `${id}-term-${index + 1}`,
    word: `w${index + 1}`,
    translation: `t${index + 1}`
  }))
});

const library = (): List[] => [
  makeList("a-comp-1", "amirnet", "completion", 10),
  makeList("a-comp-2", "amirnet", "completion", 10),
  makeList("a-rest", "amirnet", "restatement", 12),
  makeList("a-voc", "amirnet", "vocabulary", 30),
  makeList("a-conn", "amirnet", "connectors", 20),
  makeList("y-comp", "yael", "completion", 30),
  makeList("y-rest", "yael", "restatement", 12),
  makeList("y-voc", "yael", "vocabulary", 30),
  makeList("y-conn", "yael", "connectors", 20)
];

const sectionsOf = (questions: { section: string }[]) =>
  questions.map((question) => question.section);

const expectedSections = (exam: "amirnet" | "yael") =>
  MOCK_EXAM_BLUEPRINT[exam].flatMap((slot) =>
    Array.from({ length: slot.count }, () => slot.section)
  );

test("blueprint totals: AMIRNET 20 questions, YAEL 22 (one YAEL series)", () => {
  assert.equal(mockExamLength("amirnet"), 20);
  assert.equal(mockExamLength("yael"), 22);
  assert.equal(mockExamLength("yael"), EXAMS.yael.seriesLength);
  for (const exam of ["amirnet", "yael"] as const) {
    assert.deepEqual(
      MOCK_EXAM_BLUEPRINT[exam].map((slot) => slot.section),
      ["completion", "restatement", "vocabulary", "connectors"]
    );
  }
});

test("a full exam follows the blueprint: sections in order, right counts", () => {
  for (const exam of ["amirnet", "yael"] as const) {
    const questions = buildMockExam(library(), exam, seeded(1));
    assert.equal(questions.length, mockExamLength(exam));
    assert.deepEqual(sectionsOf(questions), expectedSections(exam));
  }
});

test("only the requested exam's lists are drawn, and each question names its list", () => {
  const lists = library();
  const byId = new Map(lists.map((list) => [list.id, list]));
  for (const exam of ["amirnet", "yael"] as const) {
    for (const question of buildMockExam(lists, exam, seeded(7))) {
      const list = byId.get(question.listId);
      assert.ok(list);
      assert.equal(list.exam, exam);
      assert.equal(list.section, question.section);
      assert.ok(list.items.includes(question.item));
    }
  }
});

test("seeded draws are deterministic, and another seed draws another exam", () => {
  const ids = (seed: number) =>
    buildMockExam(library(), "amirnet", seeded(seed)).map((q) => q.item.id);
  assert.deepEqual(ids(42), ids(42));
  assert.notDeepEqual(ids(42), ids(43));
});

test("no item id is ever repeated, across many seeds", () => {
  // The same card listed twice (two lists sharing an id) is drawn once at most.
  const lists = library();
  lists.push({ ...lists[0], id: "a-comp-dup" });
  for (let seed = 0; seed < 200; seed += 1) {
    const ids = buildMockExam(lists, "amirnet", seeded(seed)).map((q) => q.item.id);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test("draws are spread over the whole pool, not just its head", () => {
  const seenIds = new Set<string>();
  for (let seed = 0; seed < 100; seed += 1) {
    for (const question of buildMockExam(library(), "amirnet", seeded(seed))) {
      if (question.section === "completion") seenIds.add(question.item.id);
    }
  }
  assert.equal(seenIds.size, 20);
});

test("a short section gives all it has and is topped up from the other sections", () => {
  const lists = library().map((list) =>
    list.id === "a-rest" ? makeList("a-rest", "amirnet", "restatement", 1) : list
  );
  for (let seed = 0; seed < 50; seed += 1) {
    const questions = buildMockExam(lists, "amirnet", seeded(seed));
    assert.equal(questions.length, 20);
    const sections = sectionsOf(questions);
    assert.equal(sections.filter((s) => s === "restatement").length, 1);
    // Topped-up cards keep their own section, so the blueprint order holds.
    const order = ["completion", "restatement", "vocabulary", "connectors"];
    const ranks = sections.map((s) => order.indexOf(s));
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
    assert.equal(new Set(questions.map((q) => q.item.id)).size, 20);
  }
});

test("a missing section is topped up too; too few cards overall gives them all", () => {
  const noRestatement = library().filter((list) => list.id !== "a-rest");
  assert.equal(buildMockExam(noRestatement, "amirnet", seeded(3)).length, 20);

  const tiny = [
    makeList("a-comp", "amirnet", "completion", 2),
    makeList("a-voc", "amirnet", "vocabulary", 3)
  ];
  const questions = buildMockExam(tiny, "amirnet", seeded(3));
  assert.equal(questions.length, 5);
  assert.deepEqual(sectionsOf(questions), [
    "completion",
    "completion",
    "vocabulary",
    "vocabulary",
    "vocabulary"
  ]);
});

test("unusable cards and lists outside the blueprint are skipped", () => {
  const lists: List[] = [
    {
      id: "a-comp",
      exam: "amirnet",
      section: "completion",
      items: [
        { id: "ok", word: "w", translation: "t" },
        { id: "no-word", word: "  ", translation: "t" },
        { id: "no-translation", word: "w", translation: "" }
      ]
    },
    { ...makeList("no-section", "amirnet", "", 5), section: undefined },
    makeList("bad-section", "amirnet", "grammar", 5),
    makeList("other-exam", "psychometric", "completion", 5)
  ];
  const questions = buildMockExam(lists, "amirnet", seeded(9));
  assert.deepEqual(
    questions.map((q) => q.item.id),
    ["ok"]
  );
});

test("an empty library, or one without the exam, gives []", () => {
  assert.deepEqual(buildMockExam([], "amirnet"), []);
  assert.deepEqual(
    buildMockExam(library().filter((list) => list.exam === "yael"), "amirnet"),
    []
  );
});

test("a misbehaving random (1, NaN, negative) still gives a valid exam", () => {
  for (const value of [1, Number.NaN, -1, 0, 0.9999999999]) {
    const questions = buildMockExam(library(), "yael", () => value);
    assert.equal(questions.length, 22);
    assert.equal(new Set(questions.map((q) => q.item.id)).size, 22);
  }
});

test("duration sums each question's official pace (AMIRNET restatement is 120 s)", () => {
  const amirnet = buildMockExam(library(), "amirnet", seeded(5));
  // 8 completion + 5 vocabulary + 3 connectors at 60 s, 4 restatement at 120 s.
  assert.equal(mockExamDurationMs("amirnet", amirnet), (16 * 60 + 4 * 120) * 1000);
  const yael = buildMockExam(library(), "yael", seeded(5));
  assert.equal(mockExamDurationMs("yael", yael), 22 * 55 * 1000);
  assert.equal(mockExamDurationMs("amirnet", []), 0);
  assert.equal(
    mockExamDurationMs("amirnet", [{ section: "restatement" }, { section: null }, {}]),
    (120 + 60 + 60) * 1000
  );
});

test("estimateMockScore maps the raw score linearly onto 50–150", () => {
  assert.equal(MOCK_SCORE_MIN, 50);
  assert.equal(MOCK_SCORE_MAX, 150);
  assert.equal(estimateMockScore(0, 20), 50);
  assert.equal(estimateMockScore(20, 20), 150);
  assert.equal(estimateMockScore(10, 20), 100);
  assert.equal(estimateMockScore(1, 3), 83); // 33.33… rounds down
  assert.equal(estimateMockScore(2, 3), 117); // 66.66… rounds up
  assert.equal(estimateMockScore(1, 8), 63); // 12.5 rounds half up
});

test("estimateMockScore is safe on degenerate input", () => {
  assert.equal(estimateMockScore(0, 0), 50);
  assert.equal(estimateMockScore(5, 0), 50);
  assert.equal(estimateMockScore(5, -3), 50);
  assert.equal(estimateMockScore(Number.NaN, 20), 50);
  assert.equal(estimateMockScore(10, Number.NaN), 50);
  assert.equal(estimateMockScore(Number.POSITIVE_INFINITY, 20), 50);
  assert.equal(estimateMockScore(10, Number.POSITIVE_INFINITY), 50);
  assert.equal(estimateMockScore(25, 20), 150);
  assert.equal(estimateMockScore(-4, 20), 50);
});

test("mockExamLabel names the exam in French", () => {
  assert.equal(mockExamLabel("amirnet"), "Examen de test — AMIRNET");
  assert.equal(mockExamLabel("yael"), "Examen de test — YAEL");
});

test("the real bundle gives a full-length exam for both exams", () => {
  const raw = JSON.parse(
    readFileSync(new URL("./builtin-vocabulary-data.json", import.meta.url), "utf8")
  ) as Array<{
    id: string;
    exam?: string;
    section?: string;
    terms?: Array<{ word: string; translation: string }>;
  }>;
  const lists: List[] = raw.map((entry) => ({
    id: entry.id,
    exam: entry.exam,
    section: entry.section,
    items: (entry.terms ?? []).map((term, index) => ({
      id: `${entry.id}-term-${String(index + 1).padStart(3, "0")}`,
      word: term.word,
      translation: term.translation
    }))
  }));

  for (const exam of ["amirnet", "yael"] as const) {
    for (let seed = 0; seed < 20; seed += 1) {
      const questions = buildMockExam(lists, exam, seeded(seed));
      assert.equal(questions.length, mockExamLength(exam));
      // The bundle has enough cards in every section: no top-up needed.
      assert.deepEqual(sectionsOf(questions), expectedSections(exam));
      assert.equal(new Set(questions.map((q) => q.item.id)).size, questions.length);
    }
  }
});
