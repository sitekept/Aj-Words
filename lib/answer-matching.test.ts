import test from "node:test";
import assert from "node:assert/strict";
import {
  checkAnswer,
  diffAnswer,
  diffTypedAnswer,
  diffWords,
  foldAnswer,
  getAcceptedAnswers,
  synonymSegments,
  levenshtein
} from "./answer-matching.ts";

test("foldAnswer strips accents and niqqud", () => {
  assert.equal(foldAnswer("deja"), foldAnswer("déjà"));
  assert.equal(foldAnswer("déjà"), "deja");
  assert.equal(foldAnswer("בָּיִת"), "בית");
});

test("foldAnswer strips terminal punctuation at the edges only", () => {
  assert.equal(foldAnswer("hello!"), "hello");
  assert.equal(foldAnswer("…hello ?! "), "hello");
  // Internal separators survive the fold (alternatives handle them).
  assert.equal(foldAnswer("a, b"), "a, b");
});

test("foldAnswer collapses whitespace and lowercases", () => {
  assert.equal(foldAnswer("  HeLLo   World  "), "hello world");
  assert.equal(foldAnswer("a\t b\n c"), "a b c");
});

test("foldAnswer strips quotes, geresh, and gershayim anywhere", () => {
  assert.equal(foldAnswer('חו"ל'), "חול");
  assert.equal(foldAnswer("חו״ל"), "חול");
  assert.equal(foldAnswer("ג׳ורג׳"), "גורג");
  assert.equal(foldAnswer("l'eau"), "leau");
});

test("getAcceptedAnswers builds synonym and parenthetical variants", () => {
  assert.deepEqual(getAcceptedAnswers("בטן, כרס"), ["בטן, כרס", "בטן", "כרס"]);
  assert.deepEqual(getAcceptedAnswers('קיצור (ר"ת)'), ['קיצור (ר"ת)', "קיצור", 'קיצור ר"ת']);
  assert.deepEqual(getAcceptedAnswers("(se) rendre compte"), [
    "(se) rendre compte",
    "rendre compte",
    "se rendre compte"
  ]);
  assert.deepEqual(getAcceptedAnswers("a / b", ["c"]), ["a / b", "a", "b", "c"]);
});

test("each synonym of a multi-answer target is accepted", () => {
  assert.equal(checkAnswer("בטן", "בטן, כרס").verdict, "correct");
  assert.equal(checkAnswer("כרס", "בטן, כרס").verdict, "correct");
  assert.equal(checkAnswer("בטן, כרס", "בטן, כרס").verdict, "correct");
});

test("parenthetical segments are optional", () => {
  assert.equal(checkAnswer("קיצור", 'קיצור (ר"ת)').verdict, "correct");
});

test("Hebrew abbreviation quotes are ignored", () => {
  assert.equal(checkAnswer("חול", 'חו"ל').verdict, "correct");
  assert.equal(checkAnswer("חול", "חו״ל").verdict, "correct");
});

test("extra alternatives are accepted", () => {
  assert.equal(checkAnswer("belly", "בטן, כרס", ["belly"]).verdict, "correct");
});

test("levenshtein computes edit distance over code points", () => {
  assert.equal(levenshtein("kitten", "sitting"), 3);
  assert.equal(levenshtein("", "abc"), 3);
  assert.equal(levenshtein("abc", "abc"), 0);
  // Surrogate pairs count as one character.
  assert.equal(levenshtein("😀a", "a"), 1);
});

test("a one-character typo is incorrect: no typo tolerance", () => {
  assert.equal(checkAnswer("m3mrra", "m3mra").verdict, "incorrect");
  assert.equal(checkAnswer("housr", "house").verdict, "incorrect");
  assert.equal(checkAnswer("resilent", "resilient").verdict, "incorrect");
});

test("short words tolerate no typos", () => {
  assert.equal(checkAnswer("בין", "בית").verdict, "incorrect");
});

test("two misses on a five-letter word are incorrect", () => {
  assert.equal(checkAnswer("houxx", "house").verdict, "incorrect");
});

test("verdicts are only correct or incorrect", () => {
  for (const [answer, target] of [
    ["housr", "house"],
    ["house", "house"],
    ["", "house"],
    ["chat", "chien"]
  ]) {
    assert.ok(["correct", "incorrect"].includes(checkAnswer(answer, target).verdict));
  }
});

test("folding still forgives case, accents, quotes, spacing and edge punctuation", () => {
  assert.equal(checkAnswer("  CAFÉ  ", "café").verdict, "correct");
  assert.equal(checkAnswer("cafe", "Café").verdict, "correct");
  assert.equal(checkAnswer("Se  rendre compte !", "se rendre compte").verdict, "correct");
  assert.equal(checkAnswer("leau", "l'eau").verdict, "correct");
});

test("a misspelled word in a phrase is incorrect", () => {
  const result = checkAnswer("ce rendre compte", "se rendre compte");
  assert.equal(result.verdict, "incorrect");
  assert.equal(result.matchedAnswer, "se rendre compte");
  assert.equal(result.distance, 1);
});

test("matchedAnswer prefers the variant with the fewest word edits", () => {
  // "despite" is as close by characters, but "in spite of" is one word away.
  assert.equal(checkAnswer("in spite", "in spite of / despite").matchedAnswer, "in spite of");
  assert.equal(
    checkAnswer("ce rendre compte", "se rendre compte, réaliser").matchedAnswer,
    "se rendre compte"
  );
});

test("checkAnswer reports matchedAnswer and distance", () => {
  const exact = checkAnswer("Café!", "café");
  assert.equal(exact.verdict, "correct");
  assert.equal(exact.matchedAnswer, "café");
  assert.equal(exact.distance, 0);

  const typo = checkAnswer("housr", "house");
  assert.equal(typo.verdict, "incorrect");
  assert.equal(typo.matchedAnswer, "house");
  assert.equal(typo.distance, 1);

  const miss = checkAnswer("xxxxx", "בטן, כרס");
  assert.equal(miss.verdict, "incorrect");
  assert.ok(["בטן, כרס", "בטן", "כרס"].includes(miss.matchedAnswer));
  assert.ok(miss.distance > 1);
});

test("diffAnswer marks a single-character substitution", () => {
  assert.deepEqual(diffAnswer("hoase", "house"), [
    { char: "h", kind: "match" },
    { char: "o", kind: "match" },
    { char: "a", kind: "wrong" },
    { char: "s", kind: "match" },
    { char: "e", kind: "match" }
  ]);
});

test("diffAnswer marks missing and extra characters", () => {
  assert.deepEqual(diffAnswer("hose", "house"), [
    { char: "h", kind: "match" },
    { char: "o", kind: "match" },
    { char: "u", kind: "missing" },
    { char: "s", kind: "match" },
    { char: "e", kind: "match" }
  ]);

  const extra = diffAnswer("houuse", "house");
  assert.equal(extra.filter((segment) => segment.kind === "extra").length, 1);
  assert.equal(extra.filter((segment) => segment.kind === "match").length, 5);
});

test("diffAnswer renders raw characters but aligns on folded text", () => {
  // Accents never count as mistakes, and the raw character is kept for display.
  const segments = diffAnswer("déjà", "deju");
  assert.deepEqual(
    segments.map((segment) => segment.kind),
    ["match", "match", "match", "wrong"]
  );
  assert.equal(segments[1].char, "é");
});

test("foldAnswer folds Hebrew final letters to their regular forms", () => {
  assert.equal(foldAnswer("שלום"), foldAnswer("שלומ"));
  assert.equal(foldAnswer("ךםןףץ"), "כמנפצ");
});

test("checkAnswer ignores final vs regular Hebrew letter forms", () => {
  assert.equal(checkAnswer("שלומ", "שלום").verdict, "correct");
  assert.equal(checkAnswer("שלום", "שלומ").verdict, "correct");
  // The final letter must not hide a real difference.
  assert.equal(checkAnswer("שלוב", "שלום").verdict, "incorrect");
  assert.equal(checkAnswer("שבת", "שלום").verdict, "incorrect");
  assert.equal(checkAnswer("מלכ", "מלך").verdict, "correct");
});

test("diffAnswer does not flag a final letter typed in its regular form", () => {
  const segments = diffAnswer("שלומ", "שלום");
  assert.ok(segments.every((segment) => segment.kind === "match"));
  // Raw characters are kept for display.
  assert.equal(segments[3].char, "מ");
});

