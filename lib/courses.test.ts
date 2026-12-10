import test from "node:test";
import assert from "node:assert/strict";
import {
  COURSE_MAX_LENGTH,
  groupListsByCourse,
  listCourses,
  normalizeCourse,
  resolveCourse
} from "./courses.ts";

test("normalizeCourse trims, collapses spaces and drops empty values", () => {
  assert.equal(normalizeCourse("  Maths   mechina "), "Maths mechina");
  assert.equal(normalizeCourse(""), undefined);
  assert.equal(normalizeCourse("   "), undefined);
  assert.equal(normalizeCourse(undefined), undefined);
  assert.equal(normalizeCourse(null), undefined);
  assert.equal(normalizeCourse(42), undefined);
});

test("normalizeCourse caps the length", () => {
  const course = normalizeCourse("x".repeat(COURSE_MAX_LENGTH + 20));
  assert.equal(course?.length, COURSE_MAX_LENGTH);
});

test("groupListsByCourse sorts courses, then lists without one", () => {
  const groups = groupListsByCourse([
    { id: "a", course: "Physique" },
    { id: "b" },
    { id: "c", course: "Maths" },
    { id: "d", course: "Physique" },
    { id: "e", course: "  " }
  ]);

  assert.deepEqual(
    groups.map((group) => [group.course, group.lists.map((list) => list.id)]),
    [
      ["Maths", ["c"]],
      ["Physique", ["a", "d"]],
      [null, ["b", "e"]]
    ]
  );
});

test("case, accents and spacing do not split a course", () => {
  const groups = groupListsByCourse([
    { id: "a", course: "Économie" },
    { id: "b", course: "economie" },
    { id: "c", course: "ÉCONOMIE " }
  ]);

  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].lists.map((list) => list.id), ["a", "b", "c"]);
});

test("a group's spelling does not depend on the order of its lists", () => {
  const lists = [
    { course: "physique" },
    { course: "Physique" },
    { course: "Économie" },
    { course: "economie" },
    { course: "economie" }
  ];
  const spellings = (input: typeof lists) =>
    groupListsByCourse(input).map((group) => group.course);

  // Tie → capitals first; otherwise the most used spelling.
  assert.deepEqual(spellings(lists), ["economie", "Physique"]);
  assert.deepEqual(spellings([...lists].reverse()), ["economie", "Physique"]);
});

test("resolveCourse takes the spelling already in use", () => {
  assert.equal(resolveCourse(" physique ", ["Maths", "Physique"]), "Physique");
  assert.equal(resolveCourse("economie", ["Économie"]), "Économie");
  assert.equal(resolveCourse("Chimie", ["Maths"]), "Chimie");
  assert.equal(resolveCourse("   ", ["Maths"]), undefined);
  assert.equal(resolveCourse(undefined, []), undefined);
});

test("numbers in course names sort naturally", () => {
  const groups = groupListsByCourse([
    { course: "Maths 10" },
    { course: "Maths 2" }
  ]);
  assert.deepEqual(groups.map((group) => group.course), ["Maths 2", "Maths 10"]);
});

test("no list, or no course at all, gives no course group", () => {
  assert.deepEqual(groupListsByCourse([]), []);
  assert.deepEqual(
    groupListsByCourse([{ id: "a" }]).map((group) => group.course),
    [null]
  );
});

test("listCourses gives each course once, alphabetically", () => {
  assert.deepEqual(
    listCourses([
      { course: "Physique" },
      { course: "maths" },
      { course: "Maths" },
      {}
    ]),
    // One spelling per course: capitals win a tie.
    ["Maths", "Physique"]
  );
});
