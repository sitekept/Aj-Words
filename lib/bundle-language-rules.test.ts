import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { BuiltinVocabularyEntry } from "./builtin-catalogue.ts";
import {
  checkExamCompleteness,
  checkHebrewBundle,
  checkMarkupParity,
  checkNoFrench,
  checkResolvedContent,
  checkSingleAnswer,
  checkTranslationShape,
  findFrench,
  formatViolations,
  type BundleViolation
} from "./bundle-language-rules.ts";

// Every content rule of the Hebrew bundle (lib/bundle-language-rules.ts),
// PROVED: a fixture that passes, and for each check a fixture that breaks it
// and is caught. The real bundle has no Hebrew yet, so without these the
// guards in lib/builtin-vocabulary.test.ts would assert nothing.

const require = createRequire(import.meta.url);
const katex = require("katex") as {
  renderToString: (tex: string, options: { throwOnError: boolean; strict: string }) => string;
};
const compileTex = (tex: string) => {
  katex.renderToString(tex, { throwOnError: true, strict: "ignore" });
};

/** A fixture bundle written the way phase 3 will write it, passing every rule. */
const goodBundle = (): BuiltinVocabularyEntry[] => [
  {
    id: "fx-amirnet-a",
    title: "Amirnet — Fixture A",
    language: "Anglais / Français",
    exam: "amirnet",
    section: "vocabulary",
    he: { title: "אמירנט — בדיקה א", language: "אנגלית / עברית" },
    terms: [
      {
        word: "ability",
        translation: "capacité, aptitude",
        note: "héb. : יכולת",
        tags: ["nom"],
        // The gloss of an exam word lists its meanings, as the French one does.
        he: { translation: "יכולת, כישרון", note: "שם עצם" }
      },
      { word: "hence", translation: "donc", note: "connecteur", he: { translation: "לכן", note: "מילת קישור" } },
      // An English word that is also a French function word: the English side
      // of an exam list is only checked for accents and elisions.
      { word: "pour", translation: "verser", he: { translation: "לשפוך", altAnswers: ["למזוג"] } },
      { word: "travel", translation: "voyager", he: { translation: "לנסוע" } }
    ]
  },
  {
    id: "fx-amirnet-b",
    title: "Amirnet — Fixture B",
    language: "Anglais / Français",
    exam: "amirnet",
    section: "completion",
    he: { title: "אמירנט — השלמת משפטים", language: "אנגלית / עברית" },
    terms: [
      { word: "scarce", translation: "Water became ____ during the drought.", note: "fr. : rare", he: { note: "נדיר" } },
      { word: "despite", translation: "They went out ____ the rain.", note: "malgré", he: { note: "למרות" } },
      { word: "although", translation: "____ tired, she kept working.", note: "bien que", he: { note: "אף על פי ש" } },
      { word: "thus", translation: "The bridge closed; ____, traffic slowed.", note: "ainsi", he: { note: "לכן" } }
    ]
  },
  {
    // An exam with no Hebrew version at all: fine (hidden in Hebrew).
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
        word: "נכס / נכסים",
        translation: "Ressource contrôlée par l'entreprise",
        note: "Actif / Actifs",
        he: { translation: "משאב בשליטת החברה", note: "" }
      },
      {
        word: "הון עצמי",
        translation: "$E = A - L$ : ce qui reste aux propriétaires après les dettes",
        // Same formula, moved to follow the Hebrew sentence.
        he: { translation: "מה שנשאר לבעלים אחרי החובות: $E = A - L$" }
      },
      {
        word: "שיטת הממוצע",
        translation: "Comparer $\\bar{X}$ et $\\sigma$",
        // Order may change; the multiset is the same.
        he: { translation: "השוואה בין $\\sigma$ לבין $\\bar{X}$" }
      },
      {
        word: "נקודת איזון",
        translation: "Revenus égaux aux dépenses : ni bénéfice ni perte",
        // An enumeration written with « · », one answer.
        he: { translation: "הכנסות שוות להוצאות · אין רווח · אין הפסד" }
      },
      {
        word: "ח: קופה / ז: הון",
        translation: "Le propriétaire apporte des espèces",
        distractors: ["ח: הון / ז: קופה", "ח: קופה / ז: ספקים", "ח: ספקים / ז: קופה"],
        // Other traps in Hebrew: still a question with traps.
        he: {
          translation: "הבעלים מפקיד מזומן בעסק",
          distractors: ["ח: הון / ז: קופה", "ח: קופה / ז: בנק", "ח: בנק / ז: קופה"]
        }
      },
      {
        word: "SUMIF",
        translation: "Additionne les cellules qui remplissent un critère",
        // French argument names and texts are translated (Excel's own English
        // names), the function, references and punctuation kept; a piece of
        // code with no French in it stays as written.
        note: "Syntaxe : `=SUMIF(plage, critère)` · Ex. : `=IF(A1>=10, \"Validé\", \"Refusé\")` · `=SUM(A1:A10)`",
        he: {
          translation: "מחבר את התאים שעומדים בתנאי",
          note: "תחביר: `=SUMIF(range, criteria)` · לדוגמה: `=IF(A1>=10, \"Pass\", \"Fail\")` · `=SUM(A1:A10)`"
        }
      },
      {
        word: "צפיפות",
        // French words inside a formula are translated, the formula kept;
        // a `\text{}` already in Hebrew stays as written.
        translation: "$d = \\dfrac{\\text{fréquence}}{\\text{largeur de la classe}}$",
        note: "Densité · $\\sum \\text{חובה} = \\sum \\text{זכות}$",
        he: {
          translation: "$d = \\dfrac{\\text{תדירות}}{\\text{רוחב המחלקה}}$",
          note: "צפיפות · $\\sum \\text{חובה} = \\sum \\text{זכות}$"
        }
      }
    ]
  }
];