test("Hebrew final-letter folding leaves Latin matching unchanged", () => {
  assert.equal(foldAnswer("Café, ÉTÉ"), "cafe, ete");
  assert.equal(checkAnswer("maison", "maison").verdict, "correct");
  assert.equal(checkAnswer("maisom", "maison").verdict, "incorrect");
  assert.equal(checkAnswer("chat", "chien").verdict, "incorrect");
});

test("diffWords marks the misspelled word and matches the rest", () => {
  const diff = diffWords("ce rendre compte", "se rendre compte");
  assert.deepEqual(
    diff.map((entry) => entry.kind),
    ["misspelled", "match", "match"]
  );
  const first = diff[0];
  assert.equal(first.kind, "misspelled");
  if (first.kind === "misspelled") {
    assert.equal(first.user, "ce");
    assert.equal(first.expected, "se");
    assert.deepEqual(first.chars, diffAnswer("ce", "se"));
  }
  assert.deepEqual(diff[1], { kind: "match", user: "rendre", expected: "rendre" });
});

test("diffWords reports a missing word", () => {
  assert.deepEqual(diffWords("in spite", "in spite of"), [
    { kind: "match", user: "in", expected: "in" },
    { kind: "match", user: "spite", expected: "spite" },
    { kind: "missing", expected: "of" }
  ]);
});

test("diffWords handles a reordered phrase", () => {
  assert.deepEqual(diffWords("compte se rendre", "se rendre compte"), [
    { kind: "extra", user: "compte" },
    { kind: "match", user: "se", expected: "se" },
    { kind: "match", user: "rendre", expected: "rendre" },
    { kind: "missing", expected: "compte" }
  ]);
});

test("diffWords reports an extra word", () => {
  assert.deepEqual(diffWords("se rendre bien compte", "se rendre compte"), [
    { kind: "match", user: "se", expected: "se" },
    { kind: "match", user: "rendre", expected: "rendre" },
    { kind: "extra", user: "bien" },
    { kind: "match", user: "compte", expected: "compte" }
  ]);
});

test("diffWords marks a completely different word as wrong", () => {
  assert.deepEqual(diffWords("chat", "chien"), [
    { kind: "wrong", user: "chat", expected: "chien" }
  ]);
  assert.deepEqual(diffWords("se rendre maison", "se rendre compte").map((e) => e.kind), [
    "match",
    "match",
    "wrong"
  ]);
});

test("diffWords on a single misspelled word carries diffAnswer's segments", () => {
  const diff = diffWords("resilent", "resilient");
  assert.equal(diff.length, 1);
  const [entry] = diff;
  assert.equal(entry.kind, "misspelled");
  if (entry.kind === "misspelled") {
    assert.equal(entry.user, "resilent");
    assert.equal(entry.expected, "resilient");
    assert.deepEqual(entry.chars, diffAnswer("resilent", "resilient"));
  }
});

test("diffWords on an empty answer marks every expected word missing", () => {
  assert.deepEqual(diffWords("", "se rendre compte"), [
    { kind: "missing", expected: "se" },
    { kind: "missing", expected: "rendre" },
    { kind: "missing", expected: "compte" }
  ]);
  assert.deepEqual(diffWords("   ", "house"), [{ kind: "missing", expected: "house" }]);
});

test("diffWords aligns on folded words but keeps the raw forms", () => {
  assert.deepEqual(diffWords("DÉJÀ  vu!", "déjà vu"), [
    { kind: "match", user: "DÉJÀ", expected: "déjà" },
    { kind: "match", user: "vu", expected: "vu" }
  ]);
  // Inner quotes and Hebrew final letters are display-only.
  assert.deepEqual(diffWords("l'eau", "leau"), [
    { kind: "match", user: "l'eau", expected: "leau" }
  ]);
  assert.deepEqual(diffWords("שלומ", "שלום"), [
    { kind: "match", user: "שלומ", expected: "שלום" }
  ]);
  // A decomposed accent at the end of a word stays attached to it.
  assert.equal(diffWords("cafe\u0301", "café")[0].kind, "match");
  assert.deepEqual(diffWords("cafe\u0301", "café")[0], {
    kind: "match",
    user: "cafe\u0301",
    expected: "café"
  });
});

test("diffWords pairs a typo with its closest word", () => {
  // "rendr" is closer to "rendre" than to "se": paired, not missing + extra.
  assert.deepEqual(diffWords("rendr compte", "se rendre compte").map((e) => e.kind), [
    "missing",
    "misspelled",
    "match"
  ]);
});

test("diffWords lists extra words when nothing is expected", () => {
  assert.deepEqual(diffWords("house", ""), [{ kind: "extra", user: "house" }]);
});

test("diffWords ignores punctuation attached to a word", () => {
  assert.deepEqual(diffWords("hello, world", "hello world"), [
    { kind: "match", user: "hello,", expected: "hello" },
    { kind: "match", user: "world", expected: "world" }
  ]);
  assert.deepEqual(diffWords("l'eau!", "l'eau"), [
    { kind: "match", user: "l'eau", expected: "l'eau" }
  ]);
  assert.deepEqual(diffWords("l'eau! froide", "l'eau froide"), [
    { kind: "match", user: "l'eau!", expected: "l'eau" },
    { kind: "match", user: "froide", expected: "froide" }
  ]);
  // A token made only of punctuation is not a word.
  assert.deepEqual(diffWords("hello , world", "hello world").map((e) => e.kind), [
    "match",
    "match"
  ]);
  // A real misspelling next to punctuation still shows, without the comma.
  const [entry] = diffWords("helo,", "hello");
  assert.equal(entry.kind, "misspelled");
  if (entry.kind === "misspelled") {
    assert.deepEqual(entry.chars, diffAnswer("helo", "hello"));
  }
});

test("checkAnswer and diffWords agree on word-edge punctuation", () => {
  assert.equal(checkAnswer("hello, world", "hello world").verdict, "correct");
  assert.equal(checkAnswer("hello world", "hello, world").verdict, "correct");
  assert.equal(checkAnswer("hello , world", "hello world").verdict, "correct");
  assert.equal(checkAnswer("l'eau!", "l'eau").verdict, "correct");
  // Inner punctuation is still spelling.
  assert.equal(checkAnswer("rendre-compte", "rendre compte").verdict, "incorrect");
});

test("a parenthetical's content may be typed without the brackets", () => {
  assert.equal(checkAnswer("se rendre compte", "(se) rendre compte").verdict, "correct");
  assert.equal(checkAnswer("rendre compte", "(se) rendre compte").verdict, "correct");
  assert.equal(checkAnswer("comptes", "compte(s)").verdict, "correct");
  assert.equal(checkAnswer("compte", "compte(s)").verdict, "correct");
});

test("matchedAnswer never shows literal parentheses when a bracket-free variant is as close", () => {
  for (const answer of ["rendre compt", "se rendre compt", "ce rendre compte", ""]) {
    const result = checkAnswer(answer, "(se) rendre compte");
    assert.equal(result.verdict, "incorrect");
    assert.ok(!/[()]/.test(result.matchedAnswer), `${answer} -> ${result.matchedAnswer}`);
    const diff = diffWords(answer, result.matchedAnswer);
    assert.ok(
      diff.every((entry) => !("expected" in entry) || !entry.expected.includes("(")),
      `${answer} -> ${JSON.stringify(diff)}`
    );
  }
  assert.equal(checkAnswer("rendre compt", "(se) rendre compte").matchedAnswer, "rendre compte");
});

test("the closest variant is a single synonym, never the whole list of synonyms", () => {
  const result = checkAnswer("impact efet", "impact, effet");
  assert.equal(result.verdict, "incorrect");
  assert.ok(!/[,;/]/.test(result.matchedAnswer), result.matchedAnswer);

  const slash = checkAnswer("bonjour salu", "bonjour / salut");
  assert.ok(!/[,;/]/.test(slash.matchedAnswer), slash.matchedAnswer);

  // The full list still counts as an exact answer.
  assert.equal(checkAnswer("impact, effet", "impact, effet").verdict, "correct");
});

test("checkAnswer treats the Hebrew maqaf and other dashes as a hyphen", () => {
  assert.equal(foldAnswer("א־סימטרית"), foldAnswer("א-סימטרית"));
  assert.equal(checkAnswer("חוק דה־מורגן", "חוק דה-מורגן").verdict, "correct");
  assert.equal(checkAnswer("Jean–Paul", "Jean-Paul").verdict, "correct");
  // Not a free pass: the hyphen still has to be there.
  assert.equal(checkAnswer("אסימטרית", "א-סימטרית").verdict, "incorrect");
});

