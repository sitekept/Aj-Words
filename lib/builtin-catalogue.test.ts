import test from "node:test";
import assert from "node:assert/strict";
import {
  compileBuiltinLists,
  createBuiltinCatalogue,
  hasLocaleVersion,
  isListVisibleWith,
  resolveBuiltinEntry,
  validBuiltinEntries,
  type BuiltinVocabularyEntry
} from "./builtin-catalogue.ts";
import {
  builtinLists,
  builtinListsFor,
  getBuiltinList,
  isBuiltinListId,
  isListVisibleIn
} from "./builtin-vocabulary.ts";

// The bundled lists in two languages (lib/builtin-catalogue.ts). The
// resolution is proved on a small fixture catalogue, so that it does not move
// with the content; the last two tests look at the real bundle.

const FIXTURE: BuiltinVocabularyEntry[] = [
  {
    id: "fx-amirnet",
    title: "Amirnet — Fixture",
    language: "Anglais / Français",
    exam: "amirnet",
    section: "vocabulary",
    he: { title: "אמירנט — בדיקה", language: "אנגלית / עברית" },
    terms: [
      {
        word: "ability",
        translation: "capacité, aptitude",
        note: "héb. : יכולת",
        tags: ["nom"],
        he: { translation: "יכולת, כישרון", note: "" }
      },
      {
        word: "hence",
        translation: "donc",
        tags: ["conséquence"],
        altAnswers: ["par conséquent"],
        he: { translation: "לכן", altAnswers: [] }
      },
      {
        word: "yet",
        translation: "pourtant",
        he: { translation: "אולם", altAnswers: ["עם זאת"], example: "Yet it moves." }
      },
      // No Hebrew block: the card keeps its French content in Hebrew.
      { word: "thus", translation: "ainsi" }
    ]
  },
  {
    id: "fx-yael",
    title: "YAEL — Fixture",
    language: "Hébreu / Français",
    exam: "yael",
    section: "connectors",
    terms: [
      { word: "אולם", translation: "cependant" },
      { word: "לכן", translation: "donc" },
      { word: "אף על פי כן", translation: "néanmoins" },
      { word: "כלומר", translation: "c'est-à-dire" }
    ]
  },
  {
    id: "fx-course",
    title: "Compta — Fixture",
    language: "Hébreu / Français",
    exam: null,
    section: "vocabulary",
    course: "Comptabilité",
    he: { title: "חשבונאות — בדיקה", course: "חשבונאות", language: "עברית / עברית" },
    terms: [
      {
        word: "נכס",
        translation: "Ressource contrôlée par l'entreprise",
        note: "Actif",
        he: { translation: "משאב בשליטת החברה", note: "" }
      },
      {
        word: "ח: קופה / ז: הון",
        translation: "Apport en espèces",
        distractors: ["ח: הון / ז: קופה", "ח: קופה / ז: ספקים", "ח: ספקים / ז: קופה"],
        he: {
          translation: "הפקדת מזומן",
          distractors: ["ח: הון / ז: קופה", "ח: ספקים / ז: קופה", "ח: קופה / ז: ספקים"]
        }
      }
    ]
  }
];

const catalogue = createBuiltinCatalogue(FIXTURE);
const contentOf = (list: { items: Array<Record<string, unknown>> }) =>
  list.items.map(({ id, word, translation, note, example, altAnswers, tags, distractors }) => ({
    id,
    word,
    translation,
    note,
    example,
    altAnswers,
    tags,
    distractors
  }));