type Mutation = (bundle: BuiltinVocabularyEntry[]) => void;

/** The good bundle with `mutate` applied (a deep copy, never shared). */
const mutated = (mutate: Mutation) => {
  const bundle = structuredClone(goodBundle());
  mutate(bundle);
  return bundle;
};

const find = (bundle: BuiltinVocabularyEntry[], id: string) => {
  const entry = bundle.find((candidate) => candidate.id === id);
  assert.ok(entry, id);
  return entry;
};
const term = (bundle: BuiltinVocabularyEntry[], id: string, index: number) => {
  const found = find(bundle, id).terms?.[index];
  assert.ok(found, `${id}[${index}]`);
  return found;
};
const he = (bundle: BuiltinVocabularyEntry[], id: string, index: number) => {
  const found = term(bundle, id, index);
  found.he ??= {};
  return found.he as Record<string, unknown>;
};

const hasViolation = (violations: BundleViolation[], rule: string, check: string) =>
  violations.some((entry) => entry.rule === rule && entry.check === check);

const assertCaught = (
  violations: BundleViolation[],
  rule: string,
  check: string
) =>
  assert.ok(
    hasViolation(violations, rule, check),
    `expected ${rule}/${check}, got:\n${formatViolations(violations) || "(nothing)"}`
  );

test("the good fixture passes every rule", () => {
  const violations = checkHebrewBundle(goodBundle(), { compileTex });
  assert.deepEqual(violations, [], formatViolations(violations));
});

test("rule 1 runs the content checks on the French entries too, which pass", () => {
  const violations = checkResolvedContent(goodBundle(), "fr", { compileTex });
  assert.deepEqual(violations, [], formatViolations(violations));
});

// --- shape (and rule 6: terms only) -----------------------------------------

