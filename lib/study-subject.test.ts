import test from "node:test";
import assert from "node:assert/strict";
import { builtinListsFor, isListVisibleIn } from "./builtin-vocabulary.ts";
import {
  chooseSubject,
  findSubject,
  isSubjectId,
  mocksOf,
  subjectCards,
  subjectLabel,
  subjectOf,
  subjectsOf,
  type SubjectId
} from "./study-subject.ts";
import { MESSAGES } from "./i18n/index.ts";
import type { WordList } from "../types/vocabulary.ts";

const french = builtinListsFor("fr").filter((list) => isListVisibleIn(list, "fr"));
const hebrew = builtinListsFor("he").filter((list) => isListVisibleIn(list, "he"));

const local = (id: string, extra: Partial<WordList> = {}): WordList => ({
  id,
  title: `Titre ${id}`,
  items: [{ ...french[0].items[0], id: `${id}-1` }],
  testHistory: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...extra
});

const studied = (lists: WordList[], listId: string, at: string) =>
  lists.map((list) =>
    list.id === listId
      ? {
          ...list,
          items: list.items.map((item, index) =>
            index ? item : { ...item, attempts: 1, lastTestedAt: at }
          )
        }
      : list
  );

test("a list has the same subject in both languages", () => {
  const byId = new Map(french.map((list) => [list.id, list]));
  for (const list of hebrew) {
    assert.equal(subjectOf(list), subjectOf(byId.get(list.id)!), list.id);
  }
  assert.equal(subjectOf(hebrew.find((list) => list.id === "perso-micro-fpp")!), "course:micro-economie");
});

test("the subjects are those of the visible lists only", () => {
  assert.deepEqual(
    subjectsOf(french).map(({ id }) => id),
    [
      "amirnet",
      "yael",
      "course:comptabilite",
      "course:excel",
      "course:maths — mechina bar-ilan",
      "course:micro-economie",
      "course:oulpan",
      "course:statistiques"
    ]
  );
  const inHebrew = subjectsOf(hebrew, "he");
  assert.deepEqual(
    new Set(inHebrew.map(({ id }) => id)),
    new Set([
      "amirnet",
      "course:comptabilite",
      "course:excel",
      "course:micro-economie",
      "course:statistiques"
    ])
  );
  assert.equal(findSubject(hebrew, "yael"), null);
  assert.match(findSubject(hebrew, "course:micro-economie")!.name!, /\p{Script=Hebrew}/u);
});

test("a list made in the app has its own course, or joins the bundled one it names", () => {
  assert.equal(subjectOf(local("a", { course: "Physique" })), "course:physique");
  assert.equal(subjectOf(local("a", { course: "micro-economie" })), "course:micro-economie");
  const hebrewCourse = hebrew.find((list) => list.id === "perso-micro-fpp")!.course;
  assert.equal(subjectOf(local("a", { course: hebrewCourse })), "course:micro-economie");
  assert.equal(subjectOf(local("a", { exam: "yael" })), "yael");
  // Two lists without a course have nothing in common.
  assert.equal(subjectOf(local("a")), "list:a");
  assert.notEqual(subjectOf(local("a")), subjectOf(local("b")));
  assert.equal(findSubject([local("a")], "list:a")!.name, "Titre a");
});

test("labels: the dictionary for an exam, the course's name otherwise", () => {
  const label = (id: SubjectId) => subjectLabel(findSubject(french, id)!, MESSAGES.fr);
  assert.equal(label("course:micro-economie"), "Micro-économie");
  assert.ok(label("amirnet").length > 0);
});

test("stored ids are validated", () => {
  for (const id of ["amirnet", "yael", "course:x", "list:x"]) {
    assert.equal(isSubjectId(id), true, id);
  }
  for (const id of ["", "course:", "list: ", "perso", 3, null, `list:${"x".repeat(200)}`]) {
    assert.equal(isSubjectId(id), false, String(id));
  }
});

test("practice exams: AMIRNET, YAEL, micro and stats have some, the others none", () => {
  const ids = (id: SubjectId) => mocksOf(findSubject(french, id)!).map((mock) => mock.id);
  assert.deepEqual(ids("amirnet"), [
    "mock:amirnet:blanc-1",
    "mock:amirnet:blanc-2",
    "mock:amirnet:blanc-3"
  ]);
  assert.equal(ids("yael").length, 3);
  assert.equal(ids("course:micro-economie").length, 13);
  assert.equal(ids("course:statistiques").length, 6);
  assert.deepEqual(ids("course:comptabilite"), []);
  assert.equal(mocksOf(findSubject(french, "amirnet")!)[0].minutes, 24);
  // A list made in the app brings no practice exam by itself.
  assert.deepEqual(mocksOf(findSubject([local("a", { exam: "amirnet" })], "amirnet")!), []);
});

test("cards: each id once, no retired card, no unticked list", () => {
  const list = french[0];
  const copy = { ...list, id: "copy" };
  assert.equal(subjectCards([list, copy]).length, list.items.length);
  assert.deepEqual(subjectCards([list], [list.id]), []);
  const micro = findSubject(french, "course:micro-economie")!;
  assert.ok(micro.lists.some(({ items }) => items.some((item) => item.retired)));
  assert.ok(subjectCards(micro.lists).every(({ item }) => !item.retired));
});

test("the subject of a session is chosen by the student, never guessed", () => {
  // The trap: the first personal list is « Mots ilan Berenstein ».
  assert.equal(chooseSubject({ visibleLists: french, choice: "perso" }), null);
  assert.equal(
    chooseSubject({
      visibleLists: french,
      choice: "perso",
      planSubject: "course:micro-economie"
    }),
    "course:micro-economie"
  );
  assert.equal(
    chooseSubject({ visibleLists: french, choice: "perso", lastListId: "perso-micro-fpp" }),
    "course:micro-economie"
  );
  assert.equal(chooseSubject({ visibleLists: french, choice: "amirnet" }), "amirnet");
  // What was studied last beats what was merely opened, inside the choice.
  let lists = studied(french, "perso-stats-formes", "2026-12-20T10:00:00.000Z");
  lists = studied(lists, "amirnet-mots-01-v2", "2026-12-25T10:00:00.000Z");
  assert.equal(
    chooseSubject({ visibleLists: lists, choice: "perso", lastListId: "perso-micro-fpp" }),
    "course:statistiques"
  );
  assert.equal(chooseSubject({ visibleLists: lists }), "amirnet");
  // A plan about a subject the language hides does not count.
  assert.equal(
    chooseSubject({ visibleLists: hebrew, planSubject: "yael", choice: "amirnet" }),
    "amirnet"
  );
});