test("French reads the entry as it is, whatever its Hebrew blocks", () => {
  const french = catalogue.get("fx-amirnet", "fr");
  assert.ok(french);
  assert.equal(french.title, "Amirnet — Fixture");
  assert.equal(french.language, "Anglais / Français");
  assert.equal(french.items[0].translation, "capacité, aptitude");
  assert.equal(french.items[0].note, "héb. : יכולת");
  assert.deepEqual(french.items[1].altAnswers, ["par conséquent"]);
  assert.equal(french.items[2].example, undefined);
  // Same object as the default (French).
  assert.equal(catalogue.get("fx-amirnet"), french);
  // A `he` block never reaches a compiled list.
  assert.equal(JSON.stringify(catalogue.listsFor("fr")).includes('"he"'), false);
  assert.equal(JSON.stringify(catalogue.listsFor("he")).includes('"he"'), false);
});

test("Hebrew puts the he fields over the French ones", () => {
  const hebrew = catalogue.get("fx-amirnet", "he");
  assert.ok(hebrew);
  assert.equal(hebrew.title, "אמירנט — בדיקה");
  assert.equal(hebrew.language, "אנגלית / עברית");
  assert.equal(hebrew.items[0].word, "ability");
  assert.equal(hebrew.items[0].translation, "יכולת, כישרון");
  assert.equal(hebrew.items[2].translation, "אולם");
  assert.deepEqual(hebrew.items[2].altAnswers, ["עם זאת"]);
  assert.equal(hebrew.items[2].example, "Yet it moves.");
  // A term without a block keeps its French content.
  assert.equal(hebrew.items[3].translation, "ainsi");

  const course = catalogue.get("fx-course", "he");
  assert.ok(course);
  assert.equal(course.course, "חשבונאות");
  assert.equal(course.title, "חשבונאות — בדיקה");
  assert.deepEqual(course.items[1].distractors, [
    "ח: הון / ז: קופה",
    "ח: ספקים / ז: קופה",
    "ח: קופה / ז: ספקים"
  ]);
});

test('"" and [] in a he block remove the field from the Hebrew card', () => {
  const hebrew = catalogue.get("fx-amirnet", "he");
  assert.ok(hebrew);
  assert.equal("note" in hebrew.items[0], false, "note: \"\" removes the note");
  assert.equal("altAnswers" in hebrew.items[1], false, "altAnswers: [] removes them");
  const course = catalogue.get("fx-course", "he");
  assert.equal("note" in (course?.items[0] ?? {}), false);
  // …in Hebrew only.
  assert.equal(catalogue.get("fx-amirnet", "fr")?.items[0].note, "héb. : יכולת");
});

test("tags are never localized", () => {
  const entries: BuiltinVocabularyEntry[] = [
    {
      ...FIXTURE[0],
      terms: [
        {
          word: "hence",
          translation: "donc",
          tags: ["conséquence"],
          he: { translation: "לכן", tags: ["תוצאה"] } as never
        }
      ]
    }
  ];
  const [hebrew] = compileBuiltinLists(entries, "he");
  assert.deepEqual(hebrew.items[0].tags, ["conséquence"]);
  assert.equal(hebrew.items[0].translation, "לכן");
});

test("a value that is neither text nor a list keeps the French field", () => {
  const entries = [
    {
      ...FIXTURE[0],
      he: { title: 42 },
      terms: [{ word: "hence", translation: "donc", he: { translation: null, note: 3 } }]
    }
  ] as unknown as BuiltinVocabularyEntry[];
  const [hebrew] = compileBuiltinLists(entries, "he");
  assert.equal(hebrew.title, "Amirnet — Fixture");
  assert.equal(hebrew.items[0].translation, "donc");
  assert.equal(hebrew.items[0].note, undefined);
});