const SHAPE_CASES: Array<[string, Mutation]> = [
  ["unknown-field", (b) => { he(b, "fx-course", 0).tags = ["תג"]; }],
  ["unknown-field", (b) => { (find(b, "fx-course").he as Record<string, unknown>).exam = "yael"; }],
  ["removed-required", (b) => { he(b, "fx-course", 0).word = ""; }],
  ["removed-required", (b) => { (find(b, "fx-course").he as Record<string, unknown>).title = ""; }],
  // A course or a language the French list has cannot be dropped in Hebrew.
  ["removed-required", (b) => { (find(b, "fx-course").he as Record<string, unknown>).course = ""; }],
  ["removed-required", (b) => { (find(b, "fx-amirnet-a").he as Record<string, unknown>).language = ""; }],
  ["value-type", (b) => { he(b, "fx-course", 0).note = 3; }],
  // One type per field: a text as a list would be dropped by the runtime.
  ["value-type", (b) => { he(b, "fx-course", 0).note = ["הערה"]; }],
  ["value-type", (b) => { he(b, "fx-course", 0).translation = ["משאב בשליטת החברה"]; }],
  ["value-type", (b) => { he(b, "fx-course", 0).altAnswers = "משאב"; }],
  ["value-type", (b) => { he(b, "fx-course", 4).distractors = "ח: הון / ז: קופה"; }],
  ["value-type", (b) => { (find(b, "fx-course").he as Record<string, unknown>).title = ["חשבונאות"]; }],
  ["value-type", (b) => { term(b, "fx-course", 0).he = "משאב" as never; }],
  ["untrimmed", (b) => { he(b, "fx-course", 0).translation = " משאב "; }],
  ["term-without-list", (b) => { he(b, "fx-yael", 0).translation = "אבל"; }],
  ["list-field-missing", (b) => { delete (find(b, "fx-course").he as Record<string, unknown>).course; }],
  ["list-field-missing", (b) => { delete (find(b, "fx-amirnet-a").he as Record<string, unknown>).language; }],
  ["title-not-hebrew", (b) => { (find(b, "fx-course").he as Record<string, unknown>).title = "Compta"; }],
  ["course-not-normalized", (b) => { (find(b, "fx-course").he as Record<string, unknown>).course = "חשבונאות  א"; }],
  // French without an accent, invisible to rule 2.
  ["course-not-hebrew", (b) => { (find(b, "fx-course").he as Record<string, unknown>).course = "Statistiques"; }],
  ["language-not-hebrew", (b) => { (find(b, "fx-amirnet-a").he as Record<string, unknown>).language = "Anglais / עברית"; }],
  ["terms-only", (b) => { (find(b, "fx-course") as unknown as Record<string, unknown>).items = []; }],
  ["progress", (b) => { (term(b, "fx-course", 0) as unknown as Record<string, unknown>).box = 2; }]
];

for (const [check, mutate] of SHAPE_CASES) {
  test(`shape: « ${check} » is caught`, () => {
    assertCaught(checkTranslationShape(mutated(mutate)), "shape", check);
  });
}

// --- rule 1: every content check, on the Hebrew resolution --------------------

const CONTENT_CASES: Array<[string, Mutation]> = [
  // A Hebrew trap equal to the answer, or too few traps.
  ["distractors", (b) => { he(b, "fx-course", 4).distractors = ["ח: קופה / ז: הון", "א", "ב"]; }],
  ["distractors", (b) => { he(b, "fx-course", 4).distractors = ["ח: הון / ז: קופה", "ח: קופה / ז: ספקים"]; }],
  // Two Hebrew cards with the same answer (English synonyms → one Hebrew word).
  ["duplicates", (b) => { he(b, "fx-amirnet-a", 3).translation = "לשפוך"; }],
  ["duplicates", (b) => { he(b, "fx-course", 2).word = "הון עצמי"; }],
  // A gap-fill must keep its one blank; a plain card must not gain one.
  ["blanks", (b) => { he(b, "fx-amirnet-b", 0).translation = "Water became scarce."; }],
  ["blanks", (b) => { he(b, "fx-amirnet-a", 3).translation = "לנסוע ____"; }],
  // Fewer than 4 distinct answers for multiple choice.
  ["distinct-answers", (b) => {
    for (const index of [1, 2, 3]) he(b, "fx-amirnet-a", index).translation = "יכולת, כישרון";
  }],
  ["dollars", (b) => { he(b, "fx-course", 0).translation = "משאב בשווי 5$ לפחות"; }],
  ["katex", (b) => { he(b, "fx-course", 1).translation = "מה שנשאר לבעלים: $E = \\frac{A$"; }],
  // The Hebrew language name must still give the voices the French one gives.
  ["speech", (b) => { (find(b, "fx-course").he as Record<string, unknown>).language = "עברית"; }],
  ["speech", (b) => { (find(b, "fx-amirnet-a").he as Record<string, unknown>).language = "Anglit"; }],
  // A restatement list stays restatement-shaped in Hebrew.
  ["restatement", (b) => {
    b.push({
      id: "fx-restatement",
      title: "Amirnet — Reformulation",
      language: "Anglais / Français",
      exam: "amirnet",
      section: "restatement",
      he: { title: "אמירנט — ניסוח מחדש", language: "אנגלית / עברית" },
      terms: ["one", "two", "three", "four"].map((word) => ({
        word: `The ${word} is right.`,
        translation: `Source sentence ${word}.`,
        distractors: [`Wrong ${word} a.`, `Wrong ${word} b.`, `Wrong ${word} c.`],
        he: { distractors: [] }
      }))
    });
  }],
  ["course", (b) => { (find(b, "fx-course").he as Record<string, unknown>).course = " חשבונאות"; }],
  // The same kind of question in both languages: traps dropped in Hebrew
  // (the answer « ח: קופה / ז: הון » would become a written one, half of it
  // accepted)…
  ["question-type", (b) => { he(b, "fx-course", 4).distractors = []; }],
  // …or added in Hebrew only (choice-only in one language)…
  ["question-type", (b) => {
    he(b, "fx-course", 3).distractors = ["אין רווח", "רווח גבוה", "הפסד גדול"];
  }],
  // …or an exam card turned into a restatement-shaped one.
  ["question-type", (b) => {
    he(b, "fx-amirnet-a", 3).distractors = ["לשבת", "לישון", "לאכול"];
  }],
  ["min-terms", (b) => { find(b, "fx-yael").terms?.splice(3); }],
  // A formula that opens with the term it answers: the option that repeats
  // the question is the right one, and the reverse question shows its answer.
  ["formula-names-term", (b) => {
    he(b, "fx-course", 1).translation = "$\\text{הון עצמי} = A - L$";
  }]
];