test("a definition with commas is one answer, never a list of fragments", () => {
  const target = "Bien normal : le revenu monte, la demande monte";
  assert.equal(checkAnswer("Bien normal", target).verdict, "incorrect");
  assert.equal(checkAnswer("la demande monte", target).verdict, "incorrect");
  assert.equal(checkAnswer("bien normal : le revenu monte, la demande monte", target).verdict, "correct");
  const sentence =
    "Enregistrement comptable distinct établi pour chaque opération commerciale, composé d'un côté Débit et d'un côté Crédit";
  assert.equal(checkAnswer("composé d'un côté Débit et d'un côté Crédit", sentence).verdict, "incorrect");
  assert.deepEqual(synonymSegments(sentence), [sentence]);
});

test("short synonyms and term variants are still split", () => {
  assert.deepEqual(synonymSegments("capacité, aptitude"), ["capacité", " aptitude"]);
  assert.equal(checkAnswer("à la différence de", "contrairement à, à la différence de").verdict, "correct");
  assert.equal(checkAnswer("עקרון הכפל", "עיקרון הכפל / עקרון הכפל").verdict, "correct");
  assert.equal(
    checkAnswer("SAB", 'פרסום חשבונאי של סגל הרשות לניירות ערך בארה"ב / SAB').verdict,
    "correct"
  );
});

test("separators inside parentheses or a date never split", () => {
  const target = "Compte toutes les cellules non vides (nombres, textes, symboles).";
  assert.equal(checkAnswer("textes", target).verdict, "incorrect");
  assert.equal(checkAnswer("Compte toutes les cellules non vides", target).verdict, "correct");
  const dated = "Normes publiées par l'organisme indépendant créé en 4/97 par accord";
  assert.deepEqual(synonymSegments(dated), [dated]);
});

test("separators inside math, code or a drawing never split", () => {
  assert.deepEqual(synonymSegments("$Cov(X,Y)$"), ["$Cov(X,Y)$"]);
  assert.deepEqual(synonymSegments("`=SUMIF(plage; critère)`"), ["`=SUMIF(plage; critère)`"]);
  assert.deepEqual(synonymSegments("[[T:מלאי|4,000|—|4,000 (חובה)]]"), ["[[T:מלאי|4,000|—|4,000 (חובה)]]"]);
});

test("a parenthetical's commas never become synonyms, even unwrapped", () => {
  const target = "réaliser (un rêve, un objectif)";
  assert.equal(checkAnswer("un objectif", target).verdict, "incorrect");
  assert.equal(checkAnswer("réaliser", target).verdict, "correct");
  assert.equal(checkAnswer("réaliser un rêve, un objectif", target).verdict, "correct");
  assert.equal(checkAnswer("pourtant", "bien que ; pourtant (en fin de phrase)").verdict, "correct");
});

test("empty pieces and a lone dollar do not block a short synonym list", () => {
  assert.equal(checkAnswer("impact", "impact, effet,").verdict, "correct");
  assert.equal(checkAnswer("coût", "prix 10 $, coût").verdict, "correct");
});

// Rule 1 — several accepted answers at once.

test("a list of the card's synonyms, in any order and with any separator, is correct", () => {
  const target = "capacité, aptitude";
  for (const typed of [
    "aptitude, capacité",
    "capacité / aptitude",
    "capacité/aptitude",
    "capacité ou aptitude",
    "capacité et aptitude",
    "aptitude capacité",
    "aptitude ; capacité"
  ]) {
    assert.equal(checkAnswer(typed, target).verdict, "correct", typed);
  }
  assert.equal(checkAnswer("question, problème", "question, problème, enjeu").verdict, "correct");
  assert.equal(checkAnswer("enjeu ; question", "question, problème, enjeu").verdict, "correct");
  assert.equal(checkAnswer("בעיה או סוגיה", "סוגיה, בעיה, עניין").verdict, "correct");
  assert.equal(checkAnswer("ability or capacity", "ability, capacity").verdict, "correct");
  assert.equal(checkAnswer("ability and capacity", "ability, capacity").verdict, "correct");
});

test("a list is correct only when every piece is an accepted answer", () => {
  const target = "capacité, aptitude";
  for (const typed of [
    "capacité, compétence",
    "compétence / aptitude",
    "ou capacité",
    "capacité ou",
    "capacité ou ou aptitude",
    "capacité où aptitude"
  ]) {
    assert.equal(checkAnswer(typed, target).verdict, "incorrect", typed);
  }
});

test("a connector that belongs to an accepted answer still matches as part of it", () => {
  assert.equal(checkAnswer("plus ou moins", "plus ou moins").verdict, "correct");
  assert.equal(checkAnswer("environ ou plus ou moins", "plus ou moins, environ").verdict, "correct");
  assert.equal(checkAnswer("plus ou moins, environ", "environ, plus ou moins").verdict, "correct");
});

test("a list of answers never accepts a fragment of a definition or a parenthetical", () => {
  const definition = "Bien normal : le revenu monte, la demande monte";
  assert.equal(checkAnswer("la demande monte, le revenu monte", definition).verdict, "incorrect");
  assert.equal(checkAnswer("le revenu monte / la demande monte", definition).verdict, "incorrect");
  const parenthetical = "réaliser (un rêve, un objectif)";
  assert.equal(checkAnswer("un objectif, réaliser", parenthetical).verdict, "incorrect");
  assert.equal(checkAnswer("réaliser, un objectif", parenthetical).verdict, "incorrect");
});

test("a correct list reports the first variant it matched, never the list", () => {
  const reversed = checkAnswer("aptitude, capacité", "capacité, aptitude");
  assert.equal(reversed.matchedAnswer, "aptitude");
  assert.equal(reversed.distance, 0);
  assert.equal(checkAnswer("capacité ou aptitude", "capacité, aptitude").matchedAnswer, "capacité");
  assert.equal(checkAnswer("capacité, aptitude", "capacité, aptitude").matchedAnswer, "capacité");
});

test("a list of answers keeps a slash that is part of a variant", () => {
  assert.equal(checkAnswer("protocole, TCP/IP", "TCP/IP, protocole").verdict, "correct");
  assert.equal(checkAnswer("1/2, moitié", "moitié, 1/2").verdict, "correct");
});

// Rule 2 — a hyphen is a word separator.

test("a space where the card has a hyphen is correct", () => {
  assert.equal(checkAnswer("c'est à dire", "c'est-à-dire").verdict, "correct");
  assert.equal(checkAnswer("c'est-à-dire", "c'est-à-dire").verdict, "correct");
  assert.equal(checkAnswer("sous entendre", "sous-entendre, laisser entendre").verdict, "correct");
  assert.equal(checkAnswer("משולש ישר זווית", "משולש ישר-זווית").verdict, "correct");
  assert.equal(checkAnswer("משולש ישר־זווית", "משולש ישר-זווית").verdict, "correct");
  assert.equal(checkAnswer("אף על פי ש", "אף על פי ש-").verdict, "correct");
  assert.equal(checkAnswer("מלאי סגירה מאזן", "מלאי סגירה – מאזן").verdict, "correct");
  assert.equal(checkAnswer("מלאי סגירה – מאזן", "מלאי סגירה – מאזן").verdict, "correct");
  assert.equal(checkAnswer("הקשר בין MC ל AVC", "הקשר בין MC ל-AVC").verdict, "correct");
});

test("a hyphen is not a letter that may be left out", () => {
  assert.equal(checkAnswer("sousentendre", "sous-entendre").verdict, "incorrect");
  assert.equal(checkAnswer("cestadire", "c'est-à-dire").verdict, "incorrect");
  assert.equal(checkAnswer("משולש ישרזווית", "משולש ישר-זווית").verdict, "incorrect");
});

test("foldAnswer keeps hyphens", () => {
  assert.equal(foldAnswer("sous-entendre"), "sous-entendre");
  assert.equal(foldAnswer("c'est-à-dire"), "cest-a-dire");
  assert.equal(foldAnswer("א־סימטרית"), "א-סימטרית");
});

test("diffWords gives one entry per part of a compound", () => {
  assert.deepEqual(diffWords("c'est a dir", "c'est-à-dire").map((entry) => entry.kind), [
    "match",
    "match",
    "misspelled"
  ]);
  assert.deepEqual(diffWords("sous entendre", "sous-entendre"), [
    { kind: "match", user: "sous", expected: "sous" },
    { kind: "match", user: "entendre", expected: "entendre" }
  ]);
  assert.deepEqual(diffWords("אף על פי ש", "אף על פי ש-").map((entry) => entry.kind), [
    "match",
    "match",
    "match",
    "match"
  ]);
});