test("card ids, order and count never depend on the language", () => {
  for (const entry of FIXTURE) {
    const french = catalogue.get(entry.id, "fr");
    const hebrew = catalogue.get(entry.id, "he");
    assert.ok(french && hebrew);
    assert.deepEqual(
      hebrew.items.map((item) => item.id),
      french.items.map((item) => item.id)
    );
    assert.equal(hebrew.id, french.id);
    assert.equal(hebrew.exam, french.exam);
    assert.equal(hebrew.section, french.section);
    assert.equal(hebrew.createdAt, french.createdAt);
    assert.equal(hebrew.updatedAt, french.updatedAt);
    // Fresh cards in both: progress is never part of the content.
    for (const [index, item] of hebrew.items.entries()) {
      const { word, translation, note, example, altAnswers, distractors, ...rest } = item;
      const frenchItem = french.items[index];
      const {
        word: _w,
        translation: _t,
        note: _n,
        example: _e,
        altAnswers: _a,
        distractors: _d,
        ...frenchRest
      } = frenchItem;
      void [word, translation, note, example, altAnswers, distractors, _w, _t, _n, _e, _a, _d];
      assert.deepEqual(rest, frenchRest);
    }
  }
  assert.deepEqual(
    catalogue.listsFor("he").map((list) => list.id),
    catalogue.listsFor("fr").map((list) => list.id)
  );
});

test("every language holds every bundled list; a list without a version is its French self", () => {
  assert.equal(catalogue.listsFor("he").length, FIXTURE.length);
  assert.deepEqual(contentOf(catalogue.get("fx-yael", "he")!), contentOf(catalogue.get("fx-yael", "fr")!));
  assert.deepEqual(catalogue.get("fx-yael", "he"), catalogue.get("fx-yael", "fr"));
});

test("has never depends on the language; hasVersion tells what is shown", () => {
  assert.equal(catalogue.has("fx-yael"), true);
  assert.equal(catalogue.has("local-list"), false);
  assert.equal(catalogue.hasVersion("fx-yael", "fr"), true);
  assert.equal(catalogue.hasVersion("fx-yael", "he"), false);
  assert.equal(catalogue.hasVersion("fx-amirnet", "he"), true);
  assert.equal(catalogue.hasVersion("local-list", "he"), false);
  assert.equal(hasLocaleVersion({ he: {} }, "he"), true);
  assert.equal(hasLocaleVersion({ he: [] }, "he"), false);
  assert.equal(hasLocaleVersion({}, "fr"), true);
});

test("visibility: French shows everything, Hebrew the lists with a version, local lists always", () => {
  for (const id of ["fx-amirnet", "fx-yael", "fx-course", "local-list"]) {
    assert.equal(isListVisibleWith(catalogue, { id }, "fr"), true, id);
  }
  assert.equal(isListVisibleWith(catalogue, { id: "fx-amirnet" }, "he"), true);
  assert.equal(isListVisibleWith(catalogue, { id: "fx-course" }, "he"), true);
  assert.equal(isListVisibleWith(catalogue, { id: "fx-yael" }, "he"), false);
  assert.equal(isListVisibleWith(catalogue, { id: "local-list" }, "he"), true);
});

test("resolveBuiltinEntry keeps the raw shape and drops the he blocks", () => {
  const resolved = resolveBuiltinEntry(FIXTURE[0], "he");
  assert.equal("he" in resolved, false);
  assert.equal(resolved.terms?.some((term) => "he" in term), false);
  assert.equal(resolved.terms?.length, FIXTURE[0].terms?.length);
  assert.equal(resolved.id, "fx-amirnet");
  // The entry itself is untouched.
  assert.ok(FIXTURE[0].he);
  assert.ok(FIXTURE[0].terms?.[0].he);
});

test("a malformed data file degrades to no lists, never a crash", () => {
  assert.deepEqual(validBuiltinEntries({ not: "an array" }), []);
  assert.deepEqual(validBuiltinEntries([null, 3, { title: "no id" }]), []);
  assert.equal(createBuiltinCatalogue([]).listsFor("he").length, 0);
});