for (const [check, mutate] of CONTENT_CASES) {
  test(`rule 1: « ${check} » is caught on the Hebrew lists`, () => {
    assertCaught(checkResolvedContent(mutated(mutate), "he", { compileTex }), "content", check);
  });
}

// --- rule 2: no French in a Hebrew version -------------------------------------

test("findFrench: accents, elisions and function words, in prose only", () => {
  assert.equal(findFrench("La définition"), "é");
  assert.equal(findFrench("l’entreprise"), "l’");
  assert.equal(findFrench("qu'il"), "qu'");
  assert.equal(findFrench("Revenus moins dépenses"), "é");
  assert.equal(findFrench("Ressource pour produire"), "pour");
  assert.equal(findFrench("Capitaux propres et dettes"), "et");
  // English, Hebrew and markup are not French.
  assert.equal(findFrench("The user's choice, on the other hand"), null);
  assert.equal(findFrench("for the sake of; in spite of; pour"), "pour");
  assert.equal(findFrench("משאב בשליטת החברה"), null);
  assert.equal(findFrench("תחביר: `=SI(A1>0; \"la\"; \"le\")`"), null);
  assert.equal(findFrench("$\\text{Coût}_{de} = la$"), null);
  assert.equal(findFrench("[[T:קופה|des;les|—|élevé (חובה)]]"), null);
  // Without the function words (an English side): accents and elisions only.
  assert.equal(findFrench("pour; on the other hand", { functionWords: false }), null);
  assert.equal(findFrench("Répondre", { functionWords: false }), "é");
  assert.equal(findFrench("Excel"), null);
});

const FRENCH_CASES: Array<[string, string, Mutation]> = [
  // A field left in French: caught by its accents…
  ["french", "french-text", (b) => { delete he(b, "fx-course", 3).translation; }],
  // …its elision…
  ["french", "french-text", (b) => { he(b, "fx-amirnet-a", 0).note = "l'aptitude"; }],
  // …a function word…
  ["french", "french-text", (b) => { he(b, "fx-amirnet-b", 1).note = "malgre la pluie"; }],
  // …and accents on the English side of an exam list.
  ["french", "french-text", (b) => { he(b, "fx-amirnet-a", 3).word = "voyagé"; }],
  // …in a list field too.
  ["french", "french-text", (b) => { (find(b, "fx-course").he as Record<string, unknown>).language = "Hébreu / עברית"; }],
  // A French word the detector cannot see: the positive rule catches it on a
  // course list (translation, note, a trap's answer) and on an exam list.
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-course", 0).translation = "Ressource"; }],
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-course", 0).note = "Actif"; }],
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-course", 4).translation = "Apport"; }],
  ["hebrew", "no-hebrew", (b) => { delete he(b, "fx-amirnet-a", 3).translation; }],
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-amirnet-b", 2).note = "concession"; }],
  // Accepted variants are the translation side: Hebrew too.
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-course", 0).altAnswers = ["ressource"]; }],
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-course", 0).altAnswers = ["toutefois"]; }],
  ["hebrew", "no-hebrew", (b) => { he(b, "fx-amirnet-a", 2).altAnswers = ["verser"]; }],
  // French left inside code: an argument name without an accent, a text.
  ["french", "french-text", (b) => {
    he(b, "fx-course", 5).note = "תחביר: `=SUMIF(plage, criteria)` · לדוגמה: `=IF(A1>=10, \"Pass\", \"Fail\")` · `=SUM(A1:A10)`";
  }],
  ["french", "french-text", (b) => {
    he(b, "fx-course", 5).note = "תחביר: `=SUMIF(range, criteria)` · לדוגמה: `=IF(A1>=10, \"Validé\", \"Fail\")` · `=SUM(A1:A10)`";
  }],
  // French words left inside a formula.
  ["french", "french-text", (b) => { delete he(b, "fx-course", 6).translation; }],
  ["french", "french-text", (b) => {
    he(b, "fx-course", 6).translation = "$d = \\dfrac{\\text{תדירות}}{\\text{largeur de la classe}}$";
  }]
];