test("a hyphen typed where the card has a space still shows in the diff", () => {
  const diff = diffWords("rendre-compte", "rendre compte");
  assert.ok(diff.some((entry) => entry.kind !== "match"), JSON.stringify(diff));
  const result = checkAnswer("rendre-compte", "rendre compte");
  assert.equal(result.verdict, "incorrect");
  assert.equal(result.distance, 1);
});

test("a minus sign before a number is not a dangling dash", () => {
  assert.equal(checkAnswer("1", "-1").verdict, "incorrect");
  assert.equal(checkAnswer("-1", "-1").verdict, "correct");
});

// Rule 3 — an optional leading word, decided by the card's tags.

test("a noun may be typed with its article", () => {
  const noun = { tags: ["nom"] };
  for (const typed of ["la capacité", "La capacité", "une capacité", "the ability", "an ability", "a capacity"]) {
    const target = /capacité/.test(typed) ? "capacité, aptitude" : "ability, capacity";
    assert.equal(checkAnswer(typed, target, undefined, noun).verdict, "correct", typed);
  }
  assert.equal(checkAnswer("l'absence", "absence, manque", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("l’absence", "absence, manque", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("L'absence", "absence", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("les preuves", "preuves, indices", undefined, { tags: [" Nom "] }).verdict, "correct");
});

test("a verb may be typed with « to »", () => {
  assert.equal(checkAnswer("to determine", "determine", undefined, { tags: ["verbe"] }).verdict, "correct");
  assert.equal(checkAnswer("To prevent", "prevent", undefined, { tags: ["verbe"] }).verdict, "correct");
  const both = { tags: ["nom", "verbe"] };
  assert.equal(checkAnswer("to answer", "answer", undefined, both).verdict, "correct");
  assert.equal(checkAnswer("the answer", "answer", undefined, both).verdict, "correct");
});

test("the leading word applies at the start of each listed answer", () => {
  const noun = { tags: ["nom"] };
  assert.equal(checkAnswer("la capacité, l'aptitude", "capacité, aptitude", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("the ability or the capacity", "ability, capacity", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("l'aptitude ou la capacité", "capacité, aptitude", undefined, noun).verdict, "correct");
});

test("the leading word is typed side only, one at most, never alone", () => {
  const noun = { tags: ["nom"] };
  assert.equal(checkAnswer("fois que", "une fois que, dès que", undefined, noun).verdict, "incorrect");
  assert.equal(checkAnswer("une fois que", "une fois que, dès que", undefined, noun).verdict, "correct");
  assert.equal(checkAnswer("la", "capacité", undefined, noun).verdict, "incorrect");
  assert.equal(checkAnswer("l'", "capacité", undefined, noun).verdict, "incorrect");
  assert.equal(checkAnswer("la la capacité", "capacité", undefined, noun).verdict, "incorrect");
  assert.equal(checkAnswer("la l'absence", "absence", undefined, noun).verdict, "incorrect");
  // An accent is not folded away here: « à », « dès » and « là » are other words.
  assert.equal(checkAnswer("à côté", "côté", undefined, noun).verdict, "incorrect");
  assert.equal(checkAnswer("là capacité", "capacité", undefined, noun).verdict, "incorrect");
  // Still strict on the word itself.
  assert.equal(checkAnswer("la capacitée", "capacité", undefined, noun).verdict, "incorrect");
});

test("without the right tag, no leading word is dropped", () => {
  assert.equal(checkAnswer("la capacité", "capacité").verdict, "incorrect");
  assert.equal(checkAnswer("la capacité", "capacité", undefined, {}).verdict, "incorrect");
  assert.equal(checkAnswer("la capacité", "capacité", undefined, { tags: [] }).verdict, "incorrect");
  assert.equal(checkAnswer("to determine", "determine", undefined, { tags: ["nom"] }).verdict, "incorrect");
  assert.equal(checkAnswer("the ability", "ability", undefined, { tags: ["verbe"] }).verdict, "incorrect");
  assert.equal(checkAnswer("un peu", "peu", undefined, { tags: ["adverbe"] }).verdict, "incorrect");
  assert.equal(checkAnswer("a few", "few", undefined, { tags: ["adjectif"] }).verdict, "incorrect");
  assert.equal(checkAnswer("l'absence", "absence", undefined, { tags: ["verbe"] }).verdict, "incorrect");
});

// Rule 4 — characters that are not spelling.

test("the œ and æ ligatures fold to oe and ae", () => {
  assert.equal(checkAnswer("coeur", "cœur").verdict, "correct");
  assert.equal(checkAnswer("cœur", "coeur").verdict, "correct");
  assert.equal(checkAnswer("OEUVRE", "Œuvre").verdict, "correct");
  assert.equal(checkAnswer("ex aequo", "ex æquo").verdict, "correct");
  assert.equal(foldAnswer("cœur"), "coeur");
  // The raw character is kept for display, once.
  assert.equal(
    diffAnswer("cœurr", "coeur")
      .map((segment) => segment.char)
      .join(""),
    "cœurr"
  );
  assert.equal(checkAnswer("cour", "cœur").verdict, "incorrect");
});

test("guillemets, low quotes and the degree sign are ignored", () => {
  assert.equal(checkAnswer("« bonjour »", "bonjour").verdict, "correct");
  assert.equal(checkAnswer("bonjour", "‹bonjour›").verdict, "correct");
  assert.equal(checkAnswer("„hallo‚", "hallo").verdict, "correct");
  assert.equal(checkAnswer("זוויות משלימות ל 90", "זוויות משלימות ל-90°").verdict, "correct");
  assert.equal(foldAnswer("« a »"), "a");
});

test("invisible format characters are ignored", () => {
  assert.equal(checkAnswer("‏שלום‎", "שלום").verdict, "correct");
  assert.equal(checkAnswer("‫בית‬", "בית").verdict, "correct");
  assert.equal(checkAnswer("⁧בית⁩", "בית").verdict, "correct");
  assert.equal(checkAnswer("ca​fé", "café").verdict, "correct");
  assert.equal(checkAnswer("﻿café", "café").verdict, "correct");
  assert.equal(checkAnswer("ca­fé", "café").verdict, "correct");
  assert.equal(foldAnswer("a‍b"), "ab");
});

test("a middle dot or a bullet between words is punctuation, not a word", () => {
  assert.equal(checkAnswer("נכסים התחייבויות הון", "נכסים · התחייבויות · הון").verdict, "correct");
  assert.equal(checkAnswer("a • b", "a b").verdict, "correct");
  assert.deepEqual(diffWords("a b", "a · b").map((entry) => entry.kind), ["match", "match"]);
});

// diffWords and the leading word the card's tags allow.

test("diffWords never shows an allowed leading article as an error", () => {
  const noun = { tags: ["nom"] };
  const result = checkAnswer("la capacitée", "capacité, aptitude", undefined, noun);
  assert.equal(result.verdict, "incorrect");
  assert.equal(result.matchedAnswer, "capacité");
  const diff = diffWords("la capacitée", result.matchedAnswer, noun);
  assert.deepEqual(diff[0], { kind: "match", user: "la", expected: "la" });
  assert.equal(diff.length, 2);
  assert.equal(diff[1].kind, "misspelled");
  if (diff[1].kind === "misspelled") {
    assert.equal(diff[1].user, "capacitée");
    assert.equal(diff[1].expected, "capacité");
    assert.deepEqual(diff[1].chars, diffAnswer("capacitée", "capacité"));
  }
  assert.deepEqual(diffWords("to determin", "determine", { tags: ["verbe"] }).map((e) => e.kind), [
    "match",
    "misspelled"
  ]);
  assert.deepEqual(diffWords("The abilty", "ability", noun)[0], {
    kind: "match",
    user: "The",
    expected: "The"
  });
});

test("diffWords on an allowed leading article that is right is all matches", () => {
  const noun = { tags: ["nom"] };
  assert.deepEqual(diffWords("la capacité", "capacité", noun), [
    { kind: "match", user: "la", expected: "la" },
    { kind: "match", user: "capacité", expected: "capacité" }
  ]);
  assert.deepEqual(diffWords("l'absence", "absence", noun), [
    { kind: "match", user: "l'absence", expected: "absence" }
  ]);
  assert.deepEqual(diffWords("l’absence", "absence", noun), [
    { kind: "match", user: "l’absence", expected: "absence" }
  ]);
});

test("diffWords keeps an elided article inside its misspelled word", () => {
  const noun = { tags: ["nom"] };
  const diff = diffWords("l'absense", "absence", noun);
  assert.equal(diff.length, 1);
  const [entry] = diff;
  assert.equal(entry.kind, "misspelled");
  if (entry.kind === "misspelled") {
    assert.equal(entry.user, "l'absense");
    assert.equal(entry.expected, "absence");
    assert.deepEqual(entry.chars.slice(0, 2), [
      { char: "l", kind: "match" },
      { char: "'", kind: "match" }
    ]);
    assert.deepEqual(entry.chars.slice(2), diffAnswer("absense", "absence"));
  }
});

test("diffWords keeps a leading word the expected answer has too", () => {
  const noun = { tags: ["nom"] };
  assert.deepEqual(diffWords("la demande", "la demande monte", noun), diffWords("la demande", "la demande monte"));
  assert.deepEqual(diffWords("la demande", "la demande monte", noun).map((e) => e.kind), [
    "match",
    "match",
    "missing"
  ]);
  assert.deepEqual(diffWords("l'eau", "l'eau", noun), [{ kind: "match", user: "l'eau", expected: "l'eau" }]);
  // Typed twice where the expected answer opens with it once: one is the lead.
  assert.equal(checkAnswer("une une fois que", "une fois que", undefined, noun).verdict, "correct");
  assert.ok(diffWords("une une fois que", "une fois que", noun).every((e) => e.kind === "match"));
});

test("diffWords sets nothing aside when it would be wrong", () => {
  const noun = { tags: ["nom"] };
  // Only the leading word.
  assert.deepEqual(diffWords("la", "capacité", noun), diffWords("la", "capacité"));
  // An accent makes it another word.
  assert.deepEqual(diffWords("à côté", "côté", noun), diffWords("à côté", "côté"));
  // A wrong article is a misspelling of the expected one, not an allowed lead.
  assert.deepEqual(diffWords("le capacité", "la capacité", noun), diffWords("le capacité", "la capacité"));
  // Not joined by a hyphen.
  assert.deepEqual(diffWords("la-capacité", "capacité", noun), diffWords("la-capacité", "capacité"));
});

test("diffWords without leading words allowed is unchanged", () => {
  for (const [typed, expected] of [
    ["la capacitée", "capacité"],
    ["l'absense", "absence"],
    ["to determin", "determine"],
    ["the ability", "ability"]
  ]) {
    const plain = diffWords(typed, expected);
    assert.deepEqual(diffWords(typed, expected, undefined), plain);
    assert.deepEqual(diffWords(typed, expected, {}), plain);
    assert.deepEqual(diffWords(typed, expected, { tags: ["adjectif"] }), plain);
  }
  assert.equal(diffWords("to determin", "determine", { tags: ["nom"] })[0].kind, "extra");
  assert.equal(diffWords("the abilty", "ability", { tags: ["verbe"] })[0].kind, "extra");
});

// An answer made only of punctuation.

test("an answer made only of punctuation still matches itself", () => {
  assert.equal(checkAnswer("-", "-").verdict, "correct");
  assert.equal(checkAnswer("—", "-").verdict, "correct");
  assert.equal(checkAnswer("…", "…").verdict, "correct");
  assert.equal(checkAnswer("·", "·").verdict, "correct");
  assert.equal(checkAnswer("- -", "- -").verdict, "correct");
  // Still strict on the words around it.
  assert.equal(checkAnswer("-", "a - b").verdict, "incorrect");
  assert.equal(checkAnswer("a", "-").verdict, "incorrect");
});

// A ligature in a character diff.

test("a ligature's letters are never invisible in a character diff", () => {
  for (const [typed, expected] of [
    ["cour", "cœur"],
    ["cœur", "cour"],
    ["cœur", "caeur"],
    ["coeur", "cœurs"],
    ["ex equo", "ex æquo"]
  ]) {
    const segments = diffAnswer(typed, expected);
    assert.ok(segments.every((segment) => segment.char.length > 0), `${typed} / ${expected}: ${JSON.stringify(segments)}`);
  }
  assert.deepEqual(diffAnswer("cour", "cœur"), [
    { char: "c", kind: "match" },
    { char: "o", kind: "match" },
    { char: "e", kind: "missing" },
    { char: "u", kind: "match" },
    { char: "r", kind: "match" }
  ]);
  assert.deepEqual(
    diffAnswer("cœur", "cour").map((segment) => `${segment.kind}:${segment.char}`),
    ["match:c", "match:o", "extra:e", "match:u", "match:r"]
  );
  // Matched whole, it is shown once, as typed.
  assert.deepEqual(
    diffAnswer("cœur", "coeur").map((segment) => segment.char),
    ["c", "œ", "u", "r"]
  );
});

test("accents and Hebrew final letters render as before in a character diff", () => {
  assert.deepEqual(
    diffAnswer("déjà", "deja").map((segment) => `${segment.kind}:${segment.char}`),
    ["match:d", "match:é", "match:j", "match:à"]
  );
  assert.deepEqual(
    diffAnswer("שלומ", "שלוםם").map((segment) => `${segment.kind}:${segment.char}`),
    ["match:ש", "match:ל", "match:ו", "missing:ם", "match:מ"]
  );
  assert.deepEqual(
    diffAnswer("cafe\u0301s", "café").map((segment) => `${segment.kind}:${segment.char}`),
    ["match:c", "match:a", "match:f", "match:e", "extra:s"]
  );
});

// diffTypedAnswer: what a written miss shows.

const kinds = (entries: ReturnType<typeof diffTypedAnswer>) =>
  entries.map((entry) =>
    entry.kind === "missing"
      ? `missing:${entry.expected}`
      : entry.kind === "extra"
        ? `extra:${entry.user}`
        : `${entry.kind}:${entry.user}>${entry.expected}`
  );

test("diffTypedAnswer diffs each piece of a list against its own variant", () => {
  assert.deepEqual(kinds(diffTypedAnswer("question, problème, enjex", "question, problème, enjeu")), [
    "match:question>question",
    "match:problème>problème",
    "misspelled:enjex>enjeu"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("aptitude ou capacitée", "capacité, aptitude")), [
    "match:aptitude>aptitude",
    "match:ou>ou",
    "misspelled:capacitée>capacité"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("l'ère, époqux", "ère, époque", undefined, { tags: ["nom"] })), [
    "match:l'ère>ère",
    "misspelled:époqux>époque"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("capacité / aptitud", "capacité, aptitude")), [
    "match:capacité>capacité",
    "misspelled:aptitud>aptitude"
  ]);
  // A wrong piece is the only error, and no untyped variant is missing (one
  // error either way: the reading as one answer wins the tie).
  assert.deepEqual(kinds(diffTypedAnswer("enjeu, chose", "question, problème, enjeu")), [
    "match:enjeu,>enjeu",
    "extra:chose"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("enjeu, problème, chose", "question, problème, enjeu")), [
    "match:enjeu>enjeu",
    "match:problème>problème",
    "extra:chose"
  ]);
});

test("diffTypedAnswer reads an answer with no separator nor connector exactly as diffWords unless spaces cut a list", () => {
  const noun = { tags: ["nom"] };
  for (const [typed, target, options] of [
    ["ce rendre compte", "se rendre compte", undefined],
    ["in spite", "in spite of / despite", undefined],
    ["la capacitée", "capacité, aptitude", noun],
    ["l'absense", "absence", noun],
    ["rendre-compte", "rendre compte", undefined],
    ["c est a dir", "c'est-à-dire", undefined],
    ["housr", "house", undefined],
    ["", "se rendre compte", undefined]
  ] as const) {
    const check = checkAnswer(typed, target, undefined, options);
    assert.deepEqual(
      diffTypedAnswer(typed, target, undefined, options),
      diffWords(typed, check.matchedAnswer, options),
      typed
    );
  }
  // A list typed with spaces only is cut at a space (round 5).
  assert.deepEqual(kinds(diffTypedAnswer("impact efet", "impact, effet")), [
    "match:impact>impact",
    "misspelled:efet>effet"
  ]);
});

test("diffTypedAnswer keeps a connector that belongs to the answer", () => {
  assert.deepEqual(kinds(diffTypedAnswer("plus ou moin", "plus ou moins, environ")), [
    "match:plus>plus",
    "match:ou>ou",
    "misspelled:moin>moins"
  ]);
});

test("diffTypedAnswer keeps a definition typed with commas as one answer", () => {
  const definition =
    "Enregistrement comptable distinct établi pour chaque opération commerciale, composé d'un côté Débit et d'un côté Crédit";
  const typed =
    "Enregistrement comptable distinct établi pour chaque opération commerciale, composé d'un côté Débit et d'un côté Crédi";
  const diff = diffTypedAnswer(typed, definition);
  assert.deepEqual(diff, diffWords(typed, definition));
  assert.equal(diff.filter((entry) => entry.kind !== "match").length, 1);
  const economics = "Bien normal : le revenu monte, la demande monte";
  assert.deepEqual(
    kinds(diffTypedAnswer("Bien normal : le revenu baisse, la demande monte", economics)).filter(
      (entry) => !entry.startsWith("match:")
    ),
    ["wrong:baisse,>monte,"]
  );
});

test("diffTypedAnswer is all match exactly when the answer is correct", () => {
  const noun = { tags: ["nom"] };
  const cases: Array<[string, string, { tags: string[] } | undefined]> = [
    ["aptitude, capacité", "capacité, aptitude", undefined],
    ["capacité ou aptitude", "capacité, aptitude", undefined],
    ["la capacité, l'aptitude", "capacité, aptitude", noun],
    ["c'est à dire", "c'est-à-dire", undefined],
    ["-", "-", undefined],
    ["capacité, compétence", "capacité, aptitude", undefined],
    ["capacité ou", "capacité, aptitude", undefined],
    ["la la capacité", "capacité", noun],
    ["rendre-compte", "rendre compte", undefined],
    ["!", "-", undefined],
    ["la demande monte, le revenu monte", "Bien normal : le revenu monte, la demande monte", undefined]
  ];
  for (const [typed, target, options] of cases) {
    const correct = checkAnswer(typed, target, undefined, options).verdict === "correct";
    const diff = diffTypedAnswer(typed, target, undefined, options);
    assert.equal(
      diff.every((entry) => entry.kind === "match"),
      correct,
      `${typed} / ${target}: ${JSON.stringify(diff)}`
    );
  }
});

test("diffTypedAnswer cuts once where the answer itself holds a connector or a separator", () => {
  assert.deepEqual(kinds(diffTypedAnswer("si ou que… ou nom", "si, que… ou non")), [
    "match:si>si",
    "match:ou>ou",
    "match:que…>que…",
    "match:ou>ou",
    "misspelled:nom>non"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("que… ou non ou sx", "si, que… ou non")), [
    "match:que…>que…",
    "match:ou>ou",
    "match:non>non",
    "match:ou>ou",
    "misspelled:sx>si"
  ]);
  const target = "Compte les cellules non vides (nombres, textes)";
  const typed = "Compte les cellules non vides, Compte les cellulex non vides (nombres, textes)";
  assert.equal(checkAnswer(typed, target).verdict, "incorrect");
  assert.deepEqual(
    kinds(diffTypedAnswer(typed, target)).filter((entry) => !entry.startsWith("match:")),
    ["misspelled:cellulex>cellules"]
  );
});

test("diffTypedAnswer never reads a list on a card with one accepted answer", () => {
  assert.deepEqual(diffTypedAnswer("middlx et encore", "middle"), diffWords("middlx et encore", "middle"));
  assert.deepEqual(kinds(diffTypedAnswer("middlx et encore", "middle")), [
    "misspelled:middlx>middle",
    "extra:et",
    "extra:encore"
  ]);
  const targets = ["middle", "capacité", "שלום", "se rendre compte", "c'est-à-dire", "Bien normal : le revenu monte, la demande monte"];
  const typed = [
    "middlx et encore",
    "middle, middle",
    "middle / middlx",
    "middlx ou middle",
    "capacité, capacitx",
    "capacitx et aptitude",
    "שלומ או שלוב",
    "se rendre compte, se rendre compt",
    "c'est à dir / c'est",
    "le revenu monte, la demande baisse",
    "bien normal ou le revenu monte, la demande monte",
    "a, b; c / d ou e et f",
    "un, deux",
    "x / 1/2, y"
  ];
  for (const target of targets) {
    assert.equal(getAcceptedAnswers(target).length, 1, target);
    for (const answer of typed) {
      const check = checkAnswer(answer, target);
      if (check.verdict === "correct") continue;
      assert.deepEqual(diffTypedAnswer(answer, target), diffWords(answer, check.matchedAnswer), `${answer} / ${target}`);
    }
  }
});

test("diffTypedAnswer reads one wrong answer when no piece of a list is right", () => {
  const typed = "capacitée, aptitud";
  const target = "capacité, aptitude";
  const check = checkAnswer(typed, target);
  assert.equal(check.verdict, "incorrect");
  assert.deepEqual(diffTypedAnswer(typed, target), diffWords(typed, check.matchedAnswer));
  const connected = "capacitée ou aptitud";
  assert.deepEqual(
    diffTypedAnswer(connected, target),
    diffWords(connected, checkAnswer(connected, target).matchedAnswer)
  );
});

test("diffTypedAnswer still reads a list when one piece is right", () => {
  // A parenthetical counts with its variants: two accepted answers.
  assert.equal(getAcceptedAnswers("(se) rendre compte").length, 3);
  assert.deepEqual(kinds(diffTypedAnswer("rendre compte, se rendre compt", "(se) rendre compte")), [
    "match:rendre>rendre",
    "match:compte>compte",
    "match:se>se",
    "match:rendre>rendre",
    "misspelled:compt>compte"
  ]);
  for (const [typed, target] of [
    ["question, problème, enjex", "question, problème, enjeu"],
    ["aptitude ou capacitée", "capacité, aptitude"],
    ["capacitée, aptitud", "capacité, aptitude"],
    ["middlx et encore", "middle"]
  ]) {
    const diff = diffTypedAnswer(typed, target);
    assert.ok(diff.some((entry) => entry.kind !== "match"), typed);
    assert.equal(
      diff.filter((entry) => entry.kind !== "missing").length,
      typed.split(/[\s,;/]+/).filter(Boolean).length,
      `one entry per typed word: ${typed}`
    );
  }
});

test("diffTypedAnswer prefers the reading that pins the mistake as a misspelling", () => {
  assert.deepEqual(kinds(diffTypedAnswer("aptitude, capacitée", "capacité, aptitude")), [
    "match:aptitude>aptitude",
    "misspelled:capacitée>capacité"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("ère, époqux", "ère, époque")), [
    "match:ère>ère",
    "misspelled:époqux>époque"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("פתיחת שוק ליבוא, ליבוא", "פתיחת שוק ליבוא / ליצוא")), [
    "match:פתיחת>פתיחת",
    "match:שוק>שוק",
    "match:ליבוא>ליבוא",
    "misspelled:ליבוא>ליצוא"
  ]);
  assert.deepEqual(kinds(diffTypedAnswer("capacité,aptitud", "capacité, aptitude")), [
    "match:capacité>capacité",
    "misspelled:aptitud>aptitude"
  ]);
  // A full tie still goes to reading (a).
  assert.deepEqual(kinds(diffTypedAnswer("capacité, compétence", "capacité, aptitude")), [
    "match:capacité,>capacité",
    "extra:compétence"
  ]);
});

test("diffTypedAnswer keeps a misspelled piece misspelled when the other piece is corrected", () => {
  const last = (typed: string) => kinds(diffTypedAnswer(typed, "capacité, aptitude")).at(-1);
  assert.equal(last("aptixude, capaxité"), "misspelled:capaxité>capacité");
  assert.equal(last("aptitude, capaxité"), "misspelled:capaxité>capacité");
});

test("diffTypedAnswer reads a list typed with spaces only", () => {
  assert.deepEqual(kinds(diffTypedAnswer("aptitude capacitée", "capacité, aptitude")), [
    "match:aptitude>aptitude",
    "misspelled:capacitée>capacité"
  ]);
  assert.deepEqual(
    kinds(diffTypedAnswer("performant efficace (sanx gaspillage)", "performant, efficace (sans gaspillage)")),
    ["match:performant>performant", "match:efficace>efficace", "misspelled:(sanx>(sans", "match:gaspillage)>gaspillage)"]
  );
  // Never worse than reading (a): an answer in another order, a definition
  // with one wrong word.
  const asWhole = (typed: string, target: string, extra?: string[]) =>
    diffWords(typed, checkAnswer(typed, target, extra).matchedAnswer);
  assert.deepEqual(diffTypedAnswer("rendre compte se", "(se) rendre compte"), asWhole("rendre compte se", "(se) rendre compte"));
  assert.deepEqual(kinds(diffTypedAnswer("rendre compte se", "(se) rendre compte")), [
    "match:rendre>rendre",
    "match:compte>compte",
    "extra:se"
  ]);
  const definition = "Bien normal : le revenu monte, la demande monte";
  const typed = "Bien normal : le revenu monte, la demande baisse";
  assert.deepEqual(diffTypedAnswer(typed, definition, ["bien normal"]), asWhole(typed, definition, ["bien normal"]));
  assert.equal(kinds(diffTypedAnswer(typed, definition, ["bien normal"])).at(-1), "wrong:baisse>monte");
});

test("diffTypedAnswer reads a long answer as one answer only", () => {
  const target = "capacité, aptitude";
  const typed = Array.from({ length: 31 }, (_, index) => (index % 2 ? "aptitude," : "capacitée,")).join(" ");
  assert.equal(typed.split(" ").length, 31);
  assert.deepEqual(diffTypedAnswer(typed, target), diffWords(typed, checkAnswer(typed, target).matchedAnswer));
  // At 30 words the list readings still apply.
  const thirty = Array.from({ length: 29 }, () => "aptitude,").join(" ") + " capacitée";
  assert.equal(kinds(diffTypedAnswer(thirty, target)).at(-1), "misspelled:capacitée>capacité");
});

test("diffTypedAnswer shows a list piece that is not an answer as extra words", () => {
  const typed = "אלא אם כן, אולם, עם זאת";
  const target = "אלא אם כן, למעט אם";
  assert.deepEqual(diffTypedAnswer(typed, target), diffWords(typed, checkAnswer(typed, target).matchedAnswer));
  assert.deepEqual(kinds(diffTypedAnswer(typed, target)).slice(-3), ["extra:אולם,", "extra:עם", "extra:זאת"]);
  assert.deepEqual(kinds(diffTypedAnswer("capacité, compétence", "capacité, aptitude")), [
    "match:capacité,>capacité",
    "extra:compétence"
  ]);
  // A right answer with a word left out is not an answer: extra.
  for (const typed of ["réaliser, rendre", "réaliser / rendre", "réaliser ou rendre", "rendre, réaliser"]) {
    const diff = kinds(diffTypedAnswer(typed, "(se) rendre compte, réaliser"));
    assert.ok(diff.includes("extra:rendre") || diff.includes("extra:rendre,"), `${typed}: ${diff.join(" ")}`);
    assert.ok(!diff.some((entry) => /^(wrong|missing)/.test(entry)), `${typed}: ${diff.join(" ")}`);
  }
  // Misspelled pieces stay misspellings.
  for (const [answer, card, last] of [
    ["aptitude, capacitée", "capacité, aptitude", "misspelled:capacitée>capacité"],
    ["question, problème, enjex", "question, problème, enjeu", "misspelled:enjex>enjeu"],
    ["ère, époqux", "ère, époque", "misspelled:époqux>époque"],
    ["capacité,aptitud", "capacité, aptitude", "misspelled:aptitud>aptitude"],
    ["aptitude capacitée", "capacité, aptitude", "misspelled:capacitée>capacité"],
    ["פתיחת שוק ליבוא, ליבוא", "פתיחת שוק ליבוא / ליצוא", "misspelled:ליבוא>ליצוא"]
  ]) {
    assert.equal(kinds(diffTypedAnswer(answer, card)).at(-1), last, answer);
  }
  assert.deepEqual(kinds(diffTypedAnswer("l'ère, époqux", "ère, époque", undefined, { tags: ["nom"] })), [
    "match:l'ère>ère",
    "misspelled:époqux>époque"
  ]);
  assert.deepEqual(
    kinds(diffTypedAnswer("performant efficace (sanx gaspillage)", "performant, efficace (sans gaspillage)")),
    ["match:performant>performant", "match:efficace>efficace", "misspelled:(sanx>(sans", "match:gaspillage)>gaspillage)"]
  );
  assert.deepEqual(kinds(diffTypedAnswer("middlx et encore", "middle")), [
    "misspelled:middlx>middle",
    "extra:et",
    "extra:encore"
  ]);
});

test("diffTypedAnswer never shows wrong or missing outside reading (a)", () => {
  const cards: Array<[string, string[] | undefined]> = [
    ["capacité, aptitude", undefined],
    ["question, problème, enjeu", undefined],
    ["(se) rendre compte, réaliser", undefined],
    ["אלא אם כן, למעט אם", undefined],
    ["si, que… ou non", undefined],
    ["Bien normal : le revenu monte, la demande monte", ["bien normal"]]
  ];
  const stray = ["capacitée", "compétence", "rendre", "אולם", "עם זאת", "la demande baisse", "que… ou nom", "enjex", "se rendre", "chose"];
  const joiners = [", ", " ou ", " / ", " ", " או "];
  for (const [card, extra] of cards) {
    const right = getAcceptedAnswers(card, extra);
    for (const a of [...right, ...stray]) for (const b of stray) for (const joiner of joiners) {
      for (const typed of [a + joiner + b, b + joiner + a]) {
        const check = checkAnswer(typed, card, extra);
        if (check.verdict === "correct") continue;
        const diff = diffTypedAnswer(typed, card, extra);
        assert.ok(diff.some((entry) => entry.kind !== "match"), typed);
        if (JSON.stringify(diff) === JSON.stringify(diffWords(typed, check.matchedAnswer))) continue;
        assert.ok(
          diff.every((entry) => entry.kind === "match" || entry.kind === "misspelled" || entry.kind === "extra"),
          `${typed} / ${card}: ${kinds(diff).join(" ")}`
        );
      }
    }
  }
});

test("diffTypedAnswer never lets the whole reading call a right piece an error", () => {
  assert.deepEqual(kinds(diffTypedAnswer("déjouer, faire face à, affronter", "déjouer, faire échouer")), [
    "match:déjouer>déjouer",
    "extra:faire",
    "extra:face",
    "extra:à",
    "extra:affronter"
  ]);
  assert.deepEqual(
    kinds(diffTypedAnswer("se rapporter à, faire face à, affronter", "se rapporter à, traiter de")),
    ["match:se>se", "match:rapporter>rapporter", "match:à>à", "extra:faire", "extra:face", "extra:à", "extra:affronter"]
  );
  assert.deepEqual(kinds(diffTypedAnswer("אולם, מצד שני, לעומת זאת", "אולם, עם זאת")), [
    "match:אולם>אולם",
    "extra:מצד",
    "extra:שני",
    "extra:לעומת",
    "extra:זאת"
  ]);
  // The card « insight » (tagged nom): (a) wins on Q and called « aperçu » extra.
  assert.deepEqual(
    kinds(diffTypedAnswer("aperçu, comprxhension fine conséquence", "aperçu, compréhension fine", undefined, { tags: ["nom"] })),
    ["match:aperçu>aperçu", "extra:comprxhension", "extra:fine", "extra:conséquence"]
  );
  // An eligible reading (a) still wins: « Bien normal » is a match in it.
  const definition = "Bien normal : le revenu monte, la demande monte";
  const typed = "Bien normal : le revenu monte, la demande baisse";
  assert.deepEqual(
    diffTypedAnswer(typed, definition, ["bien normal"]),
    diffWords(typed, checkAnswer(typed, definition, ["bien normal"]).matchedAnswer)
  );
  // Unchanged.
  for (const [answer, card, expected] of [
    ["capacité, compétence", "capacité, aptitude", ["match:capacité,>capacité", "extra:compétence"]],
    ["rendre compte se", "(se) rendre compte", ["match:rendre>rendre", "match:compte>compte", "extra:se"]],
    ["plus ou moin", "plus ou moins, environ", ["match:plus>plus", "match:ou>ou", "misspelled:moin>moins"]],
    ["middlx et encore", "middle", ["misspelled:middlx>middle", "extra:et", "extra:encore"]],
    ["אלא אם כן, אולם, עם זאת", "אלא אם כן, למעט אם", ["match:אלא>אלא", "match:אם>אם", "match:כן,>כן", "extra:אולם,", "extra:עם", "extra:זאת"]]
  ] as const) {
    assert.deepEqual(kinds(diffTypedAnswer(answer, card)), expected, answer);
  }
});

test("diffTypedAnswer shows a right piece of a list as match, whatever the other piece", () => {
  const corrupt = (text: string) => {
    const points = Array.from(text);
    for (let index = points.length - 1; index >= 0; index -= 1) {
      if (/\p{L}/u.test(points[index])) {
        points[index] = /[֐-׿]/u.test(points[index]) ? (points[index] === "ש" ? "ת" : "ש") : points[index] === "x" ? "q" : "x";
        return points.join("");
      }
    }
    return text;
  };
  const cards = [
    "capacité, aptitude",
    "question, problème, enjeu",
    "déjouer, faire échouer",
    "se rapporter à, traiter de",
    "אלא אם כן, למעט אם",
    "אולם, עם זאת",
    "סוגיה, בעיה, עניין"
  ];
  const unrelated = ["affronter", "faire face à", "chose", "compétence", "מצד שני", "לעומת זאת", "בגלל"];
  let checked = 0;
  for (const card of cards) {
    const variants = getAcceptedAnswers(card).filter((variant) => synonymSegments(variant).length === 1);
    for (const right of variants) {
      const strays = [...variants.filter((other) => other !== right).map(corrupt), ...unrelated];
      for (const stray of strays) {
        const joiners = [", ", /[֐-׿]/u.test(card) ? " או " : " ou ", " / ", " "];
        for (const joiner of joiners) for (const rightFirst of [true, false]) {
          const typed = rightFirst ? right + joiner + stray : stray + joiner + right;
          if (checkAnswer(typed, card).verdict === "correct") continue;
          const typedEntries = diffTypedAnswer(typed, card).filter((entry) => entry.kind !== "missing");
          const count = diffWords(right, right).length;
          const piece = rightFirst ? typedEntries.slice(0, count) : typedEntries.slice(-count);
          assert.ok(
            piece.every((entry) => entry.kind === "match"),
            `${typed} / ${card}: ${kinds(diffTypedAnswer(typed, card)).join(" ")}`
          );
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 300, `${checked}`);
});

test("diffTypedAnswer keeps a right answer right when other words are typed with it", () => {
  const shown = (entries: ReturnType<typeof diffTypedAnswer>) =>
    entries.map((entry) => `${entry.kind}:${entry.kind === "missing" ? entry.expected : entry.user}`);
  // The right answer of a piece that holds more: its first words, its last
  // words or both are accepted as they stand; the other words are extra.
  assert.deepEqual(shown(diffTypedAnswer("de même que, également", "de même, également")), [
    "match:de",
    "match:même",
    "extra:que",
    "match:également"
  ]);
  assert.deepEqual(shown(diffTypedAnswer("également, de même que", "de même, également")), [
    "match:également",
    "match:de",
    "match:même",
    "extra:que"
  ]);
  const efficient = "performant, efficace (sans gaspillage)";
  for (const [typed, joiner] of [
    ["efficace (sans gaspillage) capacité, performant", []],
    ["efficace (sans gaspillage) capacité / performant", []],
    ["efficace (sans gaspillage) capacité ou performant", ["match:ou"]]
  ] as const) {
    assert.deepEqual(shown(diffTypedAnswer(typed, efficient)), [
      "match:efficace",
      "match:(sans",
      "match:gaspillage)",
      "extra:capacité",
      ...joiner,
      "match:performant"
    ]);
  }
  // The stray word typed before the right answer, and a leading word the
  // card's tags allow kept with its answer.
  assert.deepEqual(
    shown(diffTypedAnswer("vraiment la capacité, aptitude", "capacité, aptitude", undefined, { tags: ["nom"] })),
    ["extra:vraiment", "match:la", "match:capacité", "match:aptitude"]
  );
  // A list typed with a space where a separator belongs, after another card's answer.
  assert.deepEqual(shown(diffTypedAnswer("diminuer, réduire rétrécir", "diminuer, rétrécir")), [
    "match:diminuer",
    "extra:réduire",
    "match:rétrécir"
  ]);
  assert.deepEqual(
    shown(diffTypedAnswer("tandis que alorx que pendant que", "tandis que, alors que, pendant que")),
    ["match:tandis", "match:que", "extra:alorx", "extra:que", "match:pendant", "match:que"]
  );
  // Hebrew, the stray word between two right answers.
  assert.deepEqual(shown(diffTypedAnswer("אולם בגלל, עם זאת", "אולם, עם זאת")), [
    "match:אולם",
    "extra:בגלל",
    "match:עם",
    "match:זאת"
  ]);
  // Not a right answer inside: a misspelling next to a stray word, or a
  // right answer with a word left out, stays all extra (no invented pairing).
  assert.deepEqual(
    shown(diffTypedAnswer("aperçu, comprxhension fine conséquence", "aperçu, compréhension fine")),
    ["match:aperçu", "extra:comprxhension", "extra:fine", "extra:conséquence"]
  );
  assert.deepEqual(shown(diffTypedAnswer("rendre compte se", "(se) rendre compte")), [
    "match:rendre",
    "match:compte",
    "extra:se"
  ]);
});

test("diffTypedAnswer never shows as an error an accepted answer typed between separators", () => {
  // Every piece between two `,` `;` `/` (or a connector) that is itself an
  // accepted answer is all match, whatever is typed in the other pieces: a
  // right answer with a stray word before or after it, another card's
  // answer, a misspelling.
  const cards = [
    "capacité, aptitude",
    "déjouer, faire échouer",
    "de même, également",
    "performant, efficace (sans gaspillage)",
    "tandis que, alors que, pendant que",
    "אלא אם כן, למעט אם",
    "אולם, עם זאת"
  ];
  const strays = ["que", "faire face à", "מצד שני"];
  const words = (text: string) => text.trim().split(/\s+/u).length;
  let checked = 0;
  for (const card of cards) {
    const hebrew = /[֐-׿]/u.test(card);
    const variants = getAcceptedAnswers(card).filter((variant) => synonymSegments(variant).length === 1);
    for (const right of variants) for (const other of variants) {
      if (other === right) continue;
      for (const stray of strays) {
        const others = [`${other} ${stray}`, `${stray} ${other}`, stray, `${stray}, ${other} ${stray}`];
        for (const piece of others) for (const joiner of [", ", " ; ", " / ", hebrew ? " או " : " ou "]) {
          for (const rightFirst of [true, false]) {
            const typed = rightFirst ? right + joiner + piece : piece + joiner + right;
            if (checkAnswer(typed, card).verdict === "correct") continue;
            const result = diffTypedAnswer(typed, card);
            const entries = result.filter((entry) => entry.kind !== "missing");
            const connector = joiner.trim().length > 1 ? 1 : 0;
            const label = `${typed} / ${card}: ${kinds(result).join(" ")}`;
            // The whitespace count is only right for these plain test words.
            assert.equal(entries.length, words(right) + words(piece.replace(/,/gu, " ")) + connector, label);
            const shown = rightFirst ? entries.slice(0, words(right)) : entries.slice(-words(right));
            assert.ok(shown.every((entry) => entry.kind === "match"), label);
            // Nothing invented either: only the answer read as one answer (reading
            // (a), which then shows that right piece as match too) may hold a
            // wrong or a missing word.
            if (result.some((entry) => entry.kind === "wrong" || entry.kind === "missing")) {
              assert.deepEqual(result, diffWords(typed, checkAnswer(typed, card).matchedAnswer), label);
            }
            checked += 1;
          }
        }
      }
    }
  }
  assert.ok(checked > 1000, `${checked}`);
});

test("diffTypedAnswer shows the right answer inside a piece that holds a stray word", () => {
  // « <right answer> <stray> » or « <stray> <right answer> », typed as one
  // piece of a list: the right answer is match, the stray word extra.
  const cards = ["capacité, aptitude", "de même, également", "déjouer, faire échouer", "אולם, עם זאת"];
  const strays = ["vraiment", "chose", "בגלל"];
  const words = (text: string) => text.trim().split(/\s+/u).length;
  let checked = 0;
  for (const card of cards) {
    const variants = getAcceptedAnswers(card).filter((variant) => synonymSegments(variant).length === 1);
    for (const right of variants) for (const other of variants) {
      if (other === right) continue;
      for (const stray of strays) for (const strayFirst of [true, false]) {
        const typed = `${right}, ${strayFirst ? `${stray} ${other}` : `${other} ${stray}`}`;
        const got = kinds(diffTypedAnswer(typed, card));
        const expected = [
          ...Array.from({ length: words(right) }, () => "match"),
          ...(strayFirst ? ["extra"] : []),
          ...Array.from({ length: words(other) }, () => "match"),
          ...(strayFirst ? [] : ["extra"])
        ];
        assert.deepEqual(got.map((entry) => entry.split(":")[0]), expected, `${typed} / ${card}: ${got.join(" ")}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 48, `${checked}`);
});