test("the real bundle: every list in both languages, French by default", () => {
  assert.equal(builtinLists.length, 66);
  assert.equal(builtinListsFor().length, 66);
  assert.equal(builtinListsFor("fr"), builtinLists);
  assert.deepEqual(
    builtinListsFor("he").map((list) => list.id),
    builtinLists.map((list) => list.id)
  );
  // YAEL teaches Hebrew to those who do not speak it: it has no Hebrew
  // version, so its Hebrew self is its French self and the Hebrew library
  // hides it.
  assert.deepEqual(getBuiltinList("yael-mots-v2", "he"), getBuiltinList("yael-mots-v2"));
  assert.equal(getBuiltinList("yael-mots-v2"), getBuiltinList("yael-mots-v2", "fr"));
  assert.equal(isBuiltinListId("yael-mots-v2"), true);
  assert.equal(isBuiltinListId("not-a-list"), false);
  assert.equal(isListVisibleIn({ id: "yael-mots-v2" }, "fr"), true);
  assert.equal(isListVisibleIn({ id: "yael-mots-v2" }, "he"), false);
  // AMIRNET and the course lists have one; a local list is always shown.
  assert.equal(isListVisibleIn({ id: "amirnet-mots-01-v2" }, "he"), true);
  assert.equal(isListVisibleIn({ id: "some-local-list" }, "he"), true);
});

test("the real bundle: the Hebrew library is AMIRNET and the courses", () => {
  const hebrew = builtinListsFor("he");
  const shown = hebrew.filter((list) => isListVisibleIn(list, "he"));
  const hidden = hebrew.filter((list) => !isListVisibleIn(list, "he"));

  assert.equal(shown.length, 37);
  assert.equal(shown.filter((list) => list.exam === "amirnet").length, 9);
  assert.equal(shown.filter((list) => list.exam === undefined).length, 28);
  // An exam is shown whole or not at all: the mock exams draw from every list.
  assert.equal(shown.some((list) => list.exam === "yael"), false);
  assert.deepEqual(
    hidden.map((list) => list.id).sort(),
    [
      // Retired whole: hidden in both languages, progress kept.
      "perso-micro-monopole",
      // The ulpan lists teach Hebrew to French speakers, like YAEL.
      "perso-oulpan-adjectifs",
      "perso-oulpan-avoir",
      "perso-oulpan-classe",
      "perso-oulpan-confusions",
      "perso-oulpan-determinants",
      "perso-oulpan-famille",
      "perso-oulpan-lieux",
      "perso-oulpan-maison",
      "perso-oulpan-nombres",
      "perso-oulpan-papiers-metiers",
      "perso-oulpan-petits-mots",
      "perso-oulpan-pluriels",
      "perso-oulpan-present",
      "perso-oulpan-saluer",
      "perso-oulpan-table",
      "perso-oulpan-temps",
      "perso-oulpan-verbes",
      "perso-oulpan-ville",
      // Off the statistics course: retired whole too.
      "perso-stats-probabilites",
      "perso-stats-sigma",
      "yael-completion-01-v2",
      "yael-completion-02-v2",
      "yael-milot-kishur-v2",
      "yael-mots-ilan-berenstein",
      "yael-mots-v2",
      "yael-nisuach-01-v2",
      "yael-nisuach-02-v2",
      "yael-verbes-v2"
    ]
  );

  // The same cards under the same ids — progress is stored by id, so it
  // follows the learner from one language to the other — with another answer.
  const french = getBuiltinList("amirnet-mots-01-v2", "fr")!;
  const inHebrew = getBuiltinList("amirnet-mots-01-v2", "he")!;
  assert.equal(inHebrew.title, "אמירנט — מילים 1");
  assert.deepEqual(
    inHebrew.items.map((item) => item.id),
    french.items.map((item) => item.id)
  );
  assert.deepEqual(
    inHebrew.items.map((item) => item.word),
    french.items.map((item) => item.word)
  );
  assert.equal(
    inHebrew.items.every((item, index) => item.translation !== french.items[index].translation),
    true
  );
  assert.equal(
    inHebrew.items.every((item) => /[\u0590-\u05ff]/.test(item.translation)),
    true
  );
});