for (const [rule, check, mutate] of FRENCH_CASES) {
  test(`rule 2: « ${check} » is caught`, () => {
    assertCaught(checkNoFrench(mutated(mutate)), rule, check);
  });
}

test("rule 2 leaves English sentences, code and lists without a Hebrew version alone", () => {
  // fx-amirnet-b keeps its English sentences; fx-yael (no Hebrew version) is
  // all French and not checked; Excel code stays as written.
  assert.deepEqual(checkNoFrench(goodBundle()), []);
});

// --- rule 3: formulas, figures, T-accounts identical ---------------------------

const MARKUP_CASES: Array<[string, Mutation]> = [
  ["removed", (b) => { he(b, "fx-course", 1).translation = "מה שנשאר לבעלים אחרי החובות"; }],
  ["changed", (b) => { he(b, "fx-course", 1).translation = "מה שנשאר לבעלים: $E = A + L$"; }],
  ["added to a plain answer", (b) => { he(b, "fx-course", 3).translation = "הכנסות שוות להוצאות: $R = C$"; }],
  ["one of two repeated", (b) => {
    term(b, "fx-course", 2).translation = "Comparer $\\sigma$ et $\\sigma$";
    he(b, "fx-course", 2).translation = "השוואה של $\\sigma$";
  }],
  ["code dropped from a note", (b) => { he(b, "fx-course", 5).note = "תחביר של הפונקציה"; }],
  ["code changed to another function", (b) => {
    he(b, "fx-course", 5).note = "תחביר: `=COUNTIF(range, criteria)` · לדוגמה: `=IF(A1>=10, \"Pass\", \"Fail\")` · `=SUM(A1:A10)`";
  }],
  ["code losing an argument", (b) => {
    he(b, "fx-course", 5).note = "תחביר: `=SUMIF(range)` · לדוגמה: `=IF(A1>=10, \"Pass\", \"Fail\")` · `=SUM(A1:A10)`";
  }],
  ["code without French changed", (b) => {
    he(b, "fx-course", 5).note = "תחביר: `=SUMIF(range, criteria)` · לדוגמה: `=IF(A1>=10, \"Pass\", \"Fail\")` · `=SUM(A1:A20)`";
  }],
  ["figure added", (b) => { he(b, "fx-course", 0).translation = "משאב [[fig:cloche]]"; }],
  ["a formula's structure changed with its words", (b) => {
    he(b, "fx-course", 6).translation = "$d = \\dfrac{\\text{תדירות}}{12}$";
  }],
  ["a Hebrew \\text{} of a formula changed", (b) => {
    he(b, "fx-course", 6).note = "צפיפות · $\\sum \\text{זכות} = \\sum \\text{חובה}$";
  }],
  ["T-account changed", (b) => {
    term(b, "fx-course", 4).note = "[[T:קופה|100|—|100 (חובה)]]";
    he(b, "fx-course", 4).note = "[[T:קופה|200|—|200 (חובה)]]";
  }]
];

for (const [label, mutate] of MARKUP_CASES) {
  test(`rule 3: markup ${label} is caught`, () => {
    assertCaught(checkMarkupParity(mutated(mutate)), "markup", "markup-differs");
  });
}

// The decimal comma of a French formula is a point in Hebrew, and nothing else moves.
for (const [french, hebrew, same] of [
  ["$-2{,}1$", "$-2.1$", true],
  ["$-2{,}1$", "$-2.2$", false],
  ["$-2{,}1$", "$-2{,}1$", false],
  ["$f(x{,}y)$", "$f(x.y)$", false]
] as const) {
  test(`rule 3: ${french} written ${hebrew} in Hebrew ${same ? "passes" : "is caught"}`, () => {
    const mutate: Mutation = (b) => {
      term(b, "fx-course", 4).note = french;
      he(b, "fx-course", 4).note = `התוצאה ${hebrew}`;
    };
    if (same) {
      assert.deepEqual(checkMarkupParity(mutated(mutate)), []);
    } else {
      assertCaught(checkMarkupParity(mutated(mutate)), "markup", "markup-differs");
    }
  });
}

// --- rule 4: one Hebrew answer is one answer -----------------------------------

const SYNONYM_CASES: Array<[string, Mutation]> = [
  ["a short definition with a comma", (b) => {
    he(b, "fx-course", 3).translation = "הכנסה שווה להוצאה, אין רווח ואין הפסד";
  }],
  ["a semicolon", (b) => { he(b, "fx-course", 0).translation = "משאב; נכס של החברה"; }],
  ["a slash in an accepted variant", (b) => { he(b, "fx-amirnet-a", 2).altAnswers = ["למזוג / לשפוך"]; }],
  // On a course list, no exemption where the French translation lists
  // synonyms (« Capitaux propres, fonds propres »): a comma definition…
  ["a comma definition where the French course card lists synonyms", (b) => {
    term(b, "fx-course", 3).translation = "Capitaux propres, fonds propres";
    he(b, "fx-course", 3).translation = "ההון שנשאר אחרי החובות, לפי המאזן";
  }],
  // …or a Hebrew synonym list: synonyms go to altAnswers.
  ["a synonym list where the French course card lists synonyms", (b) => {
    term(b, "fx-course", 3).translation = "Capitaux propres, fonds propres";
    he(b, "fx-course", 3).translation = "הון עצמי, הון בעלים";
  }],
  // An accepted variant is one answer, on an exam list too.
  ["a list in an accepted variant of an exam word", (b) => {
    he(b, "fx-amirnet-a", 2).altAnswers = ["למזוג, לצקת"];
  }],
  ["a word rewritten as a list", (b) => { he(b, "fx-course", 0).word = "נכס, נכסים"; }]
];

for (const [label, mutate] of SYNONYM_CASES) {
  test(`rule 4: ${label} is caught`, () => {
    assertCaught(checkSingleAnswer(mutated(mutate)), "synonyms", "splits");
  });
}

test("rule 4 takes synonyms in altAnswers, and leaves a value inherited unchanged alone", () => {
  // « verser » → « לשפוך » + altAnswers « למזוג »; the word « נכס / נכסים »
  // is inherited from the French card, graded the same in both languages
  // already.
  assert.deepEqual(checkSingleAnswer(goodBundle()), []);
});

test("rule 4 lets the gloss of an exam word list its meanings, as the French one does", () => {
  // « capacité, aptitude » → « יכולת, כישרון »: both shown, either accepted.
  assert.deepEqual(checkSingleAnswer(goodBundle()), []);
  // …also where the French gloss has one meaning only.
  assert.deepEqual(
    checkSingleAnswer(mutated((b) => { he(b, "fx-amirnet-a", 3).translation = "לנסוע, לטייל"; })),
    []
  );
});

test("rule 4 leaves an answer with a formula alone: it is always multiple choice", () => {
  // « $E = A - L$, … » is never typed, so the written checker never splits it.
  assert.deepEqual(
    checkSingleAnswer(
      mutated((b) => { he(b, "fx-course", 1).translation = "הון עצמי, מה שנשאר לבעלים: $E = A - L$"; })
    ),
    []
  );
});

// --- exam: all lists of an exam, or none -----------------------------------------

test("an exam with only some of its lists in Hebrew is caught", () => {
  const partial = mutated((b) => {
    delete find(b, "fx-amirnet-b").he;
    for (const entry of find(b, "fx-amirnet-b").terms ?? []) delete entry.he;
  });
  assertCaught(checkExamCompleteness(partial), "exam", "partial-exam");
  // All of them (AMIRNET) or none of them (YAEL): fine.
  assert.deepEqual(checkExamCompleteness(goodBundle()), []);
});
